# Strudel Voice + Gemini Helium

A minimal local **Vite + TypeScript** app that lets you live-code house and techno patterns in [Strudel](https://strudel.cc/) using your voice (or text) powered by **Gemini Helium** (`gemini-helium`) from Google AI Studio.

No need to fork Strudel — it uses `@strudel/web` directly as an npm dependency.

## Quick Start

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Start the dev server**
   ```bash
   npm run dev
   ```

3. **Open in your browser** (e.g., `http://localhost:5173`).
   - Paste your **Google AI Studio API key** into the key input (saved only in your browser's `localStorage`).
   - Click **Play** to initialize Strudel's Web Audio engine and hear the starter house beat.
   - Click **Record** (hold or toggle), describe what you want to change (e.g., *"add a squelchy acid bassline in F minor and open the hi-hats"*), and click **Stop & Update**.
   - Alternatively, type a prompt and press **Update**.

## How It Works

- **Audio engine:** `@strudel/web` loads `github:tidalcycles/dirt-samples` and evaluates live pattern strings with `evaluate()`.
- **Voice → Code:** Browser `MediaRecorder` captures your mic clip and sends it inline alongside the current Strudel code to `gemini-helium` via the Google AI Studio REST API.
- **Self-healing retry loop:** If `evaluate()` throws a syntax or runtime error, the app automatically sends the error message back to `gemini-helium` (up to 2 retries) while keeping your previous working pattern safe in the editor.

## Notes

- `@strudel/web` is licensed under **AGPL-3.0-or-later**.
- On the Google AI Studio Free tier, prompts and audio sent to the API may be used to improve Google products.
