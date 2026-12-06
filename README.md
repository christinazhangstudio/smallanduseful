# Small Useful Page 小万事页

Minimal bilingual browser tools. The first tool compresses JPEG, PNG, and WebP images locally in a Web Worker; files are never uploaded.

Sidebar tabs each have a distinct light background color, with an outline marking the active section.

## Development

```sh
npm install
cp .env.example .env.local
npm run dev
```

MongoDB is required for **Notes only**. Run it locally at `mongodb://127.0.0.1:27017`, or set `MONGODB_URI`; notes use database `smallanduseful`, collection `notes`, with `MONGODB_DATABASE` available to override the database name. Published translations and Qwen results use server memory and disappear on restart. Template edits and imported bookmarks use page memory and disappear on reload or navigation. No website data is saved in localStorage, sessionStorage, or IndexedDB; explicit bookmark HTML downloads remain available.

Git excludes local environment files (including `.env.test`), Android signing stores (`*.jks`, `*.keystore`), `key.properties`, and Android local/build state. Keep `.env.example` free of credentials; ignore rules do not protect files already tracked by Git or added with `git add -f`.

## Notes and support

The **eBay Support / eBay 客服** tab opens [eBay's official contact flow](https://www.ebay.com/help/call_us?type=ContactUs&topicId=4000) in a new tab. eBay may ask you to sign in or select an issue before offering contact options.

Notes are a **public shared board**, not account-private storage. Anyone who can reach the site can read, edit, or delete them; do not store sensitive information. Reload Notes in another browser to see the latest shared data. Individual note writes avoid replacing unrelated notes from another browser; simultaneous edits to the same note use the last successful write.

Notes are saved in MongoDB and survive app restarts and redeployments. Saves are confirmed only after the database write completes. If shared notes cannot load, writing is disabled until loading succeeds. Existing records in the configured `notes` collection are reused; old browser-only data is not read or imported.


## Saved translations and Fan yi Xia

**Fan yi Xia** is a separate native Android app in `mobile/fan-yi-xia/`. The **Saved translations / 保存的翻译** tab at `/translate` shows translations explicitly published from the phone, with Qwen actions for Chinese retranslation and instruction-driven English rephrasing. The website no longer includes the Android setup callout, typed Chinese editor, or sound-alike suggestions.

### Offline Android capture and translation

Fan yi Xia uses the Chinese-only **14M streaming Zipformer through sherpa-ncnn** for Mandarin transcription and **ML Kit Chinese → English** for translation, both on the phone. This avoids depending on Android speech services that may lack an offline Mandarin model. The small ASR model does not restore punctuation and can confuse homophones; review/edit Chinese before translating. ML Kit is intended for everyday translation and can omit details, particularly from long unpunctuated input. Review the English too; it is not the same model or quality as server-side Qwen.

First-time preparation requires internet: the seven pinned Mandarin model files total roughly **25 MB**, plus ML Kit language models. After successful preparation, recording, transcription, and translation work offline. Keep the app open while recording; capture is limited to 60 seconds. Leaving the app, including activity recreation during capture, stops and discards active audio. **Conversations are memory-only on the phone:** closing/restarting its process loses unsent text. There is no Save to phone functionality or local conversation library. Files saved by older builds are left untouched but are no longer read or displayed. Successful new-model preparation removes only obsolete Whisper model files.

The app has only **Record** and **Review** tabs. Tap the large centered microphone to start; it becomes a red stop control with an elapsed-time counter. Successful transcription automatically opens Review, including across activity recreation during inference. Review shows Chinese above English; text wraps and each panel scrolls independently. The large **Translate / 翻译** button sits between them. A single full-width **Send to Smallanduseful / 发送到 Smallanduseful** action sits at the bottom. Sending asks for a title and explicit public-sharing confirmation, without saving locally. Cancelling retains the current in-memory conversation. There are no Saved, Previous, or Next controls.

The interface defaults to **Chinese**, independently of the phone’s language. Open the info icon and toggle **中文界面 / Chinese interface** to switch to English; the choice persists across restarts and does not translate the current conversation. Info also holds recording guidance, model preparation, privacy, server settings, microphone permission settings, and Download update. Starting another recording or leaving an unsent conversation requires discard confirmation. Editing Chinese clears stale English; editing after sending permits a new immutable publication.

Sending is an explicit online action. **The website library is public**, like Notes: anyone who can reach the server can read published Chinese, English, and Qwen results. Do not send sensitive conversations. Only text is sent; audio is never uploaded. A failed send retains the current in-memory conversation for retry while the app remains open. The same attempted payload retains its UUID after a lost acknowledgement, so retrying does not duplicate or overwrite it. Edited text gets a new UUID on the next send. Published website conversations/history are also memory-only and disappear on website restart; removing the phone library means there is no persistent phone copy of new conversations.

For an initial/manual build, use Android Studio or JDK 17 and the included Gradle wrapper. Use the versioned workflow below for subsequent updates; a plain `assembleDebug` defaults to version code 1.

```sh
cd mobile/fan-yi-xia
./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Toolchain: Android SDK 35 / build tools 35.0.0, NDK 27.2.12479018, CMake 3.22.1; Android 8.0/API 26 or newer, armeabi-v7a (32-bit ARM), arm64-v8a, or x86_64. The APK includes matching native speech libraries for all three ABIs. C and C++ compute kernels are optimized even in development builds. Gradle verifies pinned sherpa-ncnn/ncnn/fbank/KissFFT source archives during the native build; models are downloaded separately by the app. Required third-party/model/runtime licenses are bundled in APK assets. The app defaults to `https://smallanduseful.lystic.dev`; another destination must use HTTPS. Deploy the matching website before sending: current publications declare `sherpa-ncnn-zipformer-zh-14m` provenance, not Whisper.

References: [Chinese 14M model](https://huggingface.co/marcoyang/sherpa-ncnn-streaming-zipformer-zh-14M-2023-02-23), [sherpa-ncnn](https://github.com/k2-fsa/sherpa-ncnn), [ML Kit translation](https://developers.google.com/ml-kit/language/translation/android). On the connected ARMv7/Android 13 phone, generated 3-second and 11-second clips completed inside the app in roughly 4–6 and 13–15 seconds respectively. This is a device-specific smoke measurement, not an accuracy benchmark or a real-time guarantee for 60-second recordings. Whisper-base and Tiny exceeded the practical latency budgets on this phone even after kernel optimization.

### Download Update

Open the app's info icon → **下载更新 / Download update** to check the configured HTTPS server, download a newer APK, and hand it to Android's installer. The app verifies the APK's size, SHA-256, package, version, and actual signing certificate against the installed app before installation. Android requires permission to install from this app and confirmation for each update; updates are not silent. Unsaved drafts require confirmation before installation.

**Bootstrap once:** phones with older builds that lack this menu must manually install an update-capable APK first. The public `/fan-yi-xia` page provides the latest APK for first installation and manual updates.

From the repository root, with Node's built-in `fetch`, `JAVA_HOME` pointing to JDK 17, and `ANDROID_HOME` or `ANDROID_SDK_ROOT` pointing to the SDK:

```sh
npm run mobile:publish
```

This builds and verifies a development APK, then atomically stages it under `.fan-yi-xia-updates/releases/<versionCode>/app.apk` with its manifest. `npm run dev` serves that local release at `/fan-yi-xia`; in-app updating requires a trusted HTTPS deployment, not the local HTTP development server.

**Keep the signing key:** the workflow uses `assembleDebug` and your local `~/.android/debug.keystore`. Back it up privately and reuse it on other build machines or CI; never commit it. Every update must use the same package/key and a higher version code. In-place updates preserve settings, relevant model files, and untouched legacy conversation files, but **unsent in-memory text is lost when the app restarts**. Engine changes can require new model preparation. Do not uninstall to work around a signature mismatch. These are development APKs; configure dedicated release signing before broader distribution.

**One-time hosted setup:**

Hosted APK distribution is **not enabled by the current Kubernetes manifest**. This cluster has no StorageClass; APK storage was explicitly deferred while deploying direct conversation sending. The translation APIs do not require an APK volume. The update endpoints and local build/staging command remain available, but live APK uploads/downloads require operator-provisioned persistent storage.

To enable hosted APKs later, configure a persistent writable `FAN_YI_XIA_UPDATES_DIR`, `FAN_YI_XIA_UPDATE_TOKEN`, and `BODY_SIZE_LIMIT=104857600` on the website. For Kubernetes, mount the chosen persistent volume and reference Secret `fan-yi-xia-updates`, key `publish-token`, in the container environment; the base manifest intentionally does not add an unbound PVC or an ephemeral-storage fallback. Generate and retain a private token securely:

```sh
export FAN_YI_XIA_UPDATE_TOKEN="$(openssl rand -hex 32)"
printf '%s' "$FAN_YI_XIA_UPDATE_TOKEN" | kubectl create secret generic \
  fan-yi-xia-updates --from-file=publish-token=/dev/stdin
```

Creating the Secret alone is insufficient: the storage mount and environment references must also be configured before the one-time rollout. That rollout clears website-held translations/Qwen history, not Notes in MongoDB. In the phone's server settings, use the deployment's HTTPS URL.

For each subsequent mobile build, export the same publishing token in your development shell and run:

```sh
npm run mobile:publish -- --server https://smallanduseful.lystic.dev
```

The command checks authentication and the hosted version before building, verifies the APK with Android SDK tools, streams the upload, and confirms the published digest. **No website rebuild or restart is required for later mobile releases.** The publishing token stays off the phone and is not passed to Gradle.

Version codes increase automatically using both the hosted version and Git-ignored `.fan-yi-xia-build.json`. Reserved numbers are not reused after failed builds. Optional overrides: `--version-code 12 --version-name 1.2`. Publish only from one process per working copy.

Outside Kubernetes, configure `FAN_YI_XIA_UPDATE_TOKEN`, a persistent writable `FAN_YI_XIA_UPDATES_DIR` (default `.fan-yi-xia-updates`), and `BODY_SIZE_LIMIT=104857600`; allow the same request size in the reverse proxy. APK downloads and metadata are public; uploads require the private bearer token. The release directory must support atomic rename and fsync. Back it up and monitor capacity: old releases are retained. Interrupted uploads leave the current release unchanged. A crashed publisher can leave `.publish.lock`; stop all publishers before clearing that lock. A completed but unpromoted release reserves its version—publish a higher code rather than modifying it.


### Saved translations and Qwen

Send directly from Fan yi Xia's Review tab, then refresh `/translate` in smallanduseful. Select a translation to view its original Chinese and English; the list and detail show publication time only. **Retranslate** and **Rephrase** appear side by side on desktop and stack on narrow screens. The left **Retranslate to Chinese** translates the original English. **Rephrase English** follows the editable instruction and has its own output box. A second **Retranslate to Chinese** button below that output translates the current rephrased English, not the original, into a separate Chinese output box. Results reference the exact source rephrasing; generating another rephrasing clears its Chinese box until translated again. **Earlier results** remain in server memory, with the latest 50 results loaded per translation and translations listed in pages of 50. None of this history survives a server restart.

Templates appear as a visible list with the selected item highlighted. Clicking a template immediately loads its instruction and name. Start with **Clear and natural**, **Concise**, or **Professional**, or edit the instruction directly. **Save changes**, **Save as new**, and **Delete** sit to the right of the list. Changes exist only in the current page's memory; reload or navigate away to restore starter templates. Switching translations on the same page keeps the draft. Running Qwen shares the instruction and result with other visitors until the server restarts. No browser storage is accessed or modified.

Translations and Qwen results are shared through a single server process's in-memory Map, with no database or disk persistence for either. Separate server processes do not share translation data, so run one instance. MongoDB is used only for Notes; any old MongoDB translation/history records are left untouched and are not loaded or migrated. The public translation API remains `GET /api/translation-sessions?page=0`, `PUT /api/translation-sessions/{uuid}`, `GET /api/translation-sessions/{uuid}`, and `POST /api/translation-sessions/{uuid}/analysis`. Browser writes must be same-origin; native HTTPS publishing does not need a browser CORS exception. There are no accounts or private access controls.

Chinese retranslation and English rephrasing require the self-hosted chat-completions endpoint; there is no cloud fallback. Development loads `SELF_HOSTED_AI_CHAT_COMPLETIONS_URL` and `SELF_HOSTED_AI_CHAT_COMPLETIONS_MODEL` from `.env.local`; production receives them from the deployment manifest. `SELF_HOSTED_AI_API_KEY` optionally supplies a private bearer token. Requests time out after 120 seconds. Qwen receives either the original English or the selected saved rephrasing, never Chinese or audio. Failed requests leave existing in-memory originals and results unchanged. Server memory grows with published sessions and results until restart.

Limits: 4,000 UTF-16 characters of published Chinese, 16,000 of English or Qwen output, 160 in a session title, and 2,000 in a rephrasing instruction. The Qwen endpoint accepts `mode: "retranslate"` or `mode: "rephrase"`; the latter requires `instruction`. Retranslating a rephrasing uses `mode: "retranslate"` with `sourceAnalysisId` identifying a `rephrase` result in the same session. Omitting that field uses the original English. Invalid or cross-session sources are rejected.

Native publication requires `transcriptionEngine: "sherpa-ncnn-zipformer-zh-14m"` and `translationEngine: "ml-kit"` alongside title, Chinese, English, and ISO `recordedAt`. Deploy app and website schema changes together; obsolete Whisper provenance is not relabelled or accepted by the new contract.

## Verification

```sh
npm run check
npm run build
```

Android verification: confirm exactly Record/Review tabs, Chinese default, persistent English/Chinese preference, and no Save/Saved controls. Prepare models, record/stop, and confirm successful transcription opens Review even across activity recreation. Measure actual transcription time on the phone; installation alone is insufficient. Review/edit Chinese (including homophones and punctuation), translate, and check source facts in English. Verify independent panel scrolling, prominent Translate, and a single full-width Send action. Naming must lead to explicit public-sharing confirmation; cancel must not publish. A failed acknowledgement must preserve the in-memory draft and UUID; retry must not duplicate it. Editing after send must clear stale English and publish under a new UUID. Restarting the process must clear the conversation, not settings/models. Legacy database files must remain untouched. Deny microphone permission and retry; backgrounding during capture must release the microphone and discard active audio. Confirm sent text appears on the website and Qwen history remains separate from originals.

ABI verification: check `adb shell getprop ro.product.cpu.abilist` and confirm the APK contains `libfanyixia.so`, `libc++_shared.so`, and `libtranslate_jni.so` for the matching ABI. Test ARMv7 on an actual 32-bit device, not only a 64-bit emulator: transcribe known Mandarin and observe the real app's Review transition and latency.

Website verification: check desktop side-by-side panels and narrow-screen stacking. Generate a distinct English rephrasing, translate it to Chinese using the button below that output, and confirm the original English/Chinese output remains unchanged. Reload: all three server-held outputs remain, while template edits reset to starters. Generate another rephrasing: its Chinese output must clear and earlier results must remain available. Check template automatic selection/edit/delete in page memory, and bookmark import/edit disappearing on reload. Create/edit/delete notes against an isolated MongoDB database. Restart the app: translations and Qwen history must be empty, while remaining notes must still load from MongoDB.

The production build is written to `build/` and includes the Node server, notes API, and translation-session/analysis APIs:

```sh
npm start
```

Set `HOST`, `PORT`, and `ORIGIN` for the deployment. `ORIGIN` must match the public site origin, including the scheme, so same-origin note and analysis writes work behind the ingress. The production image runs the same SvelteKit API as development.

## Deployment

The production image is `docker.io/czhang19/christina:smallanduseful`. Deploy it to the configured cluster with:

```sh
docker buildx build --platform linux/amd64 -t docker.io/czhang19/christina:smallanduseful --push .
kubectl apply -f k8s/smallanduseful.yaml
kubectl rollout restart deployment/smallanduseful
kubectl rollout status deployment/smallanduseful
```

The manifest runs one instance with a Recreate deployment strategy. Notes use the existing MongoDB service at `mongodb.default.svc.cluster.local:27017` and survive website restarts. Published translations/Qwen history are memory-only and are cleared on restart/redeploy, with brief interruption. Back up any website text you need before a rollout: the Android app no longer maintains a persistent conversation library. Legacy phone-local files are not deleted. Deploy the rebuilt image and matching manifest together; current base deployment enables sending but intentionally does not configure hosted APK storage.

Production: <https://smallanduseful.lystic.dev>
