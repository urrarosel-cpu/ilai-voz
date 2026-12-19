"""Graba las frases fijas de ILAI Voz con la voz Sharvard (Piper, es_ES-sharvard-medium, hablante mujer).
Uso: python3 tools/grabar-audios-piper.py RUTA/es_ES-sharvard-medium.onnx
Necesita: pip install piper-tts, ffmpeg y node."""
import hashlib, json, subprocess, sys, tempfile
from pathlib import Path

model = sys.argv[1]
root = Path(__file__).resolve().parent.parent
audio = root / 'audio'
audio.mkdir(exist_ok=True)
texts = json.loads(subprocess.check_output(['node', str(root / 'tools' / 'frases.mjs')]))
index = {}
with tempfile.TemporaryDirectory() as tmp:
    for t in texts:
        name = hashlib.sha1(('sharvard-f|' + t).encode()).hexdigest()[:12] + '.mp3'
        out = audio / name
        if not out.exists():
            wav = Path(tmp) / 'f.wav'
            subprocess.run([sys.executable, '-m', 'piper', '-m', model, '-s', '1', '--length-scale', '1.05', '-f', str(wav)],
                           input=t.encode(), check=True, capture_output=True)
            subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(wav), '-af', 'apad=pad_dur=0.15', '-b:a', '64k', str(out)], check=True)
            print('ok', t)
        index[t] = 'audio/' + name
(audio / 'index.json').write_text(json.dumps(index, ensure_ascii=False, indent=1))
print(len(texts), 'frases listas')
