"""Synthesises each narration sentence with Kokoro (offline TTS) and writes audio/<id>.wav plus durations.json.

Usage: python3 tts.py <kokoro-v1.0.onnx> <voices-v1.0.bin> <outdir>
Models: https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0 (pip install kokoro-onnx soundfile)
"""
import json, sys, os
import soundfile as sf
from kokoro_onnx import Kokoro

model, voices, out = sys.argv[1:4]
os.makedirs(out, exist_ok=True)
k = Kokoro(model, voices)
here = os.path.dirname(os.path.abspath(__file__))
durations = {}
region = os.environ.get('DEMO_REGION')
british = region in ('uk', 'in')  # no Indian-English voice in Kokoro; British English is the closest
for s in json.load(open(os.path.join(here, f'narration-{region}.json' if british else 'narration.json'))):
    samples, sr = k.create(s['text'], voice='bf_emma' if british else 'af_heart', speed=0.97, lang='en-gb' if british else 'en-us')
    sf.write(os.path.join(out, s['id'] + '.wav'), samples, sr)
    durations[s['id']] = round(len(samples) / sr, 3)
json.dump(durations, open(os.path.join(out, 'durations.json'), 'w'), indent=1)
print(durations, sum(durations.values()))
