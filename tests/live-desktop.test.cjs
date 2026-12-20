const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { launcher, resolveApp } = require("../desktop/host/apps.cjs");
const { toolsFor, protocol } = require("../desktop/host/protocol.cjs");
const Runtime = require("../desktop/host/runtime.cjs");
const Broker = require("../desktop/host/broker.cjs");
const p = {
  provider: "google",
  model: "gemini-live-1",
  target: "none",
  mode: "Suggest",
  minutes: 2,
  handsFree: true,
  allowApps: true,
};
test("launch permission is independent of page access", () => {
  assert.deepEqual(
    toolsFor(p).map((t) => t.name),
    ["open_app"],
  );
  assert.deepEqual(toolsFor({ ...p, allowApps: false }), []);
  assert.deepEqual(toolsFor({ ...p, provider: "demo" }), []);
});
test("reject paths, URLs and command tools", () => {
  for (const name of [
    "/Applications/Safari.app",
    "../Calculator",
    "https://example.com",
    "Terminal",
    "Script Editor",
    "Notes\n",
  ])
    assert.equal(resolveApp(name), null);
});
for (const outcome of ["accept", "reject", "abort", "changed"]) {
  test("application review " + outcome, async () => {
    let id = 1,
      opened = [];
    const controller = new AbortController();
    const launch = launcher(
      async (file) => {
        opened.push(file);
        return "";
      },
      async () => {
        if (outcome === "abort") controller.abort();
        if (outcome === "changed") id++;
        return outcome !== "reject";
      },
      () => ({ file: "/Applications/Fake.app", identity: id }),
    );
    const broker = new Broker(p, null, null, controller.signal, launch);
    const call = { name: "open_app", id: "request", args: { name: "Fake" } };
    assert.equal(
      (
        await broker.act({
          ...call,
          id: "args",
          args: { name: "Fake", args: ["--open"] },
        })
      ).status,
      "denied",
    );
    assert.equal(
      (await broker.act(call)).status,
      outcome === "accept" ? "ok" : "denied",
    );
    assert.equal((await broker.act(call)).status, "denied");
    assert.equal(opened.length, outcome === "accept" ? 1 : 0);
  });
}
test("hands-free session runs multiple turns, processes a launch and pauses", async (t) => {
  const socket = new EventEmitter(),
    sent = [],
    events = [],
    requests = [];
  Object.assign(socket, {
    readyState: 1,
    send: (m) => sent.push(JSON.parse(m)),
    close() {},
  });
  const runtime = new Runtime(p, {
    emit: (e) => events.push(e),
    connect: () => socket,
    launch: async (name) => {
      requests.push(name);
      return { status: "ok" };
    },
  });
  t.after(() => runtime.stop());
  await runtime.start();
  socket.emit("open");
  assert.equal(sent[0].generation_config.audio_config.vad_mode, "auto");
  const emit = (event) => socket.emit("message", JSON.stringify(event));
  emit({ event_type: "interaction.created" });
  await runtime.input({ type: "begin" });
  assert.equal(runtime.micLimit, undefined);
  const audio = { type: "audio", data: new Uint8Array(640) };
  await runtime.input(audio);
  emit({
    event_type: "function_call",
    name: "open_app",
    arguments: { name: "Notes" },
    call_id: "id1",
  });
  await runtime.queue;
  assert.deepEqual(requests, ["Notes"]);
  emit({ event_type: "interaction.status_update", status: "idle" });
  emit({ event_type: "output.interrupted" });
  assert(runtime.ready);
  await runtime.input(audio);
  await runtime.input({ type: "end" });
  await runtime.input(audio);
  assert.equal(
    sent.filter((m) => m.event_type === "input.audio.append").length,
    2,
  );
  assert.equal(sent.at(-1).event_type, "input.audio.stop");
  await runtime.input({ type: "begin" });
  await runtime.input(audio);
  assert.equal(sent.at(-1).event_type, "input.audio.append");
  runtime.stop();
  assert.equal(events.at(-1).kind, "stopped");
});
test("manual and automatic voice controls use different wire events", () => {
  const manual = protocol({ ...p, handsFree: false });
  assert.equal(manual.setup.generation_config.audio_config.vad_mode, "manual");
  assert.equal(manual.begin[0].event_type, "input.audio.activity_start");
  const openai = protocol({ ...p, provider: "openai" });
  assert.equal(
    openai.setup.session.audio.input.turn_detection.type,
    "server_vad",
  );
  assert.equal(openai.end[0].type, "input_audio_buffer.clear");
  const duplex = protocol({ ...p, model: "gemini-live-duplex-1" });
  assert.equal(duplex.setup.generation_config, undefined);
  assert.deepEqual(duplex.end, []);
});
