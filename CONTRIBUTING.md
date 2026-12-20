# Contributing to Aura

Small changes are welcome. Try improving keyboard navigation, adding a sample calendar task or testing a malformed model response. For larger changes, open an issue describing the user experience and any change to permissions.

## Desktop workflow

From the root, run `npm run setup`, `npm run desktop` and `npm test`. Use Node 22.12+ on the 22.x line. For integration tests, install the optional Playwright package below, build with `npm --prefix desktop run build` and run `node scripts/desktop-smoke.cjs`. The test uses a disposable user directory and mocks native approvals. Linux needs a display or xvfb-run.

Start with the offline invoice fixture, keyboard accessibility or a synthetic provider trace. Keep transport mappings in desktop/host/protocol.cjs. New adapters must declare their own fixed destination and credential scope, support cancellation and include replayable tests. Never forward an existing provider key to a new origin. Review changes to preload, permissions and action effects separately. Keep secrets out of PR jobs.

## Browser workflow

1. Fork and clone the repository, then create a branch with `git switch -c improve-calendar`.
2. Open index.html or use Node.js 20+ and `npm start`. Edit source files directly. Keep the offline path usable without package installation.
3. Run `npm test` and `npm run bundle`. Open dist/Aura.html with networking off and try the invoice. In Assist mode cancel a sample operation, then approve a new one. Verify reload resets the files.
4. Open a focused pull request with steps to reproduce, tests and any limitations. Use fictional information in screenshots. Be respectful and give specific, actionable feedback.

CI also tests Chromium with a mocked model. To reproduce that optional step after bundling, run the following.

```sh
npm install --no-save --package-lock=false playwright@1.61.0
npx playwright install chromium
node scripts/smoke.cjs
```

## Add a text adapter

For a local service that accepts the existing messages array, add a unique key in src/providers/local.js with a fixed loopback URL and a function that extracts a string. For example, inside the adapters object add this entry.

```js
studio: {
  url: "http://127.0.0.1:1234/chat",
  extract: data => data.reply
},
```

Add `{ id: "studio", label: "Studio", model: "example" }` to settings.profiles. For a different port, explicitly allow its loopback origin in the index.html connect-src policy. Add a mocked fixture in tests/providers.test.cjs. Keep cancellation, redirect rejection and plain-text rendering intact. A new request format needs its own serializer. Never evaluate returned text or treat it as approval.

Classic scripts load in the order listed in index.html for direct file support. Keep public names small and avoid new globals. The bundler reads these tags and regenerates script hashes. Do not edit dist directly.

## Reporting concerns

Remove credentials, personal prompts, paths and screenshots of real data from reports. For vulnerabilities, use the repository's private vulnerability reporting option if enabled or contact the maintainer privately. Avoid posting exploit details in public issues.
