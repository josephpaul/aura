const test = require("node:test");
const assert = require("node:assert/strict");
const { supported } = require("../scripts/desktop.cjs");

test("desktop runtime respects Electron and Angular minimums", () => {
  for (const v of ["v20.11.1", "22.11.0", "23.0.0"]) assert.equal(supported(v), false);
  for (const v of ["v22.12.0", "22.22.2", "24.0.0"]) assert.equal(supported(v), true);
});
