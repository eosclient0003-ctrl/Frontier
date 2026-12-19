# Pixel Coin — Finance OS

A dark, glassmorphic finance dashboard for **Pixel Coin (PXC)**, modeled on modern CRM/fleet
dashboards: floating app shell, sidebar navigation, stat cards, an interactive balance
chart, portfolio allocation, wallet cards, staking vaults and a Pixel Card.

## Run
```bash
npm install
npm run dev     # http://localhost:5173
npm run build   # production build
```

## What's inside
- **Live PXC price** — simulated real-time ticker in the sidebar (updates every ~3s)
- **Dashboard** — total balance / price / staking-reward stat cards with sparklines,
  hoverable balance-over-time chart (1W–1Y ranges), Portfolio Management tabs
  (Assets / Activity / Staking), allocation bars, savings-goal efficiency (78.3%)
  and fleet-style wallet cards
- **Working money actions** — Send, Receive (QR + simulated deposit), Swap PXC ⇄ USD
  at the live rate, and Stake (Flexible / 90d / 180d APY calculator). All update
  balances and transaction history instantly (persisted in `localStorage`)
- **Transactions** — search, filter by type, CSV export
- **Wallet, Staking, Analytics, Cards, Settings** — full pages; card freeze + spend
  limit controls, staking goal progress, monthly inflow report
- **⌘K command palette** — search actions and pages from anywhere

Demo app — no real funds move.
