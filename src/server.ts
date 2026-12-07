import { createApp } from "./app.js";
import { config, isValidCeloPayTo } from "./config.js";
import { attributionCodes } from "./attribution.js";
import { requireHumanBackedAgent } from "./selfAgent.js";
import { createBadgeChecker, requireConcordiumBadge } from "./concordiumBadge.js";
import { CONCORDIUM_TESTNET_CAIP2 } from "./concordiumX402.js";
import { offerPaywall } from "./x402.js";
import { demoPaywall } from "./demo.js";

if (!config.creatorToken) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("CREATOR_TOKEN is empty: refusing to start with an open inbox in production");
  }
  console.warn("CREATOR_TOKEN is empty: the inbox is readable by anyone (dev only)");
}
const payToValid = isValidCeloPayTo(config.payTo);
// Concordium x402 config is validated at load (config.ts): non-null means
// CONCORDIUM_X402=on with a valid payTo/sponsor/fee, so the real paywall can
// run Concordium-only even without a Celo PAY_TO_ADDRESS.
const concordiumX402 = config.concordiumX402;
if (!payToValid && !concordiumX402 && process.env.NODE_ENV === "production") {
  throw new Error("PAY_TO_ADDRESS is missing, malformed or the zero address and Concordium x402 is off: offer fees would be burned. Set PAY_TO_ADDRESS or CONCORDIUM_X402=on with CCD_* values (see .env.example)");
}
// Outside production, no payment rail configured starts demo mode instead of
// crashing: the server runs offline with no secrets, but Gate 2 never
// settles a payment (see demo.ts). Production stays fail-closed above.
const demoMode = !payToValid && !concordiumX402;
if (demoMode) {
  console.warn("PAY_TO_ADDRESS is not configured and Concordium x402 is off: starting in DEMO MODE — payments are disabled, no fee will be collected. Set PAY_TO_ADDRESS or CONCORDIUM_X402=on (see .env.example) for real x402 payments");
} else if (payToValid && !config.x402ApiKey) {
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
    concordium: {
      badgeGate: config.concordiumBadgeGate,
      agentToken: config.concordiumAgentToken,
      network: "testnet",
      // Public payment facts only — the sponsor private key never leaves env.
      x402: concordiumX402
        ? {
            enabled: true,
            network: CONCORDIUM_TESTNET_CAIP2,
            feeMicroCcd: concordiumX402.feeMicroCcd,
            payTo: concordiumX402.payTo,
            sponsor: concordiumX402.facilitatorAddress,
          }
        : { enabled: false },
    },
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
  console.log(
    concordiumX402
      ? `Gate 2: Concordium testnet x402 ON — ${concordiumX402.feeMicroCcd} microCCD to ${concordiumX402.payTo}, sponsored by ${concordiumX402.facilitatorAddress}`
      : "Gate 2: Concordium x402 OFF (CONCORDIUM_X402=on to enable)",
  );
});
