import { useMemo, useState } from 'react'
import {
  CreditCard, Plus, ArrowDownRight, Lock, RefreshCw, XCircle, Check, Sparkles, ShieldCheck, Zap,
} from 'lucide-react'
import { useWallet } from '../store/wallet'
import { useUi } from '../store/ui'
import { CARDS, cardDef, CUR, type CardId } from '../data/economy'
import { fmtPc, fmtQty } from '../lib/format'
import { Sheet } from '../components/ui/Sheet'
import { BalanceBlock, useLocal, CountryPill } from '../components/screens/Stock'

const RING: Record<CardId, string> = {
  flow: '#3BE07C', noir: '#EDEFF2', wavix: '#FF7A2F', aurum: '#E5B655', elite: '#8FA8FF', porto: '#F3B37A',
}

export function CardsScreen() {
  const cards = useWallet((s) => s.cards)
  const selected = useUi((s) => s.card)
  const setCard = useUi((s) => s.setCard)
  const openSheet = useUi((s) => s.openSheet)

  const def = cardDef(selected)
  const holding = cards[selected]
  const active = !!holding?.active

  return (
    <div className="screen cards-screen">
      <header className="screen-head">
        <div>
          <div className="eyebrow">Subscription cards</div>
          <h1 className="screen-title display">Cards</h1>
        </div>
        <div className="screen-head-right">
          <CountryPill />
        </div>
      </header>

      {/* meter strip */}
      <div className="cards-strip">
        <BalanceBlock compact />
        <div className="cards-strip-right">
          <span className="chip chip-gold"><CreditCard size={12} /> {Object.values(cards).filter((c) => c.active).length} active</span>
          <span className="cards-strip-hint">Tap a card on the stage</span>
        </div>
      </div>

      {/* selected card detail */}
      <section key={selected} className="card-panel card-detail card-enter">
        <div className="card-detail-head">
          <div>
            <div className="card-detail-name display">{def.name}</div>
            <div className="card-detail-tag">{def.tagline}</div>
          </div>
          <div className="card-detail-fee">
            {def.monthlyPc === 0 ? <span className="chip chip-ok">Free</span> : <span className="card-fee display">{fmtPc(def.monthlyPc)}<em>PC / mo</em></span>}
          </div>
        </div>

        {active ? (
          <>
            {/* balance + energy */}
            <div className="card-wallet">
              <div className="card-wallet-main">
                <div className="card-wallet-k">Card balance</div>
                <div className="card-wallet-v display mono">{fmtPc(holding.balancePc)}<span>PC</span></div>
              </div>
              <div className="card-wallet-energy" aria-label={`Energy ${holding.energy} of ${def.energyPerDay}`}>
                <div className="card-wallet-k">Energy today</div>
                <div className="energy-dots">
                  {Array.from({ length: def.energyPerDay }).map((_, i) => (
                    <span key={i} className={`energy-dot ${i < holding.energy ? 'energy-on' : ''}`} style={{ background: i < holding.energy ? RING[def.id] : undefined }} />
                  ))}
                </div>
              </div>
            </div>
            <div className="card-wallet-actions">
              <button className="btn btn-gold" onClick={() => { setCard(selected); openSheet('cardTopUp') }}><Plus size={16} /> Top up card</button>
              <button className="btn" onClick={() => openSheet('activity')}><RefreshCw size={15} /> History</button>
              <button className="btn btn-danger" onClick={() => useWallet.getState().cancelCard(selected)}><XCircle size={16} /> Cancel</button>
            </div>
          </>
        ) : (
          <div className="card-locked">
            <div className="card-locked-row">
              <div>
                <div className="card-locked-k">Issue cost</div>
                <div className="card-locked-v">
                  {Object.keys(def.issue).length === 0 ? <span className="gold">Free</span> : (Object.entries(def.issue) as [keyof typeof CUR, number][]).map(([k, v]) => (
                    <span key={k} className="issue-pill"><i style={{ background: CUR[k].color }} />{fmtQty(v, 3)} {CUR[k].name}</span>
                  ))}
                </div>
              </div>
              <div>
                <div className="card-locked-k">Monthly</div>
                <div className="card-locked-v">{def.monthlyPc === 0 ? 'Free' : `${def.monthlyPc} PC`}</div>
              </div>
            </div>
            <button className="btn btn-gold btn-lg btn-block" onClick={() => useWallet.getState().subscribeCard(selected)}>
              <CreditCard size={17} /> Issue {def.name} card
            </button>
            <p className="fineprint">The first month is charged at issue. Renews every 30 days from your PC wallet.</p>
          </div>
        )}

        {/* perks */}
        <div className="perks">
          {def.perks.map((p) => (
            <span key={p} className="perk"><Check size={13} /> {p}</span>
          ))}
        </div>

        {/* rights */}
        <div className="rights">
          <div className="rights-head"><ShieldCheck size={15} className="gold" /> Purchasing rights</div>
          <div className="rights-chips">
            <RightChip ok={def.allow.includes('matches')} label="Matches" />
            <RightChip ok={def.allow.includes('skins')} label="Skins" />
            <RightChip ok={def.allow.includes('vehicles')} label="Vehicles" />
            <span className="chip">Cap {def.purchaseCapPc === Infinity ? 'Unlimited' : `${def.purchaseCapPc} PC`} / purchase</span>
            <span className="chip">Top-up cap {def.topUpCapPc === Infinity ? 'Unlimited' : `${def.topUpCapPc} PC`}</span>
            {def.rewardBoost > 0 && <span className="chip chip-gold"><Zap size={11} /> +{Math.round(def.rewardBoost * 100)}% rewards</span>}
            {def.skinDiscount > 0 && <span className="chip chip-gold"><Sparkles size={11} /> {Math.round(def.skinDiscount * 100)}% off skins</span>}
          </div>
        </div>
      </section>

      {/* ladder — all six cards */}
      <section className="card-ladder">
        <div className="eyebrow" style={{ marginBottom: 10 }}>The ladder</div>
        <div className="ladder-track">
          {CARDS.map((c) => {
            const on = cards[c.id]?.active
            const sel = c.id === selected
            return (
              <button key={c.id} className={`ladder-item ${sel ? 'ladder-on' : ''}`} onClick={() => setCard(c.id)}>
                <span className="ladder-thumb">
                  <CardMini id={c.id} />
                </span>
                <span className="ladder-txt">
                  <span className="ladder-name">{c.name}</span>
                  <span className="ladder-fee">{c.monthlyPc === 0 ? 'Free' : `${c.monthlyPc} PC/mo`}</span>
                </span>
                {on && <span className="ladder-dot" style={{ background: RING[c.id] }} title="Active" />}
              </button>
            )
          })}
        </div>
      </section>

      <CardTopUpSheet />
    </div>
  )
}

function RightChip({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={`chip ${ok ? 'chip-ok' : 'chip-danger'}`}>
      {ok ? <Check size={12} /> : <Lock size={11} />} {label}
    </span>
  )
}

/* A tiny non-3D thumbnail of a card for the ladder list — pure gradient, light weight */
function CardMini({ id }: { id: CardId }) {
  const def = cardDef(id)
  const grads: Record<CardId, string> = {
    flow: 'linear-gradient(135deg,#9cff4a,#0f9a5c 55%,#06231b)',
    noir: 'linear-gradient(135deg,#2a2d33,#0c0d10 60%,#1b1d22)',
    wavix: 'linear-gradient(135deg,#ffb347,#ff7a2f 45%,#2a1008)',
    aurum: 'linear-gradient(135deg,#f3d488,#d8ae54 55%,#a67c2a)',
    elite: 'linear-gradient(135deg,#2a3766,#0c1224 60%,#070b18)',
    porto: 'linear-gradient(135deg,#f6d9a8,#ee9fc8 45%,#8fd8e8)',
  }
  return <span className="card-mini" style={{ background: grads[id], color: def.ink }} />
}

/* Top-up sheet for the currently selected card */
function CardTopUpSheet() {
  const sheet = useUi((s) => s.sheet)
  const close = useUi((s) => s.closeSheet)
  const selected = useUi((s) => s.card)
  const cards = useWallet((s) => s.cards)
  const balances = useWallet((s) => s.balances)
  const topUpCard = useWallet((s) => s.topUpCard)
  const withdrawCard = useWallet((s) => s.withdrawCard)
  const toast = useWallet((s) => s.toast)
  const def = cardDef(selected)
  const holding = cards[selected]
  const { ccy } = useLocal()
  const [amt, setAmt] = useState(10)

  const open = sheet === 'cardTopUp'
  const room = holding ? def.topUpCapPc - holding.balancePc : 0

  const doTop = (pc: number) => {
    const r = topUpCard(selected, pc)
    if (!r.ok) toast({ tone: 'warn', title: 'Top-up failed', body: r.msg })
    else close()
  }
  const doOut = (pc: number) => {
    const r = withdrawCard(selected, pc)
    if (!r.ok) toast({ tone: 'warn', title: 'Nothing to withdraw', body: r.msg })
    else close()
  }

  return (
    <Sheet open={open} onClose={close} eyebrow={def.name} title="Card balance">
      <div className="topup-balance">
        <div>
          <div className="card-wallet-k">On the {def.name} card</div>
          <div className="card-wallet-v display mono">{fmtPc(holding?.balancePc ?? 0)}<span>PC</span></div>
        </div>
        <div className="topup-cap">
          <div className="card-wallet-k">Top-up cap</div>
          <div className="topup-cap-v">{def.topUpCapPc === Infinity ? 'Unlimited' : `${fmtPc(def.topUpCapPc)} PC`}</div>
          <div className="topup-cap-s">{def.topUpCapPc === Infinity ? 'No ceiling on this card' : `${fmtPc(Math.max(0, room))} PC room left`}</div>
        </div>
      </div>

      <div className="field-row">
        <label className="label" htmlFor="card-topup">Move from wallet → card</label>
        <div className="amount-input-wrap">
          <input id="card-topup" className="amount-input mono" type="number" inputMode="decimal" min={0} step="any" value={amt} onChange={(e) => setAmt(Math.max(0, Number(e.target.value)))} />
          <span className="amount-ccy">PC</span>
        </div>
        <div className="preset-row">
          {[1, 5, 10, 25].map((p) => <button key={p} className={`preset ${amt === p ? 'preset-on' : ''}`} onClick={() => setAmt(p)}>{p} PC</button>)}
        </div>
      </div>

      <div className="topup-actions">
        <button className="btn btn-gold btn-lg" onClick={() => doTop(amt)} disabled={!(amt > 0) || balances.pc < amt}>
          <Plus size={17} /> Top up {fmtPc(amt)} PC
        </button>
        <button className="btn btn-lg" onClick={() => doOut(amt)} disabled={!(amt > 0) || (holding?.balancePc ?? 0) <= 0}>
          <ArrowDownRight size={17} /> Withdraw to wallet
        </button>
      </div>
      <p className="fineprint">Wallet balance: {fmtPc(balances.pc)} PC. Top-ups move PC 1:1 onto the card. Funds left on a card return to the wallet if you cancel.</p>
    </Sheet>
  )
}


