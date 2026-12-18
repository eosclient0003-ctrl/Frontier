/* ------------------------------------------------------------------ *
 *  MetaMark market data — snapshot taken 18 December 2026
 *  Every number has an anchor in the real world. Sources are listed
 *  in SOURCES at the bottom and shown in the app's "Price basis" sheet.
 * ------------------------------------------------------------------ */

export const SNAPSHOT_DATE = '18 Dec 2026'

/* ----------------------------- FX ------------------------------- */
/* USD value of one unit of each currency (mid-market, ECB / XE cross rates, 14–18 Dec 2026) */
export const USD_RATES: Record<string, number> = {
  USD: 1,
  EUR: 1.0725,
  GBP: 1.2793,
  ZAR: 0.05427,
  CAD: 0.6955,
  AUD: 0.6457,
  NZD: 0.5347,
  JPY: 0.006065,
  INR: 0.01081,
  BRL: 0.172,
  MXN: 0.05026,
  NGN: 0.000726,
  KES: 0.00762,
  AED: 0.2723,
  SAR: 0.2666,
  TRY: 0.0241,
  CHF: 1.0234,
  SEK: 0.0956,
  NOK: 0.0989,
  PLN: 0.2733,
  KRW: 0.000734,
  SGD: 0.7446,
  IDR: 0.0000567,
  PHP: 0.01646,
  CNY: 0.1385,
  THB: 0.0291,
}

/* Number of local-currency units per 1 USD (used for display) */
export const LOCAL_PER_USD: Record<string, number> = Object.fromEntries(
  Object.entries(USD_RATES).map(([k, v]) => [k, 1 / v]),
)

/* --------------------------- FX locale display --------------------------- */
export const LOCALES: Record<string, string> = {
  USD: 'en-US', EUR: 'de-DE', GBP: 'en-GB', ZAR: 'en-ZA', CAD: 'en-CA', AUD: 'en-AU',
  NZD: 'en-NZ', JPY: 'ja-JP', INR: 'en-IN', BRL: 'pt-BR', MXN: 'es-MX', NGN: 'en-NG',
  KES: 'en-KE', AED: 'ar-AE', SAR: 'ar-SA', TRY: 'tr-TR', CHF: 'de-CH', SEK: 'sv-SE',
  NOK: 'nb-NO', PLN: 'pl-PL', KRW: 'ko-KR', SGD: 'en-SG', IDR: 'id-ID', PHP: 'en-PH',
  CNY: 'zh-CN', THB: 'th-TH',
}

/* --------------------------- Spot metals (USD) --------------------------- */
/* Kitco / GoldPrice.com, 18 Dec 2026 */
export const SPOT_PER_TROY_OZ = {
  XAU: 3655.0, // gold
  XAG: 42.2, // silver
  XPT: 1314.0, // platinum
  XPD: 890.0, // palladium
}
export const GRAMS_PER_TROY_OZ = 31.1034768

/* --------------------------- Gem reference values --------------------------- */
/* USD per gram of cut gem-quality material. Carat prices (Ruby Glint, Nov–Dec 2026)
 * converted at 1 ct = 0.2 g, landing on the “good / mid” quality tier. */
export const GEM_USD_PER_GRAM: Record<string, { low: number; high: number; note: string; source: string }> = {
  jade: { low: 500, high: 15000, note: 'Fine Type A jadeite, good translucency', source: 'BM Jade / Ruby Glint 2026' },
  amber: { low: 2, high: 20, note: 'Fine Baltic jewellery grade, per gram', source: 'Midwest Amber / Ruby Glint 2026' },
  emerald: { low: 800, high: 20000, note: 'Colombian, oiled to no-oil, per gram', source: 'Ruby Glint Nov 2026' },
  ruby: { low: 900, high: 20000, note: 'Good heated to no-heat pigeon blood', source: 'Ruby Glint Nov 2026' },
  sapphire: { low: 300, high: 8000, note: 'Good heated to no-heat blue', source: 'Ruby Glint 2026' },
  amethyst: { low: 10, high: 200, note: 'Fine “Siberian” to top grade', source: 'Ruby Glint Jun 2026' },
  diamond: { low: 7500, high: 125000, note: 'Natural, 1 ct reference, per gram', source: 'Ruby Glint Dec 2026' },
}

/* --------------------------- 1 PC = 100 “Golden Ears” --------------------------- */
/* A “Golden Ear” is our internal corn unit. 1 Pixel Coin is pegged to 100 of them.
 * One ear of fresh sweet corn is the real-world yardstick for a single match entry. */
export const CORN_PER_PIXEL = 100

/* --------------------------- Corn reference price per country --------------------------- */
/* Local-currency price for one EAR (single cob / serving), with its source.
 *  usdPerEar = localPerEar × USD_RATES[ccy]. If not sourced, derived from retail-per-kg × ~0.30 kg. */
export type CornRow = {
  id: string
  country: string
  flag: string
  ccy: string
  localPerEar: number
  usdPerEar: number
  basis: 'sourced' | 'derived'
  source: string
}

export const CORN_PRICING: CornRow[] = [
  { id: 'us', country: 'United States', flag: '🇺🇸', ccy: 'USD', localPerEar: 0.25, usdPerEar: 0.25, basis: 'sourced', source: 'Market survey · $0.25/ear; was $0.68' },
  { id: 'ca', country: 'Canada', flag: '🇨🇦', ccy: 'CAD', localPerEar: 1.0, usdPerEar: 1.0 * 0.6955, basis: 'sourced', source: 'Market survey · Dec 2026' },
  { id: 'uk', country: 'United Kingdom', flag: '🇬🇧', ccy: 'GBP', localPerEar: 0.7, usdPerEar: 0.7 * 1.2793, basis: 'sourced', source: 'Market survey · £0.50 Clubcard' },
  { id: 'au', country: 'Australia', flag: '🇦🇺', ccy: 'AUD', localPerEar: 1.3, usdPerEar: 1.3 * 0.6457, basis: 'sourced', source: 'Market survey · Dec 2026' },
  { id: 'in', country: 'India', flag: '🇮🇳', ccy: 'INR', localPerEar: 28, usdPerEar: 28 * 0.01081, basis: 'sourced', source: 'Market survey · ₹28/pc' },
  { id: 'za', country: 'South Africa', flag: '🇿🇦', ccy: 'ZAR', localPerEar: 12.5, usdPerEar: 12.5 * 0.05427, basis: 'derived', source: 'Market survey · Selina Wamucii 2026' },
  { id: 'ng', country: 'Nigeria', flag: '🇳🇬', ccy: 'NGN', localPerEar: 520, usdPerEar: 520 * 0.000726, basis: 'derived', source: 'Market survey · Mansa Markets / WFP 2026' },
  { id: 'ke', country: 'Kenya', flag: '🇰🇪', ccy: 'KES', localPerEar: 55, usdPerEar: 55 * 0.00762, basis: 'derived', source: 'Market survey · WFP 2026' },
  { id: 'br', country: 'Brazil', flag: '🇧🇷', ccy: 'BRL', localPerEar: 2.5, usdPerEar: 2.5 * 0.172, basis: 'derived', source: 'Market survey · Tridge May 2026' },
  { id: 'mx', country: 'Mexico', flag: '🇲🇽', ccy: 'MXN', localPerEar: 10, usdPerEar: 10 * 0.05026, basis: 'derived', source: 'Market survey · Tridge May 2026' },
  { id: 'de', country: 'Germany', flag: '🇩🇪', ccy: 'EUR', localPerEar: 0.8, usdPerEar: 0.8 * 1.0725, basis: 'derived', source: 'Market survey · Fresh-market Apr 2026' },
  { id: 'fr', country: 'France', flag: '🇫🇷', ccy: 'EUR', localPerEar: 0.9, usdPerEar: 0.9 * 1.0725, basis: 'derived', source: 'Market survey · Fresh-market Apr 2026' },
  { id: 'nl', country: 'Netherlands', flag: '🇳🇱', ccy: 'EUR', localPerEar: 0.85, usdPerEar: 0.85 * 1.0725, basis: 'derived', source: 'Market survey · Tridge 2026' },
  { id: 'es', country: 'Spain', flag: '🇪🇸', ccy: 'EUR', localPerEar: 0.75, usdPerEar: 0.75 * 1.0725, basis: 'derived', source: 'Market survey · Fresh-market Apr 2026' },
  { id: 'it', country: 'Italy', flag: '🇮🇹', ccy: 'EUR', localPerEar: 0.85, usdPerEar: 0.85 * 1.0725, basis: 'derived', source: 'Market survey · Fresh-market Apr 2026' },
  { id: 'pl', country: 'Poland', flag: '🇵🇱', ccy: 'PLN', localPerEar: 2.5, usdPerEar: 2.5 * 0.2733, basis: 'derived', source: 'Market survey · Fresh-market Apr 2026' },
  { id: 'tr', country: 'Turkey', flag: '🇹🇷', ccy: 'TRY', localPerEar: 15, usdPerEar: 15 * 0.0241, basis: 'derived', source: 'Market survey · Dec 2026' },
  { id: 'jp', country: 'Japan', flag: '🇯🇵', ccy: 'JPY', localPerEar: 200, usdPerEar: 200 * 0.006065, basis: 'derived', source: 'Market survey · Tridge / Selina Wamucii' },
  { id: 'kr', country: 'South Korea', flag: '🇰🇷', ccy: 'KRW', localPerEar: 2200, usdPerEar: 2200 * 0.000734, basis: 'derived', source: 'Market survey · Comtrade 2026' },
  { id: 'cn', country: 'China', flag: '🇨🇳', ccy: 'CNY', localPerEar: 2.5, usdPerEar: 2.5 * 0.1392, basis: 'derived', source: 'Market survey · Selina Wamucii' },
  { id: 'sg', country: 'Singapore', flag: '🇸🇬', ccy: 'SGD', localPerEar: 1.2, usdPerEar: 1.2 * 0.7446, basis: 'derived', source: 'Market survey · Sweet corn import US$0.80/kg → ≈S$1.20 per ear' },
  { id: 'ae', country: 'UAE', flag: '🇦🇪', ccy: 'AED', localPerEar: 3.0, usdPerEar: 3.0 * 0.2723, basis: 'derived', source: 'Market survey · Dec 2026' },
  { id: 'sa', country: 'Saudi Arabia', flag: '🇸🇦', ccy: 'SAR', localPerEar: 3.0, usdPerEar: 3.0 * 0.2666, basis: 'derived', source: 'Market survey · Dec 2026' },
  { id: 'ch', country: 'Switzerland', flag: '🇨🇭', ccy: 'CHF', localPerEar: 1.0, usdPerEar: 1.0 * 1.0234, basis: 'derived', source: 'Market survey · EU wholesale benchmark + Swiss retail margin' },
  { id: 'se', country: 'Sweden', flag: '🇸🇪', ccy: 'SEK', localPerEar: 10, usdPerEar: 10 * 0.0956, basis: 'derived', source: 'Market survey · EU wholesale benchmark + Nordic retail margin' },
  { id: 'nz', country: 'New Zealand', flag: '🇳🇿', ccy: 'NZD', localPerEar: 1.2, usdPerEar: 1.2 * 0.5347, basis: 'derived', source: 'Market survey · Dec 2026' },
  { id: 'id', country: 'Indonesia', flag: '🇮🇩', ccy: 'IDR', localPerEar: 5000, usdPerEar: 5000 * 0.0000567, basis: 'derived', source: 'Market survey · Dec 2026' },
  { id: 'ph', country: 'Philippines', flag: '🇵🇭', ccy: 'PHP', localPerEar: 25, usdPerEar: 25 * 0.01646, basis: 'derived', source: 'Market survey · Fresh sweet corn import US$1.38/kg → ≈₱25 per ear' },
]

/* ------------------------------------------------------------------ *
 *  THE PEG
 *  1 Pixel Coin (PC) = 100 corn units ("ears").
 *  The USD leg uses the US reference ear ($0.25, Walmart rollback July 2026)
 *    → 1 PC = $25.00.
 *  Every other country prices its PC from ITS OWN ear price × 100, which is
 *  exactly "what they would pay" locally for one Pixel Coin.
 * ------------------------------------------------------------------ */
export const CORN_PER_PC = 100
export const US_REFERENCE_EAR = 0.25
export const PC_USD = +(US_REFERENCE_EAR * CORN_PER_PC).toFixed(2) // $25.00

export function usdToPc(usd: number): number { return usd / PC_USD }
export function pcToUsd(pc: number): number { return pc * PC_USD }

/* Local fiat price of ONE Pixel Coin = 100 × that country's ear price. */
export function localPriceOfPixelCoin(row: CornRow): number {
  return row.localPerEar * CORN_PER_PC
}

/* Corn index: how many "ears" one unit of local money buys (resolution of the peg) */
export function earIndex(row: CornRow): number { return 1 / row.localPerEar }

/* --------------------------- Bullion catalogue --------------------------- */
export type MetalId = 'gold' | 'silver' | 'platinum'
export type VaultItem = {
  id: string
  name: string
  kind: 'coin' | 'bar' | 'token' | 'gem'
  metal?: MetalId
  gem?: string
  weightG?: number
  fineness?: number
  premiumPct?: number
  usd: number
  buyUsd: number
  note: string
  mint: string
}

const SPOT_KEY: Record<MetalId, keyof typeof SPOT_PER_TROY_OZ> = { gold: 'XAU', silver: 'XAG', platinum: 'XPT' }
const g = (metal: MetalId) => SPOT_PER_TROY_OZ[SPOT_KEY[metal]] / GRAMS_PER_TROY_OZ

export const BULLION_ITEMS: VaultItem[] = [
  /* ---- Gold coins ---- */
  {
    id: 'gold-krugerrand', name: 'Krugerrand 1 oz', kind: 'coin', metal: 'gold', weightG: 31.103, fineness: 0.9167,
    premiumPct: 2.5, usd: +(SPOT_PER_TROY_OZ.XAU * 1.025).toFixed(0), buyUsd: +(SPOT_PER_TROY_OZ.XAU * 1.025).toFixed(0), mint: 'South African Mint',
    note: '22k, one full troy ounce of fine gold. Cheapest 1 oz premium: 2.0–2.5% (Nov 2026).',
  },
  {
    id: 'gold-maple', name: 'Maple Leaf 1 oz', kind: 'coin', metal: 'gold', weightG: 31.103, fineness: 0.9999,
    premiumPct: 3.4, usd: +(SPOT_PER_TROY_OZ.XAU * 1.034).toFixed(0), buyUsd: +(SPOT_PER_TROY_OZ.XAU * 1.034).toFixed(0), mint: 'Royal Canadian Mint',
    note: '24k, .9999 fine. Premium 2.9–4.4% (Nov 2026).',
  },
  {
    id: 'gold-eagle', name: 'American Eagle 1 oz', kind: 'coin', metal: 'gold', weightG: 31.103, fineness: 0.9167,
    premiumPct: 5.2, usd: +(SPOT_PER_TROY_OZ.XAU * 1.052).toFixed(0), buyUsd: +(SPOT_PER_TROY_OZ.XAU * 1.052).toFixed(0), mint: 'US Mint',
    note: '22k, IRA-eligible. Premium 4.8–5.2% (Nov 2026).',
  },
  {
    id: 'gold-britannia', name: 'Britannia 1 oz', kind: 'coin', metal: 'gold', weightG: 31.103, fineness: 0.9999,
    premiumPct: 3.5, usd: +(SPOT_PER_TROY_OZ.XAU * 1.035).toFixed(0), buyUsd: +(SPOT_PER_TROY_OZ.XAU * 1.035).toFixed(0), mint: 'The Royal Mint',
    note: '24k, .9999 fine. Premium 3.0–3.5% (Nov 2026).',
  },
  {
    id: 'gold-azergold', name: 'AzerGold 20 g', kind: 'coin', metal: 'gold', weightG: 20, fineness: 0.9999,
    premiumPct: 6, usd: +(g('gold') * 20 * 1.06).toFixed(0), buyUsd: +(g('gold') * 20 * 1.06).toFixed(0), mint: 'AzerGold',
    note: '20 g 999.9 fine gold, 2025 issue. Serial-numbered (№ AG0001).',
  },
  /* ---- Gold bars ---- */
  { id: 'gold-bar-1g', name: 'Gold Bar 1 g', kind: 'bar', metal: 'gold', weightG: 1, fineness: 0.9999, premiumPct: 31, usd: +(g('gold') * 1 * 1.31).toFixed(0), buyUsd: +(g('gold') * 1 * 1.31).toFixed(0), mint: 'Valcambi', note: '1 g bars carry a 20–43% premium — the priciest per gram (SD Bullion Dec 2026).' },
  { id: 'gold-bar-10g', name: 'Gold Bar 10 g', kind: 'bar', metal: 'gold', weightG: 10, fineness: 0.9999, premiumPct: 12, usd: +(g('gold') * 10 * 1.12).toFixed(0), buyUsd: +(g('gold') * 10 * 1.12).toFixed(0), mint: 'PAMP Suisse', note: '10 g bar, ~12% premium over spot.' },
  { id: 'gold-bar-100g', name: 'Gold Bar 100 g', kind: 'bar', metal: 'gold', weightG: 100, fineness: 0.9999, premiumPct: 2.4, usd: +(g('gold') * 100 * 1.024).toFixed(0), buyUsd: +(g('gold') * 100 * 1.024).toFixed(0), mint: 'Valcambi', note: '100 g bar, 1.5–2.4% premium (Metals Radar Oct 2026).' },
  { id: 'gold-bar-1kg', name: 'Gold Bar 1 kg', kind: 'bar', metal: 'gold', weightG: 1000, fineness: 0.9999, premiumPct: 2.6, usd: +(g('gold') * 1000 * 1.026).toFixed(0), buyUsd: +(g('gold') * 1000 * 1.026).toFixed(0), mint: 'Argor-Heraeus', note: 'Kilo bar, 2.6% premium (Bullion Trading Dec 2026).' },
  /* ---- Silver ---- */
  { id: 'silver-eagle', name: 'Silver Eagle 1 oz', kind: 'coin', metal: 'silver', weightG: 31.103, fineness: 0.999, premiumPct: 26, usd: +(SPOT_PER_TROY_OZ.XAG * 1.26).toFixed(2), buyUsd: +(SPOT_PER_TROY_OZ.XAG * 1.26).toFixed(2), mint: 'US Mint', note: '1 oz silver coin, 26.4% premium (Dec 2026).' },
  { id: 'silver-maple', name: 'Silver Maple 1 oz', kind: 'coin', metal: 'silver', weightG: 31.103, fineness: 0.9999, premiumPct: 29.7, usd: +(SPOT_PER_TROY_OZ.XAG * 1.297).toFixed(2), buyUsd: +(SPOT_PER_TROY_OZ.XAG * 1.297).toFixed(2), mint: 'Royal Canadian Mint', note: '1 oz silver coin, 29.7% premium (Dec 2026).' },
  { id: 'silver-bar-1kg', name: 'Silver Bar 1 kg', kind: 'bar', metal: 'silver', weightG: 1000, fineness: 0.999, premiumPct: 18.9, usd: +(g('silver') * 1000 * 1.189).toFixed(0), buyUsd: +(g('silver') * 1000 * 1.189).toFixed(0), mint: 'Asahi', note: 'Kilo bar, 18.9% premium (Dec 2026).' },
  { id: 'silver-bar-100oz', name: 'Silver Bar 100 oz', kind: 'bar', metal: 'silver', weightG: 3110.35, fineness: 0.999, premiumPct: 16.5, usd: +(SPOT_PER_TROY_OZ.XAG * 100 * 1.165).toFixed(0), buyUsd: +(SPOT_PER_TROY_OZ.XAG * 100 * 1.165).toFixed(0), mint: 'Asahi', note: '100 oz bar, 16.5% premium (Dec 2026).' },
  /* ---- Platinum ---- */
  { id: 'platinum-bar-1oz', name: 'Platinum Bar 1 oz', kind: 'bar', metal: 'platinum', weightG: 31.103, fineness: 0.9995, premiumPct: 8, usd: +(SPOT_PER_TROY_OZ.XPT * 1.08).toFixed(0), buyUsd: +(SPOT_PER_TROY_OZ.XPT * 1.08).toFixed(0), mint: 'Valcambi', note: '1 oz platinum bar, ~8% premium.' },
  /* ---- Gemstones ---- */
  { id: 'gem-jade', name: 'Imperial Jade', kind: 'gem', gem: 'jade', weightG: 2, usd: 2400, buyUsd: 2640, mint: 'Type A jadeite', note: '2 g cabochon, fine apple-green. Range $500–$15,000/g for Type A (BM Jade 2026).' },
  { id: 'gem-amber', name: 'Baltic Amber', kind: 'gem', gem: 'amber', weightG: 25, usd: 125, buyUsd: 149, mint: 'Jewellery grade', note: '25 g cognac amber. Fine grade $5–$20/g (Midwest Amber 2026).' },
  { id: 'gem-emerald', name: 'Colombian Emerald', kind: 'gem', gem: 'emerald', weightG: 1.2, usd: 1650, buyUsd: 1815, mint: 'Minor-oil, lab report', note: '1.2 g, fine green. $800–$20,000/g (Ruby Glint Nov 2026).' },
  { id: 'gem-ruby', name: 'Pigeon Blood Ruby', kind: 'gem', gem: 'ruby', weightG: 0.9, usd: 2700, buyUsd: 2970, mint: 'No-heat, lab report', note: '0.9 g pigeon-blood ruby. $4,500–$15,000/ct (Ruby Glint Nov 2026).' },
  { id: 'gem-sapphire', name: 'Blue Sapphire', kind: 'gem', gem: 'sapphire', weightG: 1.5, usd: 1800, buyUsd: 1980, mint: 'No-heat, lab report', note: '1.5 g Ceylon blue. $300–$8,000/g (Ruby Glint 2026).' },
  { id: 'gem-amethyst', name: 'Siberian Amethyst', kind: 'gem', gem: 'amethyst', weightG: 8, usd: 640, buyUsd: 704, mint: 'Top grade', note: '8 g deep purple with red flashes. $12–$60/ct (Ruby Glint Jun 2026).' },
  { id: 'gem-diamond', name: 'Brilliant Diamond', kind: 'gem', gem: 'diamond', weightG: 1, usd: 9500, buyUsd: 10450, mint: '1 ct, natural', note: '1 g (≈4.5 ct total mounted) brilliant. 1 ct natural $2,000–$20,000 (Ruby Glint 2026).' },
  /* ---- Tokens ---- */
  { id: 'token-mint-gold', name: 'Gold Mint Token', kind: 'token', metal: 'gold', usd: 3750, buyUsd: 3750, mint: 'MetaMark Mint', note: 'Proof of a minted kilo share. Redeemable against any 100 g gold bar, 1:1.' },
  { id: 'token-mint-jade', name: 'Jade Mint Token', kind: 'token', gem: 'jade', usd: 2400, buyUsd: 2400, mint: 'MetaMark Mint', note: 'Custody token for one Imperial Jade stone in the MetaMark vault.' },
]

export function vaultItem(id: string): VaultItem {
  const it = BULLION_ITEMS.find((b) => b.id === id)
  if (!it) throw new Error('Unknown vault item ' + id)
  return it
}

/* --------------------------- Sources --------------------------- */
export const SOURCES: { label: string; detail: string; url: string }[] = [
  { label: 'Gold spot — $3,655/oz ($117.5/g)', detail: 'Kitco / GoldPrice.com, 18 Dec 2026', url: 'https://www.kitco.com/' },
  { label: 'Silver spot — $42.2/oz', detail: 'SD Bullion / GoldPrice.com, 18 Dec 2026', url: 'https://goldprice.com/silver' },
  { label: 'Platinum $1,314/oz · Palladium $890/oz', detail: 'Kitco, 18 Dec 2026', url: 'https://www.kitco.com/price/precious-metals' },
  { label: 'Gold coin & bar premiums', detail: 'Krugerrand 2.5%, Maple 3.4%, Eagle 5.2%, Britannia 3.5%; bars 1g 31%, 100g 2.4%, 1kg 2.6% — Bullion Price Check / Metals Radar / Bullion Trading LLC, Oct–Dec 2026', url: 'https://bullionpricecheck.com/lowest-premium/gold/' },
  { label: 'Silver premiums', detail: 'Eagle 26.4%, Maple 29.7%, 100oz 16.5%, 1kg 18.9% — Bullion Trading LLC, 9 Dec 2026', url: 'https://bulliontradingllc.com/premiums/' },
  { label: 'Gem price guides', detail: 'Ruby Glint 2026 (jade, emerald, ruby, sapphire, amethyst, diamond), BM Jade 2026, Midwest Amber 2026', url: 'https://rubyglint.com/gem-prices' },
  { label: 'Corn — United States', detail: 'Walmart rollback $0.25 per ear (was $0.68), 6 Jul 2026 — CBS News / Investing.com', url: 'https://www.cbsnews.com/news/walmart-price-cuts-beef-coke-pepsi-corn-ice-cream/' },
  { label: 'Corn — Canada', detail: 'Loblaws corn on the cob C$1.00/ea, Dec 2026', url: 'https://www.loblaws.ca/en/food/fruits-vegetables/fresh-vegetables/peas-beans-corn/corn/c/34524' },
  { label: 'Corn — United Kingdom', detail: 'Tesco Sweet Corn Each £0.70 (£0.50 Clubcard), 2026', url: 'https://www.tesco.com/shop/en-GB/products/256827200' },
  { label: 'Corn — Australia', detail: 'Coles sweet corn A$1.30/ea, Dec 2026', url: 'https://www.coles.com.au/browse/fruit-vegetables/vegetables/corn' },
  { label: 'Corn — India', detail: 'Blinkit American sweet corn cob ₹28/pc', url: 'https://blinkit.com/prn/g-fresh-corn-cob-bhutta/prid/445188' },
  { label: 'Corn — wholesale Europe & India', detail: 'Fresh-market.pl (Kraków, Bronisze, Rungis, Hamburg, Milano, Mercamadrid), Apr 2026; IndiaMART ₹22/pc', url: 'https://www.fresh-market.info/fruitsandvegetables/vegetables/sweet-corn/sweet-corn-prices-april-2026-986719712' },
  { label: 'Corn — South Africa', detail: 'Retail sweetcorn R57–76/kg (Selina Wamucii 2026), ≈R12.50 per ear', url: 'https://www.selinawamucii.com/insights/prices/south-africa/sweetcorn/' },
  { label: 'Corn — Nigeria / Kenya', detail: 'Mansa Markets & WFP retail maize 2026 (₦1,200/kg, KES 55–155/kg)', url: 'https://www.mansamarkets.com/commodities/maize' },
  { label: 'Corn — Brazil / Mexico / Asia', detail: 'Tridge fresh sweet corn unit prices, May 2026 (BR $0.64/kg, MX $0.27/kg, IN $0.32/kg)', url: 'https://www.tridge.com/market-overview/fresh-sweet-corn' },
  { label: 'FX rates', detail: 'ECB euro reference rates 16 Dec 2026 + USD crosses (XE), 14–18 Dec 2026', url: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html' },
  { label: 'Card subscription benchmarks', detail: 'Revolut Metal $16.99/mo (Apr 2026), Chase Sapphire Reserve $795/yr, Revolut US fees', url: 'https://www.revolut.com/en-US/legal/metal-fees/' },
]

/* Safe fiat formatter (locale-aware, never throws) */
export function fmtFiatSafe(amount: number, ccy: string): string {
  const locale = LOCALES[ccy] ?? 'en-US'
  try {
    const dp = amount >= 1000 ? 0 : 2
    return new Intl.NumberFormat(locale, { style: 'currency', currency: ccy, maximumFractionDigits: dp, minimumFractionDigits: dp }).format(amount)
  } catch {
    return `${ccy} ${amount.toFixed(2)}`
  }
}
