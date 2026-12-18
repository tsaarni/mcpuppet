// Manages the shared Chromium browser instance launched via puppeteer.launch().
// Bot detection is avoided by stripping the automation flags that puppeteer injects
// by default (--enable-automation, --disable-extensions, etc.) and adding
// --disable-blink-features=AutomationControlled to suppress navigator.webdriver.
import fs from "node:fs";
import path from "node:path";
import type { Browser, Page } from "puppeteer";
import puppeteer from "puppeteer";

import { config } from "./config.ts";
import { createLogger } from "./util/log.ts";

const logger = createLogger("browser");

// Puppeteer default args that expose the browser as an automation tool and
// are detectable by bot-detection systems.
const IGNORED_DEFAULT_ARGS = [
  "--enable-automation",
  "--disable-extensions",
  "--disable-default-apps",
  "--disable-component-extensions-with-background-pages",
];

const RECONNECT_ATTEMPTS = 5;
const RECONNECT_DELAY_MS = 2000;

export class BrowserManager {
  private browser: Browser | null = null;
  private intentionalShutdown = false;
  private launchPromise: Promise<void> | null = null;
  private disconnectListeners: (() => void)[] = [];

  /** Register a listener called on unexpected browser disconnect (before relaunch). */
  onBrowserDisconnect(listener: () => void): void {
    this.disconnectListeners.push(listener);
  }

  async launch(): Promise<void> {
    if (this.launchPromise) return this.launchPromise;
    this.launchPromise = this.doLaunch().finally(() => {
      this.launchPromise = null;
    });
    return this.launchPromise;
  }

  private async doLaunch(): Promise<void> {
    if (this.browser) return;

    const executablePath = config.executablePath || undefined;
    logger.info(
      { headless: config.headless, colorScheme: config.colorScheme, userDataDir: config.userDataDir, executablePath },
      "Launching Chrome",
    );

    // Remove lock files left by a previous unclean shutdown so Chrome doesn't
    // refuse to start or attach to a stale instance.
    for (const file of (fs.existsSync(config.userDataDir) ? fs.readdirSync(config.userDataDir) : []).filter((f) =>
      f.startsWith("Singleton"),
    )) {
      try {
        fs.unlinkSync(path.join(config.userDataDir, file));
      } catch {
        /* ignore */
      }
    }

    // Remove session restore data so Chrome doesn't reopen tabs from a
    // previous session (happens when Chrome was killed without graceful shutdown).
    const sessionsDir = path.join(config.userDataDir, "Default", "Sessions");
    try {
      fs.rmSync(sessionsDir, { recursive: true });
    } catch {
      /* ignore */
    }

    this.browser = await puppeteer.launch({
      headless: config.headless,
      executablePath,
      userDataDir: config.userDataDir,
      defaultViewport: null,
      ignoreDefaultArgs: IGNORED_DEFAULT_ARGS,
      args: [
        "--disable-blink-features=AutomationControlled",
        "--no-default-browser-check",
        "--noerrdialogs",
        "--disable-infobars",
        "--disable-session-crashed-bubble",
        "--hide-crash-restore-bubble",
        "--lang=en-US",
        // Use ephemeral port for CDP — the actual port is read from DevToolsActivePort.
        "--remote-debugging-port=0",
        // Value that pages see for prefers-color-scheme (Blink enum: 0 = dark, 1 = light).
        ...(config.colorScheme
          ? [`--blink-settings=preferredColorScheme=${config.colorScheme === "dark" ? 0 : 1}`]
          : []),
      ],
    });

    this.setupDisconnectHandler();
    logger.info({ executablePath: this.browser.process()?.spawnfile }, "Chrome launched");
  }

  private async reconnect(): Promise<void> {
    const browserURL = this.browserURL();
    if (!browserURL) {
      await this.doLaunch();
      return;
    }

    for (let i = 1; i <= RECONNECT_ATTEMPTS; i++) {
      await new Promise((r) => setTimeout(r, RECONNECT_DELAY_MS));
      try {
        this.browser = await puppeteer.connect({ browserURL });
        this.setupDisconnectHandler();
        logger.info({ attempt: i }, "Reconnected to Chrome");
        return;
      } catch {
        logger.debug({ attempt: i, browserURL }, "Reconnect attempt failed");
      }
    }

    logger.warn("Reconnect attempts exhausted, launching new Chrome");
    await this.doLaunch();
  }

  /** Read DevTools HTTP URL from the DevToolsActivePort file in the user data dir. */
  browserURL(): string | null {
    try {
      const content = fs.readFileSync(path.join(config.userDataDir, "DevToolsActivePort"), "utf-8");
      const port = parseInt(content.split("\n")[0], 10);
      return port ? `http://127.0.0.1:${port}` : null;
    } catch {
      return null;
    }
  }

  private setupDisconnectHandler(): void {
    this.intentionalShutdown = false;
    this.browser?.on("disconnected", () => {
      this.browser = null;
      if (this.intentionalShutdown) return;
      logger.info("Chrome disconnected, attempting reconnect");
      for (const listener of this.disconnectListeners) listener();
      if (this.launchPromise) return;
      this.launchPromise = this.reconnect().finally(() => {
        this.launchPromise = null;
      });
    });
  }

  async getPage(): Promise<Page> {
    if (!this.browser) throw new Error("Browser is not launched");
    // Open in the background so creating a tab doesn't raise and focus the browser window.
    const page = await this.browser.newPage({ background: true });
    await page.setExtraHTTPHeaders({ "Accept-Language": "en-US,en;q=0.9" });
    // Headless Chrome reports "HeadlessChrome/<version>" in its user agent, and
    // search engines such as DuckDuckGo answer it with a CAPTCHA. Report the
    // user agent of the same Chrome running headed. No-op when not headless.
    const userAgent = await this.browser.userAgent();
    await page.setUserAgent({ userAgent: userAgent.replace("HeadlessChrome/", "Chrome/") });
    logger.debug("Browser page created");
    return page;
  }

  async shutdown(): Promise<void> {
    this.intentionalShutdown = true;
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
    logger.info("Chrome closed");
  }
}
