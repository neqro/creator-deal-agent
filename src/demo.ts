import type { RequestHandler } from "express";

/**
 * Demo-mode Gate 2, used when neither PAY_TO_ADDRESS nor Concordium x402
 * (CONCORDIUM_X402=on) is configured outside production, so the server can
 * start offline with no secrets (e.g. reviewers running `npm start` from a
 * clean clone).
 *
 * It never settles a payment: POST /offers always gets a 402 explaining
 * that payments are disabled in demo mode. Production stays fail-closed:
 * server.ts refuses to start without a payment rail, so real
 * fees can never be burned or sent to a placeholder address.
 */
export const demoPaywall = (): RequestHandler => (req, res, next) => {
  if (!(req.method === "POST" && req.path === "/offers")) return next();
  return void res.status(402).json({
    error:
      "Demo mode: payments are disabled because PAY_TO_ADDRESS is not configured and Concordium x402 is off. Set PAY_TO_ADDRESS or CONCORDIUM_X402=on (see .env.example) to accept real x402 payments.",
    demoMode: true,
  });
};
