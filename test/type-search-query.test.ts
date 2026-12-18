// Integration test for TypeSearchQueryStage against a local search form.
// Launches a real headless Chrome. Tabs from BrowserManager open in the
// background, where Chrome does not apply the autofocus attribute, so the
// stage must focus the input itself for Enter to submit the form.

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

// config is read from the environment at import time, so set it before the
// dynamic imports below.
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcpuppet-test-"));
process.env.MCPUPPET_HEADLESS = "true";
process.env.MCPUPPET_USER_DATA_DIR = userDataDir;
process.env.MCPUPPET_REQUEST_TIMEOUT_MS = "5000";
const { BrowserManager } = await import("../src/browser-manager.ts");
const { TypeSearchQueryStage } = await import("../src/stages/type-search-query.ts");

const searchPage = `<!doctype html>
<form action="/results" method="get">
  <input name="q" type="text" autofocus />
</form>`;

function startServer(): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    res.setHeader("Content-Type", "text/html");
    if (url.pathname === "/results") {
      const q = (url.searchParams.get("q") ?? "").replace(/[<>&]/g, "");
      res.end(`<!doctype html><title>Results</title><div class="result">${q}</div>`);
    } else {
      res.end(searchPage);
    }
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

void test("type-search-query: submits the query in a background tab", async () => {
  const server = await startServer();
  const { port } = server.address() as { port: number };
  const browserManager = new BrowserManager();
  await browserManager.launch();
  try {
    const page = await browserManager.getPage();
    await page.goto(`http://127.0.0.1:${port}/`);

    const stage = new TypeSearchQueryStage({
      selector: 'input[name="q"]',
      query: "hello world",
      resultSelector: ".result",
    });
    const result = await stage.execute({ url: page.url(), page, warnings: [] });

    assert.equal(new URL(result.url ?? "").pathname, "/results");
    const text = await page.$eval(".result", (el) => el.textContent);
    assert.equal(text, "hello world");
  } finally {
    await browserManager.shutdown();
    server.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});
