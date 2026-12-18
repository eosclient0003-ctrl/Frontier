import { useMemo, useState } from 'react'
import { ArrowRight, Check, Lock, Sparkles, Store as StoreIcon, Car } from 'lucide-react'
import { useWallet, priceText } from '../store/wallet'
import { useUi } from '../store/ui'
import { VEHICLES, SKINS, storeItem, CUR, type StoreItem } from '../data/economy'
import { fmtPc, fmtQty, fmtFiat, pcToLocal } from '../lib/format'
import { CountryPill, useLocal, BalanceBlock } from '../components/screens/Stock'
import { PaySheet } from '../components/screens/PaySheet'

type Tab = 'vehicles' | 'skins'

export function StoreScreen() {
  const [tab, setTab] = useState<Tab>('vehicles')
  const selectedId = useUi((s) => s.storeItem)
  const setStoreItem = useUi((s) => s.setStoreItem)
  const inventory = useWallet((s) => s.inventory)
  const setStoreItem_ = setStoreItem
  const { ccy } = useLocal()

  const list = tab === 'vehicles' ? VEHICLES : SKINS
  /* If the selected item is from the other tab, snap to the first of this tab */
  const selected = useMemo(() => {
    const inList = list.find((i) => i.id === selectedId)
    return inList ?? list[0]
  }, [list, selectedId])
  const owned = (id: string) => inventory.some((i) => i.id === id)

  return (
    <div className="screen store-screen">
      <header className="screen-head">
        <div>
          <div className="eyebrow">Spend your coins</div>
          <h1 className="screen-title display">Store</h1>
        </div>
        <div className="screen-head-right"><CountryPill /></div>
      </header>

      <div className="store-strip">
        <BalanceBlock compact />
        <div className="seg-control" role="tablist" aria-label="Store category">
          <button role="tab" aria-selected={tab === 'vehicles'} className={`seg ${tab === 'vehicles' ? 'seg-on' : ''}`} onClick={() => { setTab('vehicles'); setStoreItem_(VEHICLES[0].id) }}>
            <Car size={14} /> Vehicles
          </button>
          <button role="tab" aria-selected={tab === 'skins'} className={`seg ${tab === 'skins' ? 'seg-on' : ''}`} onClick={() => { setTab('skins'); setStoreItem_(SKINS[0].id) }}>
            <Sparkles size={14} /> Skins
          </button>
        </div>
      </div>

      {/* selected card */}
      <section key={selected.id} className="card-panel store-detail card-enter">
        <div className="store-detail-head">
          <div>
            <span className="rarity" style={{ color: selected.accent, borderColor: `${selected.accent}55`, background: `${selected.accent}14` }}>{selected.rarity}</span>
            <div className="store-detail-name display">{selected.name}</div>
            <p className="store-detail-blurb">{selected.blurb}</p>
          </div>
          <div className="store-detail-price">
            <div className="store-detail-pc display mono">{fmtPc(pcToLocal(basketPcSafe(selected), ccy))}</div>
            <div className="store-detail-fiat">{fmtFiat(pcToLocal(pricePcTotal(selected), ccy), ccy)} all-in</div>
          </div>
        </div>

        {selected.stat && (
          <div className="stats">
            <StatBar label="Top speed" v={selected.stat.top} accent={selected.accent} />
            <StatBar label="Grip" v={selected.stat.grip} accent={selected.accent} />
            <StatBar label="Style" v={selected.stat.style} accent={selected.accent} />
          </div>
        )}

        <div className="price-basket">
          {(Object.entries(selected.price) as [keyof typeof CUR, number][]).map(([k, v]) => (
            <span key={k} className="basket-pill" title={CUR[k].name}>
              <i style={{ background: CUR[k].color }} /> <b className="mono">{fmtQty(v, 3)}</b> {CUR[k].symbol}
            </span>
          ))}
        </div>

        {owned(selected.id) ? (
          <div className="store-owned">
            <span className="chip chip-ok"><Check size={12} /> Owned</span>
            {selected.kind === 'skin' && (
              <button className="btn" onClick={() => useWallet.getState().equipSkin(useWallet.getState().equippedSkin === selected.id ? null : selected.id)}>
                {useWallet.getState().equippedSkin === selected.id ? 'Unequip skin' : 'Equip skin'}
              </button>
            )}
          </div>
        ) : (
          <button className="btn btn-gold btn-lg btn-block" onClick={() => useUi.getState().openSheet('pay')}>
            <StoreIcon size={17} /> Buy {selected.name} <ArrowRight size={16} />
          </button>
        )}
      </section>

      {/* item grid */}
      <section className="store-grid-wrap">
        <div className="eyebrow" style={{ marginBottom: 10 }}>{tab === 'vehicles' ? `${VEHICLES.length} vehicles` : `${SKINS.length} skins`}</div>
        <div className="store-grid">
          {list.map((it) => (
            <StoreTile key={it.id} it={it} selected={it.id === selected.id} owned={owned(it.id)} onClick={() => setStoreItem(it.id)} />
          ))}
        </div>
      </section>

      <PayIntentSheet />
    </div>
  )
}

function pricePcTotal(it: StoreItem): number {
  return (Object.entries(it.price) as [keyof typeof CUR, number][]).reduce((s, [k, v]) => s + CUR[k].pc * v, 0)
}
function basketPcSafe(it: StoreItem): number { return pricePcTotal(it) }

function StatBar({ label, v, accent }: { label: string; v: number; accent: string }) {
  return (
    <div className="statbar">
      <span className="statbar-k">{label}</span>
      <div className="statbar-track"><div className="statbar-fill" style={{ width: `${v}%`, background: accent }} /></div>
      <span className="statbar-v mono">{v}</span>
    </div>
  )
}

function StoreTile({ it, selected, owned, onClick }: { it: StoreItem; selected: boolean; owned: boolean; onClick: () => void }) {
  return (
    <button className={`store-tile ${selected ? 'store-tile-on' : ''}`} onClick={onClick}>
      <span className="store-tile-art" style={{ background: `radial-gradient(120% 100% at 30% 15%, ${it.accent}3a, transparent 62%), linear-gradient(160deg, ${it.body}, #0a0c10 70%)` }}>
        {it.kind === 'vehicle' ? <Car size={26} style={{ color: it.accent }} /> : <Sparkles size={24} style={{ color: it.accent }} />}
        {owned && <span className="store-tile-owned"><Check size={12} /></span>}
      </span>
      <span className="store-tile-txt">
        <span className="store-tile-name">{it.name}</span>
        <span className="store-tile-price mono">
          {(Object.entries(it.price) as [keyof typeof CUR, number][]).map(([k, v]) => `${fmtQty(v, 2)} ${CUR[k].symbol}`).join(' + ')}
        </span>
      </span>
    </button>
  )
}

function PayIntentSheet() {
  const sheet = useUi((s) => s.sheet)
  const close = useUi((s) => s.closeSheet)
  const selectedId = useUi((s) => s.storeItem)
  const open = sheet === 'pay'
  const it = useMemo(() => storeItem(selectedId), [selectedId])
  if (!open) return null
  return <PaySheet intent={{ kind: 'store', itemId: it.id }} onClose={close} />
}

export { Lock, priceText }
