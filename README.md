# Small Useful Page 小万事页

Minimal bilingual browser tools. The first tool compresses JPEG, PNG, and WebP images locally in a Web Worker; files are never uploaded.

Sidebar tabs each have a distinct light background color, with an outline marking the active section. **Tools** (Compress, Calendar, Card bonuses) and **eBay** (eBay Support, Sealift) are collapsible groups: an indented slide-down list in the wide sidebar, and a dropdown panel in the narrow top bar.

## Development

```sh
npm install
cp .env.example .env.local
npm run dev
```

MongoDB is required for **Notes** and **Card bonuses**. Run it locally at `mongodb://127.0.0.1:27017`, or set `MONGODB_URI`; data lives in database `smallanduseful` (collections `notes`, `cardCalendar`, `cardBonusChecks`, `cardBonusLocks`), with `MONGODB_DATABASE` available to override the database name. No website data is saved in localStorage, sessionStorage, or IndexedDB.

Git excludes local environment files (including `.env.test`). Keep `.env.example` free of credentials; ignore rules do not protect files already tracked by Git or added with `git add -f`.

## Notes and support

The **eBay Support / eBay 客服** tab opens [eBay's official contact flow](https://www.ebay.com/help/call_us?type=ContactUs&topicId=4000) in a new tab. eBay may ask you to sign in or select an issue before offering contact options.

Notes are a **public shared board**, not account-private storage. Anyone who can reach the site can read, edit, or delete them; do not store sensitive information. Reload Notes in another browser to see the latest shared data. Individual note writes avoid replacing unrelated notes from another browser; simultaneous edits to the same note use the last successful write.

Notes are saved in MongoDB and survive app restarts and redeployments. Saves are confirmed only after the database write completes. If shared notes cannot load, writing is disabled until loading succeeds. Existing records in the configured `notes` collection are reused; old browser-only data is not read or imported.

## Calendar

**Tools → Calendar / 日历** (`/calendar`) tracks credit card events: pick a day, then add an entry with a card (from the Card bonuses list or any name), an event type (applied, approved, denied, bonus earned, annual fee due, other), and a note. Days show colored dots per event type; the side panel lists the selected day's entries (edit/delete), counts applications and approvals in the last 24 months, and lists upcoming entries.

Entries are saved in MongoDB (collection `cardCalendar`) through `GET /api/card-calendar` and `PUT`/`DELETE /api/card-calendar/{id}`, and survive restarts and redeploys. Like Notes, the calendar is **public**: anyone who can reach the site can read, add, edit, or delete entries, so don't store account numbers or other private details. Browser writes must be same-origin, entries are validated in [`card-calendar.ts`](src/lib/card-calendar.ts), and the board is capped at 2,000 entries.

**Future connectors.** Every entry has a `source` (`manual` for the calendar page). An automatic importer should call `saveEntry(id, entry, source)` in [`server/card-calendar.ts`](src/lib/server/card-calendar.ts) with its own source name and a stable id derived from the upstream event (for example `email-<message id>`), so re-running an import updates entries instead of duplicating them. The source is kept when someone edits the entry, and non-manual entries show “via <source>” on the page.

## Card bonuses

**Tools → Card bonuses / 开卡奖励** (`/card-bonuses`) lists public credit card sign-up offers. No AI models are involved: everything is fixed rules and regular expressions.

- **Bank websites.** Each card in [`cards.ts`](src/lib/server/card-bonuses/cards.ts) is fetched from its official page and parsed by [`extract.ts`](src/lib/server/card-bonuses/extract.ts), which finds sentences like “Earn 75,000 points after you spend $5,000 in the first 3 months” and keeps the one in the card's currency that isn't a cross-sell banner. Visible text is searched first; script data only for cards marked `scripts: true` (Capital One). If a bank redesigns its page, that card shows under “Couldn't read this time” instead of a wrong number.
- **News feed.** The Doctor of Credit `signup-bonus` tag feed is filtered by title patterns ([`feed.ts`](src/lib/server/card-bonuses/feed.ts)) for card bonus posts from the last 90 days, plus a link to their monthly “Best Current Credit Card Sign Up Bonuses” roundup.
- **Check by hand.** American Express, Citi, Bank of America, and free-night hotel offers load or personalise offers in the browser, so they're listed as links (`manualCards`).
- **Politeness.** Requests go one at a time with a 1.5 s pause and an honest `smallanduseful-bonus-check` user agent; each site's `robots.txt` is honoured, and a page that blocks or rate-limits is reported, never retried around. Pages over 8 MB or slower than 25 s are skipped.
- **Schedule.** The `smallanduseful-card-bonuses` CronJob runs Mondays at 9 AM America/Chicago and POSTs `/api/card-bonuses/check`; the page's **Check now** button calls the same endpoint. Checks are rate-limited to one per 15 minutes across all instances (an atomic lock document in MongoDB), which also respects the news site's 10-minute crawl delay. The latest 12 checks are kept.

To add a card, append it to `autoCards` with its URL and bonus `unit` (`points`, `miles`, or `cash`); add other card names that appear on its page to `avoid`. Verify it by running a check and confirming the quoted sentence. `npm test` runs the offer-pattern tests in [`extract.test.ts`](src/lib/server/card-bonuses/extract.test.ts); add a case there for any new wording you teach the patterns.

The **How points convert** table lives in a right-hand drawer ([`PointsDrawer.svelte`](src/routes/card-bonuses/PointsDrawer.svelte)), closed by default and opened from the **Points** tab on the right edge; it closes with ×, Escape, or a click outside. Its data is static reference data in [`points-programs.ts`](src/lib/points-programs.ts): for each rewards currency, how points work for cash back, airlines, hotels, and everything else (lines that don't apply say why), with bank logos (from [`bank-logos.ts`](src/lib/bank-logos.ts) and `static/banks/`). Every fact carries numbered citations (`cite: [n]`) to the bank's canonical source: rewards program agreements and terms (Chase, Amex, Wells Fargo, U.S. Bank, Discover/Capital One), official transfer-partner pages with ratios (Chase, Capital One, Amex), or the bank's own points-value tool (Amex, Citi). Facts a bank only shows after sign-in or with the card are flagged `unconfirmed: true` (shown with an “unconfirmed” tag); currently Bank of America's rules, Capital One's per-mile cash rate, and Citi's per-card transfer ratios. Update `pointsCheckedOn` whenever you re-check.

## Archived: Saved translations and Fan yi Xia

The **Saved translations / 保存的翻译** tab (`/translate`), the `/fan-yi-xia` APK page, the translation-session, Qwen, and APK-update APIs, `npm run mobile:publish`, and the **Fan yi Xia** Android app (`mobile/fan-yi-xia/`) were archived in December 2026. The complete last working version, including its README documentation, is preserved at Git tag `archive/translations-2026-12`.

```sh
# Browse the archived version
git checkout archive/translations-2026-12

# Or restore it into the current branch
git checkout archive/translations-2026-12 -- \
  mobile scripts src/routes/translate src/routes/fan-yi-xia \
  src/routes/api/translation-sessions src/routes/api/fan-yi-xia \
  src/lib/server/chinese.ts src/lib/server/translation-sessions.ts \
  src/lib/server/mobile-releases.ts src/lib/server/mobile-release-store.mjs
```

Restoring also requires re-adding the sidebar tab in `src/routes/+layout.svelte`, the `mobile:publish` script, and the `SELF_HOSTED_AI_*` environment and ingress settings from that tag. MongoDB was never used for translations, so no data needs migrating.

## Verification

```sh
npm run check
npm test
npm run build
```

Website verification: on a wide screen, open and close the **Tools** and **eBay** groups in the sidebar; their links slide open indented beneath the group. On a narrow screen (≤ 860px), the same groups open as dropdown panels below the top bar and close on selection, outside click, or Escape. Create/edit/delete notes against an isolated MongoDB database. Restart the app: remaining notes must still load from MongoDB. On Card bonuses, press **Check now**: the button should switch to “Checking”, results should appear after about a minute, and a second check within 15 minutes should be refused (HTTP 429).

The production build is written to `build/` and includes the Node server, notes API, and card bonus API:

```sh
npm start
```

Set `HOST`, `PORT`, and `ORIGIN` for the deployment. `ORIGIN` must match the public site origin, including the scheme, so same-origin note writes work behind the ingress. The production image runs the same SvelteKit API as development.

## Deployment

The production image is `docker.io/czhang19/christina:smallanduseful`. Deploy it to the configured cluster with:

```sh
docker buildx build --platform linux/amd64 -t docker.io/czhang19/christina:smallanduseful --push .
kubectl apply -f k8s/smallanduseful.yaml
kubectl rollout restart deployment/smallanduseful
kubectl rollout status deployment/smallanduseful
```

The manifest runs one instance with a zero-downtime rolling update behind a ClusterIP Service, plus the weekly card bonus CronJob. Public traffic reaches it through the cluster's Cloudflare tunnel (namespace `cloudflare`), not a Kubernetes Ingress. Notes use the existing MongoDB service at `mongodb.default.svc.cluster.local:27017` and survive website restarts.

Production: <https://smallanduseful.lystic.dev>
