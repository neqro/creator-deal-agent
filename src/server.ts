import { createApp } from "./app.js";
import { config } from "./config.js";
import { attributionCodes } from "./attribution.js";
import { requireHumanBackedAgent } from "./selfAgent.js";
import { createBadgeChecker, requireConcordiumBadge } from "./concordiumBadge.js";
import { offerPaywall } from "./x402.js";
import { demoPaywall } from "./demo.js";

if (!config.creatorToken) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("CREATOR_TOKEN is empty: refusing to start with an open inbox in production");
  }
  console.warn("CREATOR_TOKEN is empty: the inbox is readable by anyone (dev only)");
}
const payToValid = /^0x[0-9a-fA-F]{40}$/.test(config.payTo) && !/^0x0{40}$/i.test(config.payTo);
if (!payToValid && process.env.NODE_ENV === "production") {
  throw new Error("PAY_TO_ADDRESS is missing, malformed or the zero address: offer fees would be burned. Set PAY_TO_ADDRESS (see .env.example)");
}
// Outside production, a missing PAY_TO_ADDRESS starts demo mode instead of
// crashing: the server runs offline with no secrets, but Gate 2 never
// settles a payment (see demo.ts). Production stays fail-closed above.
const demoMode = !payToValid;
if (demoMode) {
  console.warn("PAY_TO_ADDRESS is not configured: starting in DEMO MODE — payments are disabled, no fee will be collected. Set PAY_TO_ADDRESS (see .env.example) for real x402 payments");
} else if (!config.x402ApiKey) {
  console.warn("X402_API_KEY is empty: the facilitator may reject verify/settle calls");
}

const { app } = createApp({
  ...(config.concordiumBadgeGate
    ? { gate0: requireConcordiumBadge(createBadgeChecker({ baseUrl: config.concordiumRegistryUrl })) }
    : {}),
  gate1: requireHumanBackedAgent(),
  gate2: demoMode ? demoPaywall() : offerPaywall(),
  creatorToken: config.creatorToken,
  info: {
    network: config.network,
    chainId: config.net.chainId,
    feeAtomic: config.offerFeeAtomic,
    demoMode,
    concordium: { badgeGate: config.concordiumBadgeGate, agentToken: config.concordiumAgentToken, network: "testnet" },
  },
});

app.listen(config.port, () => {
  console.log(`creator-deal-agent on :${config.port} (${config.network}, chain ${config.net.chainId})`);
  console.log(`attribution codes: ${attributionCodes.join(", ")}`);
  console.log(
    config.concordiumBadgeGate
      ? `Gate 0: Concordium badge required (own badge ${config.concordiumAgentToken}, testnet Agent #1826)`
      : "Gate 0: Concordium badge gate OFF (CONCORDIUM_BADGE_GATE=off)",
  );
});
