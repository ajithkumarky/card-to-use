/**
 * Drives the site with Playwright and records the walkthrough (1280x720) while pacing each step to the length of its
 * narration sentence. Writes <outdir>/raw.webm and <outdir>/timeline.json ({ id, text, start, end } in seconds).
 *
 * Usage: node record.mjs <outdir> [baseUrl]      (needs `npm run build && npm run preview`, and tts.py run first)
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [out, base = 'http://localhost:4173'] = process.argv.slice(2);
const here = path.dirname(fileURLToPath(import.meta.url));
// DEMO_REGION=uk or in records that country's walkthrough from narration-<region>.json; the default is the US one.
const region = ['uk', 'in'].includes(process.env.DEMO_REGION ?? '') ? process.env.DEMO_REGION : 'us';
const narration = JSON.parse(fs.readFileSync(path.join(here, region === 'us' ? 'narration.json' : `narration-${region}.json`), 'utf8'));
const SCRIPTS = {
  uk: { first: 'Tesco', second: 'Pret', placeholder: /Like Tesco/, cards: ['Clubcard Credit Card', 'Barclaycard Rewards', 'Reward\\+ Credit Card'] },
  in: { first: 'Swiggy', second: 'Indian Oil', placeholder: /Like Swiggy/, cards: ['Swiggy Credit Card', 'ACE Credit Card', 'Amazon Pay Credit Card'] },
};
const S = SCRIPTS[region] ?? { first: 'Costco', second: 'Starbucks', placeholder: /Like Costco/, cards: ['Chase Freedom Unlimited', 'American Express Gold Card', 'Citi Custom Cash'] };
const dur = JSON.parse(fs.readFileSync(path.join(out, 'durations.json'), 'utf8'));
const GAP = 0.45;

const browser = await chromium.launch({ executablePath: process.env.E2E_CHROMIUM_PATH || undefined });
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: path.join(out, 'vid'), size: { width: 1280, height: 720 } },
});
// Never write real data from a recording.
await context.route('**/api/**', (r) => r.fulfill({ status: 204 }));
// A visible cursor with a click ripple, since headless video has no pointer.
await context.addInitScript(() => {
  addEventListener('DOMContentLoaded', () => {
    const c = document.createElement('div');
    c.style.cssText = 'position:fixed;left:0;top:0;width:22px;height:22px;margin:-4px 0 0 -4px;z-index:2147483647;pointer-events:none;transition:transform .02s;' +
      'background:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 24 24%27%3E%3Cpath d=%27M4 2l16 9-7 2-3 7z%27 fill=%27%23111%27 stroke=%27%23fff%27 stroke-width=%271.5%27 stroke-linejoin=%27round%27/%3E%3C/svg%3E") no-repeat';
    document.body.appendChild(c);
    addEventListener('mousemove', (e) => { c.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; }, true);
    addEventListener('mousedown', (e) => {
      const r = document.createElement('div');
      r.style.cssText = `position:fixed;left:${e.clientX - 18}px;top:${e.clientY - 18}px;width:36px;height:36px;border-radius:50%;border:3px solid #2563eb;z-index:2147483646;pointer-events:none;transition:all .45s ease-out;opacity:.9`;
      document.body.appendChild(r);
      requestAnimationFrame(() => { r.style.transform = 'scale(1.8)'; r.style.opacity = '0'; });
      setTimeout(() => r.remove(), 500);
    }, true);
  });
});

const page = await context.newPage();
const t0 = Date.now();
const now = () => (Date.now() - t0) / 1000;
const sleep = (s) => page.waitForTimeout(s * 1000);

let mx = 640, my = 360;
async function glide(x, y) {
  const steps = 22;
  for (let i = 1; i <= steps; i++) {
    const e = i / steps, k = e * e * (3 - 2 * e);
    await page.mouse.move(mx + (x - mx) * k, my + (y - my) * k);
    await page.waitForTimeout(14);
  }
  mx = x; my = y;
}
async function click(loc) {
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  await glide(b.x + b.width / 2, b.y + Math.min(b.height / 2, 24));
  await sleep(0.15);
  await page.mouse.click(mx, my);
}
async function type(loc, text, ms = 110) {
  await click(loc);
  await page.keyboard.press('Control+A');
  await loc.pressSequentially(text, { delay: ms });
}
async function scrollTo(y, s = 1.2) {
  await page.evaluate(([top, ms]) => {
    const from = scrollY, t = performance.now();
    return new Promise((res) => {
      const tick = (n) => {
        const p = Math.min(1, (n - t) / ms), k = p * p * (3 - 2 * p);
        scrollTo(0, from + (top - from) * k);
        p < 1 ? requestAnimationFrame(tick) : res();
      };
      requestAnimationFrame(tick);
    });
  }, [y, s * 1000]);
}

const timeline = [];
/** Speaks one sentence while `action` runs; the step ends after both are done. */
async function say(id, action = async () => {}) {
  const n = narration.find((s) => s.id === id);
  const start = now();
  const began = Date.now();
  await action();
  const rest = dur[id] + GAP - (Date.now() - began) / 1000;
  if (rest < 0) console.warn(`  ${id}: action ran ${(-rest).toFixed(1)}s past its narration`);
  else await sleep(rest);
  timeline.push({ id, text: n.text, start: +start.toFixed(2), end: +(start + dur[id]).toFixed(2) });
}

const search = page.getByPlaceholder(S.placeholder);
const nav = page.getByRole('navigation', { name: 'Pages' });
await page.goto(base + (region === 'us' ? '/' : `/?country=${region}`));
await page.waitForLoadState('networkidle');
await sleep(0.6);

await say('intro1', async () => { await glide(420, 330); });
await say('intro2', async () => { await glide(640, 410); });
await say('search1', async () => { await type(search, S.first); });
await say('search2', async () => { await sleep(0.8); await scrollTo(250, 1.6); });
await say('mode1', async () => {
  await scrollTo(0, 0.8);
  await click(page.getByRole('button', { name: 'Points', exact: true }).first());
  await sleep(1.4);
  await click(page.getByRole('button', { name: 'Cash', exact: true }).first());
});
await say('cards1', async () => {
  await click(nav.getByRole('link', { name: 'My cards' }));
  await sleep(0.8);
  for (const n of S.cards) {
    await click(page.getByRole('button', { name: new RegExp(n) }).first());
    await sleep(0.3);
  }
});
await say('cards2', async () => {
  await sleep(0.6);
  await click(page.locator('.picker-done .btn'));
  await sleep(1.0);
});
await say('wallet1', async () => {
  await click(nav.getByRole('link', { name: 'Home' }));
  await sleep(0.5);
  await type(search, S.first);
  await sleep(0.8);
  await scrollTo(220, 1.4);
});
await say('wallet2', async () => {
  await scrollTo(0, 0.7);
  await type(search, S.second);
  await sleep(0.8);
  await scrollTo(220, 1.2);
});
await say('stmt1', async () => {
  await click(nav.getByRole('link', { name: 'Statement' }));
  await sleep(1.5);
  await glide(500, 400);
});
await say('stmt2', async () => {
  await click(page.getByRole('button', { name: 'Try sample data' }).first());
  await sleep(1.8);
  await scrollTo(260, 1.6);
  await sleep(1.2);
  await scrollTo(560, 1.6);
});
await say('outro', async () => {
  await scrollTo(0, 0.8);
  await click(nav.getByRole('link', { name: 'Home' }));
});
await sleep(0.8);
const total = now();

const video = page.video();
await context.close();
fs.renameSync(await video.path(), path.join(out, 'raw.webm'));
await browser.close();
fs.writeFileSync(path.join(out, 'timeline.json'), JSON.stringify({ total, timeline }, null, 1));
console.log('recorded', total.toFixed(1), 's');
