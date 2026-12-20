# Aura

Aura is an open-source desktop assistant with a separate, zero-install browser playground. The desktop edition uses Angular, TypeScript and Electron. Bring your own model. Aura has no hosted backend or account system.

**Status · 0.2 developer preview.** The desktop source has offline tests and build scripts. The live integrations, OS permissions and installer builds need real-device verification. Use sample data before trusting it with your work.

## Run the desktop edition

Download and extract the whole source ZIP. Install Node.js 22.12 or later in the 22.x line, open the extracted folder in a terminal, and run the following commands.

```sh
npm run setup
npm run desktop
```

The root desktop scripts use your active compatible Node runtime or an installed Node 22.12+ from nvm. If needed, run `nvm install` from the project root. This does not require changing the system default.

Setup needs internet access to fetch packages and Electron. Only the second command is needed on subsequent launches. No model key is needed for the first walkthrough.

1. Choose **Choose model → Offline replay → Sample invoices → Assist**. Start replay.
2. Select **Open preview**. Cancel the first approval, then ask again and approve. The app checks the destination and heading before reporting success.
3. Select **Stop** to discard the temporary browser. In **Choose model**, pick a live provider and enter your model ID and key. Start with **Voice and messages only**.
4. Enable **Hands-free listening** before connecting for automatic voice turns. The microphone stays live in other apps until you pause or stop. Leave this off to use **Hold to talk**.
5. On macOS, enable **Allow Mac app launches** in the same settings. Ask “Open Calculator” and review the local approval. This grants no access inside the app. To work with a page, stop and reconnect with the sample workspace or a public HTTPS URL.

**Stop controls** include the visible button, the tray menu, Esc inside Aura and Ctrl/⌘ Shift Esc when registered. Stop closes the session and discards local conversation state. The provider may retain information separately. Never use passwords, financial pages or private accounts in the workspace.

| Desktop profile | Input | Destination |
| --- | --- | --- |
| Offline replay | Sample invoice tasks | No provider |
| Gemini Live | Text, hands-free or push-to-talk, stills, optional isolated workspace frames | Google Live Interactions |
| Gemini Live Duplex 1 | Voice, optional isolated workspace frames | Google Live Interactions |
| OpenAI Realtime | Text, hands-free or push-to-talk and attached stills | OpenAI Realtime |
| Local Realtime | Same message contract as OpenAI Realtime | Loopback WebSocket |

These are adapter targets, not certified model compatibility. Select an available model for your account. The Duplex profile sends silent audio between presses and can bill during pauses. Profiles do not fall back to a different provider.

**Customize** the local gateway with `AURA_REALTIME_URL=ws://127.0.0.1:8765/v1/realtime`. Set `AURA_LOCAL_ONLY=1` before launch to hide cloud profiles and block HTTPS workspaces. A local gateway can still forward data. Model defaults are in [protocol.cjs](desktop/host/protocol.cjs). For layout, see [main.html](desktop/ui/main.html) and [desktop.css](desktop/ui/desktop.css).

Run `npm test` from the root for offline tests. Run `npm run package` after setup to create a local development package in **desktop/release**. This builds for the current OS. The manual Desktop workflow can build unsigned DMG, NSIS and AppImage artifacts. It does not publish them.

Read the [desktop guide](docs/DESKTOP.md), [security notes](SECURITY.md) and [contributor guide](CONTRIBUTING.md).

## Browser playground



1. Download the source ZIP and extract the entire folder. On GitHub, use **Code → Download ZIP**.
2. Open **index.html** in a modern browser. If you have the standalone **Aura.html**, open that file directly.
3. Select **Latest invoice**. Then select **Suggest → Assist → Organize files → Review changes**. Approve the sample move and check **Sample data**.

Everything in the demo runs in memory with fictional data. There is no account, API key, install, telemetry or network request. Reload to reset. Press **Esc** to stop or **Ctrl/⌘ + Shift + Space** for compact mode.

## Connect a local model

Use Node.js 20+ in the extracted source folder. No npm install is required.

```sh
npm start
```

Open [127.0.0.1:4173](http://127.0.0.1:4173), select **Offline demo** in the top bar, choose a provider and enter a model ID already loaded on your server. Choose **Use model** and send a message to test it.

| Provider | Expected local service |
| --- | --- |
| Ollama | POST http://127.0.0.1:11434/api/chat |
| OpenAI-compatible | POST http://127.0.0.1:1234/v1/chat/completions |

These are independent text requests. Only the current prompt or clicked suggestion and model settings go to the selected endpoint. The server may log or forward requests. Stop cancels the browser request and discards late results. Server-side computation may continue. Model replies are displayed as plain text and cannot run actions.

If the browser blocks a request, check that the service is running and allows the exact origin http://127.0.0.1:4173 for JSON POST requests. Check the port and model ID for HTTP errors. Do not disable browser security or put API keys in the source.

## Make it yours

Edit [src/config.js](src/config.js) and reload **index.html**. For example, change `name` to `"Nova"`, `accent` to `"#08796b"` and `mode` to `"Observe"`. Customize sample data and model IDs in the same file. Keep the quotes and commas.

| Goal | Where to start |
| --- | --- |
| Change layout, colors or orb | index.html, src/theme.css, src/art.js |
| Add an offline task | src/session.js and tests/session.test.cjs |
| Add a local service | src/providers/local.js and [contributor guide](CONTRIBUTING.md) |
| Change controls | src/app.js and src/view.js |

Run `npm test` for offline checks. Run `npm run bundle` to rebuild **dist/Aura.html** after edits. Share that file alongside [LICENSE](LICENSE) or distribute the source ZIP. The generated HTML includes your configuration.

## Contribute

Start with [CONTRIBUTING.md](CONTRIBUTING.md). The [design proposal](docs/ARCHITECTURE.md) includes future plans. The browser playground uses plain JavaScript for edit-and-reload development.

Licensed under [Apache-2.0](LICENSE).
