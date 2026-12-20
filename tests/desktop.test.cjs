const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const {
  protocol,
  validate,
  toolsFor,
} = require("../desktop/host/protocol.cjs");
const Runtime = require("../desktop/host/runtime.cjs");
const Broker = require("../desktop/host/broker.cjs");
const base = {
  provider: "demo",
  model: "invoice-demo",
  target: "invoice",
  mode: "Assist",
  minutes: 1,
  key: "",
  url: "",
  remember: false,
};
function driver() {
  return {
    start: "index",
    url: "index",
    writes: 0,
    label: "Preview latest invoice",
    async inspect() {
      return {
        text: "Sample",
        heading: "Invoices",
        url: this.url,
        links: [{ url: "preview", label: this.label }],
      };
    },
    permits: (url) => url === "preview",
    async navigate(url) {
      this.url = url;
      if (url === "preview") this.writes++;
      return { url, heading: "Invoice preview" };
    },
    close() {
      this.closed = true;
    },
  };
}
function harness(t, provider = "demo", review = async () => true) {
  const events = [],
    sent = [],
    browser = driver(),
    socket = new EventEmitter();
  Object.assign(socket, {
    readyState: 1,
    send: (data) => sent.push(JSON.parse(data)),
    close: () => socket.emit("close"),
  });
  const runtime = new Runtime(
    { ...base, provider },
    {
      emit: (e) => events.push(e),
      review,
      createBrowser: () => browser,
      connect: () => socket,
    },
  );
  t.after(() => runtime.stop());
  return {
    runtime,
    browser,
    events,
    sent,
    socket,
    receive: (data) => socket.emit("message", JSON.stringify(data)),
  };
}
test("no cloud credentials forwarded to local profiles", () => {
  const p = validate({ ...base, provider: "local", key: "private" });
  assert.equal(p.key, "");
  assert.deepEqual(protocol(p).headers, {});
  assert.throws(() => validate({ ...base, provider: "google" }, true));
  assert.throws(() => validate({ ...base, mode: "admin" }));
  for (const url of ["file:///tmp", "http://bad", "https://name:key@host/"])
    assert.throws(() => validate({ ...base, target: "web", url }));
});
test("restrict tools by target and permissions", () => {
  assert.deepEqual(toolsFor({ ...base, target: "none" }), []);
  assert.deepEqual(
    toolsFor({ ...base, mode: "Observe" }).map((x) => x.name),
    ["inspect"],
  );
  assert.deepEqual(
    toolsFor({ ...base, mode: "Suggest" }).map((x) => x.name),
    ["inspect", "highlight"],
  );
});
test("replay opens and verifies the invoice", async (t) => {
  const { runtime, browser, events } = harness(t);
  await runtime.start();
  await runtime.input({ type: "text", text: "Open preview" });
  assert.equal(browser.writes, 1);
  assert.match(events[1].text, /verified/);
});
for (const reason of [
  "stale",
  "cancelled",
  "stopped",
  "expired",
  "unknown",
  "duplicate",
]) {
  test("approval boundary: " + reason, async () => {
    const d = driver(),
      controller = new AbortController();
    const broker = new Broker(
      base,
      d,
      async () => {
        if (reason === "stale") d.label = "Pay";
        if (reason === "stopped") controller.abort();
        if (reason === "expired") broker.observation.time -= 46000;
        if (reason === "unknown") d.navigate = async () => ({ url: "error" });
        return reason !== "cancelled";
      },
      controller.signal,
    );
    const { observation } = await broker.act({
      id: "first",
      name: "inspect",
      args: {},
    });
    const req = {
      name: "activate",
      id: "next",
      args: { element: "0", observation },
    };
    const result = await broker.act(req);
    assert.equal(
      result.status,
      reason === "unknown"
        ? "unknown"
        : reason === "duplicate"
          ? "ok"
          : "denied",
    );
    assert.equal((await broker.act(req)).status, "denied");
    assert.equal(d.writes, reason === "duplicate" ? 1 : 0);
  });
}
test("stop during review revokes an in-flight call", async (t) => {
  let approve, entered;
  const wait = new Promise((resolve) => (entered = resolve));
  const { runtime, browser } = harness(
    t,
    "demo",
    () =>
      new Promise((resolve) => {
        approve = resolve;
        entered();
      }),
  );
  await runtime.start();
  const work = runtime.input({ type: "text", text: "Open preview" });
  await wait;
  runtime.stop();
  approve(true);
  await work;
  assert.equal(browser.writes, 0);
  assert.equal(browser.closed, true);
});
for (const provider of ["google", "openai", "local"]) {
  test(
    provider + " completed tool calls, result mapping and late events",
    async (t) => {
      const { runtime, receive, sent, socket, events, browser } = harness(
        t,
        provider,
      );
      const google = provider === "google";
      await runtime.start();
      socket.emit("open");
      receive(
        google
          ? { event_type: "interaction.created" }
          : { type: "session.updated" },
      );
      assert(runtime.ready);
      await runtime.input({ type: "text", text: "Open preview" });
      const call = (name, args) =>
        receive(
          google
            ? {
                event_type: "function_call",
                name,
                call_id: name,
                arguments: args,
              }
            : {
                type: "response.done",
                response: {
                  status: "completed",
                  output: [
                    {
                      type: "function_call",
                      name,
                      call_id: name,
                      arguments: JSON.stringify(args),
                    },
                  ],
                },
              },
        );
      call("inspect", {});
      await runtime.queue;
      const result = google
        ? sent.at(-1).result
        : JSON.parse(sent.at(-2).item.output);
      assert.equal(result.links[0].element, "0");
      call("activate", { element: "0", observation: result.observation });
      await runtime.queue;
      assert.equal(browser.writes, 1);
      runtime.stop();
      const n = events.length;
      receive(
        google
          ? { event_type: "output.audio.append", data: "AAA=" }
          : { type: "response.output_audio.delta", delta: "AAA=" },
      );
      assert.equal(events.length, n);
      assert.equal(events.at(-1).kind, "stopped");
    },
  );
}
test("malformed protocol events shut down without an action", async (t) => {
  const { runtime, socket, browser } = harness(t, "openai");
  await runtime.start();
  socket.emit("message", "{");
  assert(runtime.signal.aborted);
  assert.equal(browser.writes, 0);
});
test("provider media mappings keep images and PCM on their configured streams", () => {
  const google = protocol({ ...base, provider: "google" }),
    openai = protocol({ ...base, provider: "openai" });
  assert.equal(google.rate, 16000);
  assert.equal(openai.rate, 24000);
  assert.equal(
    google.text("question", "jpeg")[0].event_type,
    "input.video.append",
  );
  assert.equal(
    openai.text("question", "jpeg")[0].item.content[0].type,
    "input_image",
  );
  assert.equal(google.audio("x").event_type, "input.audio.append");
  assert.equal(openai.audio("x").type, "input_audio_buffer.append");
  assert.equal(
    openai.read({
      type: "response.function_call_arguments.delta",
      delta: "{}",
    }),
    undefined,
  );
});
test("manual microphone streams end and late chunks are discarded", async (t) => {
  const { runtime, sent, receive } = harness(t, "openai");
  await runtime.start();
  receive({ type: "session.updated" });
  await runtime.input({ type: "begin" });
  await runtime.input({ type: "audio", data: new Uint8Array(5000) });
  await runtime.input({ type: "end" });
  assert.deepEqual(
    sent.map((m) => m.type),
    [
      "input_audio_buffer.append",
      "input_audio_buffer.commit",
      "response.create",
    ],
  );
  await runtime.input({ type: "audio", data: new Uint8Array(5000) });
  assert.equal(sent.length, 3);
});
test("workspace images require explicit opt-in and cannot send after stop", async (t) => {
  const { runtime, browser, sent, receive } = harness(t, "google");
  await runtime.start();
  receive({ event_type: "interaction.created" });
  assert.equal(runtime.frames, undefined);
  let resolveImage;
  browser.capture = () => new Promise((resolve) => (resolveImage = resolve));
  await runtime.input({ type: "share", data: true });
  const frame = runtime.frames._onTimeout();
  await runtime.input({ type: "share", data: false });
  resolveImage({
    resize() {
      throw Error("late frame");
    },
  });
  await frame;
  assert.equal(sent.length, 0);
  assert.equal(runtime.ready, true);
});
test("local gateway accepts loopback addresses only", () => {
  const { loopback } = require("../desktop/host/protocol.cjs");
  for (const value of [
    "ws://example.org",
    "ws://127.0.0.1@host",
    "ws://user:pw@127.0.0.1",
    "http://127.0.0.1",
  ])
    assert.throws(() => loopback(value));
  assert.equal(
    loopback("ws://127.0.0.1:9000/live"),
    "ws://127.0.0.1:9000/live",
  );
});
test("transcript roles follow the provider's stream ID", () => {
  const wire = protocol({ ...base, provider: "google" });
  wire.read({
    event_type: "output.transcript.start",
    transcript_id: "a",
    source: "user",
  });
  assert.equal(
    wire.read({
      event_type: "output.transcript.delta",
      transcript_id: "a",
      text: "hello",
    }).role,
    "You",
  );
});
