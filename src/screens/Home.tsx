import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowUpRight, ArrowDownRight, Flame, Gift, Plus, Swords, Sparkles, ChevronRight, Info, Trophy, Vault as VaultIcon, CreditCard, Store } from 'lucide-react'
import { useWallet, sumVault } from '../store/wallet'
import { useUi } from '../store/ui'
import { useLocal, CountryPill, BalanceBlock } from '../components/screens/Stock'
import { fmtPc, fmtQty, fmtFiat, pcToLocal, timeAgo } from '../lib/format'
import { DAILY_REWARDS, CUR, CARDS, type CurrencyId } from '../data/economy'
import { CORN_PER_PC } from '../data/market'

const KIND_GLYPH: Record<string, string> = {
  reward: '＋', topup: '↑', purchase: '−', match: '⚔', subscribe: '◈', convert: '⇄', daily: '✦', 'topup-card': '⇄', send: '→', issue: '◈',
}

export function HomeScreen() {
  const name = useWallet((s) => s.name)
  const streak = useWallet((s) => s.streak)
  const claimedToday = useWallet((s) => s.claimedToday)
  const freeEntries = useWallet((s) => s.freeEntries)
  const txns = useWallet((s) => s.txns)
  const vault = useWallet((s) => s.vault)
  const balances = useWallet((s) => s.balances)
  const matchesPlayed = useWallet((s) => s.matchesPlayed)
  const wins = useWallet((s) => s.wins)
  const claimDaily = useWallet((s) => s.claimDaily)
  const rollDay = useWallet((s) => s.rollDay)
  const cards = useWallet((s) => s.cards)
  const openSheet = useUi((s) => s.openSheet)
  const setTab = useUi((s) => s.setTab)
  const { ccy, row } = useLocal()

  useEffect(() => { rollDay() }, [rollDay])

  const vs = useMemo(() => sumVault(vault), [vault])
  const nextReward = DAILY_REWARDS[claimedToday ? (streak >= 7 ? 0 : streak) : (streak >= 7 ? 0 : streak)]
  const activeCards = Object.values(cards).filter((c) => c.active).length
  const gemCount = (['jade', 'amber', 'emerald', 'ruby', 'sapphire', 'amethyst', 'diamond'] as CurrencyId[]).filter((k) => (balances[k] ?? 0) > 0).length

  return (
    <div className="screen home-stagger">
      {/* hero */}
      <motion.section className="home-hero" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
        <div className="home-hero-top">
          <div>
            <div className="eyebrow">Welcome back</div>
            <h1 className="home-name display">{name}</h1>
          </div>
          <button className="icon-btn icon-btn-plain" onClick={() => openSheet('basis')} aria-label="How prices are set">
            <Info size={18} />
          </button>
        </div>

        <div className="home-balance">
          <BalanceBlock />
          <div className="home-balance-actions">
            <button className="btn btn-gold" onClick={() => openSheet('topup')}><Plus size={16} /> Add funds</button>
            <button className="btn" onClick={() => setTab('vault')}><VaultIcon size={16} /> Open vault</button>
          </div>
        </div>

        <div className="home-stat-row">
          <button className="home-stat" onClick={() => setTab('vault')}>
            <span className="home-stat-k">Vault</span>
            <span className="home-stat-v mono">{fmtFiat(pcToLocal(vs.totalPc, ccy), ccy)}</span>
            <span className="home-stat-s">{fmtPc(vs.totalPc)} PC · {vs.units} pieces</span>
          </button>
          <button className="home-stat" onClick={() => setTab('cards')}>
            <span className="home-stat-k">Cards</span>
            <span className="home-stat-v mono">{activeCards} active</span>
            <span className="home-stat-s">{CARDS.filter((c) => !cards[c.id]?.active).slice(-1)[0]?.name ?? 'All cards held'} available</span>
          </button>
          <button className="home-stat" onClick={() => setTab('store')}>
            <span className="home-stat-k">Store</span>
            <span className="home-stat-v mono">{gemCount} gems</span>
            <span className="home-stat-s">7 vehicles · 6 skins</span>
          </button>
        </div>
      </motion.section>

      {/* daily login */}
      <motion.section className="card-panel daily-panel" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}>
        <div className="panel-head">
          <div className="panel-title"><Gift size={17} className="gold" /><span>Daily streak</span></div>
          <span className="chip chip-gold"><Flame size={12} /> {streak} day{streak === 1 ? '' : 's'}</span>
        </div>
        <div className="streak-row">
          {DAILY_REWARDS.map((r) => {
            const done = r.day <= streak || (claimedToday && r.day === streak)
            const isNext = !claimedToday && r.day === streak + 1
            return (
              <div key={r.day} className={`streak-day ${done ? 'streak-done' : ''} ${isNext ? 'streak-next' : ''}`} title={r.label}>
                <span className="streak-day-n">{r.day}</span>
                <span className="streak-day-pill" />
              </div>
            )
          })}
        </div>
        <div className="daily-bottom">
          <div>
            <div className="daily-title">{claimedToday ? 'Claimed today' : `Day ${Math.min(7, streak + 1)} · ${nextReward.label}`}</div>
            <div className="daily-sub">{claimedToday ? 'Come back tomorrow — 3 free matches every day.' : `+${nextReward.pc} PC and 3 free Rookie entries.`}</div>
          </div>
          <button className="btn btn-gold" disabled={claimedToday} onClick={claimDaily}>
            <Gift size={16} /> {claimedToday ? 'Claimed' : `Claim +${nextReward.pc} PC`}
          </button>
        </div>
        {freeEntries > 0 && (
          <button className="daily-free" onClick={() => setTab('play')}>
            <span><Swords size={15} /> You have {freeEntries} free match{freeEntries === 1 ? '' : 'es'} today</span>
            <ChevronRight size={16} />
          </button>
        )}
      </motion.section>

      {/* quick actions grid */}
      <motion.section className="home-quick" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}>
        <QuickTile icon={<Swords size={18} />} label="Play a match" sub={`From 0.25 PC · 25 units`} onClick={() => setTab('play')} accent="#F2A93B" />
        <QuickTile icon={<CreditCard size={18} />} label="Cards" sub="6 subscriptions" onClick={() => setTab('cards')} accent="#8FA8FF" />
        <QuickTile icon={<VaultIcon size={18} />} label="Vault" sub="Coins, bars, gems" onClick={() => setTab('vault')} accent="#2FBE7A" />
        <QuickTile icon={<Store size={18} />} label="Store" sub="Vehicles & skins" onClick={() => setTab('store')} accent="#E06A8A" />
      </motion.section>

      {/* activity */}
      <motion.section className="card-panel activity-panel" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}>
        <div className="panel-head">
          <div className="panel-title"><Sparkles size={17} className="gold" /><span>Recent activity</span></div>
          <button className="btn btn-ghost btn-sm" onClick={() => openSheet('activity')}>See all <ChevronRight size={14} /></button>
        </div>
        {txns.length === 0 ? (
          <div className="activity-empty">
            <div className="activity-empty-ico"><Trophy size={22} /></div>
            <div className="activity-empty-title">Your story starts here</div>
            <div className="activity-empty-sub">Claim your daily reward and play a match. Every win and top-up lands here.</div>
          </div>
        ) : (
          <div className="activity-list">
            {txns.slice(0, 4).map((t) => (
              <div className="activity-row" key={t.id}>
                <span className={`activity-glyph activity-glyph-${t.dir}`}>{KIND_GLYPH[t.kind] ?? '•'}</span>
                <span className="activity-txt">
                  <span className="activity-label">{t.label}</span>
                  <span className="activity-detail">{t.detail ?? (t.dir === 'in' ? 'Received' : 'Paid')} · {timeAgo(t.at)}</span>
                </span>
                <span className={`activity-amt mono ${t.dir === 'in' ? 'pos' : 'neg'}`}>
                  {t.dir === 'in' ? <ArrowDownRight size={13} /> : <ArrowUpRight size={13} />}
                  {t.amountText}
                </span>
              </div>
            ))}
          </div>
        )}
      </motion.section>

      {/* play stats */}
      {matchesPlayed > 0 && (
        <motion.section className="home-record" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <span><Trophy size={14} className="gold" /> {wins} wins · {matchesPlayed} matches</span>
          <span className="dot" />
          <span>{matchesPlayed > 0 ? Math.round((wins / matchesPlayed) * 100) : 0}% win rate</span>
        </motion.section>
      )}
    </div>
  )
}

function QuickTile({ icon, label, sub, onClick, accent }: { icon: React.ReactNode; label: string; sub: string; onClick: () => void; accent: string }) {
  return (
    <button className="quick-tile" onClick={onClick} style={{ ['--tile-accent' as string]: accent }}>
      <span className="quick-tile-ico" style={{ color: accent, background: `${accent}18`, borderColor: `${accent}40` }}>{icon}</span>
      <span className="quick-tile-txt">
        <span className="quick-tile-label">{label}</span>
        <span className="quick-tile-sub">{sub}</span>
      </span>
      <ArrowUpRight size={15} className="quick-tile-arrow" />
    </button>
  )
}
