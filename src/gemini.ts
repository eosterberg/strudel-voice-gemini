import { STRUDEL_SYSTEM_PROMPT } from './prompt';

export type ThinkingLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface UpdateRequest {
  apiKey: string;
  model: string;
  thinkingLevel: ThinkingLevel;
  currentCode: string;
  textInstruction?: string;
  audioBase64?: string;
  audioMimeType?: string;
  errorContext?: string;
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:js|javascript|strudel)?\s*([\s\S]*?)```$/i);
  return match ? match[1].trim() : trimmed;
}

export async function generateStrudelUpdate(req: UpdateRequest): Promise<string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${req.model}:generateContent`;
  const parts: Array<Record<string, unknown>> = [];

  if (req.errorContext) {
    parts.push({
      text: `The previous Strudel code failed to evaluate.\n\nCode:\n${req.currentCode}\n\nError:\n${req.errorContext}\n\nFix the code and return ONLY valid Strudel code.`,
    });
  } else {
    parts.push({
      text: `Current Strudel code:\n${req.currentCode}`,
    });

    if (req.audioBase64 && req.audioMimeType) {
      parts.push({
        inline_data: {
          mime_type: req.audioMimeType,
          data: req.audioBase64,
        },
      });
      parts.push({
        text: 'Listen to the audio instruction above and update the Strudel code accordingly. Return ONLY valid Strudel code.',
      });
    } else if (req.textInstruction) {
      parts.push({
        text: `Instruction: ${req.textInstruction}\n\nUpdate the Strudel code accordingly. Return ONLY valid Strudel code.`,
      });
    }
  }

  const generationConfig: Record<string, unknown> = {
    temperature: 0.4,
  };

  if (req.model === 'gemini-helium' || req.model === 'gemini-4-hydrogen') {
    generationConfig.thinkingConfig = { thinkingLevel: req.thinkingLevel };
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': req.apiKey,
    },
    body: JSON.stringify({
      system_instruction: {
        parts: [{ text: STRUDEL_SYSTEM_PROMPT }],
      },
      contents: [{ role: 'user', parts }],
      generationConfig,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const candidateText: string | undefined =
    data?.candidates?.[0]?.content?.parts
      ?.filter((p: { text?: string; thought?: boolean }) => p.text && !p.thought)
      .map((p: { text: string }) => p.text)
      .join('\n');

  if (!candidateText) {
    throw new Error('Gemini returned no code text.');
  }

  return stripCodeFences(candidateText);
}
