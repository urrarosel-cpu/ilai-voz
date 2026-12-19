// Imprime en JSON las frases fijas de index.html (catálogo, respuestas, tarjeta, ayuda).
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const a = html.indexOf('const SEED='), b = html.indexOf('\n', html.indexOf('const HELP='));
const { SEED, QUICK, CARD, HELP } = new Function(html.slice(a, b) + '\nreturn {SEED,QUICK,CARD,HELP};')();
console.log(JSON.stringify([...new Set([...Object.values(SEED).flat(), ...QUICK, CARD, HELP])]));
