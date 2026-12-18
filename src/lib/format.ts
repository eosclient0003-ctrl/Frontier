import { LOCALES, PC_USD, USD_RATES, CORN_PRICING, type CornRow } from '../data/market'
import { CUR, type CurrencyId } from '../data/economy'

export function fmtNum(v: number, opts: Intl.NumberFormatOptions = {}): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 0, ...opts }).format(v)
}

export function fmtQty(v: number, dp = 2): string {
  const abs = Math.abs(v)
  const d = abs >= 1000 ? 0 : abs >= 100 ? 1 : dp
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 }).format(v)
}

export function fmtPc(v: number): string {
  const abs = Math.abs(v)
  const d = abs >= 1000 ? 0 : abs >= 100 ? 1 : 2
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 }).format(v)
}

export function fmtPcUnit(v: number): string {
  return `${fmtPc(v)} PC`
}

/** Format a fiat amount in a currency, with the right locale conventions. */
export function fmtFiat(amount: number, ccy: string): string {
  const locale = LOCALES[ccy] ?? 'en-US'
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: ccy,
      maximumFractionDigits: amount >= 1000 ? 0 : 2,
      minimumFractionDigits: amount >= 1000 ? 0 : 2,
    }).format(amount)
  } catch {
    return `${ccy} ${fmtNum(amount)}`
  }
}

/** Convert PC to the local fiat of the currency the user picked.
 *  In each country one Pixel Coin is priced from THAT country's unit peg:
 *  1 PC = 100 × localPerEar (so India ₹28,000? no: ₹28 × 100 = ₹2,800). */
export function pcToLocal(pc: number, ccy: string): number {
  const row = cornRowForCcy(ccy)
  return pc * row.localPerEar * 100
}

/** Convert local fiat to PC at the same per-country peg. */
export function localToPc(local: number, ccy: string): number {
  const row = cornRowForCcy(ccy)
  return local / (row.localPerEar * 100)
}

export function cornRowForCcy(ccy: string): CornRow {
  return CORN_PRICING.find((r) => r.ccy === ccy) ?? CORN_PRICING[0]
}

export function dayKey(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function timeAgo(iso: string): string {
  const then = new Date(iso).getTime()
  const diff = Math.max(0, Date.now() - then)
  const m = Math.floor(diff / 60000)
  if (m < 1) return 'Just now'
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24)
  return d === 1 ? 'Yesterday' : `${d}d ago`
}

export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function unitLabel(c: CurrencyId): string {
  return CUR[c].unit
}

export function ccySymbol(c: CurrencyId): string {
  return CUR[c].symbol
}
