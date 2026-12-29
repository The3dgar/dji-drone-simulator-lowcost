// Graba las frases del juego con Google Cloud Text-to-Speech, una sola vez.
// Los archivos quedan en src/voz y el juego los usa sin conectarse a internet.
// Uso: guarda GOOGLE_TTS_KEY=tu_clave en .env (no se sube al repositorio) y ejecuta «npm run voces».
import { mkdir, writeFile } from 'node:fs/promises';
import { PHRASES, clipName } from '../src/game/phrases.ts';

const key = process.env.GOOGLE_TTS_KEY;
const name = process.env.GOOGLE_TTS_VOICE ?? 'es-US-Chirp3-HD-Achernar';
if (!key) {
  console.error('Falta la clave: escribe GOOGLE_TTS_KEY=tu_clave en un archivo .env');
  process.exit(1);
}

const folder = new URL('../src/voz/', import.meta.url);
await mkdir(folder, { recursive: true });
const phrases = [...new Set(Object.values(PHRASES).flat())];
for (const text of phrases) {
  const response = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode: name.split('-').slice(0, 2).join('-'), name },
      audioConfig: { audioEncoding: 'MP3' },
    }),
  });
  if (!response.ok) {
    console.error(`Google respondió ${response.status}: ${await response.text()}`);
    process.exit(1);
  }
  const { audioContent } = await response.json();
  await writeFile(new URL(`${clipName(text)}.mp3`, folder), Buffer.from(audioContent, 'base64'));
  console.log(`Lista: ${text}`);
}
console.log(`${phrases.length} frases guardadas en src/voz, con la voz ${name}.`);
