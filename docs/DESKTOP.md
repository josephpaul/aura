# Desktop implementation

The architecture proposal describes long-term goals. This guide describes the source shipped in 0.2.

| Component | Responsibility |
| --- | --- |
| desktop/ui/main.ts and main.html | Configuration, session state, image previews, caption display, compact controls |
| desktop/ui/audio.ts and pcm.js | AudioWorklet, mono PCM16 frames, scheduled 24 kHz playback |
| desktop/host/preload.cjs | Fixed renderer bridge with no Node access in the UI |
| desktop/host/main.cjs | IPC sender checks, desktop capture, credential storage, approval dialog, tray and shortcut |
| desktop/host/runtime.cjs | Session lifetime, queue, media, timeouts and cancellation |
| desktop/host/protocol.cjs | Provider origins, setup and message normalization |
| desktop/host/broker.cjs | Action budget, duplicate rejection, observation freshness and approval |
| desktop/host/browser.cjs | Disposable Chromium window and scoped navigation |
| desktop/fixtures | Fictional invoice pages |

## What can be shared

The default replay uses local files. A connected model receives typed prompts and microphone audio. Push-to-talk sends audio while held. With **Hands-free listening**, the microphone starts on connection and streams continuously, including when Aura loses focus. Use Pause mic or Stop to end capture. The provider detects turns, and the local gateway must implement server VAD for this mode.

On macOS **Allow Mac app launches** enables a separate open_app tool with any workspace, including voice only. Approval is required for each launch. Aura resolves exact app names locally in Applications and System Applications, with special locations for Finder, Safari and DaVinci Resolve. Ambiguous matches, paths and command arguments are rejected. The model receives no app inventory. Launching does not grant access to app contents or native input. Gemini Duplex also receives silence while idle. **Attach window** prepares a local JPEG. Review it before sending the next typed request. Each attachment expires after 30 seconds. Window selection depends on OS support. If a window is unavailable, continue with text or voice.

With a workspace, the model can request page text, including rendered text outside the viewport, and visible link labels. Gemini can also receive repeated workspace screenshots after you select **Share workspace**. Sharing stops on session end. The capture check refuses common editable fields and video. It cannot identify every sensitive page. External windows have no continuous capture or automation.

Observe allows inspection. Suggest also permits highlighting. Assist allows one reviewed same-origin navigation at a time. The driver opens the exact URL after another page check. It does not execute instructions as JavaScript, type into forms or submit credentials. Dynamic sites, redirects, uploads, downloads, popups and many URL patterns are deliberately unsupported. A heading and final URL are checked after navigation. An uncertain result ends the session. Start fresh after interruption or disconnection.

## Limits and troubleshooting

- Session length defaults to 15 minutes. Change it to 1–60 minutes in the picker. Each manual microphone press is limited to 60 seconds. The broker allows 12 proposals per turn. An approval expires in 30 seconds.
- The time limit is not a spending cap. Provider usage and retention depend on your account. No raw transcript history or automatic reconnect is implemented.
- If the local profile cannot connect, verify that the gateway speaks the Realtime WebSocket event protocol. A chat-completions endpoint works only in the browser playground.
- If the workspace fails to load, try the sample first. Use a direct public HTTPS address without a redirect. Do not disable sandboxing.
- If microphone or window capture fails, check operating system permissions for Aura or Electron. On some desktops window enumeration is unavailable.
- Saved IDs, duration and optional encrypted keys live in aura-v1.json under Electron userData. Uncheck Remember to use a key for one session. Clear saved keys and preferences removes all stored profiles. Local transcripts reset on stop.

## Release checks

Before distributing binaries, run the Desktop workflow, inspect dependency versions and third-party notices, test both cloud adapters with synthetic prompts, test mic release, screen preview and stop during approval on each OS, and sign or notarize where appropriate. Review desktop/package-lock.json before release. The current smoke test replaces native dialogs, so real dialogs also need a manual check.

References for adapter maintenance include [Google Live Interactions](https://aistudio.google.com/docs/live-api/live-interactions) and [OpenAI Realtime](https://developers.openai.com/api/reference/resources/realtime/client-events).
