const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  dialog,
  safeStorage,
  desktopCapturer,
  globalShortcut,
  ipcMain,
  nativeImage,
} = require("electron");
const WebSocket = require("ws");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { randomUUID } = require("node:crypto");
const Runtime = require("./runtime.cjs");
const { launcher } = require("./apps.cjs");
const { shell } = require("electron");
const Browser = require("./browser.cjs");
const { profiles, validate } = require("./protocol.cjs");
const ui = path.join(__dirname, "../ui/index.html");
const localOnly = process.env.AURA_LOCAL_ONLY === "1";
app.setName("Aura");
let win, tray, active, shortcut, normalBounds, preview;
const file = () => path.join(app.getPath("userData"), "aura-v1.json");
function load() {
  try {
    const data = JSON.parse(fs.readFileSync(file(), "utf8"));
    if (data.version === 1) return data;
  } catch {}
  return { version: 1, models: {}, keys: {} };
}
function secure() {
  return (
    safeStorage.isEncryptionAvailable() &&
    (process.platform !== "linux" ||
      !["basic_text", "unknown"].includes(
        safeStorage.getSelectedStorageBackend(),
      ))
  );
}
function configure(p) {
  const data = load();
  if (["google", "openai"].includes(p.provider)) {
    if (!p.key && secure() && data.keys[p.provider])
      p.key = safeStorage.decryptString(
        Buffer.from(data.keys[p.provider], "base64"),
      );
    if (!p.key) throw Error("Missing key");
    if (p.remember && secure())
      data.keys[p.provider] = safeStorage
        .encryptString(p.key)
        .toString("base64");
    else delete data.keys[p.provider];
  }
  data.models[p.provider] = p.model;
  data.minutes = p.minutes;
  fs.writeFileSync(file() + ".tmp", JSON.stringify(data), { mode: 0o600 });
  fs.renameSync(file() + ".tmp", file());
}
function trusted(e) {
  return (
    win &&
    !win.isDestroyed() &&
    e.sender === win.webContents &&
    e.senderFrame === win.webContents.mainFrame &&
    e.senderFrame?.url === pathToFileURL(ui).href
  );
}
function handle(name, fn) {
  ipcMain.handle(name, async (e, ...args) => {
    if (!trusted(e)) throw Error("Access denied");
    try {
      return await fn(...args);
    } catch {
      return null;
    }
  });
}
function stop(reason) {
  active?.stop(reason);
  preview = null;
}
function publish(event) {
  if (win && !win.isDestroyed()) win.webContents.send("event", event);
}
async function review(link, signal) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(cancel, 30000);
  try {
    win.show();
    const { response } = await dialog.showMessageBox(win, {
      type: "question",
      buttons: ["Cancel", "Open once"],
      cancelId: 0,
      defaultId: 0,
      noLink: true,
      signal: controller.signal,
      message: link.app
        ? "Allow Aura to open this Mac app once?"
        : "Allow one navigation in Aura’s isolated browser?",
      detail: link.app
        ? link.app +
          "\n\nOnly launches or focuses the application. No commands or files are passed."
        : "Destination\n" +
          (link.url.startsWith("file:")
            ? "Sample workspace / Invoice preview"
            : link.url) +
          "\n\nPage label (untrusted)\n" +
          link.label.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, " ") +
          "\n\nA site may change data when a link opens. Approve only if you trust the destination.",
    });
    return response === 1 && !signal.aborted && !controller.signal.aborted;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}
handle("settings", () => {
  const data = load();
  return {
    macApps: process.platform === "darwin",
    profiles: Object.entries(profiles)
      .filter(([id]) => !localOnly || ["demo", "local"].includes(id))
      .map(([id, p]) => ({
        ...p,
        id,
        model: data.models[id] || p.model,
        saved: !!data.keys[id] && secure(),
      })),
    minutes: data.minutes || 15,
    secure: secure(),
    localOnly,
    shortcut,
  };
});
handle("clear", () => {
  stop();
  fs.rmSync(file(), { force: true });
  fs.rmSync(file() + ".tmp", { force: true });
  return true;
});
handle("start", async (raw) => {
  if (active) return false;
  if (!raw || typeof raw.provider !== "string") return false;
  const p = validate(raw, localOnly);
  configure(p);
  const runtime = new Runtime(p, {
    review,
    launch: launcher((file) => shell.openPath(file), review),
    createBrowser: (profile, close) => new Browser(profile, close),
    connect: (url, headers) =>
      new WebSocket(url, {
        headers,
        followRedirects: false,
        maxPayload: 2 * 1024 * 1024,
        handshakeTimeout: 15000,
        perMessageDeflate: false,
      }),
    emit: (event) => {
      if (active !== runtime) return;
      if (event.kind === "stopped") {
        active = null;
        preview = null;
      }
      if (event.kind === "ready") win.show();
      if (event.kind === "microphone" || event.kind === "stopped")
        tray.setToolTip(event.on ? "Aura · Microphone on" : "Aura");
      publish(event);
    },
  });
  active = runtime;
  try {
    await runtime.start();
    if (runtime.wire) runtime.wire.headers = {};
    p.key = "";
    return true;
  } catch {
    runtime.stop("Could not open workspace or connection.");
    return false;
  }
});
ipcMain.on("stop", (e) => {
  if (trusted(e)) stop();
});
ipcMain.on("input", (e, message) => {
  const run = active;
  if (!trusted(e) || !run || !message) return;
  if (message.type === "text" && message.ticket) {
    if (
      preview?.ticket !== message.ticket ||
      preview.run !== run ||
      Date.now() > preview.until
    ) {
      run.stop("Image preview expired.");
      return;
    }
    run.image = preview.data;
    preview = null;
  }
  run.input(message).catch(() => run.stop("Input failed."));
});
async function sources(size) {
  const items = await desktopCapturer.getSources({
    types: ["window"],
    thumbnailSize: size,
  });
  const own = new Set(
    BrowserWindow.getAllWindows().map(
      (w) => w.getMediaSourceId().split(":")[1],
    ),
  );
  return items.filter(
    (item) => item.id.startsWith("window:") && !own.has(item.id.split(":")[1]),
  );
}
handle("windows", async () => {
  if (!active?.ready || !active.wire) return [];
  return [
    ...(active.driver ? [{ id: "workspace", name: "Isolated browser" }] : []),
    ...(await sources({ width: 0, height: 0 }).catch(() => [])).map(
      ({ name, id }) => ({ name, id }),
    ),
  ];
});
handle("preview", async (id) => {
  const run = active;
  if (!run?.ready || !run.wire) return null;
  const image =
    id === "workspace"
      ? await run.driver.capture()
      : (await sources({ width: 1280, height: 800 })).find(
          (item) => item.id === id,
        )?.thumbnail;
  if (!image || image.isEmpty() || active !== run) return null;
  const data = (
    image.getSize().width > 1280 ? image.resize({ width: 1280 }) : image
  )
    .toJPEG(75)
    .toString("base64");
  if (data.length > 1800000) return null;
  const ticket = randomUUID();
  preview = { ticket, data, run, until: Date.now() + 30000 };
  setTimeout(() => {
    if (preview?.ticket === ticket) preview = null;
  }, 30000);
  return { ticket, src: "data:image/jpeg;base64," + data };
});
ipcMain.on("compact", (e, value) => {
  if (!trusted(e) || typeof value !== "boolean") return;
  if (value && !normalBounds) {
    normalBounds = win.getBounds();
    win.setMinimumSize(440, 120);
    win.setSize(480, 150);
    win.setAlwaysOnTop(true);
  } else if (!value && normalBounds) {
    win.setAlwaysOnTop(false);
    win.setMinimumSize(640, 620);
    win.setBounds(normalBounds);
    normalBounds = null;
  }
});
app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 990,
    height: 830,
    minWidth: 640,
    minHeight: 620,
    backgroundColor: "#f7f7fc",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  const web = win.webContents;
  web.setWindowOpenHandler(() => ({ action: "deny" }));
  web.on("will-navigate", (e) => e.preventDefault());
  web.on("did-start-navigation", () => stop());
  web.on("render-process-gone", () => stop());
  win.on("unresponsive", () => {
    stop();
    win.destroy();
  });
  win.on("close", () => stop());
  win.on("closed", () => app.quit());
  web.session.setPermissionRequestHandler((sender, permission, cb, details) =>
    cb(
      sender === web &&
        permission === "media" &&
        details.mediaTypes?.length === 1 &&
        details.mediaTypes[0] === "audio" &&
        !!active?.wire,
    ),
  );
  web.session.setPermissionCheckHandler(
    (sender, permission, _origin, details) =>
      sender === web &&
      permission === "media" &&
      details.mediaType === "audio" &&
      !!active?.wire,
  );
  shortcut = globalShortcut.register("CommandOrControl+Shift+Escape", () =>
    stop(),
  );
  const pixels = Buffer.alloc(16 * 16 * 4);
  for (let i = 0; i < 256; i++) {
    const r = Math.hypot((i % 16) - 7.5, Math.floor(i / 16) - 7.5);
    if (r > 3 && r < 8) pixels.set([235, 90, 112, 255], 4 * i);
  }
  tray = new Tray(
    nativeImage.createFromBitmap(pixels, { width: 16, height: 16 }),
  );
  tray.setToolTip("Aura");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Show Aura", click: () => win.show() },
      { label: "Stop session", click: () => stop() },
      { label: "Quit", click: () => app.quit() },
    ]),
  );
  win.loadFile(ui);
});
app.on("will-quit", () => {
  stop();
  globalShortcut.unregisterAll();
});
app.on("window-all-closed", () => app.quit());
