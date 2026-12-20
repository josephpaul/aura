const Broker = require("./broker.cjs");
const { protocol } = require("./protocol.cjs");
class Runtime {
  constructor(p, { emit, review, createBrowser, connect, launch }) {
    this.launch = launch;
    this.p = p;
    this.emit = emit;
    this.review = review;
    this.connect = connect;
    this.createBrowser = createBrowser;
    this.abort = new AbortController();
    this.signal = this.abort.signal;
    this.ready = false;
    this.recording = false;
    this.busy = false;
    this.queue = Promise.resolve();
    this.pending = 0;
  }
  async start() {
    const p = this.p;
    this.deadline = setTimeout(
      () => this.stop("Session time limit reached."),
      p.minutes * 60000,
    );
    if (p.target !== "none") {
      this.driver = this.createBrowser(p, () => this.stop("Workspace closed."));
      await this.driver.navigate(this.driver.start);
      if (this.signal.aborted) return;
    }
    this.broker = new Broker(
      p,
      this.driver,
      this.review,
      this.signal,
      this.launch,
    );
    if (p.provider === "demo") return this.activate();
    this.wire = protocol(p);
    this.handshake = setTimeout(
      () => this.stop("Connection timed out."),
      20000,
    );
    const socket = (this.socket = this.connect(
      this.wire.url,
      this.wire.headers,
    ));
    socket.on("error", () =>
      this.stop("Connection failed. Check network and credentials."),
    );
    socket.on("close", () =>
      this.stop("Disconnected. Start a fresh session to resume."),
    );
    socket.on("open", () => this.send(this.wire.setup));
    socket.on("message", (data) => {
      if (this.signal.aborted) return;
      try {
        this.receive(this.wire.read(JSON.parse(data.toString())));
      } catch {
        this.stop("Invalid provider response.");
      }
    });
  }
  activate() {
    if (this.ready || this.signal.aborted) return;
    clearTimeout(this.handshake);
    this.ready = true;
    this.emit({
      kind: "ready",
      rate: this.wire?.rate || 0,
      duplex: !!this.wire?.duplex,
    });
    if (this.wire?.duplex) {
      const silence = this.wire.audio(Buffer.alloc(1600).toString("base64"));
      this.pulse = setInterval(() => {
        if (!this.recording) this.send(silence);
      }, 50);
    }
  }
  send(...messages) {
    if (this.signal.aborted) return;
    try {
      for (const message of messages) {
        if (this.socket.bufferedAmount > 1024 * 1024) throw Error();
        this.socket.send(JSON.stringify(message));
      }
    } catch {
      this.stop("Stream interrupted.");
    }
  }
  receive(event) {
    if (!event || this.signal.aborted) return;
    if (event.kind === "error")
      return this.stop(
        "Provider ended the session. Check the model ID and permissions.",
      );
    if (event.kind === "ready") return this.activate();
    if (!this.ready) return;
    const listening = this.p.handsFree && this.recording;
    if (event.kind === "interrupt" && this.p.handsFree && !this.pending) {
      this.busy = false;
      clearTimeout(this.turnLimit);
      this.broker.reset();
      this.emit(event);
      return;
    }
    if (event.kind === "interrupt")
      return this.stop("Interrupted. Start a new session to resume.");
    if (event.kind === "calls") {
      if (
        (!listening && !this.busy && !(this.wire.duplex && this.duplexTurn)) ||
        (this.recording && !listening && !this.wire.duplex) ||
        event.calls.length > 12 ||
        this.pending + event.calls.length > 12
      )
        return this.stop("Unexpected tool request.");
      this.pending += event.calls.length;
      this.queue = this.queue
        .then(async () => {
          for (const call of event.calls) {
            if (this.signal.aborted) return;
            if (
              !call ||
              typeof call.id !== "string" ||
              call.id.length > 200 ||
              typeof call.name !== "string" ||
              call.name.length > 50
            )
              throw Error();
            const result = await this.broker.act(call);
            this.pending--;
            if (this.signal.aborted) return;
            if (result.status === "unknown")
              return this.stop(
                "Action could not be verified. Check manually before retrying.",
              );
            this.send(this.wire.result(call, result));
          }
          if (!this.wire.google) this.send({ type: "response.create" });
        })
        .catch(() => this.stop("Invalid tool request."));
      return;
    }
    if (event.kind === "done") {
      if (this.pending || (this.recording && !listening)) return;
      if (listening) this.broker.reset();
      this.busy = false;
      this.duplexTurn = false;
      clearTimeout(this.turnLimit);
    }
    if (
      event.kind === "audio" &&
      (typeof event.data !== "string" || event.data.length > 1500000)
    )
      return this.stop("Invalid audio.");
    if (
      event.kind === "caption" &&
      (typeof event.text !== "string" || event.text.length > 32000)
    )
      return this.stop("Invalid caption.");
    this.emit(event);
  }
  async share(enabled) {
    clearInterval(this.frames);
    if (!enabled || this.signal.aborted) return;
    if (!this.wire?.google || !this.driver) throw Error();
    let capturing = false;
    const frame = async () => {
      if (capturing || this.signal.aborted) return;
      capturing = true;
      try {
        const image = await this.driver.capture();
        if (this.signal.aborted || this.frames !== timer) return;
        const data = image
          .resize({ width: Math.min(image.getSize().width, 1280) })
          .toJPEG(65)
          .toString("base64");
        if (data.length > 1500000) throw Error();
        this.send(this.wire.frame(data));
      } catch {
        if (this.frames === timer)
          this.stop(
            "Sharing stopped. Workspace unavailable or contains input fields.",
          );
      } finally {
        capturing = false;
      }
    };
    const timer = (this.frames = setInterval(frame, 1100));
  }
  async input({ type, text, data }) {
    if (!this.ready || this.signal.aborted) return;
    if (type === "share") {
      if (data === false) {
        clearInterval(this.frames);
        this.frames = null;
        return;
      }
      if (data === true) await this.share(true);
      return;
    }
    if (type === "audio") {
      if (
        !this.recording ||
        !(data instanceof Uint8Array) ||
        !data.length ||
        data.length > 8192 ||
        data.length % 2
      )
        return;
      this.bytes += data.length;
      this.send(this.wire.audio(Buffer.from(data).toString("base64")));
      return;
    }
    if (type === "end" && this.recording) {
      this.recording = false;
      clearTimeout(this.micLimit);
      this.emit({ kind: "microphone", on: false });
      if (this.p.handsFree) {
        this.send(...this.wire.end);
        if (this.pending) this.stop("Review cancelled when microphone paused.");
        return;
      }
      if (this.bytes < this.wire.rate / 5)
        return this.stop("Hold the microphone longer to speak.");
      this.send(...this.wire.end);
      if (this.wire.duplex) this.busy = false;
      else
        this.turnLimit = setTimeout(() => this.stop("Turn timed out."), 90000);
      return;
    }
    if (this.pending && type === "begin")
      return this.stop("Interrupted during review.");
    if (
      this.busy ||
      (this.recording && !(this.p.handsFree && type === "text")) ||
      this.pending
    )
      return;
    if (type === "begin" && this.wire) {
      this.broker.reset();
      this.recording = true;
      this.emit({ kind: "microphone", on: true });
      if (this.p.handsFree) return;
      this.busy = true;
      this.duplexTurn = this.wire.duplex;
      this.micLimit = setTimeout(
        () => this.stop("Microphone time limit reached."),
        60000,
      );
      this.bytes = 0;
      this.send(...this.wire.begin);
      return;
    }
    if (
      type !== "text" ||
      typeof text !== "string" ||
      text.length > 4000 ||
      !text.trim() ||
      this.wire?.duplex
    )
      return;
    this.busy = true;
    this.broker.reset();
    if (this.wire) {
      this.turnLimit = setTimeout(() => this.stop("Turn timed out."), 90000);
      this.send(...this.wire.text(text, this.frames ? null : this.image));
      this.image = null;
      return;
    }
    const reply = await this.replay(text);
    if (!this.signal.aborted) {
      this.emit({ kind: "caption", text: reply, role: "Aura" });
      this.receive({ kind: "done" });
    }
  }
  async replay(text) {
    const act = (name, args) =>
      this.broker.act({ name, args, id: require("node:crypto").randomUUID() });
    const page = await act("inspect", {});
    if (page.status !== "ok")
      return "Select the invoice workspace to try replay.";
    if (this.p.mode === "Observe" || !/open|preview|highlight/i.test(text))
      return page.text;
    const link = page.links.find(
      (item) => item.label === "Preview latest invoice",
    );
    if (!link) return page.text;
    const name =
      this.p.mode === "Suggest" || /highlight/i.test(text)
        ? "highlight"
        : "activate";
    const result = await act(name, {
      observation: page.observation,
      element: link.element,
    });
    if (result.status === "unknown") {
      this.stop("Could not verify the result.");
      return "";
    }
    if (result.status !== "ok") return "No navigation approved.";
    return name === "highlight"
      ? "Highlighted the latest invoice."
      : result.heading + " · verified";
  }
  stop(reason = "Session stopped.") {
    if (this.signal.aborted) return;
    this.abort.abort();
    this.ready = false;
    this.image = null;
    for (const timer of [
      this.deadline,
      this.handshake,
      this.pulse,
      this.frames,
      this.micLimit,
      this.turnLimit,
    ])
      clearTimeout(timer);
    if (this.socket) {
      try {
        if (this.socket.readyState === 1) {
          this.socket.send(
            JSON.stringify(
              this.wire.google
                ? { event_type: "interaction.cancel" }
                : { type: "response.cancel" },
            ),
          );
          this.socket.close();
        } else this.socket.terminate();
      } catch {
        this.socket.terminate();
      }
    }
    this.driver?.close();
    this.emit({ kind: "stopped", reason });
  }
}
module.exports = Runtime;
