import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { createApp } from "../src/app.js";
import { demoPaywall } from "../src/demo.js";

/**
 * Demo mode (no PAY_TO_ADDRESS outside production): the server starts
 * offline with no secrets, Gate 2 never settles a payment, and every
 * POST /offers gets a 402 that says payments are disabled.
 */
let server: Server;
let base = "";

beforeAll(async () => {
  const { app } = createApp({
    gate1: (_req, _res, next) => next(),
    gate2: demoPaywall(),
    creatorToken: "secret",
    info: { demoMode: true },
  });
  await new Promise<void>((r) => {
    server = app.listen(0, () => r());
  });
  const a = server.address();
  base = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
});
afterAll(() => server?.close());

describe("demo mode", () => {
  it("starts and answers /health with no secrets", async () => {
    const r = await fetch(`${base}/health`);
    expect(r.status).toBe(200);
    expect((await r.json()).demoMode).toBe(true);
  });

  it("answers POST /offers with a demo 402 and never settles", async () => {
    const r = await fetch(`${base}/offers`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ brand: "Acme", title: "Reel collab", message: "One reel" }),
    });
    expect(r.status).toBe(402);
    const body = await r.json();
    expect(body.demoMode).toBe(true);
    expect(body.error).toContain("PAY_TO_ADDRESS");
    expect(r.headers.get("payment-response")).toBeNull();
  });

  it("does not block non-payment routes", async () => {
    const r = await fetch(`${base}/offers`, { headers: { authorization: "Bearer secret" } });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual([]);
  });
});
