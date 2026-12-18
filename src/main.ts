import './style.css';
import { initStrudel, evaluate, hush, samples, getAudioContext } from '@strudel/web';
import { STARTER_PATTERN } from './prompt';
import { generateStrudelUpdate } from './gemini';

const apiKeyInput = document.getElementById('api-key') as HTMLInputElement;
const modelSelect = document.getElementById('model-select') as HTMLSelectElement;
const playBtn = document.getElementById('play-btn') as HTMLButtonElement;
const stopBtn = document.getElementById('stop-btn') as HTMLButtonElement;
const recordBtn = document.getElementById('record-btn') as HTMLButtonElement;
const handsFreeBtn = document.getElementById('handsfree-btn') as HTMLButtonElement;
const sendBtn = document.getElementById('send-btn') as HTMLButtonElement;
const applyBtn = document.getElementById('apply-btn') as HTMLButtonElement;
const textPromptInput = document.getElementById('text-prompt') as HTMLInputElement;
const codeEditor = document.getElementById('code-editor') as HTMLTextAreaElement;
const statusEl = document.getElementById('status') as HTMLSpanElement;
const logEl = document.getElementById('log') as HTMLPreElement;

const API_KEY_STORAGE = 'strudel_voice_gemini_key';
const MODEL_STORAGE = 'strudel_voice_gemini_model';
const MAX_RETRIES = 2;

// Hands-free VAD settings
const VAD_THRESHOLD = 0.035;
const VAD_SILENCE_MS = 1300;
const VAD_MIN_CLIP_MS = 500;

let strudelInitialized = false;
let mediaRecorder: MediaRecorder | null = null;
let audioChunks: BlobPart[] = [];
let isBusy = false;

// Hands-free state
let handsFreeEnabled = false;
let vadStream: MediaStream | null = null;
let vadAudioCtx: AudioContext | null = null;
let vadAnalyser: AnalyserNode | null = null;
let vadRafId: number | null = null;
let vadRecorder: MediaRecorder | null = null;
let vadChunks: BlobPart[] = [];
let vadSpeaking = false;
let vadLastVoiceMs = 0;
let vadStartMs = 0;

codeEditor.value = STARTER_PATTERN;
apiKeyInput.value = localStorage.getItem(API_KEY_STORAGE) ?? '';
modelSelect.value = localStorage.getItem(MODEL_STORAGE) ?? 'gemini-helium';

apiKeyInput.addEventListener('input', () => {
  localStorage.setItem(API_KEY_STORAGE, apiKeyInput.value.trim());
});
modelSelect.addEventListener('change', () => {
  localStorage.setItem(MODEL_STORAGE, modelSelect.value);
  log(`Switched model to ${modelSelect.value}`);
});

function setStatus(msg: string) {
  statusEl.textContent = msg;
}

function log(msg: string) {
  const time = new Date().toLocaleTimeString();
  logEl.textContent = `[${time}] ${msg}\n` + logEl.textContent;
}

async function ensureAudioUnlocked() {
  const ctx = getAudioContext();
  if (ctx.state === 'closed') {
    throw new Error('AudioContext was closed by the browser. Reload the page (Cmd+R) and click Play again.');
  }
  if (ctx.state === 'suspended') {
    await ctx.resume();
    log('Resumed suspended AudioContext.');
  }
}

async function ensureStrudel() {
  await ensureAudioUnlocked();
  if (strudelInitialized) return;
  setStatus('Loading samples...');
  log('Initializing @strudel/web and dirt-samples...');
  await initStrudel({
    prebake: () => samples('github:tidalcycles/dirt-samples'),
  });
  await ensureAudioUnlocked();
  strudelInitialized = true;
  log('Strudel ready.');
}

async function playCode(code: string) {
  await ensureStrudel();
  await ensureAudioUnlocked();
  await evaluate(code);
  setStatus('Playing');
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result);
      resolve(result.split(',')[1]);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function runUpdateWithRetry(params: {
  textInstruction?: string;
  audioBase64?: string;
  audioMimeType?: string;
}) {
  const apiKey = apiKeyInput.value.trim();
  if (!apiKey) {
    setStatus('Missing API key');
    log('Please paste your Google AI Studio API key first.');
    return;
  }
  if (isBusy) return;
  isBusy = true;
  recordBtn.disabled = true;
  sendBtn.disabled = true;

  const model = modelSelect.value;
  const previousWorkingCode = codeEditor.value;
  let candidateCode = previousWorkingCode;
  let lastError: string | undefined;

  try {
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      setStatus(
        attempt === 0
          ? `Asking ${model}...`
          : `Auto-fixing syntax (${attempt}/${MAX_RETRIES})...`
      );

      candidateCode = await generateStrudelUpdate({
        apiKey,
        model,
        currentCode: candidateCode,
        textInstruction: attempt === 0 ? params.textInstruction : undefined,
        audioBase64: attempt === 0 ? params.audioBase64 : undefined,
        audioMimeType: attempt === 0 ? params.audioMimeType : undefined,
        errorContext: attempt > 0 ? lastError : undefined,
      });

      try {
        await playCode(candidateCode);
        codeEditor.value = candidateCode;
        log(attempt === 0 ? `Updated via ${model}.` : `Fixed after ${attempt} retry.`);
        lastError = undefined;
        break;
      } catch (evalErr) {
        lastError = evalErr instanceof Error ? evalErr.message : String(evalErr);
        log(`Eval error (attempt ${attempt + 1}): ${lastError}`);
      }
    }

    if (lastError) {
      setStatus('Update failed (kept previous beat)');
      log('Could not fix pattern automatically; keeping previous working code.');
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    setStatus('Error');
    log(message);
  } finally {
    isBusy = false;
    recordBtn.disabled = false;
    sendBtn.disabled = false;
    if (handsFreeEnabled) {
      setStatus('Hands-free: listening...');
    }
  }
}

function getBestMimeType(): string {
  return MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : 'audio/webm';
}

function startVadLoop() {
  if (!vadAnalyser || !vadStream) return;
  const data = new Uint8Array(vadAnalyser.fftSize);
  const mimeType = getBestMimeType();

  const tick = () => {
    if (!handsFreeEnabled || !vadAnalyser) return;
    vadAnalyser.getByteTimeDomainData(data);

    let sumSq = 0;
    for (let i = 0; i < data.length; i++) {
      const normalized = (data[i] - 128) / 128;
      sumSq += normalized * normalized;
    }
    const rms = Math.sqrt(sumSq / data.length);
    const now = performance.now();

    if (!isBusy) {
      if (rms > VAD_THRESHOLD) {
        vadLastVoiceMs = now;
        if (!vadSpeaking && vadStream) {
          vadSpeaking = true;
          vadStartMs = now;
          vadChunks = [];
          vadRecorder = new MediaRecorder(vadStream, { mimeType });
          vadRecorder.ondataavailable = (e) => {
            if (e.data.size > 0) vadChunks.push(e.data);
          };
          vadRecorder.onstop = async () => {
            const duration = performance.now() - vadStartMs;
            if (duration < VAD_MIN_CLIP_MS || vadChunks.length === 0) return;
            const blob = new Blob(vadChunks, { type: mimeType });
            const base64 = await blobToBase64(blob);
            log(`Hands-free clip (${(blob.size / 1024).toFixed(1)} KB).`);
            await runUpdateWithRetry({
              audioBase64: base64,
              audioMimeType: mimeType.split(';')[0],
            });
          };
          vadRecorder.start();
          setStatus('Hands-free: hearing you...');
        }
      } else if (vadSpeaking && now - vadLastVoiceMs > VAD_SILENCE_MS) {
        vadSpeaking = false;
        if (vadRecorder && vadRecorder.state === 'recording') {
          vadRecorder.stop();
        }
      }
    }

    vadRafId = requestAnimationFrame(tick);
  };

  vadRafId = requestAnimationFrame(tick);
}

async function stopHandsFree() {
  handsFreeEnabled = false;
  handsFreeBtn.classList.remove('handsfree-on');
  handsFreeBtn.textContent = 'Hands-Free: Off';
  if (vadRafId !== null) cancelAnimationFrame(vadRafId);
  vadRafId = null;
  if (vadRecorder && vadRecorder.state === 'recording') vadRecorder.stop();
  vadSpeaking = false;
  vadStream?.getTracks().forEach((t) => t.stop());
  vadStream = null;
  if (vadAudioCtx && vadAudioCtx.state !== 'closed') {
    await vadAudioCtx.close();
  }
  vadAudioCtx = null;
  vadAnalyser = null;
  log('Hands-free mode stopped.');
}

handsFreeBtn.addEventListener('click', async () => {
  if (handsFreeEnabled) {
    await stopHandsFree();
    setStatus('Ready');
    return;
  }

  try {
    vadStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    vadAudioCtx = new AudioContext();
    const source = vadAudioCtx.createMediaStreamSource(vadStream);
    vadAnalyser = vadAudioCtx.createAnalyser();
    vadAnalyser.fftSize = 1024;
    source.connect(vadAnalyser);

    handsFreeEnabled = true;
    handsFreeBtn.classList.add('handsfree-on');
    handsFreeBtn.textContent = 'Hands-Free: On';
    setStatus('Hands-free: listening...');
    log('Hands-free mode started (speak naturally, pause ~1.3s to send).');
    startVadLoop();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setStatus('Mic error');
    log(`Hands-free mic error: ${msg}`);
  }
});

playBtn.addEventListener('click', async () => {
  try {
    await playCode(codeEditor.value);
    log('Playing current pattern.');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setStatus('Audio error');
    log(`Error: ${msg}`);
  }
});

stopBtn.addEventListener('click', () => {
  if (strudelInitialized) {
    hush();
    setStatus('Stopped');
    log('Stopped.');
  }
});

applyBtn.addEventListener('click', async () => {
  try {
    await playCode(codeEditor.value);
    log('Applied manual edit.');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setStatus('Eval error');
    log(`Error: ${msg}`);
  }
});

sendBtn.addEventListener('click', () => {
  const text = textPromptInput.value.trim();
  if (!text) return;
  textPromptInput.value = '';
  log(`Text: "${text}"`);
  void runUpdateWithRetry({ textInstruction: text });
});

textPromptInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    sendBtn.click();
  }
});

recordBtn.addEventListener('click', async () => {
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    mediaRecorder.stop();
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mimeType = getBestMimeType();
    mediaRecorder = new MediaRecorder(stream, { mimeType });
    audioChunks = [];

    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) audioChunks.push(e.data);
    };

    mediaRecorder.onstop = async () => {
      recordBtn.classList.remove('recording');
      recordBtn.textContent = 'Record Voice';
      stream.getTracks().forEach((t) => t.stop());

      const blob = new Blob(audioChunks, { type: mimeType });
      const base64 = await blobToBase64(blob);
      log(`Recorded ${(blob.size / 1024).toFixed(1)} KB audio clip.`);
      await runUpdateWithRetry({
        audioBase64: base64,
        audioMimeType: mimeType.split(';')[0],
      });
    };

    mediaRecorder.start();
    recordBtn.classList.add('recording');
    recordBtn.textContent = 'Stop & Update';
    setStatus('Listening...');
    log('Recording voice instruction...');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setStatus('Mic error');
    log(`Microphone error: ${msg}`);
  }
});
