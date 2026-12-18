import { useMemo, useState } from 'react'
import { ArrowLeftRight, Coins, Gem, Landmark, Minus, Plus, RotateCw, Sparkles, TrendingUp, Vault as VaultIcon } from 'lucide-react'
import { useWallet, sumVault } from '../store/wallet'
import { useUi } from '../store/ui'
import { BULLION_ITEMS, PC_USD, type VaultItem } from '../data/market'
import { CUR, CURRENCY_ORDER, type CurrencyId } from '../data/economy'
import { fmtPc, fmtQty, fmtFiat, fmtNum, pcToLocal } from '../lib/format'
import { BalanceBlock, useLocal, CountryPill } from '../components/screens/Stock'

type Filter = 'all' | 'bullion' | 'gems' | 'tokens' | 'balances'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Everything' },
  { id: 'bullion', label: 'Coins & bars' },
  { id: 'gems', label: 'Gemstones' },
  { id: 'tokens', label: 'Mint tokens' },
  { id: 'balances', label: 'Coin wallets' },
]

export function VaultScreen() {
  const vault = useWallet((s) => s.vault)
  const balances = useWallet((s) => s.balances)
  const selectedId = useUi((s) => s.vaultItem)
  const setVaultItem = useUi((s) => s.setVaultItem)
  const openSheet = useUi((s) => s.openSheet)
  const { ccy } = useLocal()
  const [filter, setFilter] = useState<Filter>('all')
  const [filterKey, setFilterKey] = useState(0)
  const applyFilter = (f: Filter) => {
    setFilter(f); setFilterKey((k) => k + 1)
    if (f === 'all' || f === 'balances') return
    const cur = BULLION_ITEMS.find((b) => b.id === selectedId)
    const ok = cur && (f === 'bullion' ? (cur.kind === 'coin' || cur.kind === 'bar') : f === 'gems' ? cur.kind === 'gem' : cur.kind === 'token')
    if (!ok) {
      const first = BULLION_ITEMS.find((b) => (f === 'bullion' ? (b.kind === 'coin' || b.kind === 'bar') : f === 'gems' ? b.kind === 'gem' : b.kind === 'token'))
      if (first) setVaultItem(first.id)
    }
  }
  const [buyQty, setBuyQty] = useState(1)

  const vs = useMemo(() => sumVault(vault), [vault])
  const selected: VaultItem = BULLION_ITEMS.find((b) => b.id === selectedId) ?? BULLION_ITEMS[0]
  const holding = vault[selected.id]
  const owned = holding?.qty ?? 0

  const rows = useMemo(() => {
    return BULLION_ITEMS.filter((it) => {
      if (filter === 'bullion') return it.kind === 'coin' || it.kind === 'bar'
      if (filter === 'gems') return it.kind === 'gem'
      if (filter === 'tokens') return it.kind === 'token'
      return true
    })
  }, [filter])

  const buy = () => {
    const res = useWallet.getState().buyVaultItem(selected.id, buyQty)
    if (!res.ok) useWallet.getState().toast({ tone: 'warn', title: 'Not enough PC', body: res.msg })
  }
  const sell = () => {
    const res = useWallet.getState().sellVaultItem(selected.id, 1)
    if (!res.ok) useWallet.getState().toast({ tone: 'warn', title: 'Cannot sell', body: res.msg })
  }

  const costPc = (selected.buyUsd * buyQty) / PC_USD
  const canRedeem = selected.id === 'token-mint-gold' || selected.id === 'token-mint-jade'

  return (
    <div className="screen vault-screen">
      <header className="screen-head">
        <div>
          <div className="eyebrow">Your holdings</div>
          <h1 className="screen-title display">Vault</h1>
        </div>
        <div className="screen-head-right"><CountryPill /></div>
      </header>

      {/* summary strip */}
      <div className="vault-summary">
        <div className="vault-summary-main">
          <div className="vault-summary-k">Total vault value</div>
          <div className="vault-summary-v display mono">{fmtFiat(pcToLocal(vs.totalPc, ccy), ccy)}</div>
          <div className="vault-summary-s">{fmtPc(vs.totalPc)} PC · {vs.units} pieces · {Object.keys(vault).length} lines</div>
        </div>
        <div className="vault-summary-bars">
          <MixBar label="Bullion" value={vs.bullionUsd} total={vs.totalUsd} color="#E3B04B" icon={<Landmark size={12} />} />
          <MixBar label="Gems" value={vs.gemsUsd} total={vs.totalUsd} color="#2FBE7A" icon={<Gem size={12} />} />
          <MixBar label="Tokens" value={vs.tokensUsd} total={vs.totalUsd} color="#8FA8FF" icon={<Coins size={12} />} />
        </div>
      </div>

      {/* filter chips */}
      <div className="chip-scroll no-scrollbar">
        {FILTERS.map((f) => (
          <button key={f.id} className={`chip chip-btn ${filter === f.id ? 'chip-gold' : ''}`} onClick={() => applyFilter(f.id)}>{f.label}</button>
        ))}
      </div>

      {filter === 'balances' ? (
        <BalancesPanel balances={balances} onConvert={() => openSheet('convert')} />
      ) : (
        <>
          {/* selected item detail */}
          <section key={selected.id} className="card-panel vault-detail card-enter">
            <div className="vault-detail-head">
              <div>
                <div className="vault-detail-mint">{selected.mint}</div>
                <div className="vault-detail-name display">{selected.name}</div>
              </div>
              <div className="vault-detail-price">
                <div className="vault-detail-usd display mono">{fmtFiat(pcToLocal(selected.usd / PC_USD, ccy), ccy)}</div>
                <div className="vault-detail-pc">{fmtPc(selected.usd / PC_USD)} PC{holding ? ` · you hold ${fmtQty(owned, 3)}` : ''}</div>
              </div>
            </div>

            <p className="vault-detail-note">{selected.note}</p>

            <div className="vault-meta">
              {selected.weightG != null && <Meta label="Weight" value={`${fmtQty(selected.weightG, 2)} g`} />}
              {selected.fineness != null && <Meta label="Fineness" value={`.${Math.round(selected.fineness * 10000).toString().padStart(4, '0')}`} />}
              {selected.premiumPct != null && <Meta label="Premium" value={`${fmtQty(selected.premiumPct, 1)}%`} />}
              {holding && <Meta label="Cost basis" value={fmtFiat(holding.costUsd, 'USD')} />}
            </div>

            {/* trade row */}
            <div className="vault-trade">
              <div className="vault-trade-left">
                <div className="num-input-pill">
                  <button onClick={() => setBuyQty((q) => Math.max(1, q - 1))} disabled={buyQty <= 1} aria-label="Less"><Minus size={14} /></button>
                  <span className="mono vault-qty">{buyQty}</span>
                  <button onClick={() => setBuyQty((q) => Math.min(9, q + 1))} disabled={buyQty >= 9} aria-label="More"><Plus size={14} /></button>
                </div>
                <span className="vault-trade-cost">Buy for <b className="mono">{fmtPc(costPc)} PC</b></span>
              </div>
              <div className="vault-trade-actions">
                <button className="btn btn-gold" onClick={buy} disabled={(useWallet.getState().balances.pc ?? 0) < costPc}>
                  <Plus size={15} /> Buy {buyQty > 1 ? `×${buyQty}` : ''}
                </button>
                <button className="btn" onClick={sell} disabled={owned < 1}>
                  <Minus size={15} /> Sell 1
                </button>
              </div>
            </div>

            {canRedeem && owned > 0 && (
              <button className="btn btn-block vault-redeem" onClick={() => {
                const r = useWallet.getState().redeemToken(selected.id)
                if (!r.ok) useWallet.getState().toast({ tone: 'warn', title: 'Not redeemed', body: r.msg })
              }}>
                <RotateCw size={15} /> Redeem 1 {selected.name} {selected.id === 'token-mint-gold' ? '→ Gold Bar 100 g' : '→ Imperial Jade'}
              </button>
            )}
          </section>

          {/* holdings list */}
          <section className="vault-list">
            <div className="eyebrow" style={{ marginBottom: 10 }}>Holdings · {rows.filter((r) => vault[r.id]).length} owned</div>
            <div className="vault-rows" key={filterKey}>
              {rows.map((it) => {
                const h = vault[it.id]
                const sel = it.id === selected.id
                const accent = it.kind === 'gem' ? gemColor(it.gem) : it.metal === 'silver' ? '#C6CFD9' : it.metal === 'platinum' ? '#B6C0CA' : '#E3B04B'
                return (
                  <button key={it.id} className={`vault-row ${sel ? 'vault-row-on' : ''}`} onClick={() => setVaultItem(it.id)}>
                    <span className="vault-row-ico" style={{ borderColor: `${accent}44`, background: `${accent}12` }}>
                      {it.kind === 'gem' ? <Gem size={16} style={{ color: accent }} /> : it.kind === 'token' ? <Coins size={16} style={{ color: accent }} /> : it.kind === 'bar' ? <Landmark size={16} style={{ color: accent }} /> : <CircleDot color={accent} />}
                    </span>
                    <span className="vault-row-txt">
                      <span className="vault-row-name">{it.name}</span>
                      <span className="vault-row-meta">{h ? `${fmtQty(h.qty, 3)} held` : 'Not held'} · {it.mint}</span>
                    </span>
                    <span className="vault-row-val mono">
                      <span>{fmtFiat(pcToLocal(it.usd / PC_USD, ccy), ccy)}</span>
                      <em>{h ? fmtPc((it.usd * h.qty) / PC_USD) + ' PC' : it.kind === 'gem' ? `${fmtQty(it.weightG ?? 0, 2)} g` : `${fmtQty(it.weightG ?? 0, 2)} g`}</em>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
        </>
      )}
    </div>
  )
}

function CircleDot({ color }: { color: string }) {
  return (
    <span className="coin-dot" style={{ background: `radial-gradient(circle at 35% 30%, ${color}, #6b4d18 75%)` }} />
  )
}
function gemColor(g?: string) {
  switch (g) {
    case 'jade': return '#2FBE7A'
    case 'amber': return '#E8A13A'
    case 'emerald': return '#12A56E'
    case 'ruby': return '#D2264F'
    case 'sapphire': return '#3A6FE0'
    case 'amethyst': return '#8A5CF0'
    case 'diamond': return '#CFE2F5'
    default: return '#2FBE7A'
  }
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="meta">
      <span className="meta-k">{label}</span>
      <span className="meta-v mono">{value}</span>
    </div>
  )
}

function MixBar({ label, value, total, color, icon }: { label: string; value: number; total: number; color: string; icon: React.ReactNode }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0
  return (
    <div className="mixbar">
      <div className="mixbar-head"><span style={{ color }}>{icon}</span><span>{label}</span><span className="mono">{pct}%</span></div>
      <div className="mixbar-track"><div className="mixbar-fill" style={{ width: `${pct}%`, background: color }} /></div>
    </div>
  )
}

function BalancesPanel({ balances, onConvert }: { balances: Record<CurrencyId, number>; onConvert: () => void }) {
  const { ccy } = useLocal()
  return (
    <section className="card-panel balances-panel card-enter">
      <div className="panel-head">
        <div className="panel-title"><Sparkles size={17} className="gold" /><span>Coin wallets</span></div>
        <button className="btn btn-sm btn-gold" onClick={onConvert}><ArrowLeftRight size={14} /> Convert</button>
      </div>
      <p className="sheet-lede" style={{ margin: '6px 0 14px' }}>
        Every currency is convertible at a fixed peg with a 1% spread. Gems and mints hold their value in PC.
      </p>
      <div className="balances-list">
        {CURRENCY_ORDER.map((id) => {
          const c = CUR[id]
          const bal = balances[id] ?? 0
          const pcVal = bal * c.pc
          return (
            <button key={id} className="balance-row" onClick={onConvert}>
              <span className="balance-dot" style={{ background: c.color }} />
              <span className="balance-txt">
                <span className="balance-name">{c.name}</span>
                <span className="balance-blurb">{c.blurb}</span>
              </span>
              <span className="balance-val mono">
                <span>{fmtQty(bal, c.dp > 2 ? 3 : c.dp)} <em>{c.symbol}</em></span>
                <em>{fmtFiat(pcToLocal(pcVal, ccy), ccy)} · {fmtPc(pcVal)} PC</em>
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

export { VaultIcon, TrendingUp, BalanceBlock }
