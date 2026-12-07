import "dotenv/config";
import { parseConcordiumX402Config } from "./concordiumX402.js";

export type CeloNetwork = "mainnet" | "testnet";

/** Network facts, taken from the official docs (see ARCHITECTURE.md > Sources). */
export const NETWORKS = {
  mainnet: {
    chainId: 42220,
    caip2: "eip155:42220" as const,
    rpc: "https://forno.celo.org",
    x402Facilitator: "https://api.x402.celo.org",
    selfAgentRegistry: "0xaC3DF9ABf80d0F5c020C06B04Cced27763355944",
    erc8004IdentityRegistry: "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
    erc8004ReputationRegistry: "0x8004BAa17C55a88189AE136b182e5fdA19dE9b63",
    // 6-decimal stablecoins accepted for the offer fee, with their EIP-712 domain on Celo.
    feeTokens: [
      { symbol: "USDT", address: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e", name: "Tether USD", version: "1" },
      { symbol: "USDC", address: "0xcebA9300f2b948710d2653dD7B07f33A8B32118C", name: "USDC", version: "2" },
      { symbol: "USAT", address: "0xD2ab3C9A02DBBAB236BfEC45D1d755DF4267F771", name: "Tether America USD", version: "1" },
    ],
  },
  testnet: {
    chainId: 11142220,
    caip2: "eip155:11142220" as const,
    rpc: "https://forno.celo-sepolia.celo-testnet.org",
    x402Facilitator: "https://api.x402.sepolia.celo.org",
    selfAgentRegistry: "0x043DaCac8b0771DD5b444bCC88f2f8BBDBEdd379",
    erc8004IdentityRegistry: "0x8004A818BFB912233c491871b3d84c89A494BD9e",
    erc8004ReputationRegistry: "0x8004B663056A597Dffe9eCcC1965A193B7388713",
    // Celo Sepolia facilitator settles USDC only (https://docs.celo.org/build/agents/x402#celo-configuration).
    feeTokens: [
      { symbol: "USDC", address: "0x01C5C0122039549AD1493B8220cABEdD739BC44E", name: "USDC", version: "2" },
    ],
  },
} as const;

function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`Missing env var ${name} (see .env.example)`);
  return v;
}

const network = env("CELO_NETWORK", "mainnet") as CeloNetwork;
if (network !== "mainnet" && network !== "testnet") {
  throw new Error(`CELO_NETWORK must be "mainnet" or "testnet", got "${network}"`);
}

export const config = {
  network,
  net: NETWORKS[network],
  port: Number(env("PORT", "3000")),
  publicUrl: env("PUBLIC_URL", "http://localhost:3000"),
  payTo: env("PAY_TO_ADDRESS", "0x0000000000000000000000000000000000000000"),
  offerFeeAtomic: env("OFFER_FEE_ATOMIC", "10000"),
  x402ApiKey: process.env.X402_API_KEY ?? "",
  /** Gate 0: require a Verified by Concordium badge (CIS-8004) on POST /offers. Set CONCORDIUM_BADGE_GATE=off to disable. */
  concordiumBadgeGate: env("CONCORDIUM_BADGE_GATE", "on") !== "off",
  /** Agent Registry MCP service (REST check-badge) used to verify badges. */
  concordiumRegistryUrl: env("CONCORDIUM_REGISTRY_URL", "https://agent-registry-mcp.concordium.com"),
  /** This agent's own CIS-8004 badge token address (testnet Agent #1826); public on-chain data. */
  concordiumAgentToken: env("CONCORDIUM_AGENT_TOKEN", "JyP9UXeJPUKZRjBKdt5y6"),
  /**
   * Concordium testnet x402 offer fee (native CCD, sponsored tx), env-gated by
   * CONCORDIUM_X402=on. Null when off; throws at startup when on but invalid.
   */
  concordiumX402: parseConcordiumX402Config(process.env),
  selfSybilLimit: Number(env("SELF_SYBIL_LIMIT", "0")),
  selfRateLimitPerMinute: Number(env("SELF_RATE_LIMIT_PER_MINUTE", "10")),
  /** Bearer token for the creator inbox (GET/PATCH /offers). Empty = open (local dev only). */
  creatorToken: process.env.CREATOR_TOKEN ?? "",
  explorerTx: network === "mainnet" ? "https://celoscan.io/tx/" : "https://celo-sepolia.blockscout.com/tx/",
  attributionCodes: env("ATTRIBUTION_CODES", "celo_28a711ea2d86,celo_4a75b42fc868")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean),
};

/** True when PAY_TO_ADDRESS is a real Celo payout address (not unset/zero). */
export function isValidCeloPayTo(address: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(address) && !/^0x0{40}$/i.test(address);
}
