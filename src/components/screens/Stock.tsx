import { useMemo, useState, type ReactNode } from 'react'
import { ArrowLeftRight, Check, ChevronDown, Plus, Sparkles, Globe } from 'lucide-react'
import { useWallet } from '../../store/wallet'
import { useUi } from '../../store/ui'
import { CUR, CURRENCY_ORDER, type CurrencyId } from '../../data/economy'
import { CORN_PER_PC, CORN_PRICING, fmtFiatSafe } from '../../data/market'
import { fmtPc, fmtQty, fmtFiat, pcToLocal, localToPc, cornRowForCcy, timeAgo, fmtDate } from '../../lib/format'
import { Sheet } from '../ui/Sheet'

/* Regional-indicator emoji flags don't render on every OS/font (e.g. Windows,
 * some headless Linux builds) — fall back to a crisp 2-letter country code. */
export function Flag({ row, className = 'country-flag' }: { row: { ccy: string; country: string; id?: string }; className?: string }) {
  const cc = (row.id ?? row.ccy).slice(0, 2).toUpperCase()
  const supported = typeof document !== 'undefined' && (() => {
    const c = document.createElement('canvas').getContext('2d')
    if (!c) return false
    c.font = '20px sans-serif'
    const w = c.measureText('🇺🇸').width
    const w2 = c.measureText('US').width
    return w > w2 * 1.2   /* colour emoji renders wider than plain text */
  })()
  if (supported) return <span className={className} aria-hidden>{emojiFor(row)}</span>
  return <span className={className + ' flag-cc'} aria-hidden>{cc}</span>
}
function emojiFor(row: { id?: string; ccy: string }) {
  /* derive the flag from the ISO country id when present */
  const map: Record<string, string> = {
    us: '🇺🇸', ca: '🇨🇦', uk: '🇬🇧', au: '🇦🇺', in: '🇮🇳', za: '🇿🇦', ng: '🇳🇬', ke: '🇰🇪', br: '🇧🇷', mx: '🇲🇽',
    de: '🇩🇪', fr: '🇫🇷', nl: '🇳🇱', es: '🇪🇸', it: '🇮🇹', pl: '🇵🇱', tr: '🇹🇷', jp: '🇯🇵', kr: '🇰🇷', cn: '🇨🇳',
    sg: '🇸🇬', ae: '🇦🇪', sa: '🇸🇦', ch: '🇨🇭', se: '🇸🇪', nz: '🇳🇿', id: '🇮🇩', ph: '🇵🇭',
  }
  const k = (row.id ?? row.ccy).toLowerCase()
  const two = k.length === 2 ? String.fromCodePoint(...[...k].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 97)) : ''
  return map[k] ?? two ?? ''
}

export function useLocal() {
  const ccy = useWallet((s) => s.ccy)
  const row = useMemo(() => cornRowForCcy(ccy), [ccy])
  return { ccy, row }
}

/* ------------------------------------------------------------------ *
 *  Balance header — one clear focal number + local unit price.
 * ------------------------------------------------------------------ */
export function BalanceBlock({ compact = false }: { compact?: boolean }) {
  const pc = useWallet((s) => s.balances.pc)
  const { ccy, row } = useLocal()
  const local = pcToLocal(pc, ccy)
  return (
    <div className="balance-block">
      <div className="balance-main">
        <span className="balance-num display mono">{fmtPc(pc)}</span>
        <span className="balance-unit">PC</span>
      </div>
      {!compact && (
        <div className="balance-sub">
          <span>{fmtFiat(local, ccy)}</span>
          <span className="dot" />
          <span>1 PC = {fmtFiat(pcToLocal(1, ccy), ccy)} · {fmtQty(CORN_PER_PC, 0)} units · local unit peg</span>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ *
 *  Country / currency pill — opens the country picker
 * ------------------------------------------------------------------ */
export function CountryPill() {
  const { ccy, row } = useLocal()
  const open = useUi((s) => s.openSheet)
  return (
    <button className="country-pill focus-ring" onClick={() => open('country')} aria-label="Change country and currency">
      <Flag row={row} />
      <span className="country-name">{row.country}</span>
      <span className="country-ccy mono">{ccy}</span>
      <ChevronDown size={14} />
    </button>
  )
}

/* ------------------------------------------------------------------ *
 *  Top-up to the main PC wallet (fiat → PC at the peg)
 * ------------------------------------------------------------------ */
export function TopUpSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ccy = useWallet((s) => s.ccy)
  const update = useWallet((s) => s.updateBalances)
  const addTxn = useWallet((s) => s.addTxn)
  const toast = useWallet((s) => s.toast)
  const { row } = useLocal()
  const [local, setLocal] = useState(() => Math.ceil(pcToLocal(1, ccy)))

  const pcOut = localToPc(local, ccy)
  const PC = useWallet.getState().balances.pc

  const presets = [1, 5, 10, 25].map((pc) => Math.ceil(pcToLocal(pc, ccy)))

  const doTopUp = () => {
    if (!(local > 0)) return
    update((b) => ({ ...b, pc: +(b.pc + pcOut).toFixed(4) }))
    addTxn({ kind: 'topup', label: 'Pocket top-up', detail: `Paid ${fmtFiat(local, ccy)} at the local unit peg`, dir: 'in', amountText: `+${fmtPc(pcOut)} PC`, pcValue: pcOut })
    toast({ tone: 'ok', title: 'Funds added', body: `${fmtFiat(local, ccy)} → ${fmtPc(pcOut)} PC on the peg` })
    onClose()
  }

  return (
    <Sheet
      open={open} onClose={onClose} eyebrow="Pocket" title="Add funds"
      footer={
        <button className="btn btn-gold btn-lg btn-block" onClick={doTopUp} disabled={!(local > 0)}>
          <Plus size={18} /> Add {fmtFiat(local, ccy)} → {fmtPc(pcOut)} PC
        </button>
      }
    >
      <div className="field-row">
        <label className="label" htmlFor="topup-amt">Amount in {ccy}</label>
        <div className="amount-input-wrap">
          <input
            id="topup-amt" className="amount-input mono" inputMode="decimal" type="number"
            value={local} min={0} step="any"
            onChange={(e) => setLocal(Math.max(0, Number(e.target.value)))}
          />
          <span className="amount-ccy">{ccy}</span>
        </div>
      </div>
      <div className="preset-row">
        {presets.map((p) => (
          <button key={p} className={`preset ${local === p ? 'preset-on' : ''}`} onClick={() => setLocal(p)}>
            {fmtFiat(p, ccy)}
          </button>
        ))}
      </div>
      <div className="corn-trail">
        <span className="corn-trail-ico"><Sparkles size={14} /></span>
        <div>
          <div className="corn-trail-main">1 PC = {CORN_PER_PC} units · 1 unit = {fmtFiat(row.localPerEar, ccy)} in {row.country}</div>
          <div className="corn-trail-sub">{fmtFiat(local, ccy)} → {fmtPc(pcOut)} PC ≈ {fmtQty(pcOut * CORN_PER_PC, 0)} units</div>
        </div>
      </div>
      <p className="fineprint">You currently hold {fmtPc(PC)} PC. The peg is fixed: 1 PC = {fmtFiat(pcToLocal(1, ccy), ccy)} in {row.country}.</p>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ *
 *  Country picker — international unit pricing table
 * ------------------------------------------------------------------ */
export function CountrySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ccy = useWallet((s) => s.ccy)
  const setCcy = useWallet((s) => s.setCurrency)
  const [q, setQ] = useState('')
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const rows = [...CORN_PRICING].sort((a, b) => a.country.localeCompare(b.country))
    if (!needle) return rows
    return rows.filter((r) => r.country.toLowerCase().includes(needle) || r.ccy.toLowerCase().includes(needle))
  }, [q])

  return (
    <Sheet open={open} onClose={onClose} eyebrow="International pricing" title="Your region, your price" wide>
      <p className="sheet-lede">
        One Pixel Coin is pegged to 100 local units. Pick a country and every price in MetaMark
        re-prices to that market’s reference unit.
      </p>
      <div className="search-wrap">
        <input className="input" placeholder="Search country or currency…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="country-list">
        {list.map((r) => {
          const selected = r.ccy === ccy
          return (
            <button
              key={r.id}
              className={`country-row ${selected ? 'country-row-on' : ''}`}
              onClick={() => { setCcy(r.ccy); onClose() }}
            >
              <Flag row={r} className="country-row-flag" />
              <span className="country-row-name">
                <span>{r.country}</span>
                <span className="country-row-src">{r.basis === 'sourced' ? 'Sourced' : 'Derived'} · {r.source}</span>
              </span>
              <span className="country-row-price mono">
                <span>{fmtFiat(r.localPerEar, r.ccy)}</span>
                <em>per unit</em>
              </span>
              <span className="country-row-pc mono">
                <span>{fmtFiat(r.localPerEar * CORN_PER_PC, r.ccy)}</span>
                <em>per PC</em>
              </span>
              {selected && <Check size={16} className="country-row-check" />}
            </button>
          )
        })}
      </div>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ *
 *  Convert — swap between vault currencies at fixed pegs (1% spread)
 * ------------------------------------------------------------------ */
export function ConvertSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const balances = useWallet((s) => s.balances)
  const convert = useWallet((s) => s.convert)
  const toast = useWallet((s) => s.toast)
  const [from, setFrom] = useState<CurrencyId>('jade')
  const [to, setTo] = useState<CurrencyId>('pc')
  const [qty, setQty] = useState<number>(0.5)

  const out = (qty * CUR[from].pc * 0.99) / CUR[to].pc
  const canSwap = qty > 0 && (balances[from] ?? 0) + 1e-9 >= qty

  const swap = () => { setFrom(to); setTo(from) }

  const doConvert = () => {
    const res = convert(from, to, qty)
    if (!res.ok) toast({ tone: 'warn', title: 'Cannot convert', body: res.msg })
    else { setQty(0); onClose() }
  }

  return (
    <Sheet
      open={open} onClose={onClose} eyebrow="Fixed peg · 1% spread" title="Convert"
      footer={
        <button className="btn btn-gold btn-lg btn-block" onClick={doConvert} disabled={!canSwap}>
          <ArrowLeftRight size={17} /> Convert {fmtQty(qty, 3)} {CUR[from].symbol} → {fmtQty(out, 3)} {CUR[to].symbol}
        </button>
      }
    >
      <div className="convert-row">
        <div className="convert-label"><span className="label">From</span><span className="convert-bal">Balance {fmtQty(balances[from] ?? 0, 3)} {CUR[from].symbol}</span></div>
        <div className="convert-controls">
          <select className="input select" value={from} onChange={(e) => setFrom(e.target.value as CurrencyId)} aria-label="From currency">
            {CURRENCY_ORDER.map((id) => <option key={id} value={id}>{CUR[id].name}</option>)}
          </select>
          <div className="amount-input-wrap amount-input-sm">
            <input className="amount-input mono" type="number" inputMode="decimal" min={0} step="any" value={qty} onChange={(e) => setQty(Math.max(0, Number(e.target.value)))} aria-label="Amount" />
            <span className="amount-ccy">{CUR[from].symbol}</span>
          </div>
        </div>
        <div className="num-input-pill-row">
          {[0.25, 0.5, 1].map((f) => (
            <button key={f} className="btn btn-sm" onClick={() => setQty(+(((balances[from] ?? 0) * f)).toFixed(4))}>{Math.round(f * 100)}%</button>
          ))}
        </div>
      </div>

      <div className="convert-arrow"><button className="icon-btn" onClick={swap} aria-label="Swap"><ArrowLeftRight size={17} /></button></div>

      <div className="convert-row">
        <div className="convert-label"><span className="label">To</span><span className="convert-bal">You receive</span></div>
        <div className="convert-controls">
          <select className="input select" value={to} onChange={(e) => setTo(e.target.value as CurrencyId)} aria-label="To currency">
            {CURRENCY_ORDER.map((id) => <option key={id} value={id}>{CUR[id].name}</option>)}
          </select>
          <div className="amount-input-wrap amount-input-sm">
            <input className="amount-input mono" readOnly value={fmtQty(out, 4)} aria-label="Result" />
            <span className="amount-ccy">{CUR[to].symbol}</span>
          </div>
        </div>
      </div>

      <div className="peg-line">
        <span>1 {CUR[from].symbol} = {fmtQty(CUR[from].pc / CUR[to].pc, 4)} {CUR[to].symbol}</span>
        <span className="dot" />
        <span>1 {CUR[from].symbol} = {fmtFiat(pcToLocal(CUR[from].pc, useWallet.getState().ccy), useWallet.getState().ccy)}</span>
      </div>
      <p className="fineprint">{CUR[from].blurb} {CUR[to].blurb}</p>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ *
 *  Price basis — every snapshot & source, for transparency
 * ------------------------------------------------------------------ */
export function BasisSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { ccy, row } = useLocal()
  return (
    <Sheet open={open} onClose={onClose} eyebrow="Transparency" title="How prices are set" wide>
      <div className="basis-grid stagger">
        <div className="basis-card">
          <div className="eyebrow">The peg</div>
          <div className="basis-big display">1 PC ≡ {CORN_PER_PC} units</div>
          <p>One Pixel Coin is pegged to 100 local reference units. In the US that is $25.00; in {row.country} that is {fmtFiat(row.localPerEar * CORN_PER_PC, row.ccy)}. Match entries, store prices and card fees are all fractions of a coin.</p>
        </div>
        <div className="basis-card">
          <div className="eyebrow">Your market</div>
          <div className="basis-big display">{fmtFiat(row.localPerEar, row.ccy)}</div>
          <p>{row.country} reference unit price · {row.basis === 'sourced' ? 'sourced' : 'derived'}: {row.source}</p>
        </div>
      </div>
      <div className="basis-table">
        <div className="basis-row basis-row-head"><span>Market</span><span>Unit price</span><span>PC peg</span></div>
        {CORN_PRICING.slice(0, 12).map((r) => (
          <div className="basis-row" key={r.id}>
            <span><Flag row={r} className="basis-flag" /> {r.country}</span>
            <span className="mono">{fmtFiat(r.localPerEar, r.ccy)}</span>
            <span className="mono">{fmtFiat(r.localPerEar * CORN_PER_PC, r.ccy)}</span>
          </div>
        ))}
      </div>
      <p className="fineprint">
        Asset values: gold $3,655.00/oz, silver $42.20/oz, platinum $1,314.00/oz (Kitco, 18 Dec 2026).
        Coin and bar premiums from Bullion Price Check, Metals Radar and Bullion Trading LLC, Oct–Dec 2026. Gem reference values
        from Ruby Glint and BM Jade 2026. Conversion: 1 ct = 0.2 g; FX from ECB 16 Dec 2026.
      </p>
      <div className="basis-note">
        <Globe size={15} /> Prices are a fixed snapshot for gameplay, not live quotes. A 1% spread applies on every conversion.
      </div>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ *
 *  Activity — the full ledger
 * ------------------------------------------------------------------ */
export function ActivitySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const txns = useWallet((s) => s.txns)
  return (
    <Sheet open={open} onClose={onClose} eyebrow="Ledger" title="Activity" wide>
      {txns.length === 0 ? (
        <p className="sheet-lede">No activity yet. Claim your daily reward, play a match or top up to get started.</p>
      ) : (
        <div className="ledger">
          {txns.map((t) => (
            <div className="ledger-row" key={t.id}>
              <span className={`ledger-glyph ledger-${t.dir}`}>{t.dir === 'in' ? '↓' : '↑'}</span>
              <span className="ledger-txt">
                <span className="ledger-label">{t.label}</span>
                <span className="ledger-detail">{t.detail}</span>
              </span>
              <span className="ledger-right">
                <span className={`ledger-amt mono ${t.dir === 'in' ? 'pos' : 'neg'}`}>{t.amountText}</span>
                <span className="ledger-time">{timeAgo(t.at)} · {fmtDate(t.at)}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </Sheet>
  )
}

export { fmtFiatSafe }
