# Small Useful Page 小万事页

Minimal bilingual browser tools. The first tool compresses JPEG, PNG, and WebP images locally in a Web Worker; files are never uploaded.

Sidebar tabs each have a distinct light background color, with an outline marking the active section. **Tools** (Compress) and **eBay** (eBay Support, Sealift) are collapsible groups: an indented slide-down list in the wide sidebar, and a dropdown panel in the narrow top bar.

## Development

```sh
npm install
cp .env.example .env.local
npm run dev
```

MongoDB is required for **Notes only**. Run it locally at `mongodb://127.0.0.1:27017`, or set `MONGODB_URI`; notes use database `smallanduseful`, collection `notes`, with `MONGODB_DATABASE` available to override the database name. No website data is saved in localStorage, sessionStorage, or IndexedDB.

Git excludes local environment files (including `.env.test`). Keep `.env.example` free of credentials; ignore rules do not protect files already tracked by Git or added with `git add -f`.

## Notes and support

The **eBay Support / eBay 客服** tab opens [eBay's official contact flow](https://www.ebay.com/help/call_us?type=ContactUs&topicId=4000) in a new tab. eBay may ask you to sign in or select an issue before offering contact options.

Notes are a **public shared board**, not account-private storage. Anyone who can reach the site can read, edit, or delete them; do not store sensitive information. Reload Notes in another browser to see the latest shared data. Individual note writes avoid replacing unrelated notes from another browser; simultaneous edits to the same note use the last successful write.

Notes are saved in MongoDB and survive app restarts and redeployments. Saves are confirmed only after the database write completes. If shared notes cannot load, writing is disabled until loading succeeds. Existing records in the configured `notes` collection are reused; old browser-only data is not read or imported.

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
npm run build
```

Website verification: on a wide screen, open and close the **Tools** and **eBay** groups in the sidebar; their links slide open indented beneath the group. On a narrow screen (≤ 860px), the same groups open as dropdown panels below the top bar and close on selection, outside click, or Escape. Create/edit/delete notes against an isolated MongoDB database. Restart the app: remaining notes must still load from MongoDB.

The production build is written to `build/` and includes the Node server and notes API:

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

The manifest runs one instance with a zero-downtime rolling update behind a ClusterIP Service. Public traffic reaches it through the cluster's Cloudflare tunnel (namespace `cloudflare`), not a Kubernetes Ingress. Notes use the existing MongoDB service at `mongodb.default.svc.cluster.local:27017` and survive website restarts.

Production: <https://smallanduseful.lystic.dev>
