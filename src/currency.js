// ---------------------------------------------------------------------------
// Currency engine.
//   • All internal prices are fixed in PXC (or fixed PXC-equivalents).
//   • Local currency display = PXC × price of one piece of corn in that country.
//   • USD reference = US retail peg (REF_PXC_USD).
// ---------------------------------------------------------------------------

import { COUNTRY_BY_CODE, PIECE_KG, REF_PXC_USD } from './data/countries.js'
import { GEMS, GEM_BY_ID, ARC, GOLD_SPOT_USD_PER_G, MINTS } from './data/catalog.js'

export function country(code) {
  return COUNTRY_BY_CODE[code] || COUNTRY_BY_CODE.ZA
}

/** Local price of 1 PXC (one piece of corn) in the given country. */
export function pxcLocal(code) {
  const c = country(code)
  return c.cornPerKg * PIECE_KG
}

/** Local price of 1 PXC in the user's country. */
export function pxcLocalMine(state) {
  return pxcLocal(state.country)
}

/** USD reference price of 1 PXC. */
export function pxcUsd() {
  return REF_PXC_USD
}

const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function fmtPxc(n, { symbol = true } = {}) {
  const v = Math.round(n)
  const s = nf0.format(v).replace(/,/g, ' ')
  return symbol ? `${s} ◈` : s
}

export function fmtAmount(n) {
  if (n >= 1000) return nf0.format(Math.round(n)).replace(/,/g, ' ')
  if (n >= 10) return String(Math.round(n))
  return nf2.format(n)
}

/** Format a PXC amount into the user's local currency. */
export function fmtLocal(pxcAmount, code) {
  const c = country(code)
  const v = pxcAmount * pxcLocal(c.code)
  const digits = v >= 100 ? 0 : 2
  const s = new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v)
  const grouped = s.replace(/,/g, ' ')
  return c.symbol === 'KSh' || c.symbol === 'Rs' ? `${c.symbol} ${grouped}` : `${c.symbol}${grouped}`
}

export function fmtUsd(pxcAmount) {
  return `$${nf2.format(pxcAmount * REF_PXC_USD)}`
}

// ── Fixed conversion rates ──────────────────────────────────────────────────

/** PXC price of one gem (fixed). */
export function gemPricePxc(gemId) {
  return GEM_BY_ID[gemId].pricePxc
}

/** PXC price of a gold bar (spot + mint premium, fixed at load). */
export function goldBarPricePxc(grams, mintId) {
  const mint = MINTS.find((m) => m.id === mintId) || MINTS[0]
  const usd = grams * GOLD_SPOT_USD_PER_G * (1 + mint.premium)
  return Math.round(usd / REF_PXC_USD)
}

/** Gold bar price in local currency. */
export function goldBarLocal(grams, mintId, code) {
  return fmtLocal(goldBarPricePxc(grams, mintId), code)
}

// ── Cost formatting / parsing ───────────────────────────────────────────────

export function costLabel(cost) {
  if (cost.cur === 'pxc') return fmtPxc(cost.amount)
  if (cost.cur === 'arc') return `${nf0.format(cost.amount).replace(/,/g, ' ')} ⬡`
  if (cost.cur.startsWith('gem:')) {
    const g = GEM_BY_ID[cost.cur.slice(4)]
    return `${fmtAmount(cost.amount)} ${g.name}`
  }
  if (cost.cur.startsWith('gold:')) {
    const g = parseFloat(cost.cur.slice(5))
    const label = g >= 31 ? `${(g / 31.1035).toFixed(1)} oz` : `${g} g`
    return `${label} gold bar`
  }
  return ''
}

/** PXC reference value of any cost (for limits / comparisons). */
export function costToPxc(cost) {
  if (cost.cur === 'pxc') return cost.amount
  if (cost.cur === 'arc') return cost.amount * ARC.pxcRate
  if (cost.cur.startsWith('gem:')) return gemPricePxc(cost.cur.slice(4)) * cost.amount
  if (cost.cur.startsWith('gold:')) {
    const g = parseFloat(cost.cur.slice(5))
    return goldBarPricePxc(g, 'sa') * cost.amount
  }
  return 0
}

export function costLocal(cost, code) {
  return fmtLocal(costToPxc(cost), code)
}

/** Human label for a gem id used inside costs. */
export function gemName(id) {
  return (GEM_BY_ID[id] || {}).name || id
}

export { GEMS, ARC }
