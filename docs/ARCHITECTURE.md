# Open desktop assistant

Implementation proposal v1 · TypeScript · Electron + Angular · Suggested license Apache-2.0

A user selects a window, chooses a model and says “Find the last invoice and open its preview.” The assistant can talk through the task, highlight controls or operate an approved window. The user can interrupt at any time. The first release targets one isolated Chromium window. Native desktop drivers follow under the same action contract.

**The portability boundary is the live session.** The model interprets intent and proposes actions. The app owns permission, execution, verification and cancellation. Model selection is a runtime setting. Supporting an unfamiliar wire protocol requires one adapter. A provider cannot grant itself desktop privileges.

## 1. System boundaries

```mermaid
flowchart TD
    UI[Angular controls and overlay] -->|typed IPC| H[Electron host]
    H -->|consent and session| S[Session coordinator]
    M[Window and microphone capture] -->|bounded media| S
    S <-->|normalized events| P[Selected adapter]
    P <-->|vendor protocol| L[Cloud or local model]
    S -->|proposal| G[Local policy and approval]
    G -->|single use grant| D[Browser or OS driver]
    D -->|observed result| S
    S -->|audio and status| UI
    H -->|stop and revoke| D
```

Run one coordinator and one active controller per user session. No hosted backend, user accounts, queue or database are required for bring-your-own-key operation. Cloud models receive the inputs the user enables. Local control does not imply offline inference.

| Boundary | Owns | Excludes |
|---|---|---|
| Angular renderer | Settings, permissions preview, transcript view, push-to-talk, visible stop control | Node access, stored keys, raw OS input |
| Electron main | Window picker, global stop, credential lookup, trusted confirmation window, policy and driver lifecycle | Loading remote web pages into privileged app views |
| Media worker | Selected surface, microphone, resampling, masks, playback buffer | Arbitrary file access or policy decisions |
| Session worker | State machine, adapter, budgets, normalized event routing | Direct automation APIs |
| Action broker | Schema checks, target inspection, one-action grants, verification | Provider credentials and prompts |
| Driver | Restricted Playwright context or platform-specific input | Arbitrary scripts from a model |

Use a narrow preload bridge with context isolation, sandboxing, Node integration disabled and a restrictive content security policy. Validate IPC origin, sender frame, session, message size and schema. Use MessagePorts with transferable buffers for media. Reserve a separate control channel for stop and revocation. Process separation alone is not a security sandbox. Bundle reviewed adapters only in v1.

## 2. Configuration and compatibility

Settings → Models lets users add a profile, select a protocol, enter a model ID, save a credential locally and run a connection test. Show the resolved capabilities and data destination before Start. Changing the model ends the old session, clears media and grants, and starts a fresh consent check. Never silently switch to another provider.

Example user settings, representing the proposed app schema rather than a vendor request:

```json
{
  "version": 1,
  "activeProfile": "gemini",
  "profiles": {
    "gemini": {
      "adapter": "google.live-interactions.v1",
      "model": "gemini-live-duplex-1",
      "credentialRef": "vault/google-personal",
      "transport": "websocket",
      "options": {}
    },
    "openai": {
      "adapter": "openai.realtime.v1",
      "model": "gpt-realtime",
      "credentialRef": "vault/openai-personal",
      "transport": "websocket",
      "options": {}
    },
    "local": {
      "adapter": "openai.realtime.v1",
      "model": "replace-with-local-model-id",
      "endpoint": "ws://127.0.0.1:8765",
      "transport": "websocket",
      "options": {}
    },
    "demo": {
      "adapter": "test.replay.v1",
      "model": "invoice-demo",
      "transport": "memory",
      "options": {}
    }
  },
  "capture": { "source": "selected-window", "maxFps": 1, "maxWidth": 1440 },
  "control": { "mode": "suggest", "driver": "playwright", "confirmWrites": true },
  "limits": { "sessionSeconds": 900, "actionsPerTurn": 12, "actionTimeoutMs": 5000 },
  "privacy": { "saveTranscript": false, "saveMedia": false, "telemetry": false }
}
```

The local example requires a server implementing the Realtime protocol. A chat-completions endpoint alone cannot handle this profile. The demo uses synthetic events and no network. Values under limits are proposed app defaults.

- Validate against versioned JSON Schema with unknown keys rejected. Generate TypeScript types from the same schema. Each adapter validates its own options. Write changes atomically and back up the previous settings before migration.
- Bind secrets to provider origins. Built-ins resolve endpoints from a trusted registry. Custom endpoints require explicit approval and separate credentials. Require TLS outside loopback, reject redirects to other origins and never forward cloud credentials to a local gateway.
- Test authentication and event negotiation with synthetic input, without microphone or screen access. Derive enabled features from adapter support, the exact model and protocol, confirmed session settings, local permissions and user preferences. Unknown capabilities default to disabled. Show a reason for every disabled control.
- A managed deployment can add a token issuer for short-lived credentials where supported. Never distribute a shared project key in the installer.

### Provider choices

| Adapter | Media and tools | Implementation decision |
|---|---|---|
| Google Live Interactions | Gemini Live Duplex 1, concurrent speech, 1 FPS screen frames, asynchronous calls | Start with WebSocket, convert input to 16 kHz PCM and JPEG, correlate asynchronous results by ID. Use Live Interactions for Duplex tools. |
| OpenAI Realtime | Audio, text, image input and function calls on compatible models | Send selected stills as image inputs at the appropriate turn boundary. Map completed function arguments and tool outputs to the shared contract. |
| Compatible gateway | Depends on the actual protocol and model | Reuse an adapter after its conformance suite passes. Base URL and model name alone do not prove compatibility. |
| Other live service | Vendor-specific | Implement authentication, transport, codecs, turn handling, tools and cancellation once in a new adapter. |
| Local component pipeline | Optional streaming speech recognition → planner → speech synthesis | Expose the same session interface. Report turn-based behavior and the planner’s real vision and tool support. |

### Degradation rules

| Missing feature | Behavior |
|---|---|
| Continuous video | Send stills on request or after a meaningful UI change when image input exists. |
| Vision | Offer voice assistance and, with consent, structured browser controls using local element IDs and accessible labels. Disable visual clicks. |
| Native function calling | Suggest-only by default. A separately configured tool-capable planner may receive approved text and observations after explicit disclosure. Never execute free-form speech or text. |
| Audio input or output | Offer typed input or captions where supported. Optionally attach configured speech recognition or synthesis. |
| Server interruption | Stop playback and local actions immediately, discard old events, then reset the remote session if needed. |
| Unknown protocol or failed authentication | Keep control disabled. Display the failing capability and remediation in Settings. |

## 3. Adapter SDK

Keep provider SDK imports inside adapters. The interface below describes the normalized contract. Wire formats, audio conversions, authentication and provider-specific continuation events stay private.

```ts
type Caps = {
  input: Array<'audio' | 'text'>
  output: Array<'audio' | 'text'>
  vision: 'frames' | 'images' | 'none'
  fpsLimit?: number
  tools: 'sync' | 'async' | 'both' | 'none'
  interruption: boolean
  resumable: boolean
}
type Stamp = { session: string; epoch: number; turn: string; seq: number }
type Input = Stamp & (
  | { kind: 'audio'; pcm16: Uint8Array; hz: number }
  | { kind: 'frame'; jpeg: Uint8Array; observation: string }
  | { kind: 'text'; text: string }
  | { kind: 'endTurn' }
  | { kind: 'result'; call: string; status: 'ok'|'denied'|'failed'|'unknown'; data: unknown }
)
type Output = Stamp & (
  | { kind: 'audio'; pcm16: Uint8Array; hz: number }
  | { kind: 'caption'; text: string; final: boolean }
  | { kind: 'call'; call: string; name: string; args: unknown }
  | { kind: 'cancelCalls'; ids: string[] }
  | { kind: 'speechStart' | 'turnEnd' | 'expired' }
  | { kind: 'usage'; units: Record<string, number> }
  | { kind: 'error'; code: string; retryable: boolean }
)
interface LiveSession {
  caps: Caps
  events: AsyncIterable<Output>
  send(input: Input): Promise<void>
  interrupt(epoch: number): Promise<void>
  close(): Promise<void>
}
interface LiveAdapter {
  id: string
  apiVersion: 1
  connect(profile: Readonly<Record<string, unknown>>,
          tools: readonly unknown[], signal: AbortSignal): Promise<LiveSession>
}
```

At startup read a static manifest containing adapter ID, protocol version, options schema, allowed origins, supported transports, credential type and model hints. The host injects an authenticated transport factory scoped to the chosen origin. Resolve capabilities before advertising tools. Reconfigure or reopen if the negotiated set is narrower than expected. Use the intersection of provider-supported JSON Schema features for tool descriptions and validate the full schema again locally.

Assign stamps from trusted session state. Preserve the original epoch associated with each remote response ID, including events received after cancellation. If the transport cannot reliably attribute old events, close it before resuming. Emit a call only after all argument fragments are complete. For asynchronous calls allow conversation to continue but serialize actions. For synchronous calls return a bounded denial on approval timeout. The adapter decides whether a continuation request is necessary.

## 4. Runtime and media

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Connecting: user starts
    Connecting --> Active: consent and handshake
    Connecting --> Idle: failed
    Active --> Reviewing: action needs approval
    Reviewing --> Active: approved or denied
    Active --> Paused: takeover or disconnect
    Reviewing --> Paused: takeover or disconnect
    Paused --> Connecting: explicit resume
    Active --> Idle: stop
    Reviewing --> Idle: stop
    Paused --> Idle: stop
```

**Capture.** Default to push-to-talk and a user-selected window. For an isolated browser use page screenshots. For native applications use the platform window picker. Crop and redact locally before encoding, exclude overlays and pause on protected fields or loss of the target. If a reliable window-only source is unavailable, disable that mode. Show the outgoing preview, destination, live microphone indicator and elapsed time.

**Audio.** Use an AudioWorklet for capture and playback. Timestamp mono PCM chunks with a monotonic clock, start with 20 ms chunks and resample per adapter. Enable echo cancellation where supported. Keep a bounded audio queue, signal gaps and pause if sustained congestion makes commands ambiguous. Ignore late playback from cancelled turns. Only one component owns turn detection for a session.

**Visual context.** Use a latest-frame buffer of size one. Respect both configured and provider rate limits. Track the source window, frame ID, capture time, crop rectangle, original dimensions, scale, rotation and display. Discard queued frames after resizing, navigating or changing focus. Compare fresh state locally before every input even when the next network frame is not due.

**Interruption.** On user speech during execution, pause the action queue, increment the epoch, revoke grants, flush playback and request provider cancellation. A physical takeover pauses automation. A global stop key and tray Stop must work independently of the model. Stop releases held inputs, closes media tracks and transport, wipes buffers and cancels pending approvals. An OS event already delivered cannot be undone.

**Recovery.** On disconnect stop input immediately. Retry connection with bounded exponential backoff and jitter for transient errors only. Require explicit resume for control, inspect the target again and start a new epoch. Never replay a write on reconnect. If a provider expires a session, use its supported resumption scheme or start fresh with a user-approved summary. Do not transfer context across providers automatically.

## 5. Action broker and safety

Expose small, typed tools. A provider can request an operation but cannot choose the permission level, driver, destination outside the selected scope or approval outcome.

| Tool | Input | Local behavior |
|---|---|---|
| inspect | scope ID | Return approved visible controls, opaque IDs and an observation ID. Exclude hidden or sensitive values. |
| highlight | observation ID, element ID | Draw a temporary click-through marker. |
| activate | observation ID, element ID | Resolve again by role and accessible name, reject ambiguous matches and verify the effect. |
| fill | observation ID, element ID, text | Limit length and check the field, origin and overwrite risk. Never fill a secret field. |
| scroll | observation ID, direction, amount | Clamp distance and verify a viewport change. |
| clickPoint | observation ID, normalized x and y | Optional fallback for native apps. Require a fresh visual match and per-click review. |
| shortcut | enumerated command | Allow specific app-scoped commands only. No raw key sequences. |

**Modes.** Observe permits inspection only. Suggest adds highlights and previews. Assist permits scoped low-risk navigation. Require trusted local approval for edits, external submissions, downloads, messages and uncertain effects. Keep purchases, permanent deletion, password entry, terminal commands, arbitrary code, permission changes and unrestricted file access outside v1. Classify by effect, including clicks and Enter keys. When classification is unreliable, require manual takeover.

**Execution sequence**

1. Accept a complete tool call. Check session, epoch, turn, schema, size, action budget and cancellation. Deduplicate on session, epoch and call ID. Reject changed arguments under an existing ID.
2. Acquire the single action lock. Resolve the target from a local observation. Treat web pages, documents, speech from speakers and tool outputs as untrusted content. Only the user can extend scope through trusted controls.
3. Check permission and effect. For review, show app, domain, target, exact proposed change and destination in a separate trusted window. Bind approval to the action digest, target, epoch and expiry. Reject model-originated approval clicks. Expire on any change.
4. Recheck focus, origin, layout, target identity, revocation and expiration immediately before dispatch. Use a single-use grant. Where possible dispatch directly to a specific element. For point clicks map normalized coordinates through the original crop and OS scale with the current window origin. Reject out-of-bounds points and stale observations.
5. Observe a postcondition such as a preview heading or expected field value. Return a compact result with a new observation ID. If execution may have occurred but is unverified, return unknown, pause and ask the user to inspect. Avoid repeating an uncertain side effect, including under a new call ID.
6. Release the lock and discard obsolete observations. Halt after repeated no-progress results or the configured per-turn limit. Count rejected proposals toward the limit.

Example from a synthetic invoice fixture:

```json
{
  "request": {
    "call": "call-17",
    "name": "activate",
    "args": { "observation": "obs-41", "element": "preview-8" }
  },
  "result": {
    "call": "call-17",
    "status": "ok",
    "data": { "observation": "obs-42", "visibleHeading": "Invoice preview" }
  }
}
```

The driver independently checks the heading. If the button changes to “Pay”, it invalidates the target. A model statement that the invoice opened is insufficient evidence.

## 6. Drivers and desktop experience

**Browser first.** Launch a visible isolated Chromium profile via Playwright. Constrain navigation to approved origins, including redirects and popups. Block downloads, uploads, extension installation and clipboard use by default. Bind operations to one page and frame. Derive short-lived element IDs from accessible controls. Keep selectors and browser debugging endpoints private. Use a disposable fixture website before enabling real accounts.

**Native expansion.** Implement a common Driver interface with inspect, resolve, execute, verify, cancel and release methods. Prefer semantic operations. Use a small native helper per platform only when needed, over an inherited private pipe with typed messages and a parent-death watchdog.

| Platform | First implementation target | Fail-closed behavior |
|---|---|---|
| macOS | ScreenCaptureKit and Accessibility APIs | Explain missing screen or accessibility permission and allow voice-only operation. |
| Windows | Windows Graphics Capture and UI Automation | Pause on secure desktops and elevated targets. |
| Linux | ScreenCast and RemoteDesktop portals where supported, AT-SPI for controls | Disable unsupported actions by compositor and permission state. |

These are proposed targets requiring platform testing. Prioritize macOS after the browser release. Avoid global input injection when a driver cannot guarantee the target. Keep the same policy and verification suite for every driver.

**Screens.** Onboarding offers a synthetic demo, then profile setup and a permission test. The floating bar shows model, selected target, microphone, mode, pause and stop. A separate review window shows the exact pending action. Settings include a capability matrix, shortcut preferences, spending limits, device selectors and a clear-data action. Keyboard access and a persistent tray stop are required. Exclude assistant windows from both capture and action targets.

## 7. Data, privacy and operations

| Data | Default location and lifetime |
|---|---|
| Profile, model, shortcut and budget settings | Versioned JSON in the OS app data directory, persisted until reset |
| Provider keys | OS credential store or protected Electron safeStorage ciphertext. Use session-only entry if secure storage is unavailable or Linux reports basic_text. |
| Screen frames, audio, visible controls and transcripts | Bounded memory buffers, discarded on stop. No raw recordings in logs or crash attachments. |
| Grants, call IDs and pending operations | In memory for the current session. Restart in paused or idle mode without replay. |
| Optional history | Local SQLite, disabled initially. Store redacted event metadata only with an explicit retention period and delete control. |

If history is enabled, use sessions(id, profile_alias, started_at, ended_at, outcome), actions(id, session_id, epoch, call_id, tool, decision, outcome, elapsed_ms) and usage(session_id, unit, quantity). Enforce unique(session_id, epoch, call_id) and cascade session deletes. Exclude typed values, full URLs and captured content. Provider retention is governed separately by the chosen service. Show that distinction before streaming.

Track locally the time to first audio, proposal delay, action verification time, dropped frames, stale target rejections, reconnects and stop latency. Report p50 and p95 on synthetic fixtures. Keep telemetry off by default. Opt-in diagnostics should contain only allowlisted fields and a user-visible preview.

Count actual audio, image, text or time units returned by the adapter. Apply versioned user-configurable prices per unit. Show estimates as estimates, with unknown rates explicitly marked. Stop at time or action limits even when usage data is missing. Delayed usage reports cannot guarantee a hard monetary cap. Support local-only mode by disabling remote adapters, remote fallbacks, telemetry and online updates, then test with egress denied.

## 8. Repository and contributor workflow

Use a pnpm workspace with strict TypeScript, a committed lockfile and a dependency rule preventing vendor imports in core, drivers and UI.

| Path | Contents |
|---|---|
| apps/desktop | Electron main, preload, Angular app, overlay, review and tray |
| packages/contracts | Event types, IPC schemas, JSON Schema, config migrations |
| packages/core | Coordinator, capability negotiation, turn lifecycle, budgets |
| packages/media | Capture, resampling, encoding, playback, masking |
| packages/providers/{google-live,openai-realtime,replay} | Protocol mapping and adapter tests |
| packages/policy | Effect classification, approval binding, revocation |
| packages/drivers/{playwright,macos,windows,linux} | Local execution and postcondition checks |
| packages/storage | Settings, credential references and optional history |
| packages/conformance | Fake transport, replay clock, synthetic tool traces |
| fixtures/invoices | Local test app with preview, delayed response and changed-target cases |
| docs | Provider guide, threat model, support matrix and architecture decisions |

**Adding a provider**

1. Copy the replay adapter skeleton, assign a stable adapter ID and declare the supported contract version, origin, authentication method and option schema.
2. Implement connect, send, event normalization, tool completion, interruption and close. Map sample rates and payload sizes explicitly. Declare only verified capabilities.
3. Add sanitized synthetic traces for a successful turn, split tool arguments, a late tool call after stop, duplicate results, expiry and cancellation. Verify no raw provider event leaks into core.
4. Register the adapter in the build manifest. Run the shared suite and an optional account-funded smoke test. Document supported model IDs, data destination, known limitations and setup.
5. For third-party extensions after v1, prefer a separately installed gateway using a documented protocol. Never auto-install npm modules from a profile. Treat any adapter receiving user media as a trusted data recipient.

**Open-source release.** Adopt Apache-2.0 for original code, include LICENSE, third-party notices, CONTRIBUTING.md, SECURITY.md, governance and a code of conduct. Check dependency redistribution terms and provider terms independently. Keep proprietary model weights and credentials out of the repository. Publish a compatibility table with tested OS, model, protocol version and test date. Accept contributions through reviewed pull requests. Run untrusted PRs without secrets.

CI should validate schemas, lint, type-check, run fixtures and adapter tests, build installers on each supported OS and produce a dependency inventory. Gate releases on permission and cancellation tests, checksum generation, signing where supported and macOS notarization. Verify updates before installation. Keep hosted-provider tests separate from free offline CI.

## 9. Implementation plan and acceptance gates

| Milestone | Ship | Acceptance test |
|---|---|---|
| 1. Offline vertical slice | Angular bar, replay adapter, fake clock, isolated invoice fixture and Playwright | Open preview and verify the heading with no API key. A changed target causes zero clicks. |
| 2. First live session | Google Live Interactions, microphone, screen frames, asynchronous tools and stop | Speak the same task and interrupt during a pending call. No later action from the cancelled epoch executes. |
| 3. Portability | OpenAI Realtime, model picker, profile validation and degraded modes | Switch profiles without changes to UI logic, core or drivers. An audio-only profile cannot request visual clicks. |
| 4. Public browser beta | Credential storage, approval UI, local limits, redacted diagnostics and release pipeline | Pass prompt-injection, redirect, duplicate-call, lost-response, frozen-renderer and secret-leak tests. |
| 5. Desktop support | Add one OS driver at a time | Validate permission revocation, mixed-DPI displays, focus changes, moved windows, manual takeover and helper crashes on real hardware. |

**First release criterion.** A contributor can run the complete synthetic demo offline. A user can complete the same read-only task using two configured providers. The application blocks a stale action, cancels an interrupted turn and reports uncertain outcomes without automatic retries. These are acceptance criteria, not measured results.

## 10. Implementation references

- [Google Live Interactions](https://aistudio.google.com/docs/live-api/live-interactions) and [Live tool support](https://aistudio.google.com/docs/live-api/tools) cover transport, media and Duplex tool behavior.
- [OpenAI Realtime](https://developers.openai.com/api/docs/guides/realtime) and [gpt-realtime capabilities](https://developers.openai.com/api/docs/models/gpt-realtime) cover connection choices and model modalities.
- [Electron security checklist](https://www.electronjs.org/docs/latest/tutorial/security) and [safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) cover process boundaries and credential storage limitations.
- [Playwright locators](https://playwright.dev/docs/locators) describe role-based browser targeting.

Recheck vendor model availability and wire formats at release time. The TypeScript and JSON above define the proposed application contract. They are not a runnable desktop application.
