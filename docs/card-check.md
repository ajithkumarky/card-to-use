# Monthly card-details check

A scheduled Claude task runs this checklist on the 1st of each month. It compares every card in
`src/data/cards.json` with the issuer's own public page for that card and opens a pull request with
any changes, and always the new `lastChecked` date. **It never merges.** The owner reviews and merges the PR, and the next deploy rebuilds
the `/best/` and `/cards/` pages from the new data.

Rotating 5% categories (Freedom Flex, Discover it) are **not** part of this check. The Worker's daily
cron already updates them (see "Rotating 5% categories crawler" in the README).

## What is checked

For each card:

- `annualFee`: the ongoing fee, not a first-year waiver.
- `base`: the rate on everything else.
- `rates` and `brands`: each earn rate and its yearly `cap` (a quarterly cap times 4, a monthly cap times 12).
- `choice` tiers for pick-your-category cards (Custom Cash, Cash+, Customized Cash, Bilt Obsidian).
- `issuerUrl`: the issuer's own product page for the card. Fix it when it redirects or 404s.
- `notes`: update only where a change above makes the note wrong, such as a new category or a shared cap.

Not checked, on purpose: welcome offers (`bonus`), APR ranges, credits, free nights, lounge access,
anniversary points, portal-only bonuses (Chase Travel, Amex Travel, Capital One Travel and so on),
and time-limited promos. These are left out of the catalog by design (see "Updating card data" in the README).

Map issuer wording to the category ids in `src/core/types.ts`: dining, groceries (supermarkets),
gas (gas stations and EV charging), airfare, hotels, travel (other or general travel), transit
(rideshare, trains, local transit), streaming, entertainment, drugstore, amazon, online (online retail),
wholesale (warehouse clubs), utilities (bills, phone, internet), other.

## How to run it

1. Branch from the latest `main` as `card-check/YYYY-MM`.
2. Read each card's `issuerUrl`. The cloud container's network blocks issuer sites, so use web fetch
   (and web search to find a page that moved), not `curl`. Fetch several issuers in parallel.
3. Change a value **only** when the issuer's own page states the new value. Pages from anyone other than
   the issuer are never a source, and neither are search-result snippets. Where an issuer page renders
   only with JavaScript (often American Express), leave the card as it is and list it as unverified.
4. Set `lastChecked` (today, `YYYY-MM-DD`) and `asOf` (its `YYYY-MM`) at the top of `cards.json`. The app and
   every guide page show "Rates checked <lastChecked>", so do this on every run, even when no rate
   changed. Then run `npm test` and `npm run build`. Both must pass.
5. Open a PR titled "Card details check, <Month YYYY>". In the body, list each change with the card,
   the field, old value → new value, a short quote from the issuer page and its link, then list the
   cards that couldn't be verified and why. Assign the repo owner and request their review.
6. If no rate changed, the PR still carries the new `lastChecked` date. Say "no rate changes" at the top of
   the body, with the unverified list. A card that couldn't be verified keeps its old values and is listed
   in the PR, so the date means "checked, with these exceptions".

## TapRight Labs credits

`src/data/credits.json` (used only by the opt-in Labs "Keep or cancel" tab) lists each card's recurring credits in dollars a year, with the words that spot them in a statement. Credits are otherwise outside this check. Once a month, compare each listed credit with the issuer's page: update `amount`, add or drop credits that changed, fix `keywords`, and set `asOf` to the month. Leave a credit out when the issuer's wording is unclear.

`src/data/periodic.json` lists the cards that need a regular action without rotating categories (Cash+, Strata, Customized Cash, Bilt Obsidian). Confirm each cadence and wording against the issuer's page in the same pass, and add a card there whenever the catalog gains a pick-your-category card (a test fails if one is missing).
