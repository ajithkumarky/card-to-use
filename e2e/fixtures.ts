import { test as base, expect } from '@playwright/test';

export interface Captured {
  /** Bodies POSTed to /api/feedback (the request never leaves the browser; it is answered by a mock). */
  feedback: unknown[];
  /** Number of POSTs to /api/event that the page tried to send (also never sent). */
  events: number;
}

/**
 * Every test gets a page where the two write endpoints are intercepted, so a run against production can't
 * add feedback messages or skew the anonymous usage counts. A Do-Not-Track signal would also stop the counts, but
 * blocking the endpoint makes that independent of how the page decides.
 */
export const test = base.extend<{ captured: Captured }>({
  captured: async ({ context }, use) => {
    const captured: Captured = { feedback: [], events: 0 };
    await context.route('**/api/event', async (route) => {
      captured.events++;
      await route.fulfill({ status: 204 });
    });
    await context.route('**/api/feedback', async (route) => {
      captured.feedback.push(route.request().postDataJSON());
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });
    await use(captured);
  },
  page: async ({ page, captured }, use) => {
    void captured; // makes sure the routes are installed before any navigation
    await use(page);
  },
});

export { expect };
