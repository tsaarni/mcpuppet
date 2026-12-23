import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";

import { serve } from "@hono/node-server";
import { Hono } from "hono";

import { defaultAllowedHosts, hostCheck, parseAllowedHosts } from "../src/host-check.ts";

const makeApp = (allowedHosts: string[]) => {
  const app = new Hono();
  app.use("*", hostCheck(allowedHosts));
  app.all("/mcp", (c) => c.text("ok"));
  return app;
};

const statusFor = async (allowedHosts: string[], host: string) =>
  (await makeApp(allowedHosts).request("/mcp", { method: "POST", headers: { Host: host } })).status;

void test("host-check: defaults allow the bind address and loopback names", async () => {
  const allowed = defaultAllowedHosts("127.0.0.1", 5420);
  assert.deepEqual(allowed, ["127.0.0.1:5420", "localhost:5420", "[::1]:5420"]);
  for (const host of [...allowed, "LOCALHOST:5420"]) assert.equal(await statusFor(allowed, host), 200, host);
});

void test("host-check: defaults reject foreign names, other ports and look-alikes", async () => {
  const allowed = defaultAllowedHosts("127.0.0.1", 5420);
  for (const host of ["evil.example:5420", "127.0.0.1", "127.0.0.1:80", "localhost.evil.example:5420", "*", ""]) {
    assert.equal(await statusFor(allowed, host), 403, host);
  }
});

void test("host-check: defaults for wildcard, IPv6 and port 80 binds", () => {
  assert.ok(defaultAllowedHosts("0.0.0.0", 5420).includes("localhost:5420"));
  assert.ok(defaultAllowedHosts("fd00::1", 5420).includes("[fd00::1]:5420"));
  assert.ok(defaultAllowedHosts("127.0.0.1", 80).includes("127.0.0.1"));
});

void test("host-check: configured list replaces the defaults", async () => {
  const allowed = parseAllowedHosts(" MyBox.lan:5420 , proxy.lan ,", "127.0.0.1", 5420);
  assert.deepEqual(allowed, ["mybox.lan:5420", "proxy.lan"]);
  assert.equal(await statusFor(allowed, "mybox.lan:5420"), 200);
  assert.equal(await statusFor(allowed, "127.0.0.1:5420"), 403);
});

void test("host-check: unset or empty value uses the defaults", () => {
  for (const value of [undefined, "", " , "]) {
    assert.deepEqual(parseAllowedHosts(value, "127.0.0.1", 5420), defaultAllowedHosts("127.0.0.1", 5420));
  }
});

void test("host-check: * allows any host", async () => {
  assert.equal(await statusFor(["*"], "evil.example:5420"), 200);
});

void test("host-check: checks the Host header of real HTTP requests", async () => {
  const server = serve({ fetch: makeApp(["good.example"]).fetch, hostname: "127.0.0.1", port: 0 }) as http.Server;
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const { port } = server.address() as AddressInfo;
  const status = (host: string) =>
    new Promise<number | undefined>((resolve, reject) => {
      http
        .get({ host: "127.0.0.1", port, path: "/mcp", headers: { Host: host }, agent: false }, (res) => {
          res.resume();
          resolve(res.statusCode);
        })
        .on("error", reject);
    });
  try {
    assert.equal(await status("good.example"), 200);
    assert.equal(await status("evil.example"), 403);
  } finally {
    server.close();
  }
});
