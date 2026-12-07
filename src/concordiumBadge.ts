import type { RequestHandler } from "express";

/**
 * Gate 0: Verified by Concordium badge (CIS-8004 Agent Registry).
 *
 * The calling brand agent presents its Agent Registry badge — the CIS-2 token
 * address of its registration — in the `x-concordium-badge` header. We verify
 * it against the hosted Agent Registry MCP service's REST twin:
 *
 *   GET {registry}/v1/check-badge/{token_address}
 *
 * which reads the registry contract on-chain and cross-checks the agent card
 * at agent_uri (SHA-256 vs the on-chain metadata_hash, badge embedding, owner,
 * contracts). The agent passes only when `badge_valid` is true. No badge, a
 * revoked/inactive registration, or a card that does not match the chain all
 * get 401 before the Self proof-of-human gate and before any payment is asked.
 *
 * This service's own registration (testnet): Agent #1826,
 * token JyP9UXeJPUKZRjBKdt5y6, card at
 * https://neqro.github.io/creator-deal-agent/agent-card.json
 * Docs: https://docs.concordium.com/en/mainnet/technical-reference/agent-registry/mcp-service.html
 */

export interface BadgeCheck {
  badge_valid: boolean;
  token_id?: number;
  token_address?: string;
  agent_uri?: string;
  network?: string;
  on_chain?: { owner_account?: string; status?: string };
  issues?: { severity?: string; field?: string; message?: string }[];
}

/** Resolves a badge token address to its registry verdict. Injectable for tests. */
export type BadgeChecker = (tokenAddress: string) => Promise<BadgeCheck>;

export interface BadgeCheckerOptions {
  /** Agent Registry MCP service base URL. */
  baseUrl?: string;
  timeoutMs?: number;
  /** How long a verdict is reused; the REST API is rate-limited per IP. */
  cacheTtlMs?: number;
  fetchFn?: typeof fetch;
}

export function createBadgeChecker(opts: BadgeCheckerOptions = {}): BadgeChecker {
  const baseUrl = (opts.baseUrl ?? "https://agent-registry-mcp.concordium.com").replace(/\/$/, "");
  const timeoutMs = opts.timeoutMs ?? 5_000;
  const cacheTtlMs = opts.cacheTtlMs ?? 60_000;
  const fetchFn = opts.fetchFn ?? fetch;
  const cache = new Map<string, { at: number; check: BadgeCheck }>();

  return async (tokenAddress) => {
    const hit = cache.get(tokenAddress);
    if (hit && Date.now() - hit.at < cacheTtlMs) return hit.check;
    const res = await fetchFn(`${baseUrl}/v1/check-badge/${encodeURIComponent(tokenAddress)}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`badge check HTTP ${res.status}`);
    const check = (await res.json()) as BadgeCheck;
    cache.set(tokenAddress, { at: Date.now(), check });
    return check;
  };
}

/** What a passed badge leaves on res.locals for the offer record. */
export interface ConcordiumBadge {
  tokenId?: number;
  tokenAddress: string;
  ownerAccount?: string;
  agentUri?: string;
  network?: string;
}

/**
 * Express middleware: 401 when the badge header is missing or the registry
 * verdict is not `badge_valid`; 503 when the registry service is unreachable
 * (fail closed, but not the caller's fault).
 */
export function requireConcordiumBadge(checkBadge: BadgeChecker): RequestHandler {
  return async (req, res, next) => {
    const tokenAddress = req.get("x-concordium-badge")?.trim();
    if (!tokenAddress) {
      res.locals.badgeRefused = true;
      return void res.status(401).json({
        error:
          "Concordium badge required: send your Agent Registry badge token address in the x-concordium-badge header",
      });
    }
    let check: BadgeCheck;
    try {
      check = await checkBadge(tokenAddress);
    } catch {
      return void res.status(503).json({ error: "Concordium badge check unavailable, try again" });
    }
    if (!check.badge_valid) {
      res.locals.badgeRefused = true;
      const issue = check.issues?.find((i) => i.message)?.message;
      return void res.status(401).json({
        error: `Concordium badge not verified${issue ? `: ${issue}` : ""}`,
      });
    }
    const badge: ConcordiumBadge = {
      tokenId: check.token_id,
      tokenAddress: check.token_address ?? tokenAddress,
      ownerAccount: check.on_chain?.owner_account,
      agentUri: check.agent_uri,
      network: check.network,
    };
    res.locals.concordiumBadge = badge;
    next();
  };
}
