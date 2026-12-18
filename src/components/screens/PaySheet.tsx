import { useMemo, useState } from 'react'
import { CreditCard, Lock, ShieldCheck, Sparkles, CircleCheck, ArrowRight } from 'lucide-react'
import { useWallet, priceText } from '../../store/wallet'
import { CardDef, CARDS, cardDef, checkCardRights, basketPc, discountedBasketPc, type CardId, type StoreItem, type SpendCategory, CUR } from '../../data/economy'
import { fmtPc, fmtQty } from '../../lib/format'
import { Sheet } from '../ui/Sheet'

/* A miniature gradient card thumbnail used in payment pickers (pure CSS — no WebGL
 * context needed inside the sheet). */
const MINI_GRAD: Record<CardId, string> = {
  flow: 'linear-gradient(135deg,#9cff4a,#0f9a5c 55%,#06231b)',
  noir: 'linear-gradient(135deg,#2a2d33,#0c0d10 60%,#1b1d22)',
  wavix: 'linear-gradient(135deg,#ffb347,#ff7a2f 45%,#2a1008)',
  aurum: 'linear-gradient(135deg,#f3d488,#d8ae54 55%,#a67c2a)',
  elite: 'linear-gradient(135deg,#2a3766,#0c1224 60%,#070b18)',
  porto: 'linear-gradient(135deg,#f6d9a8,#ee9fc8 45%,#8fd8e8)',
}
function MiniCard({ id }: { id: CardId }) {
  const def = cardDef(id)
  return (
    <div className="pay-method-card-art" aria-hidden style={{ background: MINI_GRAD[id], color: def.ink }}>
      <span className="pma-chip" />
      <span className="pma-name">{def.name}</span>
    </div>
  )
}

export type PayIntent =
  | { kind: 'store'; itemId: string }
  | null

export function PaySheet({ intent, onClose }: { intent: PayIntent; onClose: () => void }) {
  const cards = useWallet((s) => s.cards)
  const balances = useWallet((s) => s.balances)
  const buyStoreItem = useWallet((s) => s.buyStoreItem)
  const toast = useWallet((s) => s.toast)
  const [pick, setPick] = useState<CardId | 'wallet'>(() => 'wallet')

  const item = useMemo(() => {
    if (!intent || intent.kind !== 'store') return null
    return useWalletStoreItem(intent.itemId)
  }, [intent])

  if (!intent || !item) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>

  const category: SpendCategory = item.kind === 'vehicle' ? 'vehicles' : 'skins'
  const pickedDef: CardDef | null = pick === 'wallet' ? null : cardDef(pick)
  const pickedCard = pick === 'wallet' ? null : cards[pick]
  const hasDiscount = !!pickedDef && pickedDef.skinDiscount > 0
  const discount = pickedDef?.skinDiscount ?? 0
  const totalPc = pickedDef ? discountedBasketPc(item.price, pickedDef) : basketPc(item.price)

  /* wallet affordability */
  const walletShort = useMemo(() => {
    const short: string[] = []
    for (const [k, v] of Object.entries(item.price)) {
      const have = balances[k as keyof typeof balances] ?? 0
      if (have + 1e-9 < (v as number)) short.push(`${fmtQty((v as number) - have, 2)} ${CUR[k as keyof typeof CUR].name}`)
    }
    return short
  }, [item, balances])

  const cardEligible = (id: CardId) => {
    const c = cards[id]
    if (!c?.active) return { ok: false, why: 'Not subscribed' }
    const rights = checkCardRights(cardDef(id), category, category === 'skins' ? (item.price.pc ?? 0) : (item.price.pc ?? 0))
    if (!rights.ok) return { ok: false, why: rights.reason }
    const pcLeg = (item.price.pc ?? 0) * (1 - cardDef(id).skinDiscount)
    if (c.balancePc + 1e-9 < pcLeg) return { ok: false, why: `Needs ${fmtPc(pcLeg)} PC on card — top up` }
    for (const [k, v] of Object.entries(item.price)) {
      if (k === 'pc') continue
      const have = balances[k as keyof typeof balances] ?? 0
      const need = (v as number) * (1 - cardDef(id).skinDiscount)
      if (have + 1e-9 < need) return { ok: false, why: `Short ${fmtQty(need - have, 2)} ${CUR[k as keyof typeof CUR].name}` }
    }
    return { ok: true, why: `Covers ${fmtPc(pcLeg)} PC on the card${discount > 0 ? ` · ${Math.round(discount * 100)}% off` : ''}` }
  }

  const buy = () => {
    const res = buyStoreItem(item.id, pick === 'wallet' ? null : pick)
    if (!res.ok) { toast({ tone: 'warn', title: 'Payment declined', body: res.msg }); return }
    onClose()
  }

  const activeCards = CARDS.filter((c) => cards[c.id]?.active)

  return (
    <Sheet
      open={!!intent}
      onClose={onClose}
      eyebrow={item.kind === 'vehicle' ? 'Vehicle · payment' : 'Skin · payment'}
      title={item.name}
      wide
      footer={
        <button className="btn btn-gold btn-lg btn-block" onClick={buy} disabled={pick === 'wallet' ? walletShort.length > 0 : !cardEligible(pick).ok}>
          <Lock size={16} /> Pay {priceText(item.price, discount)} {pick !== 'wallet' && discount > 0 ? `· ${Math.round(discount * 100)}% off` : ''}
        </button>
      }
    >
      <div className="pay-grid">
        {/* the item */}
        <div className="pay-item">
          <div className="pay-item-preview" style={{ background: `radial-gradient(120% 100% at 30% 20%, ${item.accent}33, transparent 60%)` }}>
            <div className="pay-item-badge" style={{ borderColor: `${item.accent}55`, color: item.accent }}>{item.rarity}</div>
            <div className="pay-item-name display">{item.name}</div>
            <div className="pay-item-blurb">{item.blurb}</div>
          </div>
          <div className="pay-price-lines">
            {(Object.entries(item.price) as [keyof typeof balances, number][]).map(([k, v]) => (
              <div className="pay-price-line" key={k}>
                <span className="pay-price-ccy"><i style={{ background: CUR[k].color }} />{CUR[k].name}</span>
                <span className="mono">{fmtQty(v, 3)} {CUR[k].symbol}{discount > 0 ? <em className="pay-was">was {fmtQty(v, 3)}</em> : null}</span>
              </div>
            ))}
            <div className="pay-total">
              <span>Total in PC terms</span>
              <span className="mono">{fmtPc(totalPc)} PC</span>
            </div>
          </div>
        </div>

        {/* payment methods */}
        <div className="pay-methods">
          <div className="eyebrow" style={{ marginBottom: 10 }}>Pay from</div>
          <button className={`pay-method ${pick === 'wallet' ? 'pay-method-on' : ''}`} onClick={() => setPick('wallet')} disabled={walletShort.length > 0}>
            <span className="pay-method-ico pay-method-ico-wallet"><Sparkles size={17} /></span>
            <span className="pay-method-txt">
              <span className="pay-method-name">Main wallet</span>
              <span className="pay-method-sub">{walletShort.length === 0 ? 'Pays PC and gem/mint balances directly' : `Short ${walletShort.join(', ')}`}</span>
            </span>
            {pick === 'wallet' && <CircleCheck size={18} className="pay-method-check" />}
          </button>

          {activeCards.length === 0 && (
            <div className="pay-empty">
              <CreditCard size={18} />
              <span>No subscription cards yet. Issue one in Cards to pay with a card and unlock its perks.</span>
            </div>
          )}

          {activeCards.map((def) => {
            const c = cards[def.id]
            const el = cardEligible(def.id)
            return (
              <button
                key={def.id}
                className={`pay-method ${pick === def.id ? 'pay-method-on' : ''} ${el.ok ? '' : 'pay-method-off'}`}
                onClick={() => setPick(def.id)}
                disabled={!el.ok}
              >
                <span className="pay-method-card"><MiniCard id={def.id} /></span>
                <span className="pay-method-txt">
                  <span className="pay-method-name">{def.name} <span className="pay-method-chip">{fmtPc(c.balancePc)} PC</span></span>
                  <span className="pay-method-sub">{el.ok ? el.why : el.why}</span>
                </span>
                {pick === def.id && <CircleCheck size={18} className="pay-method-check" />}
              </button>
            )
          })}

          <div className="pay-trust"><ShieldCheck size={14} /> Card rights are enforced at checkout. Some cards cannot buy vehicles.</div>
        </div>
      </div>
    </Sheet>
  )
}

/* store item lookup — kept here to avoid a circular import at module init */
import { storeItem as storeItemFn } from '../../data/economy'
function useWalletStoreItem(id: string) { return storeItemFn(id) }

export { ArrowRight }
