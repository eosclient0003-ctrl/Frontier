import { PC_USD } from './market'

/* ------------------------------------------------------------------ *
 *  Currencies
 * ------------------------------------------------------------------ */
export type CurrencyId =
  | 'pc' | 'jade' | 'amber' | 'emerald' | 'ruby' | 'sapphire' | 'amethyst' | 'diamond'
  | 'mintGold' | 'mintSilver' | 'mintPlatinum'

export type CurrencyDef = {
  id: CurrencyId
  name: string
  symbol: string
  unit: string
  /** PC value of one whole unit */
  pc: number
  group: 'coin' | 'gem' | 'mint'
  color: string
  blurb: string
  /** decimals to use when displaying balances */
  dp: number
}

export const CUR: Record<CurrencyId, CurrencyDef> = {
  pc: { id: 'pc', name: 'Pixel Coin', symbol: 'PC', unit: 'PC', pc: 1, group: 'coin', color: '#F2A93B', blurb: 'The native coin. 1 PC ≡ 100 units, priced locally.', dp: 2 },
  jade: { id: 'jade', name: 'Jade', symbol: 'JADE', unit: 'g', pc: 48, group: 'gem', color: '#2FBE7A', blurb: 'Fine Type A jadeite — $1,200/g reference (mid of $500–15,000/g).', dp: 2 },
  amber: { id: 'amber', name: 'Amber', symbol: 'AMBER', unit: 'g', pc: 0.48, group: 'gem', color: '#E8A13A', blurb: 'Baltic jewellery-grade amber — $12/g reference.', dp: 1 },
  emerald: { id: 'emerald', name: 'Emerald', symbol: 'EMER', unit: 'g', pc: 64, group: 'gem', color: '#12A56E', blurb: 'Colombian emerald — $1,600/g reference (mid of $800–20,000/g).', dp: 2 },
  ruby: { id: 'ruby', name: 'Ruby', symbol: 'RUBY', unit: 'g', pc: 120, group: 'gem', color: '#D2264F', blurb: 'Pigeon-blood ruby — $3,000/g reference (mid of $900–20,000/g).', dp: 2 },
  sapphire: { id: 'sapphire', name: 'Sapphire', symbol: 'SAPH', unit: 'g', pc: 48, group: 'gem', color: '#3A6FE0', blurb: 'No-heat blue sapphire — $1,200/g reference (mid of $300–8,000/g).', dp: 2 },
  amethyst: { id: 'amethyst', name: 'Amethyst', symbol: 'AMET', unit: 'g', pc: 0.64, group: 'gem', color: '#8A5CF0', blurb: 'Top-grade amethyst — $16/g reference (mid of $10–200/g).', dp: 1 },
  diamond: { id: 'diamond', name: 'Diamond', symbol: 'DIAM', unit: 'ct', pc: 760, group: 'gem', color: '#D8E8F5', blurb: 'Natural brilliant — $19,000/ct reference (1 ct, D–F range).', dp: 2 },
  mintGold: { id: 'mintGold', name: 'Gold Mint', symbol: 'Au', unit: 'token', pc: 4.7, group: 'mint', color: '#E3B04B', blurb: '1 g gold-backed mint token. Redeemable 1:1 at the mint.', dp: 2 },
  mintSilver: { id: 'mintSilver', name: 'Silver Mint', symbol: 'Ag', unit: 'token', pc: 1.69, group: 'mint', color: '#C7CFD8', blurb: '1 oz silver-backed mint token.', dp: 2 },
  mintPlatinum: { id: 'mintPlatinum', name: 'Platinum Mint', symbol: 'Pt', unit: 'token', pc: 1.69, group: 'mint', color: '#B9C3CC', blurb: '1 g platinum-backed mint token.', dp: 2 },
}

export const CURRENCY_ORDER: CurrencyId[] = ['pc', 'jade', 'amber', 'emerald', 'ruby', 'sapphire', 'amethyst', 'diamond', 'mintGold', 'mintSilver', 'mintPlatinum']

/* ------------------------------------------------------------------ *
 *  Cards — subscriptions you buy with coins, then fund & spend from.
 * ------------------------------------------------------------------ */
export type CardId = 'flow' | 'noir' | 'wavix' | 'aurum' | 'elite' | 'porto'
export type SpendCategory = 'matches' | 'skins' | 'vehicles'

export type CardDef = {
  id: CardId
  name: string
  brand: string
  tagline: string
  monthlyPc: number
  /** one-off issuance cost, paid in coins from the vault */
  issue: Partial<Record<CurrencyId, number>>
  allow: SpendCategory[]
  purchaseCapPc: number
  topUpCapPc: number
  rewardBoost: number
  skinDiscount: number
  /** daily free-use energy on the card itself (reset every day) */
  energyPerDay: number
  freeEntries: { tier: MatchTierId; perDay: number } | null
  perks: string[]
  accent: string
  ink: string
}

export const CARDS: CardDef[] = [
  {
    id: 'flow', name: 'Flow', brand: 'MetaMark', tagline: 'The responsive card. Colour deepens as you spend.',
    monthlyPc: 0, issue: {}, allow: ['matches'], purchaseCapPc: 25, topUpCapPc: 250,
    rewardBoost: 0, skinDiscount: 0, energyPerDay: 3, freeEntries: null,
    perks: ['No monthly fee', 'Unlimited match entries up to 25 PC each', 'Colour shifts with use — spend more, glow deeper'],
    accent: '#3BE07C', ink: '#04140C',
  },
  {
    id: 'noir', name: 'Noir', brand: 'MetaMark', tagline: 'Matte black metal. Quiet, sharp, paid monthly.',
    monthlyPc: 1.5, issue: { pc: 6, sapphire: 0.4 }, allow: ['matches', 'skins'], purchaseCapPc: 40, topUpCapPc: 600,
    rewardBoost: 0.1, skinDiscount: 0.1, energyPerDay: 2, freeEntries: null,
    perks: ['+10% match rewards', '10% off skins', 'No top-up fee', 'Matches & skins — vehicles locked'],
    accent: '#EDEFF2', ink: '#0A0B0D',
  },
  {
    id: 'wavix', name: 'Wavix', brand: 'MetaMark', tagline: 'The creator card. Built for looks, not garages.',
    monthlyPc: 2.5, issue: { pc: 8, amber: 20 }, allow: ['skins', 'matches'], purchaseCapPc: 60, topUpCapPc: 800,
    rewardBoost: 0.05, skinDiscount: 0.25, energyPerDay: 2, freeEntries: null,
    perks: ['25% off every skin', 'Creator drop access', 'Skins & matches — vehicles locked'],
    accent: '#FF7A2F', ink: '#0B0B0D',
  },
  {
    id: 'aurum', name: 'Aurum', brand: 'MetaMark', tagline: 'Brushed gold. The everyday card for the whole garage.',
    monthlyPc: 3.5, issue: { pc: 18, mintGold: 1, jade: 0.6 }, allow: ['matches', 'skins', 'vehicles'], purchaseCapPc: 120, topUpCapPc: 1500,
    rewardBoost: 0.2, skinDiscount: 0.15, energyPerDay: 3, freeEntries: { tier: 'rookie', perDay: 1 },
    perks: ['+20% match rewards', '15% off skins', '+1 free Rookie entry per day', 'All categories, up to 120 PC per purchase'],
    accent: '#E5B655', ink: '#0B0A08',
  },
  {
    id: 'elite', name: 'Elite', brand: 'MetaMark', tagline: 'Deep navy world-elite metal with priority lobbies.',
    monthlyPc: 6, issue: { pc: 30, mintGold: 3, emerald: 0.5 }, allow: ['matches', 'skins', 'vehicles'], purchaseCapPc: 300, topUpCapPc: 4000,
    rewardBoost: 0.3, skinDiscount: 0.2, energyPerDay: 4, freeEntries: { tier: 'elite', perDay: 1 },
    perks: ['+30% match rewards', '20% off skins', '+1 free Elite entry every day', 'Priority lobby & 300 PC purchase cap'],
    accent: '#8FA8FF', ink: '#070A16',
  },
  {
    id: 'porto', name: 'Porto Holo', brand: 'MetaMark', tagline: 'Iridescent holographic metal. The top of the wallet.',
    monthlyPc: 12, issue: { pc: 60, ruby: 2, diamond: 0.25 }, allow: ['matches', 'skins', 'vehicles'], purchaseCapPc: Infinity, topUpCapPc: Infinity,
    rewardBoost: 0.5, skinDiscount: 0.25, energyPerDay: 5, freeEntries: { tier: 'pro', perDay: 1 },
    perks: ['+50% match rewards', '25% off skins', '+1 free Pro entry every day', 'No purchase cap, no top-up cap', 'Holographic finish'],
    accent: '#F3B37A', ink: '#0B0910',
  },
]

export function cardDef(id: CardId): CardDef {
  const c = CARDS.find((x) => x.id === id)!
  return c
}

/* ------------------------------------------------------------------ *
 *  Match circuits
 * ------------------------------------------------------------------ */
export type MatchTierId = 'rookie' | 'pro' | 'elite' | 'champion'
export type MatchTier = {
  id: MatchTierId
  name: string
  entryPc: number
  rewardPc: number
  xp: number
  blurb: string
  accent: string
}

export const MATCH_TIERS: MatchTier[] = [
  { id: 'rookie', name: 'Rookie Circuit', entryPc: 0.25, rewardPc: 0.42, xp: 10, blurb: '25 units to enter. Fast, forgiving lobbies.', accent: '#58D68D' },
  { id: 'pro', name: 'Pro Circuit', entryPc: 0.5, rewardPc: 0.92, xp: 24, blurb: '50 units. Sharper opponents, bigger pot.', accent: '#4FB3FF' },
  { id: 'elite', name: 'Elite Circuit', entryPc: 1.0, rewardPc: 2.0, xp: 60, blurb: '100 units. Ranked ladder with gem drops.', accent: '#B58CFF' },
  { id: 'champion', name: 'Champion Series', entryPc: 2.5, rewardPc: 5.5, xp: 150, blurb: '250 units. Winner takes the pot.', accent: '#F2A93B' },
]

export function tierDef(id: MatchTierId): MatchTier {
  return MATCH_TIERS.find((t) => t.id === id)!
}

/* ------------------------------------------------------------------ *
 *  Daily login — 3 free matches a day, plus a streak bonus
 * ------------------------------------------------------------------ */
export type DailyReward = { day: number; pc: number; free: number; extra?: Partial<Record<CurrencyId, number>>; label: string }
export const DAILY_REWARDS: DailyReward[] = [
  { day: 1, pc: 0.5, free: 3, label: '3 free Rookie entries' },
  { day: 2, pc: 0.75, free: 3, label: '3 free entries + 0.75 PC' },
  { day: 3, pc: 1.0, free: 3, extra: { amber: 10 }, label: '3 free entries + amber' },
  { day: 4, pc: 1.25, free: 3, extra: { mintSilver: 2 }, label: '3 free entries + silver mint' },
  { day: 5, pc: 1.75, free: 3, extra: { sapphire: 0.2 }, label: '3 free entries + sapphire' },
  { day: 6, pc: 2.25, free: 3, extra: { mintGold: 1 }, label: '3 free entries + gold mint' },
  { day: 7, pc: 3.5, free: 3, extra: { jade: 0.3 }, label: '3 free entries + jade + bonus PC' },
]

/* ------------------------------------------------------------------ *
 *  Store — vehicles and skins, priced in a basket of currencies
 * ------------------------------------------------------------------ */
export type StoreItem = {
  id: string
  kind: 'vehicle' | 'skin'
  name: string
  rarity: 'Common' | 'Rare' | 'Epic' | 'Legendary' | 'Mythic'
  blurb: string
  price: Partial<Record<CurrencyId, number>>
  primary: CurrencyId
  accent: string
  body: string
  stat?: { top: number; grip: number; style: number }
}

export const VEHICLES: StoreItem[] = [
  {
    id: 'veh-jade-sprint', kind: 'vehicle', name: 'Jade Sprint', rarity: 'Common', primary: 'jade', accent: '#39C98A', body: '#0E1F19',
    blurb: 'Featherweight coupe carved from greenstone. Corners like it is on rails.',
    price: { pc: 8, jade: 0.8 }, stat: { top: 62, grip: 78, style: 55 },
  },
  {
    id: 'veh-amber-roadster', kind: 'vehicle', name: 'Amber Roadster', rarity: 'Rare', primary: 'amber', accent: '#F0A63A', body: '#231708',
    blurb: 'Sun-warm open-top tourer with a resin-clear canopy.',
    price: { pc: 14, amber: 60 }, stat: { top: 74, grip: 66, style: 80 },
  },
  {
    id: 'veh-emerald-gt', kind: 'vehicle', name: 'Emerald GT', rarity: 'Rare', primary: 'emerald', accent: '#10B981', body: '#07221A',
    blurb: 'Endurance grand tourer. Long legs, deep green paint.',
    price: { pc: 26, emerald: 1.2 }, stat: { top: 82, grip: 74, style: 71 },
  },
  {
    id: 'veh-ruby-v12', kind: 'vehicle', name: 'Ruby V12', rarity: 'Epic', primary: 'ruby', accent: '#E23B63', body: '#240A12',
    blurb: 'Twelve cylinders of pure theatre. Pigeon-blood lacquer.',
    price: { pc: 48, ruby: 0.8 }, stat: { top: 95, grip: 70, style: 88 },
  },
  {
    id: 'veh-sapphire-hyper', kind: 'vehicle', name: 'Sapphire Hyper', rarity: 'Epic', primary: 'sapphire', accent: '#4C7DFF', body: '#0A1330',
    blurb: 'Electric hypercar with active aero and a glass roof.',
    price: { pc: 90, sapphire: 1.5 }, stat: { top: 99, grip: 84, style: 90 },
  },
  {
    id: 'veh-aurum-sovereign', kind: 'vehicle', name: 'Aurum Sovereign', rarity: 'Legendary', primary: 'mintGold', accent: '#E8BC5A', body: '#1E1708',
    blurb: 'Hand-finished bullion limousine. Paid for in minted gold.',
    price: { pc: 150, mintGold: 1 }, stat: { top: 86, grip: 78, style: 99 },
  },
  {
    id: 'veh-diamond-phantom', kind: 'vehicle', name: 'Diamond Phantom', rarity: 'Mythic', primary: 'diamond', accent: '#DCEBFA', body: '#0E1218',
    blurb: 'One of one. Crystal-coated body, dispersion headlights.',
    price: { pc: 420, diamond: 0.5 }, stat: { top: 100, grip: 92, style: 100 },
  },
]

export const SKINS: StoreItem[] = [
  { id: 'skin-noir-halo', kind: 'skin', name: 'Noir Halo', rarity: 'Common', primary: 'pc', accent: '#EDEFF2', body: '#0B0C0E', blurb: 'Matte black with a single white orbit ring.', price: { pc: 2 } },
  { id: 'skin-liquid-lime', kind: 'skin', name: 'Liquid Lime', rarity: 'Common', primary: 'amber', accent: '#9CFF4A', body: '#07231A', blurb: 'Living gradient that brightens every time you play.', price: { pc: 4, amber: 40 } },
  { id: 'skin-vesper-ember', kind: 'skin', name: 'Vesper Ember', rarity: 'Rare', primary: 'ruby', accent: '#FF7A2F', body: '#1A0C05', blurb: 'Sunset gradient header with a dark glass body.', price: { pc: 6, ruby: 0.4 } },
  { id: 'skin-jade-relic', kind: 'skin', name: 'Jade Relic', rarity: 'Rare', primary: 'jade', accent: '#2FBE7A', body: '#07170F', blurb: 'Carved jade sigil with a soft inner glow.', price: { pc: 9, jade: 1.2 } },
  { id: 'skin-kruger-gold', kind: 'skin', name: 'Kruger Gold', rarity: 'Epic', primary: 'mintGold', accent: '#E5B655', body: '#191307', blurb: 'Brushed 22k with a struck mint mark.', price: { pc: 10, mintGold: 1 } },
  { id: 'skin-vault-glass', kind: 'skin', name: 'Vault Glass', rarity: 'Legendary', primary: 'diamond', accent: '#CFE5FF', body: '#0A0F18', blurb: 'Refractive glass plate over dark steel.', price: { pc: 18, diamond: 0.4 } },
]

export const STORE_ITEMS = [...VEHICLES, ...SKINS]

export function storeItem(id: string): StoreItem {
  return STORE_ITEMS.find((i) => i.id === id)!
}

/* ------------------------------------------------------------------ *
 *  Pricing helpers
 * ------------------------------------------------------------------ */

/** PC-equivalent of a price basket (ignores discounts). */
export function basketPc(price: Partial<Record<CurrencyId, number>>): number {
  return (Object.entries(price) as [CurrencyId, number][]).reduce((sum, [id, qty]) => sum + CUR[id].pc * qty, 0)
}

export function discountedBasketPc(price: Partial<Record<CurrencyId, number>>, def: CardDef | null): number {
  const base = basketPc(price)
  if (!def) return base
  return +(base * (1 - def.skinDiscount)).toFixed(4)
}

export type CardRights = { ok: boolean; reason: string }

/** Can a subscription card be used to pay a PC amount for a category? */
export function checkCardRights(def: CardDef, category: SpendCategory, pcAmount: number): CardRights {
  if (!def.allow.includes(category)) {
    const locked = (['matches', 'skins', 'vehicles'] as SpendCategory[]).filter((c) => !def.allow.includes(c))
    return { ok: false, reason: `${def.name} is locked for ${locked.join(' & ')}` }
  }
  if (pcAmount > def.purchaseCapPc) {
    return { ok: false, reason: `Over the ${def.name} per-purchase cap of ${def.purchaseCapPc} PC` }
  }
  return { ok: true, reason: category[0].toUpperCase() + category.slice(1) + ' allowed' }
}

/* PC ↔ local fiat */
export function pcInLocal(pc: number, usdRate: number): number {
  return pc * PC_USD * usdRate
}
export function localToPc(local: number, usdRate: number): number {
  return local / usdRate / PC_USD
}

/* Card perks modifier for a match payout */
export function boostedReward(base: number, def: CardDef | null, paidWithCard: boolean): number {
  if (!def || !paidWithCard) return base
  return +(base * (1 + def.rewardBoost)).toFixed(4)
}
