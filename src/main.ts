import './style.css';
import { initStrudel, evaluate, hush, samples } from '@strudel/web';
import { STARTER_PATTERN } from './prompt';
import { generateStrudelUpdate } from './gemini';

const apiKeyInput = document.getElementById('api-key') as HTMLInputElement;
const playBtn = document.getElementById('play-btn') as HTMLButtonElement;
const stopBtn = document.getElementById('stop-btn') as HTMLButtonElement;
const recordBtn = document.getElementById('record-btn') as HTMLButtonElement;
const sendBtn = document.getElementById('send-btn') as HTMLButtonElement;
const applyBtn = document.getElementById('apply-btn') as HTMLButtonElement;
const textPromptInput = document.getElementById('text-prompt') as HTMLInputElement;
const codeEditor = document.getElementById('code-editor') as HTMLTextAreaElement;
const statusEl = document.getElementById('status') as HTMLSpanElement;
const logEl = document.getElementById('log') as HTMLPreElement;

const API_KEY_STORAGE = 'strudel_voice_gemini_key';
const MAX_RETRIES = 2;

let strudelInitialized = false;
let mediaRecorder: MediaRecorder | null = null;
let audioChunks: BlobPart[] = [];
let isBusy = false;

codeEditor.value = STARTER_PATTERN;
apiKeyInput.value = localStorage.getItem(API_KEY_STORAGE) ?? '';
apiKeyInput.addEventListener('input', () => {
  localStorage.setItem(API_KEY_STORAGE, apiKeyInput.value.trim());
});

function setStatus(msg: string) {
  statusEl.textContent = msg;
}

function log(msg: string) {
  const time = new Date().toLocaleTimeString();
  logEl.textContent = `[${time}] ${msg}\n` + logEl.textContent;
}

async function ensureStrudel() {
  if (strudelInitialized) return;
  setStatus('Loading samples...');
  log('Initializing @strudel/web and dirt-samples...');
  await initStrudel({
    prebake: () => samples('github:tidalcycles/dirt-samples'),
  });
  strudelInitialized = true;
  log('Strudel ready.');
}

async function playCode(code: string) {
  await ensureStrudel();
  await evaluate(code);
  setStatus('Playing');
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result);
      const base64 = result.split(',')[1];
      resolve(base64);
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

  const previousWorkingCode = codeEditor.value;
  let candidateCode = previousWorkingCode;
  let lastError: string | undefined;

  try {
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      setStatus(attempt === 0 ? 'Asking Gemini Helium...' : `Auto-fixing syntax (${attempt}/${MAX_RETRIES})...`);

      candidateCode = await generateStrudelUpdate({
        apiKey,
        currentCode: candidateCode,
        textInstruction: attempt === 0 ? params.textInstruction : undefined,
        audioBase64: attempt === 0 ? params.audioBase64 : undefined,
        audioMimeType: attempt === 0 ? params.audioMimeType : undefined,
        errorContext: attempt > 0 ? lastError : undefined,
      });

      try {
        await playCode(candidateCode);
        codeEditor.value = candidateCode;
        log(attempt === 0 ? 'Pattern updated and playing.' : `Fixed after ${attempt} retry.`);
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
  }
}

playBtn.addEventListener('click', async () => {
  try {
    await playCode(codeEditor.value);
    log('Playing current pattern.');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setStatus('Eval error');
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
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : 'audio/webm';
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
