import { describe, expect, it } from "vitest";
import {
  CONCORDIUM_TESTNET_CAIP2,
  concordiumOfferAccept,
  isConcordiumAddress,
  parseConcordiumX402Config,
  type ConcordiumX402Config,
} from "../src/concordiumX402.js";
import { buildOfferRoutes } from "../src/x402.js";

// Checksum-valid base58check addresses (synthetic payloads; not real accounts).
const PAY_TO = "2zqgdLU9hpajqS5W1CWkRLoqCoUnLSt3YGNCaig6LGBbv2usqs";
const SPONSOR = "31iyK22Ee9YLhPcXZ5WybGXooRhPfC2QNKakzScQXUhM6ssMsX";
const PAYER = "3jGnhfVh17P89WUuGUbuBnq5XLYgrdqmrAaS7Ti1bJ99XVxpK2";

const validEnv = {
  CONCORDIUM_X402: "on",
  CCD_PAY_TO_ADDRESS: PAY_TO,
  CCD_FACILITATOR_ADDRESS: SPONSOR,
  CCD_FACILITATOR_PRIVATE_KEY: "test-only-placeholder",
};

const cfg: ConcordiumX402Config = {
  payTo: PAY_TO,
  facilitatorAddress: SPONSOR,
  facilitatorPrivateKey: "test-only-placeholder",
  feeMicroCcd: "1000000",
};

describe("parseConcordiumX402Config", () => {
  it("is off (null) when CONCORDIUM_X402 is unset, empty or off", () => {
    expect(parseConcordiumX402Config({})).toBeNull();
    expect(parseConcordiumX402Config({ CONCORDIUM_X402: "" })).toBeNull();
    expect(parseConcordiumX402Config({ CONCORDIUM_X402: "off" })).toBeNull();
  });

  it("rejects an unknown gate value instead of silently disabling", () => {
    expect(() => parseConcordiumX402Config({ CONCORDIUM_X402: "yes" })).toThrow(/CONCORDIUM_X402/);
  });

  it("fails closed listing every missing required value", () => {
    expect(() => parseConcordiumX402Config({ CONCORDIUM_X402: "on" })).toThrow(
      /CCD_PAY_TO_ADDRESS.*CCD_FACILITATOR_ADDRESS.*CCD_FACILITATOR_PRIVATE_KEY/,
    );
    expect(() =>
      parseConcordiumX402Config({ ...validEnv, CCD_FACILITATOR_PRIVATE_KEY: "  " }),
    ).toThrow(/CCD_FACILITATOR_PRIVATE_KEY/);
  });

  it("parses a valid config with the default 1 CCD fee", () => {
    expect(parseConcordiumX402Config(validEnv)).toEqual(cfg);
  });

  it("accepts a custom fee and canonicalizes it", () => {
    const parsed = parseConcordiumX402Config({ ...validEnv, CCD_OFFER_FEE_MICROCCD: "0250000" });
    expect(parsed?.feeMicroCcd).toBe("250000");
  });

  it("rejects sponsor == payTo", () => {
    expect(() =>
      parseConcordiumX402Config({ ...validEnv, CCD_FACILITATOR_ADDRESS: PAY_TO }),
    ).toThrow(/must differ/);
  });

  it("rejects malformed addresses", () => {
    // Includes a format-valid address with a broken checksum (last char flipped).
    const badChecksum = PAY_TO.slice(0, 49) + (PAY_TO.endsWith("s") ? "t" : "s");
    for (const bad of ["0x1234", PAY_TO.slice(1), PAY_TO + "1", "0".repeat(50), "l".repeat(50), badChecksum]) {
      expect(() => parseConcordiumX402Config({ ...validEnv, CCD_PAY_TO_ADDRESS: bad })).toThrow(
        /CCD_PAY_TO_ADDRESS/,
      );
      expect(() =>
        parseConcordiumX402Config({ ...validEnv, CCD_FACILITATOR_ADDRESS: bad }),
      ).toThrow(/CCD_FACILITATOR_ADDRESS/);
    }
  });

  it("rejects non-positive or non-integer fees", () => {
    for (const bad of ["0", "-1", "1.5", "1e6", "abc"]) {
      expect(() =>
        parseConcordiumX402Config({ ...validEnv, CCD_OFFER_FEE_MICROCCD: bad }),
      ).toThrow(/CCD_OFFER_FEE_MICROCCD/);
    }
  });
});

describe("isConcordiumAddress", () => {
  it("accepts a real-shaped 50-char base58 address", () => {
    expect(PAYER).toHaveLength(50);
    expect(isConcordiumAddress(PAYER)).toBe(true);
    expect(isConcordiumAddress(PAY_TO)).toBe(true);
    expect(isConcordiumAddress(SPONSOR)).toBe(true);
    expect(isConcordiumAddress("4" + "1".repeat(49))).toBe(false); // bad checksum
  });
});

describe("concordiumOfferAccept", () => {
  it("advertises exact CCD on Concordium testnet to payTo", () => {
    expect(concordiumOfferAccept(cfg)).toEqual({
      scheme: "exact",
      network: "ccd:4221332d34e1694168c2a0c0b3fd0f27",
      payTo: PAY_TO,
      price: { amount: "1000000", asset: "CCD" },
    });
    expect(CONCORDIUM_TESTNET_CAIP2).toBe("ccd:4221332d34e1694168c2a0c0b3fd0f27");
  });
});

describe("buildOfferRoutes", () => {
  const celoAccepts = [
    {
      scheme: "exact" as const,
      network: "eip155:42220" as const,
      payTo: "0x0000000000000000000000000000000000000001",
      price: { amount: "10000", asset: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e", extra: { name: "Tether USD", version: "1" } },
    },
  ];
  const acceptsOf = (routes: ReturnType<typeof buildOfferRoutes>) =>
    (routes as Record<string, { accepts: Array<{ network: string; payTo: string; price: { amount: string; asset: string } }> }>)[
      "POST /offers"
    ].accepts;

  it("is Celo-only when Concordium x402 is off", () => {
    const accepts = acceptsOf(buildOfferRoutes({ celoAccepts, includeCelo: true, concordium: null }));
    expect(accepts).toHaveLength(1);
    expect(accepts[0].network).toBe("eip155:42220");
  });

  it("adds the Concordium CCD accept next to the Celo options when on", () => {
    const accepts = acceptsOf(buildOfferRoutes({ celoAccepts, includeCelo: true, concordium: cfg }));
    expect(accepts.map((a) => a.network)).toEqual(["eip155:42220", CONCORDIUM_TESTNET_CAIP2]);
    const ccd = accepts[1];
    expect(ccd.payTo).toBe(PAY_TO);
    expect(ccd.price).toEqual({ amount: "1000000", asset: "CCD" });
  });

  it("is Concordium-only when Celo has no valid payout address", () => {
    const accepts = acceptsOf(buildOfferRoutes({ celoAccepts, includeCelo: false, concordium: cfg }));
    expect(accepts).toHaveLength(1);
    expect(accepts[0].network).toBe(CONCORDIUM_TESTNET_CAIP2);
  });
});
