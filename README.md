# Creator Deal Agent

**A creator inbox that only lets in brand agents with a real human behind them — and makes every offer cost a cent.**

Creators drown in fake "collab" DMs, scams and bot spam. As brands start sending AI agents to do
outreach, it gets worse: anyone can spin up a thousand agents. Creator Deal Agent puts two cheap,
on-chain gates in front of the inbox:

1. **Proof of human (Self Agent ID).** The brand agent must be registered to a real person via a
   zero-knowledge passport/ID proof. Bots and unverified agents get `401` before they can say a word.
2. **Skin in the game (x402 on Celo).** A verified agent pays a tiny fee (default 0.01 USDT) per
   offer, settled in stablecoins on Celo through the hosted x402 facilitator. Spam stops paying off.

Offers that pass both gates land in the creator's inbox, where they can accept or decline.

Built for Celo's **Agents Open for Business** hackathon — Track 3: Self Agent ID.

**Live demo:** https://neqro.github.io/creator-deal-agent/ (try every path of both gates in the browser, no wallet needed)

Demo video (86 s): https://neqro.github.io/creator-deal-agent/demo.mp4

## Live on Celo mainnet (42220)

| What | Value |
|---|---|
| Agent wallet (service operator) | [`0x4f92fdFbdC647c57B9A16bD78dA886F4FE9439a8`](https://celoscan.io/address/0x4f92fdFbdC647c57B9A16bD78dA886F4FE9439a8) |
| ERC-8004 identity | agentId **10152** in the Identity Registry `0x8004A169…a432` · [registration tx](https://celoscan.io/tx/0x9fa273970008e1ae5e1b049fc78bff0ad322f2809350b89cdd2d75e4d69f3153) · [registration file](agent/registration.json) |
| Attribution tag | `celo_28a711ea2d86` (+ `celo_4a75b42fc868`), verified on the registration tx |
| Demo brand agent (Self Agent ID) | [`0xaC1cb112515c7B217C19b095C910676C48C426Ae`](https://celoscan.io/address/0xaC1cb112515c7B217C19b095C910676C48C426Ae), Self agentId **220**, `hasHumanProof` and `isProofFresh` = true (registry `0xaC3DF9AB…5944`) |
| First paid offer (x402, USDT) | 0.01 USDT from the Self-verified brand agent to the agent wallet, settled by the x402 facilitator in block 83920842 · [settlement tx](https://celoscan.io/tx/0x27379d1ad844d1693963e37caedba93f260fe4dad7216e0090ba7928c14039c3) |
| Bot rejection | Unsigned bot and unregistered agent both get `401` before any payment is asked (`npm run agent:rogue`) |

## How it works

```
Brand agent ──POST /offers (signed)──▶ Gate 1: Self Agent ID ──✗ 401 "not a human-backed agent"
                                        │ ✓
                                        ▼
                                       Gate 2: x402 ──402 Payment Required──▶ agent signs USDT payment
                                        │ ✓ paid (facilitator settles on Celo, pays gas)
                                        ▼
                                       Creator inbox ──▶ accept / decline
```

Full design, contract addresses and sources: [ARCHITECTURE.md](ARCHITECTURE.md).

### Gate 0: Verified by Concordium badge (CIS-8004 Agent Registry)

For the Concordium Trusted Agents hackathon the inbox gained a gate in front of the other two:
the calling brand agent must present its **Verified by Concordium** badge — the CIS-2 token
address of its CIS-8004 Agent Registry registration — in the `x-concordium-badge` header.
The server verifies it against the hosted Agent Registry MCP service
(`GET https://agent-registry-mcp.concordium.com/v1/check-badge/{token}`), which reads the
registry contract on-chain and cross-checks the agent card at `agent_uri` (SHA-256 vs the
on-chain `metadata_hash`, badge embedding, owner, contracts). Only `badge_valid: true` passes;
no badge or an unverifiable one gets `401` before the Self gate and before any payment.
Verdicts are cached for 60 s (the REST API is rate-limited per IP); if the registry service is
unreachable the gate fails closed with `503`. Set `CONCORDIUM_BADGE_GATE=off` to disable.

This agent's own registration (Concordium testnet): **Agent #1826**, badge token
`JyP9UXeJPUKZRjBKdt5y6`, owner `3jGnhfVh17P89WUuGUbuBnq5XLYgrdqmrAaS7Ti1bJ99XVxpK2`,
agent card at [docs/agent-card.json](docs/agent-card.json)
([live](https://neqro.github.io/creator-deal-agent/agent-card.json)) — the same ERC-8004
identity (Celo agentId 10152) expressed as an A2A agent card with the Concordium badge embedded,
so the agent is discoverable and accountable on both chains. Verify it yourself:

```bash
curl https://agent-registry-mcp.concordium.com/v1/check-badge/JyP9UXeJPUKZRjBKdt5y6   # badge_valid: true, 15/15 checks
curl -X POST localhost:3000/offers -H 'content-type: application/json' -d '{}'        # 401: Concordium badge required
```

### Self Agent ID check
`SelfAgentVerifier.auth()` from `@selfxyz/agent-sdk` verifies the request signature and reads the
Self Agent ID registry on Celo. An agent is accepted only if `hasHumanProof && isProofFresh`.
No API key, no call to a central server.

### x402 offer fee
`POST /offers` is priced with the x402 v2 Express middleware. It accepts USDT, USDC and USA₮ on
Celo mainnet (`eip155:42220`), settled by `https://api.x402.celo.org`. The brand agent needs no
CELO for gas, and a rejected (4xx) offer is never charged.

### x402 offer fee on Concordium testnet (sponsored CCD)

With `CONCORDIUM_X402=on`, `POST /offers` is *also* priced in native CCD on Concordium testnet
(`ccd:4221332d34e1694168c2a0c0b3fd0f27`, default 1 CCD) via `@x402/concordium`'s Exact scheme.
The full flow: Gate 0 badge check → Gate 1 Self Agent ID → `402` → the brand agent sender-signs a
V1 **sponsored transaction** → the facilitator co-signs, submits and pays the gas → offer lands in
the inbox. There is no public Concordium facilitator, so this server runs its own in-process.

Three distinct testnet accounts are required — the facilitator rules forbid the sponsor from being
sender or recipient:

| Role | Env | Notes |
|---|---|---|
| payTo (receives the fee) | `CCD_PAY_TO_ADDRESS` | |
| sponsor / facilitator (pays gas) | `CCD_FACILITATOR_ADDRESS` + `CCD_FACILITATOR_PRIVATE_KEY` | key stays in local `.env` |
| payer (brand agent) | `CCD_PAYER_ADDRESS` + `CCD_PAYER_PRIVATE_KEY` | used with `PAYMENT_NETWORK=concordium` |

Faucet each new account (Activity → Request CCD) **before** it receives any transaction: the
testnet faucet works only once per account and only before its first incoming transfer. Fee size:
`CCD_OFFER_FEE_MICROCCD` (default `1000000` = 1 CCD). Misconfiguration (missing values,
sponsor == payTo, bad address/fee) fails closed at startup. With Concordium x402 on, the server
runs the real paywall even without a Celo `PAY_TO_ADDRESS` (Concordium-only demo; the Celo options
are then not advertised). `/health` reports the Concordium x402 status (fee, payTo, sponsor —
never the key).

```bash
# server (Concordium-only demo)
CONCORDIUM_X402=on CCD_PAY_TO_ADDRESS=... CCD_FACILITATOR_ADDRESS=... \
  CCD_FACILITATOR_PRIVATE_KEY=... npm start
curl localhost:3000/health   # concordium.x402.enabled: true

# brand agent paying in CCD (Self signature + badge header as usual)
PAYMENT_NETWORK=concordium CCD_PAYER_ADDRESS=... CCD_PAYER_PRIVATE_KEY=... npm run agent:brand
```

### ERC-8004
The service publishes an ERC-8004 registration file ([agent/registration.json](agent/registration.json))
and registers in the Celo Identity Registry (`0x8004A169…a432`), so other agents can discover it and
leave reputation feedback after a deal.

### Attribution tag
Every transaction the project sends is tagged with ERC-8021 via `@celo/attribution-tags`
(`withAttribution`), using the Loops House builder tag `celo_28a711ea2d86` plus the repo code `celo_4a75b42fc868`.

## Quick start

```bash
git clone https://github.com/neqro/creator-deal-agent.git
cd creator-deal-agent
npm install
cp .env.example .env      # fill PAY_TO_ADDRESS and X402_API_KEY
npm run dev
```

No `.env` yet? `npm start` still runs, offline and with no secrets, in **demo mode**:
payments are disabled (`POST /offers` answers a demo `402`, nothing is ever settled)
and `/health` reports `"demoMode": true`. Production (`NODE_ENV=production`) stays
fail-closed and refuses to start without a valid `PAY_TO_ADDRESS`.

> Note: Gate 0 (Concordium badge, see above) is on by default, so a bare
> `POST /offers` is refused there first (`401`, no badge). To run the original
> Celo flow (Self Agent ID → x402) exactly as submitted to Agents Open for
> Business, start with `CONCORDIUM_BADGE_GATE=off`.

```bash
curl localhost:3000/health
# {"ok":true,"network":"mainnet","chainId":42220}

curl -X POST localhost:3000/offers -H 'content-type: application/json' \
  -d '{"brand":"Acme","title":"Reel collab","message":"Hi!"}'
# {"error":"Missing agent authentication headers"}   ← a bot is refused at Gate 1
# (with CONCORDIUM_BADGE_GATE=off; otherwise Gate 0 answers first)
```

## API

| Method & path | Who | What happens |
| --- | --- | --- |
| `POST /offers` | brand agent | Gate 0 (Concordium badge, `401` if missing/invalid; disable with `CONCORDIUM_BADGE_GATE=off` for the original Celo flow) → Gate 1 (Self Agent ID, `401` if unverified) → Gate 2 (x402, `402` until paid) → `201 { offerId }`. Invalid body → `400`, not charged. |
| `GET /offers` | creator | Inbox, newest first, each offer with the verified agent (`agentId`, address) and the settlement tx. |
| `GET /offers/:id` | creator | One offer. |
| `PATCH /offers/:id` | creator | `{ "status": "accepted" \| "declined" }`. |
| `GET /activity` | creator | Counts and a feed of gate decisions: bots refused, fees requested, payments settled. |
| `GET /health` | anyone | Network, chain id, fee. |

Creator routes take `Authorization: Bearer $CREATOR_TOKEN`.

Offer body: `brand` (≤80), `title` (≤120), `message` (≤2000), `budgetUsd` (number, optional), `contact` (optional).

## Tests

```bash
npm test        # 47 tests: validation, all three gates with mocks (unbadged bot refused, bot refused, 402, no charge on 400, paid offer delivered), badge checker + cache, attribution, x402 pricing
npm run typecheck
```

Inspect the paywall without paying anything:

```bash
npx @celo/buy quote http://localhost:3000/offers --token USDT
```

## Stack

TypeScript · Node 20+ · Express 5 · `@selfxyz/agent-sdk` · `@x402/express` / `@x402/core` / `@x402/evm` / `@x402/concordium` · `@concordium/web-sdk` ·
`@celo/attribution-tags` · viem · Vitest

## Roadmap

- [x] **Day 1** — docs research, architecture, TypeScript skeleton with both gates wired, README
- [x] **Day 2** — offer API (inbox, accept/decline, activity feed), settlement tx on each offer, 21 tests with mocked verifier and facilitator, Celo Sepolia USDC config
- [x] **Day 3** — demo brand agent (verified, pays) + rogue bot agent (refused); creator inbox web UI
- [x] ERC-8004 registration (agentId 10152) and Self Agent ID for the demo brand agent (agentId 220)
- [ ] **Day 4** — ERC-8004 registration script, deploy to a public URL, persistent inbox
- [ ] **Day 5** — mainnet demo with real transactions, demo video, submission

Ideas after the hackathon: per-creator pricing, refunds on decline, brand reputation from
ERC-8004 feedback, credential filters (age, country) via Self.

## Security

No private keys or seed phrases in this repo. Secrets live in `.env` (git-ignored). Use fresh,
low-balance wallets for the operator and demo agents.

## License

MIT
