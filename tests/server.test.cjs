const test = require("node:test");
const assert = require("node:assert/strict");
const serve = require("../server.cjs");
function request(url, host = "127.0.0.1:4173") {
  const response = {
    writeHead(status) {
      this.status = status;
      return this;
    },
    end(data) {
      this.data = data;
    },
  };
  serve({ url, method: "GET", headers: { host } }, response);
  return response;
}
test("serve the entry point and all linked assets", () => {
  const page = request("/");
  assert.equal(page.status, 200);
  for (const [, path] of page.data.matchAll(/(?:src|href)="([^"]+)"/g)) {
    assert.equal(request("/" + path).status, 200);
  }
});
test("reject private files and unrelated hosts", () => {
  for (const path of ["/.env", "/src/../server.cjs", "/.git/config"])
    assert.equal(request(path).status, 404);
  assert.equal(request("/", "example.org").status, 404);
});
