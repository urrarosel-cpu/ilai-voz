// Graba las frases fijas de ILAI Voz con la voz Catalina (Azure, es-CL-CatalinaNeural).
// Uso: AZURE_REGION=eastus AZURE_SPEECH_KEY=... node tools/grabar-audios.mjs
// (Si la clave la pone un proxy, AZURE_SPEECH_KEY puede ser un valor de relleno.)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const region = process.env.AZURE_REGION || 'eastus';
const key = process.env.AZURE_SPEECH_KEY || 'relleno';
const voice = process.env.VOICE || 'es-CL-CatalinaNeural';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const a = html.indexOf('const SEED='), b = html.indexOf('\n', html.indexOf('const HELP='));
const { SEED, QUICK, CARD, HELP } = new Function(html.slice(a, b) + '\nreturn {SEED,QUICK,CARD,HELP};')();
const texts = [...new Set([...Object.values(SEED).flat(), ...QUICK, CARD, HELP])];

const dir = new URL('../audio/', import.meta.url);
if (!existsSync(dir)) mkdirSync(dir);
const esc = s => s.replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
const index = {};
for (const t of texts) {
  const name = createHash('sha1').update(voice + '|' + t).digest('hex').slice(0, 12) + '.mp3';
  const file = new URL(name, dir);
  if (!existsSync(file)) {
    const ssml = `<speak version="1.0" xml:lang="es-CL"><voice name="${voice}"><prosody rate="-8%">${esc(t)}</prosody></voice></speak>`;
    const r = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: { 'Ocp-Apim-Subscription-Key': key, 'Content-Type': 'application/ssml+xml', 'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3', 'User-Agent': 'ilai-voz' },
      body: ssml
    });
    if (!r.ok) { console.error('Error', r.status, await r.text(), 'en:', t); process.exit(1); }
    writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    console.log('ok', t);
  }
  index[t] = 'audio/' + name;
}
writeFileSync(new URL('index.json', dir), JSON.stringify(index, null, 1));
console.log(texts.length, 'frases listas');
