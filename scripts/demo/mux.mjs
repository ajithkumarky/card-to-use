/**
 * Joins the recording with the narration clips (placed at their timeline offsets), writes captions and a poster.
 * Usage: node mux.mjs <workdir> <publicDir> [posterSeconds]
 * Output: <publicDir>/tapright-demo.mp4, tapright-demo.vtt, tapright-demo-poster.jpg
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const [work, pub, posterAt = '30'] = process.argv.slice(2);
// DEMO_REGION=uk or in writes tapright-demo-uk.* or tapright-demo-in.* beside the US files.
const name = ['uk', 'in'].includes(process.env.DEMO_REGION ?? '') ? `tapright-demo-${process.env.DEMO_REGION}` : 'tapright-demo';
const { total, timeline } = JSON.parse(fs.readFileSync(path.join(work, 'timeline.json'), 'utf8'));
fs.mkdirSync(pub, { recursive: true });

const inputs = ['-i', path.join(work, 'raw.webm')];
const filters = [];
timeline.forEach((t, i) => {
  inputs.push('-i', path.join(work, `${t.id}.wav`));
  filters.push(`[${i + 1}:a]adelay=${Math.round(t.start * 1000)}|${Math.round(t.start * 1000)},volume=1.0[a${i}]`);
});
filters.push(`${timeline.map((_, i) => `[a${i}]`).join('')}amix=inputs=${timeline.length}:normalize=0,loudnorm=I=-16:TP=-1.5,aresample=44100[a]`);
const mp4 = path.join(pub, `${name}.mp4`);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', filters.join(';'),
  '-map', '0:v', '-map', '[a]', '-t', String(total),
  '-r', '25', '-c:v', 'libx264', '-preset', 'slow', '-crf', '30', '-pix_fmt', 'yuv420p', '-profile:v', 'main',
  '-c:a', 'aac', '-b:a', '80k', '-ac', '1', '-movflags', '+faststart', mp4], { stdio: 'inherit' });

const ts = (s) => new Date(s * 1000).toISOString().slice(11, 23);
const vtt = 'WEBVTT\n\n' + timeline.map((t, i) => `${i + 1}\n${ts(t.start)} --> ${ts(t.end + 0.2)}\n${t.text}\n`).join('\n');
fs.writeFileSync(path.join(pub, `${name}.vtt`), vtt);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', posterAt, '-i', mp4, '-frames:v', '1', '-q:v', '4',
  path.join(pub, `${name}-poster.jpg`)], { stdio: 'inherit' });
for (const f of fs.readdirSync(pub)) console.log(f, (fs.statSync(path.join(pub, f)).size / 1024).toFixed(0) + ' KB');
