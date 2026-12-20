const test = require("node:test");
const assert = require("node:assert/strict");
const Session = require("../src/session.js");
const sample = {
  invoice: "INV-42",
  calendar: "9am",
  files: ["a.png", "b.pdf"],
};
test("offline tasks read custom data", () => {
  const s = new Session(sample, "Observe");
  assert.equal(s.demo("invoice")[1], "INV-42");
  assert.equal(s.demo("plan my day")[1], "9am");
});
for (const mode of ["Observe", "Suggest", "unknown"]) {
  test(mode + " cannot grant a write", () => {
    const s = new Session(sample, mode);
    s.demo("organize");
    assert.equal(s.approve(s.pending), false);
    assert.deepEqual(s.files, sample.files);
  });
}
test("approval is single-use and affects only session data", () => {
  const s = new Session(sample, "Assist");
  s.demo("organize");
  const grant = s.pending;
  assert.equal(s.approve({ ...grant }), false);
  assert.equal(s.approve(grant), true);
  assert.equal(s.approve(grant), false);
  assert.deepEqual(s.files, ["Screenshots/a.png", "Documents/b.pdf"]);
  assert.equal(sample.files[0], "a.png");
});
for (const [reason, invalidate] of Object.entries({
  stop: (s) => s.stop(),
  switch: (s) => s.setMode("Observe"),
  expiry: (s) => (s.pending.expires = 0),
  replacement: (s) => s.demo("organize"),
  change: (s) => s.files.push("new"),
})) {
  test("reject after " + reason, () => {
    const s = new Session(sample, "Assist");
    s.demo("organize");
    const grant = s.pending;
    invalidate(s);
    assert.equal(s.approve(grant), false);
  });
}
test("a new request interrupts the previous one", () => {
  const s = new Session(sample, "Observe");
  const first = s.begin(),
    second = s.begin();
  assert.equal(first.aborted, true);
  assert.equal(second.aborted, false);
  s.stop();
  assert.equal(second.aborted, true);
});
