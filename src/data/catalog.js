// ---------------------------------------------------------------------------
// Frontier catalogue: subscription cards, currencies, mints, shop, matches.
// ---------------------------------------------------------------------------

import { ref as img } from '../assets.js'

// ── Pixel Coin reference ────────────────────────────────────────────────────
export const PXC = { code: 'PXC', name: 'Pixel Coin', symbol: '◈' }

// ── Gemstone currencies (fixed prices, in PXC) ─────────────────────────────
export const GEMS = [
  { id: 'amethyst', name: 'Amethyst', color: '#9b6df3', pricePxc: 60,   hex: 0x9b6df3, rarity: 'Common' },
  { id: 'amber',    name: 'Amber',    color: '#f0a13c', pricePxc: 120,  hex: 0xf0a13c, rarity: 'Common' },
  { id: 'jade',     name: 'Jade',     color: '#3ecf8e', pricePxc: 250,  hex: 0x3ecf8e, rarity: 'Rare' },
  { id: 'ruby',     name: 'Ruby',     color: '#ef4463', pricePxc: 900,  hex: 0xef4463, rarity: 'Epic' },
  { id: 'sapphire', name: 'Sapphire', color: '#4b7bec', pricePxc: 900,  hex: 0x4b7bec, rarity: 'Epic' },
  { id: 'emerald',  name: 'Emerald',  color: '#25b878', pricePxc: 1600, hex: 0x25b878, rarity: 'Legendary' },
  { id: 'diamond',  name: 'Diamond',  color: '#d9ecff', pricePxc: 4000, hex: 0xd9ecff, rarity: 'Mythic' },
]
export const GEM_BY_ID = Object.fromEntries(GEMS.map((g) => [g.id, g]))

// ── Arcade Tokens ───────────────────────────────────────────────────────────
export const ARC = { id: 'arc', name: 'Arcade Token', symbol: '⬡', pxcRate: 4 } // 1 ARC = 4 PXC

// ── Gold mints & bars (fixed at spot + mint premium) ───────────────────────
export const GOLD_SPOT_USD_PER_OZ = 3650        // Kitco spot, 18 Dec 2026
export const GOLD_GRAMS_PER_OZ = 31.1034768
export const GOLD_SPOT_USD_PER_G = GOLD_SPOT_USD_PER_OZ / GOLD_GRAMS_PER_OZ // ≈117.35

export const MINTS = [
  { id: 'sa',   name: 'South African Mint', short: 'SA Mint',   premium: 0.09 },
  { id: 'perth', name: 'Perth Mint',       short: 'Perth',     premium: 0.10 },
  { id: 'rcm',  name: 'Royal Canadian Mint', short: 'Canada',   premium: 0.11 },
  { id: 'pamp', name: 'PAMP Suisse',       short: 'PAMP',      premium: 0.12 },
  { id: 'royal', name: 'The Royal Mint',   short: 'Royal',     premium: 0.13 },
  { id: 'us',   name: 'United States Mint', short: 'US Mint',  premium: 0.15 },
]
export const BAR_WEIGHTS = [
  { grams: 1,   label: '1 g' },
  { grams: 10,  label: '10 g' },
  { grams: 31.1035, label: '1 oz' },
  { grams: 100, label: '100 g' },
]

// ── Subscription cards ──────────────────────────────────────────────────────
export const PLANS = [
  {
    id: 'starter', name: 'Pixel Starter', tier: 'FREE', pricePxc: 0,
    art: img.starter, accent: '#3ecf8e', accent2: '#1a7f56',
    perks: [
      '1 free match ticket on daily login',
      'Spend up to 250 PXC per purchase',
      'Cars up to 400 PXC · skins up to 150 PXC',
    ],
    rights: {
      maxPurchasePxc: 250, maxCarPxc: 400, maxSkinPxc: 150,
      buyGems: [], buyGold: false, buyArc: false, collectibles: false,
      bonusTickets: 0, cashback: 0, matchDiscount: 0,
      allowance: null,
    },
  },
  {
    id: 'arcade', name: 'Neon Arcade', tier: '8 PXC / mo', pricePxc: 8,
    art: img.arcade, accent: '#4b7bec', accent2: '#1e3fa8',
    perks: [
      '+1 free ticket daily (4 total)',
      '5% PXC cashback on every purchase',
      'Buy Amethyst & Amber · spend up to 2 500 PXC',
      'Cars up to 5 000 PXC · skins up to 500 PXC',
    ],
    rights: {
      maxPurchasePxc: 2500, maxCarPxc: 5000, maxSkinPxc: 500,
      buyGems: ['amethyst', 'amber'], buyGold: false, buyArc: false, collectibles: false,
      bonusTickets: 1, cashback: 0.05, matchDiscount: 0,
      allowance: null,
    },
  },
  {
    id: 'metal', name: 'Metal Elite', tier: '25 PXC / mo', pricePxc: 25,
    art: img.metal, accent: '#e9b949', accent2: '#9a6b1f',
    perks: [
      '+2 free tickets daily (5 total)',
      '10% PXC cashback · monthly allowance: 1 Jade + 200 ARC',
      'All gems up to Ruby · gold bars up to 10 g',
      'Cars up to 30 000 PXC · spend up to 25 000 PXC',
    ],
    rights: {
      maxPurchasePxc: 25000, maxCarPxc: 30000, maxSkinPxc: 2500,
      buyGems: ['amethyst', 'amber', 'jade', 'ruby'], buyGold: '10g', buyArc: true, collectibles: true,
      bonusTickets: 2, cashback: 0.10, matchDiscount: 0.05,
      allowance: { gems: { jade: 1 }, arc: 200 },
    },
  },
  {
    id: 'obsidian', name: 'Obsidian World', tier: '60 PXC / mo', pricePxc: 60,
    art: img.obsidian, accent: '#c9a2ff', accent2: '#5b2ea6',
    perks: [
      '+3 free tickets daily (6 total)',
      '15% cashback · 15% off match entries · no purchase limits',
      'Every gem, every mint bar, exclusive Obsidian skins',
      'Monthly allowance: 1 Sapphire + 600 ARC',
    ],
    rights: {
      maxPurchasePxc: Infinity, maxCarPxc: Infinity, maxSkinPxc: Infinity,
      buyGems: 'all', buyGold: true, buyArc: true, collectibles: true,
      bonusTickets: 3, cashback: 0.15, matchDiscount: 0.15,
      allowance: { gems: { sapphire: 1 }, arc: 600 },
    },
  },
]
export const PLAN_BY_ID = Object.fromEntries(PLANS.map((p) => [p.id, p]))

// ── Mint-edition collectible coins (vault gallery) ──────────────────────────
export const COLLECTIBLES = [
  { id: 'dragon',   name: 'Dragon Yongzheng Series', detail: 'Brass replica · 40 mm',   art: img.coinDragon,  pricePxc: 180 },
  { id: 'azergold', name: 'AzerGold 20 g Edition',   detail: 'Fine gold 999.9 · No. AG', art: img.coinGold,   pricePxc: 2600 },
  { id: 'porto',    name: 'Porto Private Mint',      detail: 'Iridescent proof strike',  art: img.coinPorto,  pricePxc: 420 },
  { id: 'metalmark', name: 'MetalMark 500 mg Bar',   detail: '24 karat · 999 pure',      art: img.barMetal,   pricePxc: 130 },
]

// ── Cars (bought with different currencies) ────────────────────────────────
export const CARS = [
  { id: 'sprout',  name: 'Sprout Kart',    class: 'Kart',   art: 'kart',    cost: { cur: 'pxc', amount: 400 },   stats: [42, 60, 30] },
  { id: 'drift',   name: 'Amber Drift',    class: 'Buggy',  art: 'buggy',   cost: { cur: 'gem:amber', amount: 12 },  stats: [55, 72, 44] },
  { id: 'viper',   name: 'Jade Viper',     class: 'Sport',  art: 'sport',   cost: { cur: 'pxc', amount: 3200 },  stats: [71, 68, 62] },
  { id: 'cob',     name: 'Cob Runner',     class: 'Muscle', art: 'muscle',  cost: { cur: 'pxc', amount: 6800 },  stats: [78, 58, 66] },
  { id: 'arcph',   name: 'Arcade Phantom', class: 'Street', art: 'street',  cost: { cur: 'arc', amount: 2500 },  stats: [74, 76, 70] },
  { id: 'stallion', name: 'Ruby Stallion', class: 'Super',  art: 'super',   cost: { cur: 'gem:ruby', amount: 9 }, stats: [88, 80, 78] },
  { id: 'mintroyal', name: 'Mint Royal',   class: 'Grand',  art: 'gt',      cost: { cur: 'gold:100', amount: 1 }, stats: [90, 84, 92] },
  { id: 'phantom',  name: 'Emerald Phantom', class: 'Hyper', art: 'hyper',  cost: { cur: 'gem:emerald', amount: 14 }, stats: [96, 88, 90] },
  { id: 'sovereign', name: 'Diamond Sovereign', class: 'Legend', art: 'legend', cost: { cur: 'gem:diamond', amount: 3 }, stats: [99, 94, 99] },
]

// ── Skins ───────────────────────────────────────────────────────────────────
export const SKINS = [
  { id: 'mint',      name: 'Mint Fresh',    from: '#3ecf8e', to: '#0f3d2a', cost: { cur: 'pxc', amount: 120 } },
  { id: 'sunburst',  name: 'Sunburst',      from: '#ffd34d', to: '#c25b12', cost: { cur: 'pxc', amount: 180 } },
  { id: 'nightwave', name: 'Night Wave',    from: '#4b7bec', to: '#0b1030', cost: { cur: 'pxc', amount: 240 } },
  { id: 'coral',     name: 'Coral Bite',    from: '#ff7a6e', to: '#7a1f3a', cost: { cur: 'gem:amethyst', amount: 6 } },
  { id: 'violet',    name: 'Violet Flux',   from: '#b07bff', to: '#2c1058', cost: { cur: 'gem:jade', amount: 4 } },
  { id: 'carbon',    name: 'Carbon Void',   from: '#5a6070', to: '#0a0b0f', cost: { cur: 'arc', amount: 400 } },
  { id: 'aurum',     name: 'Aurum Foil',    from: '#ffe9a3', to: '#8a5b00', cost: { cur: 'gem:ruby', amount: 5 } },
  { id: 'obsidian',  name: 'Obsidian Prime', from: '#c9a2ff', to: '#14082b', cost: { cur: 'gem:sapphire', amount: 6 }, plan: 'obsidian' },
]

// ── Matches ─────────────────────────────────────────────────────────────────
// win = guaranteed payout on victory; bonus = probabilistic extra (chance applies
// to every bonus key). House edge ≈ 3% of stake after win-rate weighting.
export const MATCHES = [
  { id: 'corn',   name: 'Corn Circuit',  tier: 'Rookie',    entry: { type: 'free', amount: 0 },   ticketOk: true,
    win: { pxc: 4 },        lose: { pxc: 0 },  winRate: 0.62, blurb: 'Warm-up lap around the silo.' },
  { id: 'copper', name: 'Copper Dash',   tier: 'Rookie',    entry: { type: 'pxc', amount: 5 },    ticketOk: true,
    win: { pxc: 9 },        lose: { pxc: 0 },  winRate: 0.55, blurb: 'Quick sprint, quick payout.' },
  { id: 'amber',  name: 'Amber Arena',   tier: 'Ranked',    entry: { type: 'pxc', amount: 10 },   ticketOk: true,
    win: { pxc: 12 }, bonus: { amber: 1, chance: 0.05 }, lose: { pxc: 0 }, winRate: 0.52,
    blurb: '12 PXC · 5% chance of bonus Amber.' },
  { id: 'token',  name: 'Token Tumble',  tier: 'Ranked',    entry: { type: 'arc', amount: 50 },   ticketOk: true,
    win: { arc: 90 },       lose: { arc: 0 },  winRate: 0.53, blurb: 'Token-only table. 90 ARC up for grabs.' },
  { id: 'jungle', name: 'Jade Jungle',   tier: 'Ranked',    entry: { type: 'gem:jade', amount: 1 }, ticketOk: true,
    win: { gemJade: 2, pxc: 20 }, lose: { pxc: 0 }, winRate: 0.50,
    blurb: 'Stake Jade, take double + 20 PXC.' },
  { id: 'gold',   name: 'Gold Rush',     tier: 'Pro',       entry: { type: 'pxc', amount: 50 },   ticketOk: true,
    win: { pxc: 95 }, bonus: { arc: 25, chance: 0.10 }, lose: { pxc: 0 }, winRate: 0.50,
    blurb: '95 PXC · 10% chance of 25 ⬡ on top.' },
  { id: 'ruby',   name: 'Ruby Royale',   tier: 'Pro',       entry: { type: 'gem:ruby', amount: 3 }, ticketOk: true,
    win: { gemRuby: 6 },     lose: { pxc: 0 },  winRate: 0.48, blurb: 'High-stakes gem bracket — double or out.' },
  { id: 'sovereign', name: 'Sovereign Cup', tier: 'Elite',  entry: { type: 'pxc', amount: 500 },  ticketOk: false,
    win: { pxc: 980 }, bonus: { gemSapphire: 1, chance: 0.05 }, lose: { pxc: 0 }, winRate: 0.46,
    blurb: 'Weekend final · 980 PXC + 5% Sapphire. No tickets.' },
]

// ── Daily login rewards (7-day cycle) ──────────────────────────────────────
export const DAILY = [
  { pxc: 10,  tickets: 3, arc: 0,    gem: null, label: 'Day 1' },
  { pxc: 15,  tickets: 3, arc: 0,    gem: null, label: 'Day 2' },
  { pxc: 25,  tickets: 3, arc: 25,   gem: null, label: 'Day 3' },
  { pxc: 40,  tickets: 3, arc: 0,    gem: null, label: 'Day 4' },
  { pxc: 60,  tickets: 3, arc: 0,    gem: 'amethyst', label: 'Day 5' },
  { pxc: 90,  tickets: 3, arc: 50,   gem: null, label: 'Day 6' },
  { pxc: 150, tickets: 3, arc: 100,  gem: 'jade',  label: 'Day 7' },
]

export const STARTER_BALANCE = { pxc: 120, arc: 60, gems: { amethyst: 2, amber: 1 }, tickets: 3 }
