import type { RequestHandler } from "express";

/**
 * Demo-mode Gate 2, used when PAY_TO_ADDRESS is not configured outside
 * production so the server can start offline with no secrets (e.g. for
 * reviewers running `npm start` from a clean clone).
 *
 * It never settles a payment: POST /offers always gets a 402 explaining
 * that payments are disabled in demo mode. Production stays fail-closed:
 * server.ts refuses to start without a valid PAY_TO_ADDRESS, so real
 * fees can never be burned or sent to a placeholder address.
 */
export const demoPaywall = (): RequestHandler => (req, res, next) => {
  if (!(req.method === "POST" && req.path === "/offers")) return next();
  return void res.status(402).json({
    error:
      "Demo mode: payments are disabled because PAY_TO_ADDRESS is not configured. Set PAY_TO_ADDRESS (see .env.example) to accept real x402 payments.",
    demoMode: true,
  });
};
