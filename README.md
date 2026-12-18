# Frontier — Game Wallet

A standalone, interactive 3D game-finance wallet: cards, a vault of coins / gemstones /
gold bars / tokens, a shop for cars & skins, and matches with entry costs.

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production bundle in dist/
npm test         # economy + headless render smoke tests
```

## The economy

| Currency | Kind | Price rule |
| --- | --- | --- |
| **Pixel Coin (PXC)** ◈ | primary | **Peg: 1 PXC = 1 piece of corn (0.25 kg)** at retail in your country |
| **Gemstones** (Amethyst, Amber, Jade, Ruby, Sapphire, Emerald, Diamond) | fixed-price convertible | fixed in PXC (e.g. Jade = 250 PXC, Diamond = 4 000 PXC) |
| **Gold bars** | fixed, per mint | spot gold ($3 650/oz, 18 Dec 2026) + mint premium (SA Mint 9 % … US Mint 15 %) |
| **Arcade Tokens** ⬡ | match earnings | fixed 1 ⬡ = 4 PXC |

- Every price displays in **your local currency** using your country's corn retail price
  (12 countries, sources in-app under Settings → Market data sources).
- Conversions are **fixed — no floating prices, no spread** (like a crypto pair with a hard peg).
- FX reference rates: 18 Dec 2026 (Trading Economics, IMF, CBK, CFETS, Tesco/Shoprite shelf prices,
  WFP food-price monitor, USDA, Kitco).

## Cards (subscriptions)

| Card | Monthly | Key rights |
| --- | --- | --- |
| Pixel Starter | free | 1 bonus ticket/day, ≤ 250 PXC per purchase, no gems/gold |
| Neon Arcade | 8 PXC | +1 ticket, 5 % cashback, Amethyst & Amber, cars ≤ 5 000 PXC |
| Metal Elite | 25 PXC | +2 tickets, 10 % cashback, gems to Ruby, bars ≤ 10 g, monthly Jade + 200 ⬡ |
| Obsidian World | 60 PXC | +3 tickets, 15 % cashback, 15 % off entries, everything unlocked, Sapphire + 600 ⬡ monthly |

Cards carry their own **balance** (top up from wallet or test-mode funds), enforce
**per-category purchasing rights**, and bill monthly (auto-downgrade if payment fails).

## Gameplay

- **Daily login** — 7-day streak: PXC, tokens, gems + **3 free match tickets every day**.
- **Matches** — 8 events with entry costs in PXC / Jade / Ruby / ARC (Sovereign Cup refuses tickets);
  win rates and payouts balanced to a ≈ 3–6 % house edge; free-ticket entries supported.
- **Shop** — 9 cars priced across 7 currencies (PXC, Amber, Jade-tier gems, Ruby, Emerald, Diamond,
  gold bars, tokens) + 8 universal skins; card rights lock what you may buy.
- **Vault** — PXC coin, 7 gemstones, bars from 6 mints (1 g / 10 g / 1 oz / 100 g), tokens and
  4 collectible mint editions, all convertible at fixed rates.

## 3D & assets

- Interactive **card carousel** (drag to spin, tap for card details), **vault turntable**
  (coin / faceted gemstone / minted bar / hex token) — three.js with procedural canvas textures.
- All artwork is either **provided by the user** (`public/ref/*.jpg`) or hand-drawn SVG /
  procedural canvas — no AI-generated images.
- Dark, single-column, bottom-tab UI; state persists in `localStorage`.
