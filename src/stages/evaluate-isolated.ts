// Runs a function in the page's DOM but in a separate JavaScript world.
import type { Page } from "puppeteer";

/**
 * Like page.evaluate(), but the page cannot see or replace the built-ins that the function uses.
 * The function must be self-contained and return a JSON-serializable value.
 * Uses CDP directly because Puppeteer's own isolated world is not part of its public API.
 */
export async function evaluateIsolated<T>(page: Page, fn: () => T): Promise<T> {
  const session = await page.createCDPSession();
  try {
    const { frameTree } = await session.send("Page.getFrameTree");
    const { executionContextId } = await session.send("Page.createIsolatedWorld", {
      frameId: frameTree.frame.id,
      worldName: "mcpuppet",
    });
    const { result, exceptionDetails } = await session.send("Runtime.evaluate", {
      expression: `(${fn.toString()})()`,
      contextId: executionContextId,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error("Script failed in the isolated world");
    return result.value as T;
  } finally {
    await session.detach().catch(() => {}); // The tab may already be closed.
  }
}
