const test = require("node:test");
const assert = require("node:assert/strict");
const { askLocal } = require("../src/providers/local.js");
for (const [id, body] of Object.entries({
  ollama: { message: { content: "hello" } },
  compatible: { choices: [{ message: { content: "hello" } }] },
})) {
  test(id + " sends only one user message", async (t) => {
    const signal = new AbortController().signal;
    t.mock.method(global, "fetch", async (url, options) => {
      assert.equal(new URL(url).hostname, "127.0.0.1");
      assert.equal(options.signal, signal);
      assert.equal(options.redirect, "error");
      assert.deepEqual(JSON.parse(options.body), {
        model: "test",
        stream: false,
        messages: [{ role: "user", content: "hi" }],
      });
      return Response.json(body);
    });
    assert.equal(await askLocal({ id, model: "test" }, "hi", signal), "hello");
  });
}
test("unknown adapters and empty responses fail closed", async (t) => {
  const request = t.mock.method(global, "fetch", async () => Response.json({}));
  await assert.rejects(askLocal({ id: "constructor", model: "test" }, "hello"));
  assert.equal(request.mock.callCount(), 0);
  await assert.rejects(
    askLocal({ id: "ollama", model: "test" }, "hello"),
    /No text/,
  );
});
