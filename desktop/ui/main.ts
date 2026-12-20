import "zone.js";
import { Component, NgZone, HostListener, NgModule } from "@angular/core";

import { BrowserModule, platformBrowser } from "@angular/platform-browser";
import { AudioEngine } from "./audio";
interface Profile {
  id: string;
  model: string;
  label: string;
  origin: string;
  saved: boolean;
}
interface Config {
  macApps: boolean;
  profiles: Profile[];
  minutes: number;
  secure: boolean;
  localOnly: boolean;
  shortcut: boolean;
}
interface Snapshot {
  ticket: string;
  src: string;
}
interface Source {
  id: string;
  name: string;
}
type Message =
  | { kind: "ready"; rate: number; duplex: boolean }
  | { kind: "stopped"; reason: string }
  | { kind: "caption"; role: string; text: string }
  | { kind: "audio"; data: string }
  | { kind: "interrupt" }
  | { kind: "done" };
declare const aura: {
  settings(): Promise<Config>;
  start(p: object): Promise<boolean>;
  stop(): void;
  send(message: object): void;
  clear(): Promise<boolean>;
  windows(): Promise<Source[] | null>;
  preview(id: string): Promise<Snapshot | null>;
  listen(cb: (e: Message) => void): void;
  compact(value: boolean): void;
};
declare function startArt(state: App): void;
@Component({
  selector: "aura-root",
  standalone: false,
  templateUrl: "./main.html",
})
class App {
  config?: Config;
  selected: Profile = {
    id: "demo",
    model: "invoice-demo",
    label: "Offline replay",
    origin: "No network",
    saved: false,
  };
  model = this.selected.model;
  mode = "Suggest";
  target = "invoice";
  url = "";
  key = "";
  remember = false;
  minutes = 15;
  active = false;
  connecting = false;
  busy = false;
  compact = false;
  animations = true;
  handsFree = false;
  allowApps = false;
  muted = false;
  sharing = false;
  toggleMute() {
    this.muted = !this.muted;
    this.audio.mute(this.muted);
  }
  share(value: boolean) {
    this.dialog = "";
    this.sharing = value;
    this.image = undefined;
    aura.send({ type: "share", data: value });
  }
  rate = 0;
  duplex = false;
  prompt = "";
  status = "Ready when you are";
  seconds = 0;
  timer?: number;
  lines: { role: string; text: string }[] = [];
  dialog = "";
  sources: Source[] = [];
  image?: Snapshot;
  mic: "off" | "starting" | "on" = "off";
  audio = new AudioEngine();
  generation = 0;
  constructor(private zone: NgZone) {
    aura.listen((message) => zone.run(() => this.receive(message)));
    void this.load();
  }
  async load() {
    const config = (this.config = await aura.settings());
    if (!config) {
      this.status = "Settings unavailable";
      return;
    }
    this.minutes = config.minutes;
    this.choose(
      config.profiles.find((p) => p.id === this.selected.id) ||
        config.profiles[0],
    );
  }
  ngAfterViewInit() {
    this.zone.runOutsideAngular(() => startArt(this));
  }
  choose(p: Profile) {
    this.selected = p;
    this.handsFree = false;
    this.allowApps = false;
    this.model = p.model;
    this.key = "";
    this.remember = p.saved;
    this.target = p.id === "demo" ? "invoice" : "none";
    this.mode = "Suggest";
    this.url = "";
    this.prompt = "";
    this.image = undefined;
  }
  get elapsed() {
    return (
      Math.floor(this.seconds / 60) +
      ":" +
      String(this.seconds % 60).padStart(2, "0")
    );
  }
  get locked() {
    return this.active || this.connecting;
  }
  get demo() {
    return this.selected.id === "demo";
  }
  async start() {
    if (this.locked) return;
    const generation = ++this.generation;
    this.dialog = "";
    this.lines = [];
    this.connecting = true;
    this.status = "Connecting…";
    try {
      if (!this.demo) await this.audio.enable();
      if (generation !== this.generation) return;
      const request = {
        provider: this.selected.id,
        model: this.model.trim(),
        mode: this.mode,
        target: this.target,
        url: this.url.trim(),
        minutes: this.minutes,
        key: this.key.trim(),
        remember: this.remember,
        handsFree: this.handsFree,
        allowApps: this.allowApps,
      };
      this.key = "";
      const ok = await aura.start(request);
      if (!ok && generation === this.generation)
        this.stop(
          "Check the credentials, model ID, duration and workspace address.",
        );
    } catch {
      this.stop("Could not start the session.");
    }
  }
  receive(e: Message) {
    if (e.kind === "stopped") {
      this.finish(e.reason);
      return;
    }
    if (!this.locked) return;
    if (e.kind === "ready") {
      this.connecting = false;
      this.active = true;
      this.rate = e.rate;
      this.duplex = e.duplex;
      this.status = this.demo ? "Replay ready" : "Connected";
      if (this.handsFree && e.rate) void this.talk();
      this.seconds = 0;
      this.timer = window.setInterval(() => this.seconds++, 1000);
      return;
    }
    if (e.kind === "interrupt") this.audio.flush();
    if (e.kind === "done" || e.kind === "interrupt") {
      this.busy = false;
      this.status = this.handsFree
        ? this.mic === "on"
          ? "Listening"
          : "Mic paused"
        : "Ready";
      return;
    }
    if (e.kind === "caption") this.append(e.role, e.text);
    if (e.kind === "audio" && !this.muted) {
      try {
        this.audio.play(e.data);
      } catch {
        this.stop("Playback interrupted.");
      }
    }
  }
  append(role: string, text: string) {
    const last = this.lines[this.lines.length - 1];
    if (last?.role === role) last.text = (last.text + text).slice(-8000);
    else
      this.lines = [
        ...this.lines.slice(-19),
        { role, text: text.slice(-8000) },
      ];
  }
  send(text = this.prompt) {
    if (
      !this.active ||
      this.busy ||
      !text.trim() ||
      this.duplex ||
      (!this.handsFree && this.mic !== "off")
    )
      return;
    this.append("You", text);
    this.busy = true;
    this.status = "Working…";
    aura.send({ type: "text", text, ticket: this.image?.ticket });
    this.image = undefined;
    this.prompt = "";
  }
  async talk() {
    if (!this.active || this.busy || this.mic !== "off" || !this.rate) return;
    const generation = this.generation;
    this.mic = "starting";
    const fail = () => {
      if (generation === this.generation)
        this.stop("Microphone unavailable. Check system permissions.");
    };
    try {
      await this.audio.capture(
        this.rate,
        () => {
          this.mic = "on";
          this.status = this.handsFree ? "Listening" : "Microphone on";
          aura.send({ type: "begin" });
        },
        (data) => {
          if (this.mic === "on") aura.send({ type: "audio", data });
        },
        fail,
      );
    } catch {
      if (String(this.mic) !== "off") fail();
    }
  }
  release() {
    if (this.mic === "off") return;
    this.audio.release();
    if (this.mic === "on") {
      if (!this.handsFree) this.busy = !this.duplex;
      this.status = this.handsFree ? "Mic paused" : "Microphone off";
      aura.send({ type: "end" });
    }
    this.mic = "off";
  }
  async windows() {
    const generation = this.generation;
    this.dialog = "Attach a window";
    this.sources = [];
    const list = await aura.windows();
    if (generation === this.generation) this.sources = list || [];
  }
  async preview(id: string) {
    const generation = this.generation;
    const image = await aura.preview(id);
    if (generation !== this.generation || this.dialog !== "Attach a window")
      return;
    this.image = image || undefined;
    this.dialog = "";
    if (!image)
      this.status =
        "Cannot capture that window. Check screen recording permission.";
  }
  toggle() {
    this.compact = !this.compact;
    aura.compact(this.compact);
  }
  toggleMic() {
    if (this.mic === "off") void this.talk();
    else this.release();
  }
  @HostListener("window:blur") blur() {
    if (!this.handsFree) this.release();
  }
  @HostListener("window:keydown.escape") escape() {
    if (this.dialog && !this.locked) {
      this.dialog = "";
      this.key = "";
      return;
    }
    this.stop();
  }
  stop(reason = "Session stopped.") {
    aura.stop();
    this.finish(reason);
  }
  finish(reason: string) {
    this.generation++;
    clearInterval(this.timer);
    this.audio.close();
    this.muted = this.sharing = false;
    this.mic = "off";
    this.active = this.connecting = this.busy = this.duplex = false;
    this.image = undefined;
    this.dialog = this.key = this.prompt = "";
    this.sources = [];
    this.lines = [];
    this.status = reason;
    if (this.compact) this.toggle();
    void this.load();
  }
  async forget() {
    await aura.clear();
    await this.load();
    this.dialog = "";
    this.status = "Saved settings cleared";
  }
}
@NgModule({ imports: [BrowserModule], declarations: [App], bootstrap: [App] })
class DesktopModule {}
platformBrowser().bootstrapModule(DesktopModule, { ngZone: "zone.js" });
