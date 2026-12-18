// Integration test for MCPUPPET_COLOR_SCHEME. Launches a real headless Chrome.
// Headless Chrome defaults to light, so forcing dark shows the setting is applied.

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

// config is read from the environment at import time, so set it before the
// dynamic import below.
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcpuppet-test-"));
process.env.MCPUPPET_HEADLESS = "true";
process.env.MCPUPPET_USER_DATA_DIR = userDataDir;
process.env.MCPUPPET_COLOR_SCHEME = "dark";
const { BrowserManager } = await import("../src/browser-manager.ts");

void test("color-scheme: pages see the forced prefers-color-scheme", async () => {
  const browserManager = new BrowserManager();
  await browserManager.launch();
  try {
    const page = await browserManager.getPage();
    await page.goto("data:text/html,<p>x</p>");
    const dark = await page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches);
    assert.equal(dark, true);
  } finally {
    await browserManager.shutdown();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});
