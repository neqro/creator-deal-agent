import { createApp } from "./app.js";
import { config } from "./config.js";
import { attributionCodes } from "./attribution.js";
import { requireHumanBackedAgent } from "./selfAgent.js";
import { offerPaywall } from "./x402.js";

if (!config.creatorToken) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("CREATOR_TOKEN is empty: refusing to start with an open inbox in production");
  }
  console.warn("CREATOR_TOKEN is empty: the inbox is readable by anyone (dev only)");
}
if (!/^0x[0-9a-fA-F]{40}$/.test(config.payTo) || /^0x0{40}$/i.test(config.payTo)) {
  throw new Error("PAY_TO_ADDRESS is missing, malformed or the zero address: offer fees would be burned. Set PAY_TO_ADDRESS (see .env.example)");
}
if (!config.x402ApiKey) console.warn("X402_API_KEY is empty: the facilitator may reject verify/settle calls");

const { app } = createApp({
  gate1: requireHumanBackedAgent(),
  gate2: offerPaywall(),
  creatorToken: config.creatorToken,
  info: { network: config.network, chainId: config.net.chainId, feeAtomic: config.offerFeeAtomic },
});

app.listen(config.port, () => {
  console.log(`creator-deal-agent on :${config.port} (${config.network}, chain ${config.net.chainId})`);
  console.log(`attribution codes: ${attributionCodes.join(", ")}`);
});
