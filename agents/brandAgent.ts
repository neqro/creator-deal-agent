/**
 * Demo BRAND agent (verified). Signs with its Self Agent ID key, presents its
 * Verified by Concordium badge, and pays the x402 fee when asked.
 *
 *   SERVICE_URL=http://localhost:3000 BRAND_AGENT_PRIVATE_KEY=0x... npm run agent:brand
 *
 * Payment rail: PAYMENT_NETWORK=celo (default, stablecoin fee) or
 * PAYMENT_NETWORK=concordium (native CCD on Concordium testnet, sponsored
 * transaction — the server's facilitator pays gas; needs CCD_PAYER_ADDRESS +
 * CCD_PAYER_PRIVATE_KEY, a third account distinct from sponsor and payTo).
 * Keys live only in your local env / .self/brand-agent.key. Never commit them.
 */
import "dotenv/config";
import { readFileSync, existsSync } from "node:fs";
import { SelfAgent } from "@selfxyz/agent-sdk";
import { x402Client, x402HTTPClient } from "@x402/core/client";
import { registerExactEvmScheme } from "@x402/evm/exact/client";
import { ExactConcordiumScheme } from "@x402/concordium/exact/client";
import { buildBasicAccountSigner, AccountAddress } from "@concordium/web-sdk";
import { privateKeyToAccount } from "viem/accounts";
import { CONCORDIUM_TESTNET_CAIP2, isConcordiumAddress } from "../src/concordiumX402.js";

const url = (process.env.SERVICE_URL ?? "http://localhost:3000").replace(/\/$/, "") + "/offers";
let key = process.env.BRAND_AGENT_PRIVATE_KEY?.trim();
if (!key && existsSync(".self/brand-agent.key")) key = readFileSync(".self/brand-agent.key", "utf8").trim();
if (!key) throw new Error("Set BRAND_AGENT_PRIVATE_KEY or create .self/brand-agent.key");
if (!key.startsWith("0x")) key = `0x${key}`;

const offer = {
  brand: process.env.BRAND_NAME ?? "Demo Coffee Co.",
  title: process.env.OFFER_TITLE ?? "Spring campaign: 3 reels",
  message: process.env.OFFER_MESSAGE ?? "We love your channel. Budget for 3 reels, product shipped free.",
  budgetUsd: Number(process.env.OFFER_BUDGET ?? 500),
  contact: process.env.OFFER_CONTACT ?? "hello@example.com",
};
const body = JSON.stringify(offer);

const network = (process.env.CELO_NETWORK ?? "mainnet") as "mainnet" | "testnet";
const self = new SelfAgent({ privateKey: key, network });

const paymentNetwork = process.env.PAYMENT_NETWORK?.trim() || "celo";
if (paymentNetwork !== "celo" && paymentNetwork !== "concordium") {
  throw new Error(`PAYMENT_NETWORK must be "celo" or "concordium", got "${paymentNetwork}"`);
}

function concordiumPayClient(): x402HTTPClient {
  const payerAddress = process.env.CCD_PAYER_ADDRESS?.trim() ?? "";
  const payerPrivateKey = process.env.CCD_PAYER_PRIVATE_KEY?.trim() ?? "";
  if (!payerAddress || !payerPrivateKey) {
    throw new Error("PAYMENT_NETWORK=concordium needs CCD_PAYER_ADDRESS and CCD_PAYER_PRIVATE_KEY (see .env.example)");
  }
  if (!isConcordiumAddress(payerAddress)) {
    throw new Error("CCD_PAYER_ADDRESS is not a valid Concordium account address (50-char base58check)");
  }
  const signer = {
    accountAddress: AccountAddress.fromBase58(payerAddress),
    signer: buildBasicAccountSigner(payerPrivateKey),
  };
  // The 402 may advertise Celo options too; always pick the Concordium one.
  // CCD is not a default asset for the client's spend controls, so opt it in
  // explicitly with a 10 CCD per-payment cap.
  const client = x402Client.fromConfig({
    schemes: [{ network: CONCORDIUM_TESTNET_CAIP2, client: new ExactConcordiumScheme(signer) }],
    paymentRequirementsSelector: (_version, requirements) => {
      const req = requirements.find((r) => r.network === CONCORDIUM_TESTNET_CAIP2);
      if (!req) throw new Error("Server did not offer a Concordium testnet payment option (is CONCORDIUM_X402=on?)");
      return req;
    },
    spendControls: {
      allowedAssets: [{ network: CONCORDIUM_TESTNET_CAIP2, asset: "CCD", maxAmountPerPayment: "10000000" }],
    },
  });
  return new x402HTTPClient(client);
}

const pay =
  paymentNetwork === "concordium"
    ? concordiumPayClient()
    : new x402HTTPClient(
        registerExactEvmScheme(new x402Client(), { signer: privateKeyToAccount(key as `0x${string}`) }),
      );

// Gate 0: present our Verified by Concordium badge (CIS-8004 testnet Agent #1826).
const badge = process.env.CONCORDIUM_BADGE_TOKEN ?? "JyP9UXeJPUKZRjBKdt5y6";

async function send(extra: Record<string, string> = {}) {
  const sig = await self.signRequest("POST", url, body);
  return fetch(url, {
    method: "POST",
    body,
    headers: { "content-type": "application/json", "x-concordium-badge": badge, ...sig, ...extra },
  });
}

let res = await send();
if (res.status === 402) {
  console.log(`402 Payment Required: paying the x402 offer fee via ${paymentNetwork}...`);
  const required = pay.getPaymentRequiredResponse((n) => res.headers.get(n), await res.clone().json().catch(() => undefined));
  const payload = await pay.createPaymentPayload(required);
  res = await send(pay.encodePaymentSignatureHeader(payload));
}
console.log(res.status, await res.text());
const receipt = res.headers.get("payment-response");
if (receipt) console.log("settlement:", Buffer.from(receipt, "base64").toString());
