import { useMemo, useState } from 'react'
import { Check, ChevronRight, Coins, Flame, Gift, ShieldCheck, Swords, Trophy, Zap } from 'lucide-react'
import { useWallet } from '../store/wallet'
import { useUi } from '../store/ui'
import { MATCH_TIERS, cardDef, checkCardRights, tierDef, type CardId, type MatchTierId } from '../data/economy'
import { CORN_PER_PC } from '../data/market'
import { fmtPc, fmtQty, fmtFiat, pcToLocal } from '../lib/format'
import { CountryPill, useLocal, BalanceBlock } from '../components/screens/Stock'

type Outcome = { won: boolean; rewardPc: number; tier: MatchTierId; cardId?: CardId; paid: 'free' | 'card' | 'wallet'; label: string }

export function PlayScreen() {
  const tierIndex = useUi((s) => s.tierIndex)
  const setTierIndex = useUi((s) => s.setTierIndex)
  const cards = useWallet((s) => s.cards)
  const balances = useWallet((s) => s.balances)
  const freeEntries = useWallet((s) => s.freeEntries)
  const claimedToday = useWallet((s) => s.claimedToday)
  const streak = useWallet((s) => s.streak)
  const wins = useWallet((s) => s.wins)
  const matchesPlayed = useWallet((s) => s.matchesPlayed)
  const { ccy } = useLocal()
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [spinning, setSpinning] = useState(false)
  const [useFree, setUseFree] = useState(false)

  const tier = MATCH_TIERS[Math.min(3, Math.max(0, tierIndex))]

  /* Which payment source would be chosen */
  const eligibleCard = useMemo(() => {
    const list = (Object.keys(cards) as CardId[])
      .map((k) => cards[k])
      .filter((c) => c.active && checkCardRights(cardDef(c.id), 'matches', tier.entryPc).ok && (c.energy > 0 || c.balancePc >= tier.entryPc))
      .sort((a, b) => {
        const ea = a.energy > 0 ? 1 : 0, eb = b.energy > 0 ? 1 : 0
        if (ea !== eb) return eb - ea
        return cardDef(b.id).rewardBoost - cardDef(a.id).rewardBoost
      })
    return list[0] ?? null
  }, [cards, tier])

  const canFree = freeEntries > 0 && tier.id === 'rookie'
  const useFreeEffective = useFree && canFree
  const canPay = eligibleCard ? true : balances.pc >= tier.entryPc
  const sourceLabel = useFreeEffective ? `Free entry (${freeEntries} left)` : eligibleCard ? `${cardDef(eligibleCard.id).name}${eligibleCard.energy > 0 ? ' · energy swipe' : ` · ${fmtPc(eligibleCard.balancePc)} PC on card`}` : 'PC wallet'
  const rewardAfter = useFreeEffective ? +(tier.rewardPc * 0.5).toFixed(3) : eligibleCard ? +(tier.rewardPc * (1 + cardDef(eligibleCard.id).rewardBoost)).toFixed(3) : tier.rewardPc

  const play = () => {
    if (spinning) return
    setSpinning(true)
    setOutcome(null)
    const res = useWallet.getState().playMatch(tier.id, useFreeEffective)
    setTimeout(() => {
      setSpinning(false)
      if (!res.ok) {
        useWallet.getState().toast({ tone: 'warn', title: 'Cannot enter', body: res.msg })
        return
      }
      setOutcome({
        won: !!res.won, rewardPc: res.rewardPc ?? 0, tier: tier.id, cardId: res.cardId,
        paid: useFreeEffective ? 'free' : res.cardId ? 'card' : 'wallet',
        label: res.won ? 'Victory' : 'Defeat',
      })
      if (!useFreeEffective) setUseFree(false)
    }, 950)
  }

  return (
    <div className="screen play-screen">
      <header className="screen-head">
        <div>
          <div className="eyebrow">Ranked circuits</div>
          <h1 className="screen-title display">Play</h1>
        </div>
        <div className="screen-head-right"><CountryPill /></div>
      </header>

      <div className="play-strip">
        <BalanceBlock compact />
        <div className="play-strip-right">
          <span className="chip chip-gold"><Swords size={12} /> {fmtPc(eligibleCard?.balancePc ?? balances.pc)} PC ready</span>
          <span className="chip"><Trophy size={12} /> {wins}/{matchesPlayed || 0} wins</span>
        </div>
      </div>

      {/* tiers */}
      <div className="tiers" role="tablist" aria-label="Match circuit">
        {MATCH_TIERS.map((t, i) => (
          <button key={t.id} role="tab" aria-selected={i === tierIndex} className={`tier ${i === tierIndex ? 'tier-on' : ''}`} onClick={() => { setTierIndex(i); setOutcome(null) }} style={{ ['--tier-accent' as string]: t.accent }}>
            <span className="tier-name">{t.name.replace(' Circuit', '').replace(' Series', '')}</span>
            <span className="tier-entry mono">{fmtPc(t.entryPc)} PC</span>
          </button>
        ))}
      </div>

      {/* entry panel */}
      <section key={tier.id} className="card-panel play-panel card-enter">
        <div className="play-panel-head">
          <div>
            <div className="eyebrow" style={{ color: tier.accent }}>{tier.name}</div>
            <div className="play-entry display mono">{fmtPc(tier.entryPc)}<span>PC entry</span></div>
            <div className="play-entry-fiat">≈ {fmtFiat(pcToLocal(tier.entryPc, ccy), ccy)} · {fmtQty(tier.entryPc * CORN_PER_PC, 0)} units</div>
          </div>
          <div className="play-reward">
            <div className="play-reward-k">Win reward</div>
            <div className="play-reward-v display mono">{fmtPc(rewardAfter)}<span>PC</span></div>
            <div className="play-reward-s">{eligibleCard && !useFreeEffective ? `+${Math.round(cardDef(eligibleCard.id).rewardBoost * 100)}% card boost` : useFreeEffective ? 'Free entry pays half' : `${tier.xp} XP`}</div>
          </div>
        </div>

        <p className="play-blurb">{tier.blurb}</p>

        {/* payment source row */}
        <div className="play-source">
          <div className="play-source-left">
            <span className="play-source-k">Paying with</span>
            <span className="play-source-v">{sourceLabel}</span>
          </div>
          {canFree && (
            <button className={`toggle ${useFree ? 'toggle-on' : ''}`} onClick={() => setUseFree((v) => !v)} aria-pressed={useFree}>
              <Gift size={15} /> Use free entry ({freeEntries})
            </button>
          )}
        </div>

        {outcome ? (
          <div className={`play-result ${outcome.won ? 'play-result-win' : 'play-result-lose'}`}>
            <div className="play-result-ico">{outcome.won ? <Trophy size={22} /> : <Flame size={22} />}</div>
            <div className="play-result-txt">
              <div className="play-result-title">{outcome.won ? 'Victory' : 'Defeat'}</div>
              <div className="play-result-sub">{outcome.won ? `+${fmtPc(outcome.rewardPc)} PC credited to your wallet` : outcome.paid === 'free' ? 'Free entry used — nothing lost' : 'Entry spent. Next lobby is waiting.'}</div>
            </div>
            <button className="btn btn-gold" onClick={() => setOutcome(null)}>Play again</button>
          </div>
        ) : (
          <button className={`btn btn-gold btn-lg btn-block play-go ${spinning ? 'play-go-busy' : ''}`} onClick={play} disabled={spinning || useFreeEffective ? !canFree : !canPay}>
            {spinning ? <><span className="spinner" /> Entering lobby…</> : <><Swords size={18} /> Enter {tier.name} · {useFreeEffective ? 'Free' : eligibleCard ? `with ${cardDef(eligibleCard.id).name}` : `${fmtPc(tier.entryPc)} PC`}</>}
          </button>
        )}

        {!canPay && !canFree && (
          <div className="play-warn">
            <ShieldCheck size={14} /> Not enough PC to enter. Top up your wallet, or issue a card and use its daily energy swipe.
          </div>
        )}
      </section>

      {/* daily entry card */}
      <section className="card-panel play-daily">
        <div className="panel-head">
          <div className="panel-title"><Gift size={17} className="gold" /><span>Daily free matches</span></div>
          <span className="chip chip-gold"><Flame size={12} /> {streak} day streak</span>
        </div>
        <p className="sheet-lede" style={{ margin: '4px 0 12px' }}>
          Every day you claim the login reward you get <b>3 free Rookie entries</b> — enough to warm up without spending a single coin.
        </p>
        <div className="free-dots">
          {[0, 1, 2].map((i) => <span key={i} className={`free-dot ${i < freeEntries ? 'free-dot-on' : ''}`}><Swords size={14} /></span>)}
        </div>
        <div className="play-daily-foot">
          <span>{claimedToday ? `${freeEntries} free entr${freeEntries === 1 ? 'y' : 'ies'} left today` : 'Claim today’s reward on Home to unlock 3 free entries'}</span>
          {!claimedToday && <button className="btn btn-sm btn-gold" onClick={() => { useWallet.getState().rollDay(); useWallet.getState().claimDaily() }}><Gift size={13} /> Claim <ChevronRight size={13} /></button>}
        </div>
      </section>

      <section className="play-legend">
        <span><Coins size={13} /> Entry is 25–250 units</span>
        <span><Zap size={13} /> Card energy swipes enter free each day</span>
        <span><ShieldCheck size={13} /> Card rights apply to every entry</span>
      </section>
    </div>
  )
}

export { tierDef, Check }
