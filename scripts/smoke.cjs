// Optional Playwright check. Run after npm run bundle.
const { chromium } = require("playwright");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
async function smoke() {
  const browser = await chromium.launch();
  try {
    for (const file of ["index.html", "dist/Aura.html"]) {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
      });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error));
      page.setDefaultTimeout(5000);
      await page.goto(pathToFileURL(file).href);
      await page.click("#start");
      await page.getByText(/INV-1042/).waitFor();
      await page.click("#response button");
      await page.click("#mode");
      await page.getByText("Assist", { exact: true }).click();
      await page.click("#organize");
      await page.getByText("Review changes").click();
      await page.getByText("Approve sample changes").click();
      await page.getByText("Sample files organized").waitFor();
      await page.click("#provider");
      await page.getByText("Ollama", { exact: true }).click();
      await page.getByText("Use model").click();
      await page.route("http://127.0.0.1:11434/**", (route) =>
        route.fulfill({ json: { message: { content: "Model reply" } } }),
      );
      await page.click("#plan");
      await page.getByText("Model reply").waitFor();
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
smoke().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
