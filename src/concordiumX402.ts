/**
 * Concordium testnet x402 (Exact scheme, native CCD, sponsored transactions).
 *
 * Pure config parsing/validation, kept separate from src/x402.ts so it can be
 * unit-tested without env or network. The wiring (server scheme + in-process
 * facilitator) lives in src/x402.ts.
 *
 * There is no public Concordium facilitator, so the resource server runs its
 * own facilitator in-process: the facilitator (sponsor) account co-signs the
 * payer's partially-signed V1 transaction, submits it and pays the gas.
 * The facilitator rules require sponsor, payer and payTo to be three
 * distinct accounts (the sponsor may be neither sender nor recipient).
 */

/** CAIP-2 identifier for Concordium testnet (matches @x402/concordium). */
export const CONCORDIUM_TESTNET_CAIP2 = "ccd:4221332d34e1694168c2a0c0b3fd0f27" as const;

/** Default offer fee: 1 CCD, in microCCD (CCD has 6 decimals). */
export const DEFAULT_CCD_OFFER_FEE_MICROCCD = "1000000";

import { createHash } from "node:crypto";

/** Concordium account addresses are 50-char base58check strings. */
const CONCORDIUM_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{50}$/;
const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/**
 * True for a well-formed Concordium account address: 50-char base58 with a
 * valid base58check checksum (1 version byte + 32-byte account hash + 4-byte
 * double-SHA256 checksum). The checksum check matters: a format-valid but
 * mistyped address would otherwise crash the facilitator signer at startup
 * with an opaque error, or worse, send the fee to a wrong-but-valid account.
 */
export function isConcordiumAddress(value: string): boolean {
  if (!CONCORDIUM_ADDRESS_RE.test(value)) return false;
  let n = 0n;
  for (const ch of value) n = n * 58n + BigInt(BASE58_ALPHABET.indexOf(ch));
  let hex = n.toString(16);
  if (hex.length % 2) hex = `0${hex}`;
  const bytes = Buffer.from(hex, "hex");
  if (bytes.length !== 37 || bytes[0] !== 1) return false;
  const payload = bytes.subarray(0, 33);
  const checksum = bytes.subarray(33);
  const hash = createHash("sha256")
    .update(createHash("sha256").update(payload).digest())
    .digest();
  return checksum.equals(hash.subarray(0, 4));
}

export interface ConcordiumX402Config {
  /** Account that receives the CCD offer fee. */
  payTo: string;
  /** Facilitator/sponsor account that co-signs and pays gas. */
  facilitatorAddress: string;
  /** Sponsor signing key. Secret: env only, never logged or exposed. */
  facilitatorPrivateKey: string;
  /** Offer fee in microCCD, canonical decimal string. */
  feeMicroCcd: string;
}

/**
 * Parses the Concordium x402 env gate.
 *
 * Returns null when CONCORDIUM_X402 is unset or "off" (Celo-only behaviour,
 * exactly as before). When it is "on", every required value must be present
 * and valid — anything missing or malformed throws, so a half-configured
 * deployment fails closed at startup instead of silently dropping the
 * Concordium payment option.
 */
export function parseConcordiumX402Config(
  env: Record<string, string | undefined>,
): ConcordiumX402Config | null {
  const gate = env.CONCORDIUM_X402?.trim();
  if (gate === undefined || gate === "" || gate === "off") return null;
  if (gate !== "on") {
    throw new Error(`CONCORDIUM_X402 must be "on" or "off", got "${gate}"`);
  }

  const payTo = env.CCD_PAY_TO_ADDRESS?.trim() ?? "";
  const facilitatorAddress = env.CCD_FACILITATOR_ADDRESS?.trim() ?? "";
  const facilitatorPrivateKey = env.CCD_FACILITATOR_PRIVATE_KEY?.trim() ?? "";
  const missing = [
    ...(payTo ? [] : ["CCD_PAY_TO_ADDRESS"]),
    ...(facilitatorAddress ? [] : ["CCD_FACILITATOR_ADDRESS"]),
    ...(facilitatorPrivateKey ? [] : ["CCD_FACILITATOR_PRIVATE_KEY"]),
  ];
  if (missing.length > 0) {
    throw new Error(
      `CONCORDIUM_X402=on but ${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} not set (see .env.example)`,
    );
  }
  if (!isConcordiumAddress(payTo)) {
    throw new Error("CCD_PAY_TO_ADDRESS is not a valid Concordium account address (50-char base58check)");
  }
  if (!isConcordiumAddress(facilitatorAddress)) {
    throw new Error("CCD_FACILITATOR_ADDRESS is not a valid Concordium account address (50-char base58check)");
  }
  if (facilitatorAddress === payTo) {
    throw new Error(
      "CCD_FACILITATOR_ADDRESS (sponsor) must differ from CCD_PAY_TO_ADDRESS: " +
        "the facilitator may not be the recipient of the payment it sponsors",
    );
  }

  const feeRaw = env.CCD_OFFER_FEE_MICROCCD?.trim() || DEFAULT_CCD_OFFER_FEE_MICROCCD;
  if (!/^[0-9]+$/.test(feeRaw) || BigInt(feeRaw) <= 0n) {
    throw new Error(
      `CCD_OFFER_FEE_MICROCCD must be a positive integer amount of microCCD, got "${feeRaw}"`,
    );
  }

  return { payTo, facilitatorAddress, facilitatorPrivateKey, feeMicroCcd: BigInt(feeRaw).toString() };
}

/** The x402 `accepts` entry advertising the Concordium CCD offer fee. */
export function concordiumOfferAccept(cfg: ConcordiumX402Config) {
  return {
    scheme: "exact" as const,
    network: CONCORDIUM_TESTNET_CAIP2,
    payTo: cfg.payTo,
    price: { amount: cfg.feeMicroCcd, asset: "CCD" },
  };
}
