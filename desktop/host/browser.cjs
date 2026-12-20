const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { randomUUID } = require("node:crypto");
const { BrowserWindow, session } = require("electron");
const fixture = (name) =>
  pathToFileURL(path.join(__dirname, "../fixtures", name + ".html")).href;
// Fixed code, executed in an isolated world. No provider strings are interpolated.
function observe(highlight) {
  const links = [];
  for (const a of document.querySelectorAll("a[href]")) {
    const r = a.getBoundingClientRect(),
      s = getComputedStyle(a);
    const label = a.innerText.trim().slice(0, 100);
    if (
      !label ||
      s.visibility !== "visible" ||
      s.opacity === "0" ||
      a.hasAttribute("download") ||
      r.width <= 0 ||
      r.height <= 0 ||
      r.top < 0 ||
      r.left < 0 ||
      r.right > innerWidth ||
      r.bottom > innerHeight ||
      !a.contains(
        document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
      )
    )
      continue;
    if (links.length === highlight) {
      const outline = a.style.outline;
      a.style.outline = "4px solid #7653ef";
      setTimeout(() => (a.style.outline = outline), 3000);
    }
    links.push({
      label,
      url: a.href.length <= 2048 ? a.href : "",
      rect: [r.x, r.y, r.width, r.height],
    });
    if (links.length === 30) break;
  }
  return {
    url: location.href,
    heading: document.querySelector("h1")?.innerText.slice(0, 200),
    text: document.body.innerText.slice(0, 2400),
    links,
  };
}
class Browser {
  constructor(p, onClose) {
    this.demo = p.target === "invoice";
    this.start = this.demo ? fixture("index") : p.url;
    this.origin = new URL(this.start).origin;
    const isolated = session.fromPartition("aura-" + randomUUID());
    isolated.setPermissionRequestHandler((_w, _p, cb) => cb(false));
    isolated.setPermissionCheckHandler(() => false);
    isolated.on("will-download", (e) => e.preventDefault());
    isolated.webRequest.onBeforeRequest((details, cb) => {
      const allowed =
        details.method === "GET" &&
        (details.resourceType === "mainFrame"
          ? details.url === this.expected
          : ["image", "stylesheet", "font"].includes(details.resourceType) &&
            !this.demo &&
            new URL(details.url).origin === this.origin);
      cb({ cancel: !allowed });
    });
    this.partition = isolated;
    this.win = new BrowserWindow({
      width: 900,
      height: 680,
      autoHideMenuBar: true,
      webPreferences: {
        session: isolated,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        javascript: false,
        devTools: false,
        webgl: false,
      },
    });
    this.web = this.win.webContents;
    this.web.setWindowOpenHandler(() => ({ action: "deny" }));
    for (const event of [
      "will-navigate",
      "will-redirect",
      "will-attach-webview",
    ])
      this.web.on(event, (e) => e.preventDefault());
    this.win.on("closed", () => {
      isolated.webRequest.onBeforeRequest(null);
      isolated.removeAllListeners("will-download");
      void isolated.clearStorageData().catch(() => {});
      onClose();
    });
  }
  permits(raw) {
    if (this.demo) return raw === fixture("preview");
    try {
      const url = new URL(raw);
      return (
        url.protocol === "https:" &&
        url.origin === this.origin &&
        !url.username &&
        !url.password &&
        !url.search &&
        !url.hash &&
        /^\/[a-z0-9._/-]*$/i.test(url.pathname) &&
        !/(logout|delete|pay|confirm|signout|remove|buy|submit|unsubscribe|download|token)/i.test(
          url.pathname,
        )
      );
    } catch {
      return false;
    }
  }
  async navigate(url) {
    this.expected = url;
    let timer;
    try {
      await Promise.race([
        this.web.loadURL(url),
        new Promise(
          (_, reject) =>
            (timer = setTimeout(() => reject(Error("timeout")), 12000)),
        ),
      ]);
      return await this.inspect();
    } finally {
      clearTimeout(timer);
      this.expected = null;
    }
  }
  inspect(index = -1) {
    if (
      this.web.isLoadingMainFrame() ||
      this.win.isDestroyed() ||
      this.win.isMinimized()
    )
      throw Error("Window unavailable");
    return this.web.executeJavaScriptInIsolatedWorld(1001, [
      { code: "(" + observe.toString() + ")(" + Number(index) + ")" },
    ]);
  }
  async capture() {
    if (
      this.win.isDestroyed() ||
      this.win.isMinimized() ||
      this.web.isLoadingMainFrame()
    )
      throw Error();
    const safe = await this.web.executeJavaScriptInIsolatedWorld(1001, [
      {
        code: '!document.querySelector("input,textarea,[contenteditable],iframe,video")',
      },
    ]);
    if (!safe) throw Error();
    const image = await this.web.capturePage();
    if (image.isEmpty()) throw Error();
    return image;
  }
  highlight(index) {
    this.win.show();
    return this.inspect(index);
  }
  close() {
    if (!this.win.isDestroyed()) this.win.destroy();
  }
}
module.exports = Browser;
