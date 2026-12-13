# Demo video

`public/demo/tapright-demo.mp4` (narrated, 1280x720), its captions `tapright-demo.vtt` and `tapright-demo-poster.jpg` are
generated from the live UI. The home page shows them lazily (`DemoVideo` in `src/ui/landing.tsx`): only the poster is
fetched until Play is pressed. Re-record whenever the flow changes noticeably:

```sh
pip install kokoro-onnx soundfile       # offline TTS; models from the kokoro-onnx "model-files-v1.0" release
python3 scripts/demo/tts.py kokoro-v1.0.onnx voices-v1.0.bin /tmp/demo      # edit narration.json to change the words
npm run build && npx vite preview --port 4173 &
node scripts/demo/record.mjs /tmp/demo http://localhost:4173                # Playwright drives the site, paced to the audio
node scripts/demo/mux.mjs /tmp/demo public/demo 20.5                        # mp4 + vtt + poster (poster frame at 20.5 s)
```

`record.mjs` needs Playwright's video recorder (ffmpeg with VP9) and writes no real data: `/api/*` calls are stubbed.

UK version: set `DEMO_REGION=uk` on all three steps. It reads `narration-uk.json`, voices it in British English (`bf_emma`),
records the UK flow (Tesco, Pret, UK cards) from `?country=uk`, and writes `tapright-demo-uk.*` beside the US files.

India version: `DEMO_REGION=in` does the same from `narration-in.json` (Swiggy, Indian Oil, India cards, `?country=in`) and writes
`tapright-demo-in.*`. Kokoro has no Indian-English voice, so it uses the British `bf_emma`. Run `record.mjs` with a Playwright
whose browsers are installed (the repo's pinned version may differ from the one on the machine).
