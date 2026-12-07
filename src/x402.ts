import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import {
  HTTPFacilitatorClient,
  type FacilitatorClient,
  type RoutesConfig,
} from "@x402/core/server";
import { x402Facilitator } from "@x402/core/facilitator";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { ExactConcordiumScheme as ConcordiumServerScheme } from "@x402/concordium/exact/server";
import { ExactConcordiumScheme as ConcordiumFacilitatorScheme } from "@x402/concordium/exact/facilitator";
import {
  getConcordiumGrpcUrl,
  parseGrpcUrl,
  toConcordiumFacilitatorSigner,
} from "@x402/concordium";
import { config, isValidCeloPayTo } from "./config.js";
import {
  CONCORDIUM_TESTNET_CAIP2,
  concordiumOfferAccept,
  type ConcordiumX402Config,
} from "./concordiumX402.js";

/**
 * Gate 2: verified brand agents pay a small fee per offer, over x402.
 *
 * Celo (default): the buyer signs an EIP-3009 authorization off-chain; the
 * hosted Celo facilitator verifies, settles on-chain and pays the gas.
 * Funds go straight to PAY_TO_ADDRESS.
 * Docs: https://docs.celo.org/build/agents/x402-add-celo
 *
 * Concordium testnet (CONCORDIUM_X402=on): the buyer sender-signs a V1
 * sponsored transaction paying native CCD to CCD_PAY_TO_ADDRESS. There is
 * no public Concordium facilitator, so this process runs its own: the
 * sponsor account (CCD_FACILITATOR_ADDRESS) co-signs, submits and pays gas.
 * Sponsor, payer and payTo must be three distinct accounts.
 */

type OfferAccept =
  | ReturnType<typeof concordiumOfferAccept>
  | {
      scheme: "exact";
      network: `${string}:${string}`;
      payTo: string;
      price: { amount: string; asset: string; extra: { name: string; version: string } };
    };

/**
 * Builds the POST /offers route config. Pure, so pricing can be unit-tested.
 * Celo accepts are included unless `includeCelo` is false (Concordium-only
 * demo with no valid Celo PAY_TO_ADDRESS — never advertise a burn address);
 * the Concordium accept is added only when Concordium x402 is configured.
 */
export function buildOfferRoutes(opts: {
  celoAccepts: OfferAccept[];
  includeCelo: boolean;
  concordium: ConcordiumX402Config | null;
}): RoutesConfig {
  const accepts: OfferAccept[] = [
    ...(opts.includeCelo ? opts.celoAccepts : []),
    ...(opts.concordium ? [concordiumOfferAccept(opts.concordium)] : []),
  ];
  return {
    "POST /offers": {
      accepts,
      description: "Send a collaboration offer to the creator's inbox (human-backed agents only)",
      mimeType: "application/json",
    },
  };
}

const celoAccepts: OfferAccept[] = config.net.feeTokens.map((t) => ({
  scheme: "exact" as const,
  network: config.net.caip2,
  payTo: config.payTo,
  price: { amount: config.offerFeeAtomic, asset: t.address, extra: { name: t.name, version: t.version } },
}));

const concordium = config.concordiumX402;
// With Concordium x402 on and no valid Celo payout address this is a
// Concordium-only deployment: drop the Celo accepts (and its facilitator)
// instead of advertising the zero address. Otherwise behaviour is unchanged.
const includeCelo = !concordium || isValidCeloPayTo(config.payTo);

export const routes: RoutesConfig = buildOfferRoutes({ celoAccepts, includeCelo, concordium });

function celoFacilitatorClient(): FacilitatorClient {
  return new HTTPFacilitatorClient({
    url: config.net.x402Facilitator,
    createAuthHeaders: async () => {
      const h = { "X-API-Key": config.x402ApiKey };
      return { verify: h, settle: h, supported: h };
    },
  });
}

/** In-process Concordium facilitator: sponsor-signs, submits, waits for finalization. */
function concordiumFacilitatorClient(cfg: ConcordiumX402Config): FacilitatorClient {
  const [host, port] = parseGrpcUrl(getConcordiumGrpcUrl(CONCORDIUM_TESTNET_CAIP2));
  const signer = toConcordiumFacilitatorSigner(cfg.facilitatorAddress, cfg.facilitatorPrivateKey, {
    host,
    port,
    useTls: true,
  });
  const facilitator = new x402Facilitator().register(
    CONCORDIUM_TESTNET_CAIP2,
    new ConcordiumFacilitatorScheme({ signer, requireFinalization: true }),
  );
  return {
    verify: (payload, requirements) => facilitator.verify(payload, requirements),
    settle: (payload, requirements) => facilitator.settle(payload, requirements),
    getSupported: async () => {
      const supported = facilitator.getSupported();
      return {
        ...supported,
        kinds: supported.kinds.map((k) => ({ ...k, network: k.network as `${string}:${string}` })),
      };
    },
  };
}

const facilitatorClients: FacilitatorClient[] = [
  ...(includeCelo ? [celoFacilitatorClient()] : []),
  ...(concordium ? [concordiumFacilitatorClient(concordium)] : []),
];

const server = new x402ResourceServer(facilitatorClients);
if (includeCelo) server.register(config.net.caip2, new ExactEvmScheme());
if (concordium) server.register(CONCORDIUM_TESTNET_CAIP2, new ConcordiumServerScheme());

/** Settles only when the handler answers < 400, so a rejected offer is not charged. */
export const offerPaywall = () => paymentMiddleware(routes, server);
