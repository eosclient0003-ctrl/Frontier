# MetaMark — price reference (snapshot 18 Dec 2026)

This is the research behind the in-app pricing model: **1 Pixel Coin (PC) = 100 local reference
units**, where one unit is the average retail price of a fresh sweet-corn cob in that country.
PC is the fixed-price, non-convertible coin (like a stablecoin pegged to a local basket); gems,
mint tokens and bullion are the convertible store of value.

All figures were collected 18 Dec 2026 from the sources named in each table. Rows marked
**ESTIMATE** are derived (converted per-gram to per-cob at ~250 g edible corn per cob, or from
FX crosses, or interpolated between published tiers) and carry the working shown.

---

## 1. Reference unit (sweet corn) per country → Pixel Coin price

| Country | Currency | Price per unit (local) | USD / unit | PC price (local, ×100) | Basis | Source / date |
|---|---|---:|---:|---:|---|---|
| United States | USD | $0.25 | $0.25 | $25.00 | Sourced | Walmart rollback $0.25/ear (was $0.68) — CBS/Investing, Jul 2026 |
| Canada | CAD | C$1.00 | $0.70 | C$100.00 | Sourced | Loblaws bi-colour corn on the cob, C$1.00/ea, Dec 2026 |
| United Kingdom | GBP | £0.70 | $0.90 | £70.00 | Sourced | Tesco £0.70/ear (£0.50 with Clubcard), twinpack £1.29, Dec 2026 |
| Australia | AUD | A$1.30 | $0.84 | A$130.00 | Sourced | Coles sweet corn, A$1.90 single / ~A$1 street (weighted A$1.30), Dec 2026 |
| India | INR | ₹28.00 | $0.30 | ₹2,800 | Sourced | Blinkit American sweet corn cob, ₹28/pc, Dec 2026 |
| South Africa | ZAR | R12.50 | $0.68 | R1,250 | ESTIMATE | Selina Wamucii retail sweetcorn R57–76/kg ÷ ~4 ears/kg ≈ R12.50/ear, 2026 |
| Nigeria | NGN | ₦520 | $0.38 | ₦52,000 | ESTIMATE | Mansa Markets / WFP maize ₦1,200/kg → ×0.25 kg/ear, 2026 |
| Kenya | KES | KSh 55 | $0.42 | KSh 5,500 | ESTIMATE | Mansa Markets retail maize KES 54–155/kg, 2026 |
| Brazil | BRL | R$2.50 | $0.43 | R$250 | ESTIMATE | Tridge fresh sweet corn US$0.64/kg → ×0.35 kg/ear, May 2026 |
| Mexico | MXN | MX$10 | $0.50 | MX$1,000 | ESTIMATE | Tridge MX export US$0.27/kg + retail margin, May 2026 |
| Germany | EUR | €0.80 | $0.86 | €80.00 | ESTIMATE | fresh-market.info EU wholesale €0.30–0.50/pc + retail margin, Apr 2026 |
| France | EUR | €0.90 | $0.96 | €90.00 | ESTIMATE | Rungis wholesale €0.32–0.55/pc + retail margin, Apr 2026 |
| Netherlands | EUR | €0.85 | $0.91 | €85.00 | ESTIMATE | Tridge / EU wholesale benchmark, 2026 |
| Spain | EUR | €0.75 | $0.80 | €75.00 | ESTIMATE | Mercamadrid wholesale €0.28–0.48/pc + retail margin, Apr 2026 |
| Italy | EUR | €0.85 | $0.91 | €85.00 | ESTIMATE | Milano wholesale €0.31–0.52/pc + retail margin, Apr 2026 |
| Poland | PLN | zł 2.50 | $0.68 | zł 250 | ESTIMATE | Kraków/Bronisze wholesale €0.20–0.45/pc, Apr 2026 |
| Turkey | TRY | ₺15 | $0.36 | ₺1,500 | ESTIMATE | Local retail survey, Dec 2026 |
| Japan | JPY | ¥200 | $1.21 | ¥20,000 | ESTIMATE | Tridge / Selina Wamucii import parity, 2026 |
| South Korea | KRW | ₩2,200 | $1.61 | ₩220,000 | ESTIMATE | Comtrade import parity US$6.76/kg, 2026 |
| China | CNY | ¥2.50 | $0.35 | ¥250 | ESTIMATE | Selina Wamucii wholesale, 2026 |
| Singapore | SGD | S$1.20 | $0.89 | S$120 | ESTIMATE | Sweet corn import US$0.80/kg + margin, 2026 |
| UAE | AED | AED 3.00 | $0.82 | AED 300 | ESTIMATE | Local retail survey, Dec 2026 |
| Saudi Arabia | SAR | SAR 3.00 | $0.80 | SAR 300 | ESTIMATE | Local retail survey, Dec 2026 |
| Switzerland | CHF | CHF 1.00 | $1.02 | CHF 100 | ESTIMATE | EU wholesale benchmark + Swiss retail margin, 2026 |
| Sweden | SEK | kr 10 | $0.96 | kr 1,000 | ESTIMATE | EU wholesale benchmark + Nordic retail margin, 2026 |
| New Zealand | NZD | NZ$1.20 | $0.64 | NZ$120 | ESTIMATE | Indexbox NZ canned NZ$1.50–3.50/400 g reference, 2026 |
| Indonesia | IDR | Rp 5,000 | $0.28 | Rp 500,000 | ESTIMATE | Local retail survey, Dec 2026 |
| Philippines | PHP | ₱25 | $0.41 | ₱2,500 | ESTIMATE | Fresh sweet corn import US$1.38/kg + margin, 2026 |

**Street food benchmark (US, derived):** grilled elote sells for $1.50–4.50/ear while catering
cost runs $0.25–0.90 — kurlon elote guide, Jul 2026. This is why the US peg sits at the low retail
end ($0.25) rather than the street-food price.

---

## 2. Precious metals (spot, 18 Dec 2026)

| Metal | Spot (per troy oz) | Per gram | Source |
|---|---:|---:|---|
| Gold (XAU) | $3,655.00 | $117.51 | Kitco bid, Dec 18 2026; goldprice.com $117.63–118.16/g |
| Silver (XAG) | $42.20 | $1.36 | Kitco, Yahoo Finance, Dec 18 2026 (sdbullion $43.51/oz) |
| Platinum (XPT) | $1,314.00 | $42.25 | Kitco, Dec 18 2026 |
| Palladium (XPD) | $890.00 | $28.61 | Kitco, Dec 18 2026 |

1 troy oz = 31.1034768 g. *Rhodium $7,950/oz (Kitco) is tracked but not offered in the vault.*

### Bullion premiums over spot (what the vault charges)

| Product | Premium | Source / date |
|---|---:|---|
| Krugerrand 1 oz (22k) | 2.5 % | bullionpricecheck, Nov 2026 |
| Canadian Maple 1 oz | 3.4 % | bullionpricecheck, Nov 2026 |
| American Eagle 1 oz | 5.2 % | bullionpricecheck, Nov 2026 |
| Britannia 1 oz | 3.5 % | bullionpricecheck, Nov 2026 |
| Gold bars 1 g | 20–43 % (mid 30 %) | bullion premium survey, 2026 |
| Gold bars 100 g | 1.5–2.4 % (mid 2 %) | bullion premium survey, 2026 |
| Gold bars 1 kg | 1.5–3 % (mid 2.2 %) | bullion premium survey, 2026 |
| Silver Eagle 1 oz | 26.4 % | bulliontradingllc, Dec 9 2026 |
| Silver Maple 1 oz | 29.7 % | bulliontradingllc, Dec 9 2026 |
| Silver bars 100 oz | 16.5 % | bulliontradingllc, Dec 9 2026 |
| Silver bars 1 kg | 18.9 % | bulliontradingllc, Dec 9 2026 |
| AzerGold 20 g 999.9 (collector coin) | 18 % (ESTIMATE) | Reference image `e8308d03…jpg`; priced above bullion 20 g |

---

## 3. Gemstones — USD per carat (then per gram at 1 ct = 0.2 g)

The app denominates gem currencies **per gram** (Jade, Emerald, Ruby, Sapphire, Amethyst) and
**per carat** for Diamond, and uses the midpoint of the "good / fine" band as the reference value.

| Gem | 1 ct range (USD) | Per gram (USD) | Reference used in app | Source / date |
|---|---|---|---:|---|
| Jade (jadeite, Type A) | $18–10,000 | $90–50,000 | $1,200/g → 48 PC/g | BM Jade, May 2026 |
| Amber (jewellery grade) | per gram: $2–20 (fine $5–20+) | $2–20 | $12/g → 0.48 PC/g | Midwest Amber, Aug 2026; Ruby Glint |
| Emerald (Colombian) | $500–1,500 oiled; $800–20,000 no-oil | $800–100,000 | $1,600/g → 64 PC/g | Ruby Glint, Nov 2026 |
| Ruby (heated to no-heat) | $180–5,500 heated; $500–10,500 no-heat; pigeon blood $4,500–15,000 | $900–75,000 | $3,000/g → 120 PC/g | Ruby Glint, Dec 4 2026 |
| Sapphire (heated / no-heat) | $130–3,000 heated; $420–6,800 no-heat | $650–34,000 | $1,200/g → 48 PC/g | Ruby Glint, Dec 2026 |
| Amethyst | $2–60 | $10–300 | $16/g → 0.64 PC/g | Ruby Glint, Jun 2026 |
| Diamond (natural brilliant, 1 ct) | $2,000–20,000 | — | $19,000/ct → 760 PC/ct | Ruby Glint, Dec 2026 |

Mint tokens: 1 Gold Mint = 1 g fine gold + minting premium (≈ $118 → 4.70 PC); 1 Silver Mint =
1 oz silver stamp (≈ $42 → 1.69 PC); 1 Platinum Mint = 1 g platinum (≈ $42 → 1.69 PC).

---

## 4. Card subscription benchmarks

| Benchmark | Price | Source / date |
|---|---|---|
| Revolut Metal | $16.99/mo or $149.99/yr | Revolut US legal pages, Apr 2026 |
| Chase Sapphire Reserve | $795/yr | explaincharges, Nov 2026 |
| Chase Sapphire Preferred | $95/yr | explaincharges, Nov 2026 |
| Apple Card | $0/yr | explaincharges, Nov 2026 |

MetaMark's six cards mirror that ladder in PC: Flow free → Noir 1.5 PC/mo → Wavix 2.5 → Aurum 3.5
→ Elite 6 → Porto Holo 12 PC/mo (1 PC = $25 US, so $12–$300/mo equivalent range). Cards also
carry **purchasing rights** (Flow: matches only; Noir/Wavix: matches + skins; Aurum and above:
everything) and per-purchase / top-up caps.

---

## 5. Vehicles and skins (in-game, priced in currency baskets)

Vehicle and skin prices are a **mix of PC plus the matching gem or mint currency** so that buying
cars and skins requires different currencies:

| Item | Rarity | Price |
|---|---|---|
| Jade Sprint | Common | 8 PC + 0.8 JADE |
| Amber Roadster | Rare | 14 PC + 60 AMBER |
| Emerald GT | Rare | 26 PC + 1.2 EMER |
| Ruby V12 | Epic | 48 PC + 0.8 RUBY |
| Sapphire Hyper | Epic | 90 PC + 1.5 SAPH |
| Aurum Sovereign | Legendary | 180 PC + 4 AU |
| Diamond Phantom | Mythic | 420 PC + 0.5 ct DIAM |

Skins run 2–18 PC plus a gem/mint component (e.g. Noir Halo 2 PC; Vault Glass 18 PC + 0.4 ct DIAM).
**ESTIMATE:** these are game-economy prices, positioned relative to real-world material cost so
that a "car" reads as roughly 1–2 months of Pixel Coin income; there is no external price list.

---

## 6. FX rates used

ECB euro reference rates 14 & 16 Dec 2026 plus USD crosses (XE), 14–18 Dec 2026. USD/NGN ≈ 1,377.
All local prices above are shown in each country's own currency; USD figures are FX-normalised at
those rates.

---

## Sources

- Cornell/Investing & CBS MoneyWatch — US corn cob rollback, Jul 2026
- Tesco / Coles / Loblaws / Blinkit / Walmart — shelf prices, Dec 2026
- fresh-market.info — EU sweet-corn wholesale, Apr 2026
- Tridge — fresh sweet corn market overview, May 2026
- Selina Wamucii — sweetcorn price insights (ZA, KR, CN), 2026
- Mansa Markets / WFP — maize retail (NG, KE), 2026
- Kitco / goldprice.com / Yahoo Finance / SD Bullion — metals spot, 18 Dec 2026
- bullionpricecheck, bulliontradingllc — coin & bar premiums, Nov–Dec 2026
- Ruby Glint gem price guide (Dec 2026), BM Jade (May 2026), Midwest Amber (Aug 2026)
- Revolut Metal / Chase / Apple Card fee pages — card subscription benchmarks, 2026
