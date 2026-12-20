const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("aura", {
  settings: () => ipcRenderer.invoke("settings"),
  start: (profile) => ipcRenderer.invoke("start", profile),
  clear: () => ipcRenderer.invoke("clear"),
  windows: () => ipcRenderer.invoke("windows"),
  preview: (id) => ipcRenderer.invoke("preview", id),
  send: (message) => ipcRenderer.send("input", message),
  stop: () => ipcRenderer.send("stop"),
  compact: (value) => ipcRenderer.send("compact", value),
  listen: (callback) =>
    ipcRenderer.on("event", (_, message) => callback(message)),
});
