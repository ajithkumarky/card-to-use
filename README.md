# TapRight

**Use the right card, every time.**

Upload a credit card transaction export, tick the cards you hold, and see which card to use for each spending category, with estimated yearly rewards.

**Nothing leaves the browser, and your purchases are never stored.** Files are read in the page, and there are no cookies. The only server code is a small Worker that publishes this quarter's rotating 5% categories, keeps anonymous visit and feature counts, and receives the feedback form (see **Usage stats and feedback** below); it never receives your transactions, merchants or cards. Once you pick cards, the app remembers your cards, cards you added, rotating categories, merchant fixes and the point-value setting in this browser's `localStorage` (`src/ui/memory.ts`), so a return visit skips the how-it-works page. Transactions, file contents and card-number labels are never saved. **Forget me** under the file box clears everything. Fonts are self-hosted, and the Content-Security-Policy in `public/_headers` blocks requests to any other site.

> Not financial advice. Rates, caps, fees, APRs and point values are approximate and can change; check the issuer's terms.

## How it works

- **Look up a store** (the home page, `#home`, `src/ui/quick.tsx`): type where you're about to pay, or pick a kind of purchase, and see which of your saved cards earns most there. It uses brand bonuses, category rates and the rotating categories you've set. No file is needed, so it works at the checkout on a phone.

- `src/core/parse.ts` finds the header row, guesses the date, description, amount (or debit/credit), category and card columns, and drops payments.
- `src/core/categories.ts` sorts merchants into categories: brand names first (Hampton Inn is a Hilton hotel), then merchant-name rules (Costco is a warehouse club, Uber Eats is dining), then the bank's own category. Merchant fixes made in the app override all of them.
- `src/core/recommend.ts` ranks your cards per category (and per brand within a category) by cents earned per dollar, fills yearly caps before moving to the next card, and compares the result against the cards you actually used (if the file has a card column) or your single best card.
- `src/data/cards.json` is the card catalog: rates, caps, fees, APR ranges, rewards program and point values (best realistic value and cash-out value), with `asOf` (month) and `lastChecked` (day) dates. `lastChecked` is the date the app and every guide page show as "Rates checked".

Supported files: CSV/TSV exports (tested with Chase, Amex, Citi, Capital One and Discover layouts) and `.xlsx`. Several files can be added at once or one after another (for example a card and a bank account); each gets its own column questions, and a purchase that appears in more than one file (same day, amount and merchant) is counted once. Months covered span all files.

## Develop

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # core logic tests with bank-export fixtures
npm run build      # type-check and build to dist/
```

## Deploy to Cloudflare

The app is static files plus the small rotating-categories script (`wrangler.jsonc`). The first `npm run deploy` creates the `ROTATING` KV namespace automatically.

**Option A: Git integration (recommended).** In the Cloudflare dashboard go to Workers & Pages → Create → Import a repository, pick this repo, and set:
- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`

Every push to `main` deploys, and pull requests get preview URLs.

**Option B: from your machine.** `npx wrangler login`, then `npm run deploy`.

## End-to-end tests against the live site

`e2e/` holds a [Playwright](https://playwright.dev) suite that drives a *deployed* copy of the site in a real browser (desktop Chrome, plus a phone-sized run of one test). It covers Home and the store lookup, the "Show rewards as" toggle, My cards, uploading a `.csv` and `.xlsx` statement, the Guides menu and SEO pages, the feedback form, the security headers and CSP, and that `/api/stats` refuses unauthenticated requests.

```sh
npm run e2e:install                                  # once: downloads Chromium
npm run e2e                                          # tests https://cards.kidiyoor.com
E2E_BASE_URL=http://localhost:8787 npm run e2e       # any other deployment, e.g. a local `wrangler dev`
npx playwright test --ui                             # step through tests interactively
```

The tests never write real data: the page's `/api/event` usage counts are blocked and `/api/feedback` is answered by a mock (`e2e/fixtures.ts`), and statements are read in the browser from the sample files in `e2e/fixtures/`. Nothing is sent to production except ordinary GET requests. The `E2E (live site)` GitHub Action (`.github/workflows/e2e.yml`) runs the suite daily and on demand; Cloudflare deploys from Git, so run it by hand after a deploy.

## Search engines (SEO)

The site is set up to be found in search: a title and description, Open Graph and Twitter preview tags with `public/og-image.png`, a canonical URL, `WebApplication` structured data (JSON-LD), and plain copy inside `#root` in `index.html` that crawlers and link previews read before React replaces it. `public/robots.txt` allows everything except `/api/`, and points to the generated `sitemap.xml`. The Worker also sends `X-Robots-Tag: noindex` on every `/api/*` response, so `/api/stats` stays out of results.

Search engines can't index the site while Cloudflare Access (below) is in front of all of it: crawlers only see the sign-in page. Make the app public and protect only `/api/stats` with Access (Application domain `cards.kidiyoor.com`, path `api/stats`) before submitting it to Google Search Console. Usage stats are anonymous and count every visitor, signed in or not.

**Landing pages for search** (`src/seo/pages.ts`). Each build also writes plain HTML pages, with no scripts, ranking the catalog's cards for what people search for:

- `/best/<category>` (groceries, gas, dining, ...) and `/best/<store>` (Costco, Amazon, Uber, ...; the list is `MERCHANT_PAGES`), using the same ranking as "Look up a store", at best point value, with merchant network rules (Costco only takes Visa). Choice cards count as if the category is picked; rotating 5% cards are left out because the pages are only rebuilt on deploy.
- `/cards/<id>` for every card, and hubs at `/best/` and `/cards/`.
- `/rotating-categories`, which the Worker renders on each request from the crawled feed, so it changes the day an issuer announces.
- `sitemap.xml`, listing all of the above.

They're written by the `seo-pages` plugin in `vite.config.ts` after `vite build`, and styled by `public/seo/pages.css`. Redeploy after changing `src/data/cards.json` so they pick up new rates.

If you change the canonical domain, update `SITE` in `src/seo/pages.ts`, `index.html` and `public/robots.txt`.

## Privacy policy and terms of use

`public/legal/privacy.html` and `public/legal/terms.html` are plain static pages, served at `/legal/privacy` and `/legal/terms` and linked from the app's footer. The privacy policy describes exactly what `worker/usage.ts`, `src/ui/usage.ts` and `src/ui/memory.ts` do, so update it whenever those change what is recorded or stored, and bump its effective date. They aren't reviewed by a lawyer.

While Cloudflare Access is on, these pages should open without signing in. Add `legal` as a second path on the Bypass application described under **Sign-in pages** below (or a separate Bypass application with path `legal`).

## Limit access to family and friends with Cloudflare Access

No code changes are needed; Access puts a sign-in page in front of the app.

1. In the dashboard, open **Zero Trust** (first time: pick a team name and the Free plan, which covers up to 50 users).
2. **Access → Applications → Add an application → Self-hosted.**
3. Application domain: `cards.kidiyoor.com` (the custom domain in `wrangler.jsonc`). Also turn off the `workers.dev` address and preview URLs under the Worker's Settings → Domains & Routes so the app is only reachable through Access.
4. Add a policy: Action **Allow**, Include **Emails** → list the people you want to invite (or **Emails ending in** for a whole domain).
5. Login methods: **One-time PIN** works with any email address. Add **Google** under Settings → Authentication if you prefer.
6. Turn off preview URLs for the Worker, or protect them with the same policy, so the app isn't reachable around Access.

### Make the sign-in look like the app

Cloudflare's own sign-in page can't take custom HTML on the Zero Trust Free plan (HTML templates need Pay-as-you-go), but it can take a name, logo, colors and header and footer text. The app ships the pieces for that under `public/signin/`, all served as static files:

- `/signin/`: a welcome page in the app's style with a **Sign in** button. Share this link with people you invite, so the first thing they see is the app, not Cloudflare.
- `/signin/no-access`: shown instead of Cloudflare's "That account does not have access" message, with a button that signs out so the person can try another email.
- `/signin/logo.png`: the logo for Cloudflare's sign-in page.

These pages must load without signing in, so they need a Bypass rule. In the Zero Trust dashboard:

1. **Access controls → Applications → Add an application → Self-hosted.** Name it "TapRight sign-in pages", domain `cards.kidiyoor.com`, path `signin`. Add a policy with Action **Bypass**, Include **Everyone**. A more specific path wins, so only `/signin/...` is public.
2. **Reusable components → Custom pages → Access login page → Manage.** Organization name `TapRight`, logo URL `https://cards.kidiyoor.com/signin/logo.png`, background color `#f4f1ea`, header `Sign in with the email you were invited with`, footer `Your transactions never leave your browser`. Save.
3. Open the main TapRight application (it may still be named "Card to Use" if you set it up before the rename) → **Additional settings → Custom block pages → Redirect URL** and enter `https://cards.kidiyoor.com/signin/no-access`.
4. Optional: if everyone you invite has a Google account, add **Google** as a login method, select only Google on the main application and turn on **Apply instant authentication**. People then go straight from `/signin/` to Google's account picker and never see Cloudflare's page.

## Usage stats and feedback

The owner sees anonymous counts and the feedback messages at **`/api/stats`** (`worker/usage.ts`, `src/ui/usage.ts`, `src/ui/feedback.tsx`). Keep Cloudflare Access on that path (Application domain `cards.kidiyoor.com`, path `api/stats`; `/api/stats/` with a trailing slash is served the same way, and the Worker answers 404 unless Access signed the owner in); the Worker also checks the Access email against `STATS_OWNER` and answers 404 to anyone else.

**Verifying the Access login token (required).** The Worker no longer trusts the `Cf-Access-Authenticated-User-Email` header on its own: it verifies the signed `Cf-Access-Jwt-Assertion` token, so a request with made-up headers is refused even if the Access application on `api/stats` is ever removed or mis-pathed. It needs two secrets, and until both are set `/api/stats` answers 404 for everyone:

1. **Team domain:** Zero Trust dashboard → Settings → Custom pages → *Team domain*, like `myteam.cloudflareaccess.com`. Run `npx wrangler secret put ACCESS_TEAM_DOMAIN` and paste it.
2. **AUD tag:** Zero Trust → Access controls → Applications → open the TapRight application (the one covering `api/stats`) → Edit → Overview → *Application Audience (AUD) Tag*. Run `npx wrangler secret put ACCESS_AUD` and paste it. (If you have separate applications for the site and for `api/stats`, use the one that covers `api/stats`.)

Secrets stay set across deploys. Set them before the deploy that contains this change, or the stats page is unavailable until you do.

**Counts**

- **Recorded:** for each UTC day, how many times each event from a fixed list happened: a visit (the first page load of the visitor's local day in a browser, marked new or returning), a page opened (which one), a spending-analysis tab viewed (which one), a file uploaded, sample data loaded, a store lookup run, cards saved, Forget me used, or feedback sent.
- **Never recorded:** emails, IP addresses, cookies or device IDs, merchants, amounts, transactions, file names or contents, which cards anyone holds or picked, or what was typed into a lookup. The Worker rejects any event or detail not on the list.
- To tell a new visit from a returning one without an ID, the browser keeps only the local date it was last counted (`localStorage` key `card-to-use:counted`, never sent). Forget me deletes it. A person on two devices counts as two visitors.
- Browsers with Do Not Track (`1`, or `yes` in old IE and Edge) or Global Privacy Control on send no counts and store no visit date, and events queued before the signal was turned on are dropped. The Worker also drops any batch that arrives with a `DNT: 1` or `Sec-GPC: 1` header. Feedback someone chooses to send still goes through.
- Counts go to Workers Analytics Engine (dataset `card_to_use_usage`, binding `USAGE`). It's free up to 100,000 writes a day and never loses counts to two visitors writing at once. Cloudflare keeps the data about three months. `/api/stats` reads it with the Analytics SQL binding (`ANALYTICS_SQL`), so no API token is needed.
- The page batches events and sends them at most every 5 minutes and when it's hidden. Posts from other sites, obvious bots, and more than 20 batches a minute from one IP (the `EVENT_LIMIT` rate limit, held in memory for that minute and never stored) are dropped.

**Feedback**

- The footer has a **Send feedback** form: a topic, a message (up to 1,000 characters) and an optional email for a reply. It also sends which page it was sent from.
- Messages are stored in the `ROTATING` KV namespace under `feedback:` and expire after 365 days. Delete one sooner in the dashboard (Storage & Databases → KV → the namespace) or with `npx wrangler kv key delete --binding ROTATING "<key>" --remote`.
- Spam limits: a hidden field bots fill in, a minimum time between opening the form and sending it, at most two links, same-site posts only, 3 messages a minute per IP (`FEEDBACK_LIMIT`, not stored), and at most 50 messages a day across everyone.

**Setup (once):** `npx wrangler secret put STATS_OWNER` and enter your email (comma-separate several). Until it's set, `/api/stats` answers 404 for everyone, and it always does for anyone not on the list. The Analytics Engine dataset is created by the first visit after deploying, so the counts table says it can't read the dataset until then.

Before stats became anonymous they were stored per person in KV (`usage:<day>:<email>`). The daily cron now deletes those keys, 400 a day.

## TapRight Labs (opt-in preview)

A switch for new tools, off for everyone until they turn it on at `#labs` (the **TapRight Labs** link in the footer). While it is off the site is unchanged. Turning it on adds a **Labs** link to the menu and a **Keep or cancel** tab to the statement results. The switch, and the credits a person ticks, are saved in this browser only under `card-to-use:labs` (`src/ui/labsState.ts`); **Forget me** clears them. Labs pages and tabs aren't counted in usage stats. Everything runs in the browser.

- **Cheat sheet** (`buildCheatSheet` in `src/core/labs.ts`): the card to use for each category, and for the biggest merchants once a statement is loaded, using the same ranking as the store lookup. Saves as a phone-wallpaper PNG (drawn on a canvas) or prints.
- **Reminders** (`reminderEvents`, `buildIcs`): a downloadable `.ics` file. Rotating cards get a first-of-quarter activation nudge plus the issuer's published deadline when the feed has one. Pick-your-category cards that don't choose for you (U.S. Bank Cash+, Citi Strata, BofA Customized Cash, Bilt Obsidian; `src/data/periodic.json`) get a quarterly, monthly or yearly re-pick reminder.
- **Keep, downgrade or cancel** (`verdicts`): rewards a card adds over the rest of the wallet, plus the credits the statement shows being used (`src/data/credits.json`; hotel and portal credits count only when ticked), minus the annual fee. Anywhere it suggests a downgrade or cancel it warns that closing a card can lower a credit score (utilization and account age) and points to a product change to a no-fee card. Credit amounts are checked with the monthly card check (`docs/card-check.md`).
- **Privacy check** (`src/ui/netlog.ts`): a live log of what the page sends since Labs was turned on, a count of requests that carried text from the loaded statement (should always be zero), the files loaded from other sites, the site's own Content-Security-Policy, and steps to verify in the browser's network tab. `tests/privacy.test.ts` still guards that the app uses only `fetch` to three same-site endpoints.

## Countries (US, India, UK)

A **Country** menu in the top bar switches the whole app between countries. One country is active per page load (`src/core/region.ts`): it picks the card catalog (`src/data/cards.json` for the US, `src/data/in/cards.json`, `src/data/uk/cards.json`), the merchant directory (`src/core/merchants.ts`, `src/core/regions/*-merchants.ts`), the brand and category rules (`src/core/regions/*.ts`), the currency and number format (`₹1,23,456`), the label of fuel (`Gas`, `Fuel`, `Petrol`) and the date order of statements (day-first in India and the UK). Choosing a country saves it in `localStorage` (`card-to-use:region`) and reloads; `?country=in` in an address opens that country. A country shows as "coming soon" until its `ready` flag in `REGIONS` is set.

- Each country keeps its own saved cards, point values, labs and to-dos: the US keeps the original keys and the others add a suffix (`card-to-use:v1:in`), via `regionKey`.
- **Rate unit.** In the US and UK a card's `rate` is points per $1 (£1) and a program's `bestCents`/`cashCents` is in cents (pence) per point. In India cards publish "5 points per ₹150", so a rate is stored **per ₹100** (3.33) and a program's point value is in **rupees per point** (0.5). In both cases `rate × value` is the percentage back, so the ranking code is the same (`Region.rateUnit`, `Region.valueDivisor`).
- US-only features are switched off elsewhere: the rotating 5% feed and the static `/best/` and `/cards/` guide pages (`Region.guides`).
- Tests choose a country by setting `globalThis.__TAPRIGHT_REGION__` before importing a module (`tests/region.test.ts`).

### India (draft data)

`src/data/in/cards.json` holds about 15 popular Indian cards (HDFC, SBI Card, ICICI, Axis, HSBC, Amex India) with `"draft": true`: the figures were written from general knowledge and have **not** been compared with the banks' pages, so every screen says "Draft rates, not yet checked against the issuers" until someone verifies each card against its `issuerUrl` (and the bank's MITC document) and removes the flag. Cards publish earn rates as "N points per ₹150", stored per ₹100 (4 per ₹150 is 2.67). Exclusions (fuel, rent, wallet loads) are rate `0` or noted. Merchants, brands and statement wording are in `src/core/regions/in*.ts`.

### United Kingdom (draft data)

`src/data/uk/cards.json` has six UK cards (Barclaycard Rewards, Tesco Clubcard, Amex Cashback Everyday, Amex Gold and Platinum, Virgin Reward+), also `"draft": true` and unverified, with about 300 UK merchants (`src/core/regions/uk*.ts`), pounds and `dd/mm/yyyy` statements, and "Money in / Money out" bank-export headers. The catalog is deliberately small: add the cards people actually hold next.

## Updating card data

Edit `src/data/cards.json` and set `lastChecked` (and `asOf`, its month) when you review rates. Each card's `issuerUrl` is the issuer's own page for it. A scheduled task checks every card against that page on the 1st of each month and opens a PR with any changes for review; it never merges. The steps and rules are in `docs/card-check.md`. Rates are per dollar (points) or percent (cash back); `cap` is a yearly dollar limit for that rate. Rotating 5% cards (Freedom Flex, Discover it) get this quarter's categories from the crawler below; the person can still change the ticks, which are saved per quarter.

## Rotating 5% categories crawler

`worker/index.ts` runs on a daily cron (13:00 UTC) on the Workers free plan:

- **Discover it:** reads the JSON that Discover's own 5% calendar page loads (`card.discover.com/.../offer-categories`).
- **Freedom Flex:** reads Chase's quarterly press release (`media.chase.com/news/chase-freedom-YYYY-qN-categories`) for this quarter and the next.

`src/core/rotating.ts` turns the issuer's wording into the app's categories ("Restaurants" → Dining). Parts that aren't one of the app's categories (Home Improvement Stores, charity donations) are shown but not counted. Every offer is checked (the quarter's dates, a sensible title, 1–8 categories) before it's stored, and a failed or odd scrape keeps the previous data. The result goes to KV under `feed` and the app reads it from `/api/rotating`; if that fails, the copy in `src/data/rotating.json` is used. The `status` field in `/api/rotating` says whether each source worked on the last run. If the feed has nothing for the current quarter (the crawl has failed since the quarter changed), the app marks that card's categories as possibly out of date on My cards, the plan and What do I use?, links to the issuer's page, and counts no 5% until the person ticks this quarter's categories.

Cost: cron triggers, KV (one read per page load, one write a day) and the `/api/*` requests fit the free plan; static files never run the script. To run the crawl locally: `npx wrangler dev --test-scheduled`, then open `http://localhost:8787/cdn-cgi/handler/scheduled` and `http://localhost:8787/api/rotating`. Both fetches identify themselves plainly as `TapRight-rate-check` (no browser user agent, no borrowed referrer), and a page that refuses them is simply skipped: the previous data stays, the app shows its "may be out of date" notice, and the categories can be updated by hand in `src/data/rotating.json`. Refresh the bundled copy from time to time by pasting `/api/rotating` output into `src/data/rotating.json` (drop the `status` field).

The catalog covers about 100 personal and popular business cards from Chase, American Express, Citi, Capital One, U.S. Bank, Wells Fargo, Bank of America, Discover, Barclays and Bilt, plus airline, hotel and retail co-brands. Rates and fees are checked against each card's own issuer page (`issuerUrl`) every month (`docs/card-check.md`). Where an issuer page renders only with JavaScript (mainly American Express), the card keeps its last values and is listed as unverified in that month's PR. APRs are shown as approximate ranges. Check the issuer's current terms before relying on them.

Brand bonuses (3x on Delta, 12x at Hilton, 5% at Whole Foods) live in a card's `brands` field. `BRANDS` in `src/core/categories.ts` lists the merchant names for each brand; those purchases get their own row in the plan (for example "Flights: Delta"), and a card earns the better of its brand rate and its category rate there.

What the catalog leaves out on purpose:
- Bonuses earned only through an issuer's travel portal (Chase Travel, Amex Travel, Capital One Travel, Citi Travel and so on).
- Credits, free nights, lounge access, status and welcome offers.
- Combined caps shared by several categories are applied to each category separately, and each card's note says so.

Point values (`programs`) come in two numbers. `bestCents` is TapRight's own estimate of a realistic best value, an assumption for comparing cards (Wells Fargo at 1.5¢ is the roughest). Change it here when you decide a program is worth more or less. `cashCents` is the cash-out or statement-credit value, or, for airline and hotel programs that can't be cashed out, a typical low-effort redemption such as Delta's Pay with Miles at 1¢.

## Nearby stores ("Where am I?")

Home has a **Where am I?** button (US, UK and India). When tapped, the browser reads its position once (nothing runs in the background) and finds the closest places: the chains the merchant directory knows, plus regional chains and local shops, which the person taps to run the lookup. A chain runs the normal store lookup; a local shop is treated as the category it is (dining, groceries, gas, drugstore, hotels, entertainment, transit, or other shopping). It is built so that nothing about where someone is ever leaves the device:

- **The person picks an area once** (a US state, or the whole UK or India) the first time they tap the button, and the app downloads that area's whole store pack, one static gzipped file, `public/stores/packs/us-ca.json.gz`, `uk.json.gz`, `in.json.gz` (listed in `index.json` with sizes, shown on the Download button; from about 0.1 MB for Wyoming to about 7 MB for the UK, India and California are the largest). It is kept in the browser's cache storage, so every later "Where am I?" needs no network at all. **Change area** and **Remove downloaded data** sit under the button. The host learns only which area was chosen, never a position. Matching runs in the browser (`src/core/stores.ts`, `src/ui/nearby.tsx`, downloads in `src/ui/storePacks.ts`). The position is never sent, stored or counted, no analytics event records the matched store, and no third-party places service is used. `tests/privacy.test.ts` and `tests/stores.test.ts` guard this. A downloaded pack is not refreshed until the person changes area (or removes it) and downloads again.
- **Where the data comes from.** [Overture Maps](https://overturemaps.org) places (CDLA-Permissive-2.0), released monthly: about 60 million businesses, each with a name, location, category, brand and a confidence score. `.github/workflows/stores.yml` runs monthly (or by hand: Actions → Refresh store packs, optionally with a release) and opens a PR. Locally: `python3 scripts/overture/extract.py --out raw` (needs `pip install pyarrow`; reads Overture's public bucket, about half an hour for the US, UK and India), then `npx vite-node scripts/build-packs.ts -- --country us --raw raw --out public/stores/packs` (and `uk`, `in`).
- **What goes in a pack** (`scripts/overture/packs.ts`). Places below a confidence floor (0.7 US and UK, 0.55 India; 0.5 for a known chain) and closed places are dropped, as are things nobody pays at (schools, parks, malls, offices). Overture categories are mapped to the app's in `scripts/overture/categories.json`. A place whose brand matches the merchant directory (`findMerchant`, the same patterns a typed name goes through), or whose name is exactly a merchant's name or one of its spellings in `scripts/store-brands.mjs`, is stored under the merchant's name with no category; every other place keeps its own name and a category. Coordinates are rounded to about 10 m and entries within 10 m with the same name are merged. The file is gzipped columnar JSON sorted by latitude, unpacked in the browser (`DecompressionStream`), and the phone only scans the slice near the position. If an area would be over 8 MB gzipped or 28 MB unpacked (Cloudflare's per-file limit is 25 MiB), the confidence floor rises in steps until it fits; that is why the UK and India use a higher floor than the US.
- **It fails loudly rather than ship a thin pack.** The build writes what it can, then exits non-zero (the workflow still opens the PR, and its body and the run summary say what is wrong) when an area has no raw data, has too few places, shrank by over 30% against last month, cannot fit under the size limits, or when a chain has no places anywhere (every chain in `scripts/store-brands.mjs` for the US, `scripts/overture/expected.json` for the UK and India). A chain that is in the directory but spelled differently by Overture needs a spelling added to `store-brands.mjs`. Opening the PR needs *Settings → Actions → General → Allow GitHub Actions to create and approve pull requests* turned on; if it is off, the packs are in the run's `store-packs` artifact.
- Overture's coverage of small shops is uneven, so typing a store stays the fallback. The data is separate from the card data, linked only by merchant name. The app shows "Places data © Overture Maps Foundation" next to the button and `public/stores/packs/LICENSE.txt` ships with the data.
