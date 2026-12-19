# Pixel Coin — Finance App

A personal finance app for **Pixel Coin (PXC)** — Revolut/Cash-App style, in the dark
glassy visual language of modern fintech: big friendly balance, round quick actions,
accounts, a payment feed, a debit card, savings vaults and spending insights.

## Run
```bash
npm install
npm run dev     # http://localhost:5173
npm run build
```

## Screens
- **Home** — "Good evening" hero with tap-to-switch PX ⇄ $ balance (eye to hide it),
  quick actions (Add money / Send / Swap / Request / Grow), *Your money* accounts
  (Pixel Coin, USD Cash, Grow Vault), *Send again* people, a Grow banner, recent
  activity, plus a side rail with your Pixel Card, the live PXC price and March spending
- **Activity** — full payment feed grouped Today / Yesterday / Earlier, search,
  type filters, CSV export, and a tap-any-row transaction detail sheet (copy ID, receipt)
- **Cards** — Pixel Card with freeze/unfreeze, monthly limit slider and card spending
- **Grow** — staking as savings: total growing, a "New laptop" goal pot at 78.3%,
  and Flexible / 90-day / 180-day / Goal vaults (12.4–19.2% APY)
- **Insights** — money in vs out, monthly inflow bars, spending categories, balance trend
- **Profile** — currency/notification preferences, security status, reset

Working actions throughout: Add money (QR + simulated deposit), Send (pick a person),
Swap PXC ⇄ USD at the live ticking price, and Stake — all update balances and the
activity feed instantly and persist in `localStorage`. Press **⌘K** for quick actions.
On mobile the app switches to a bottom tab bar, like a native finance app.

Demo app — no real funds move.
