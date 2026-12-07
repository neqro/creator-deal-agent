import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RequestHandler } from "express";
import type { Server } from "node:http";
import { createApp } from "../src/app.js";
import { createInbox } from "../src/store.js";
import {
  createBadgeChecker,
  requireConcordiumBadge,
  type BadgeCheck,
  type BadgeChecker,
} from "../src/concordiumBadge.js";

/** Verdicts shaped like the Agent Registry MCP service's GET /v1/check-badge/{token}. */
const VALID: BadgeCheck = {
  badge_valid: true,
  token_id: 1826,
  token_address: "JyP9UXeJPUKZRjBKdt5y6",
  agent_uri: "https://neqro.github.io/creator-deal-agent/agent-card.json",
  network: "testnet",
  on_chain: { owner_account: "3jGnhfVh17P89WUuGUbuBnq5XLYgrdqmrAaS7Ti1bJ99XVxpK2", status: "Active" },
  issues: [],
};
const INVALID: BadgeCheck = {
  badge_valid: false,
  token_address: "4PKN5QqU26BVreYq9ZYa",
  issues: [{ severity: "error", field: "token_address", message: "badge names a CIS-8004 registry that is not configured" }],
};
const checkerFor = (v: BadgeCheck): BadgeChecker => async () => v;

function runGate(gate: RequestHandler, headers: Record<string, string>) {
  return new Promise<{ status: number; body: unknown; locals: Record<string, unknown>; nexted: boolean }>((resolve) => {
    const req = { get: (n: string) => headers[n.toLowerCase()] } as never;
    const res = {
      statusCode: 200,
      locals: {} as Record<string, unknown>,
      status(c: number) {
        this.statusCode = c;
        return this;
      },
      json(body: unknown) {
        resolve({ status: this.statusCode, body, locals: this.locals, nexted: false });
        return this;
      },
    };
    void gate(req, res as never, () =>
      resolve({ status: res.statusCode, body: undefined, locals: res.locals, nexted: true }),
    );
  });
}

describe("requireConcordiumBadge", () => {
  it("refuses a request with no badge header", async () => {
    const r = await runGate(requireConcordiumBadge(checkerFor(VALID)), {});
    expect(r.status).toBe(401);
    expect(r.nexted).toBe(false);
    expect((r.body as { error: string }).error).toContain("x-concordium-badge");
  });

  it("refuses a badge the registry does not verify, with the registry's reason", async () => {
    const r = await runGate(requireConcordiumBadge(checkerFor(INVALID)), { "x-concordium-badge": "4PKN5QqU26BVreYq9ZYa" });
    expect(r.status).toBe(401);
    expect((r.body as { error: string }).error).toContain("not configured");
  });

  it("lets a verified badge through and records it on res.locals", async () => {
    const r = await runGate(requireConcordiumBadge(checkerFor(VALID)), { "x-concordium-badge": "JyP9UXeJPUKZRjBKdt5y6" });
    expect(r.nexted).toBe(true);
    expect(r.locals.concordiumBadge).toMatchObject({ tokenId: 1826, tokenAddress: "JyP9UXeJPUKZRjBKdt5y6" });
  });

  it("fails closed with 503 when the registry service is unreachable", async () => {
    const down: BadgeChecker = async () => {
      throw new Error("ECONNREFUSED");
    };
    const r = await runGate(requireConcordiumBadge(down), { "x-concordium-badge": "JyP9UXeJPUKZRjBKdt5y6" });
    expect(r.status).toBe(503);
    expect(r.nexted).toBe(false);
  });
});

describe("createBadgeChecker", () => {
  it("queries check-badge and caches the verdict within the TTL", async () => {
    const urls: string[] = [];
    const fetchFn = (async (url: string) => {
      urls.push(String(url));
      return { ok: true, json: async () => VALID };
    }) as unknown as typeof fetch;
    const check = createBadgeChecker({ baseUrl: "https://registry.example", fetchFn });
    expect((await check("JyP9UXeJPUKZRjBKdt5y6")).badge_valid).toBe(true);
    expect((await check("JyP9UXeJPUKZRjBKdt5y6")).badge_valid).toBe(true);
    expect(urls).toEqual(["https://registry.example/v1/check-badge/JyP9UXeJPUKZRjBKdt5y6"]);
  });

  it("throws on a non-200 registry response", async () => {
    const fetchFn = (async () => ({ ok: false, status: 429 })) as unknown as typeof fetch;
    const check = createBadgeChecker({ fetchFn });
    await expect(check("JyP9UXeJPUKZRjBKdt5y6")).rejects.toThrow("429");
  });
});

describe("Gate 0 in front of POST /offers", () => {
  const VERIFIED = "0x1111111111111111111111111111111111111111";
  const fakeSelf: RequestHandler = (req, res, next) => {
    if (req.get("x-test-agent") !== VERIFIED) return void res.status(401).json({ error: "Agent not verified on-chain" });
    (req as unknown as { agent: object }).agent = { address: VERIFIED, agentId: 7n };
    next();
  };
  const fakeX402: RequestHandler = (req, res, next) => {
    if (!(req.method === "POST" && req.path === "/offers")) return next();
    if (!req.get("payment-signature")) return void res.status(402).json({});
    next();
  };
  const inbox = createInbox();
  let server: Server;
  let base = "";
  const offer = { brand: "Acme", title: "Reel collab", message: "One reel", budgetUsd: 250 };
  const post = (headers: Record<string, string>) =>
    fetch(`${base}/offers`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(offer),
    });

  beforeAll(async () => {
    const gate0 = requireConcordiumBadge(async (t) => (t === VALID.token_address ? VALID : INVALID));
    const { app } = createApp({ gate0, gate1: fakeSelf, gate2: fakeX402, inbox, creatorToken: "secret" });
    await new Promise<void>((r) => {
      server = app.listen(0, () => r());
    });
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(() => server?.close());

  it("refuses an unbadged bot before the Self gate and before payment", async () => {
    const r = await post({ "x-test-agent": VERIFIED, "payment-signature": "x" });
    expect(r.status).toBe(401);
    expect((await r.json()).error).toContain("Concordium badge required");
    expect(inbox.stats().refusedNoBadge).toBe(1);
    expect(inbox.stats().offers).toBe(0);
  });

  it("does not blame the badge when the Self gate refuses a badged agent", async () => {
    const r = await post({ "x-concordium-badge": "JyP9UXeJPUKZRjBKdt5y6", "payment-signature": "x" });
    expect(r.status).toBe(401);
    expect((await r.json()).error).toBe("Agent not verified on-chain");
    expect(inbox.stats().refusedNoBadge).toBe(1);
    expect(inbox.stats().refusedUnverified).toBe(1);
  });

  it("delivers a badged, verified, paid offer and stores the badge on it", async () => {
    const r = await post({
      "x-concordium-badge": "JyP9UXeJPUKZRjBKdt5y6",
      "x-test-agent": VERIFIED,
      "payment-signature": "x",
    });
    expect(r.status).toBe(201);
    const { offerId } = await r.json();
    const got = await (await fetch(`${base}/offers/${offerId}`, { headers: { authorization: "Bearer secret" } })).json();
    expect(got.concordiumBadge).toEqual({
      tokenId: 1826,
      tokenAddress: "JyP9UXeJPUKZRjBKdt5y6",
      ownerAccount: "3jGnhfVh17P89WUuGUbuBnq5XLYgrdqmrAaS7Ti1bJ99XVxpK2",
    });
  });
});
