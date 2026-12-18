// Integration test for BrowserManager page setup. Launches a real headless Chrome.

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
const { BrowserManager } = await import("../src/browser-manager.ts");

void test("browser-manager: headless pages report a non-headless user agent", async () => {
  const browserManager = new BrowserManager();
  await browserManager.launch();
  try {
    const page = await browserManager.getPage();
    const userAgent = await page.evaluate(() => navigator.userAgent);
    assert.doesNotMatch(userAgent, /Headless/);
    assert.match(userAgent, /Chrome\/\d+/);
  } finally {
    await browserManager.shutdown();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});
