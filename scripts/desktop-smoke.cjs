const { _electron: electron } = require("playwright");
const path = require("node:path");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
async function check() {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "aura-ci-"));
  const app = await electron.launch({
    executablePath: require("../desktop/node_modules/electron"),
    args: ["--user-data-dir=" + data, path.resolve("desktop")],
    env: { ...process.env, AURA_LOCAL_ONLY: "1" },
  });
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(12000);
    await page.getByText("Choose model", { exact: true }).click();
    await page.locator("select").last().selectOption({ label: "Assist" });
    await page.getByText("Start replay", { exact: true }).click();
    await page.getByText("Open preview", { exact: true }).waitFor();
    // Replace only the native dialog in this ephemeral test process.
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async () => ({ response: 0 });
    });
    await page.getByText("Open preview", { exact: true }).click();
    await page.getByText(/No navigation approved/).waitFor();
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async () => ({ response: 1 });
    });
    await page.getByText("Open preview", { exact: true }).click();
    await page.getByText(/Invoice preview · verified/).waitFor();
    assert.equal(app.windows().length, 2);
    await page.locator(".composer .stop").click();
    await page.getByText("Start offline replay", { exact: true }).waitFor();
  } finally {
    await app.close();
    fs.rmSync(data, { recursive: true, force: true });
  }
}
check().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
