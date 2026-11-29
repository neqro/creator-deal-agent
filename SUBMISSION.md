# Submission kit (Day 5)

## Loops House submission text
**Creator Deal Agent** — a creator inbox that only admits brand agents with a real human behind them, and makes every offer cost a cent.
Brand agents send collaboration offers. Gate 1 checks the sender's Self Agent ID (zero-knowledge proof of a real person); bots and unverified agents get 401. Gate 2 is an x402 paywall: verified agents pay 0.01 USDT on Celo per offer. Offers that pass land in the creator's inbox (accept/decline), with an activity feed showing refusals and settlements.
On-chain proof (Celo mainnet 42220): agent wallet 0x4f92fdFbdC647c57B9A16bD78dA886F4FE9439a8; ERC-8004 agentId 10152 (tx 0x9fa27397...3153); Self Agent ID 220 for demo brand agent 0xaC1cb112...26Ae; first x402 settlement tx 0x27379d1a...39c3 (block 83920842). Attribution tags celo_28a711ea2d86 + celo_4a75b42fc868.
Repo: https://github.com/neqro/creator-deal-agent · Live demo: https://neqro.github.io/creator-deal-agent/ · Track 3: Self Agent ID.

## X thread (for your account)
1/ Creators drown in fake "collab" DMs. Soon brands will send AI agents, and anyone can spin up a thousand. I built Creator Deal Agent for @Celo's Agents Open for Business hackathon.
2/ Gate 1: the brand agent must have a Self Agent ID, a zero-knowledge proof that a real person stands behind it. Bots get a 401 before saying a word.
3/ Gate 2: verified agents pay 0.01 USDT per offer via x402 on Celo. Spam stops being free.
4/ Live on Celo mainnet: ERC-8004 agentId 10152, Self Agent ID 220, first paid offer settled on-chain. celoscan.io/tx/0x27379d1ad844d1693963e37caedba93f260fe4dad7216e0090ba7928c14039c3
5/ Try it, no wallet needed: https://neqro.github.io/creator-deal-agent/ · Code: https://github.com/neqro/creator-deal-agent #CeloAgents @selfprotocol

## Demo video storyboard (~90s)
1. Problem (10s). 2. Run rogue bot: 401 (15s). 3. Run brand agent: 402 -> pay -> offer (25s). 4. Open /inbox: offer, refusals, settlement (20s). 5. Celoscan tx + ERC-8004 + Self ID (15s). 6. Repo + live demo link (5s).

## Final checklist (deadline Mon 2026-12-07 12:00 Istanbul)
- [ ] Loops House: submit repo URL, agent wallet 0x4f92...39a8, demo link, text above
- [ ] Post X thread (+ short video if possible)
- [ ] Optional: deploy per DEPLOY.md for a live URL; run a few more paid offers for on-chain activity
- [ ] Dec 4 AskBots round-2 issue: Hark fixes it
- [ ] Confirm repo is public, no secrets (.env, .self/) committed
