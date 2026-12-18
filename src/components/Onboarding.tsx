import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Check, ChevronLeft, Globe, MapPin, Sparkles, Swords, Wallet } from 'lucide-react'
import { useWallet } from '../store/wallet'
import { CORN_PER_PC, CORN_PRICING, fmtFiatSafe } from '../data/market'
import { Flag } from './screens/Stock'

/* Three light steps: name → country → done. The 3D coin sits behind. */
export function Onboarding() {
  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [ccy, setCcy] = useState('USD')
  const [q, setQ] = useState('')
  const complete = useWallet((s) => s.completeOnboarding)

  const row = CORN_PRICING.find((r) => r.ccy === ccy) ?? CORN_PRICING[0]
  const list = useMemo(() => {
    const n = q.trim().toLowerCase()
    const rows = [...CORN_PRICING].sort((a, b) => a.country.localeCompare(b.country))
    return n ? rows.filter((r) => r.country.toLowerCase().includes(n) || r.ccy.toLowerCase().includes(n)) : rows
  }, [q])

  return (
    <div className="onboard">
      <div className="onboard-glow" aria-hidden />
      <div className="onboard-coin" aria-hidden>
        <CoinMark />
      </div>

      <motion.div className="onboard-card glass" initial={{ opacity: 0, y: 26, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}>
        <div className="onboard-brand">
          <svg width="22" height="22" viewBox="0 0 32 32" fill="none"><path d="M16 4 29 26H3z" stroke="#E8C57A" strokeWidth="2.4" strokeLinejoin="round" /><circle cx="16" cy="20.5" r="3" fill="#E8C57A" /></svg>
          <span className="display">MetaMark</span>
        </div>

        <AnimatePresence mode="wait">
          {step === 0 && (
            <motion.div key="s0" initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 }} transition={{ duration: 0.25 }}>
              <h1 className="onboard-title display">Your wallet for the game economy.</h1>
              <p className="onboard-lede">
                Hold Pixel Coin, bullion and gemstones in a live 3D vault. Carry metal cards.
                Spend across matches, skins and vehicles.
              </p>
              <div className="onboard-feats">
                <span><Wallet size={15} /> 3D vault of coins, bars & gems</span>
                <span><Sparkles size={15} /> Pixel Coin pegged to local prices</span>
                <span><Swords size={15} /> 3 free matches every day</span>
              </div>
              <button className="btn btn-gold btn-lg btn-block" onClick={() => setStep(1)}>
                Open my wallet <ArrowRight size={17} />
              </button>
            </motion.div>
          )}

          {step === 1 && (
            <motion.div key="s1" initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 }} transition={{ duration: 0.25 }}>
              <div className="eyebrow">Step 1 of 2</div>
              <h2 className="onboard-title display">What should we call you?</h2>
              <label className="label" htmlFor="ob-name">Display name</label>
              <input id="ob-name" className="input" placeholder="Player One" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} />
              <div className="onboard-hint"><MapPin size={14} /> Next we match your country’s reference unit price — that sets your Pixel Coin price.</div>
              <div className="onboard-actions">
                <button className="btn" onClick={() => setStep(0)}><ChevronLeft size={16} /> Back</button>
                <button className="btn btn-gold" onClick={() => setStep(2)}>Choose country <ArrowRight size={16} /></button>
              </div>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div key="s2" initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 }} transition={{ duration: 0.25 }}>
              <div className="eyebrow">Step 2 of 2</div>
              <h2 className="onboard-title display">Where are you playing from?</h2>
              <div className="onboard-search">
                <Globe size={15} />
                <input className="input" placeholder="Search country or currency…" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <div className="onboard-list scroll">
                {list.map((r) => (
                  <button key={r.id} className={`onboard-country ${r.ccy === ccy ? 'onboard-country-on' : ''}`} onClick={() => setCcy(r.ccy)}>
                    <Flag row={r} className="onboard-flag" />
                    <span className="onboard-country-txt">
                      <span>{r.country}</span>
                      <em>{fmtFiatSafe(r.localPerEar, r.ccy)} per unit · 1 PC = {fmtFiatSafe(r.localPerEar * CORN_PER_PC, r.ccy)}</em>
                    </span>
                    {r.ccy === ccy && <Check size={16} />}
                  </button>
                ))}
              </div>
              <div className="onboard-peg">
                <div>
                  <div className="eyebrow">Your Pixel Coin price</div>
                  <div className="onboard-peg-v display">{fmtFiatSafe(row.localPerEar * CORN_PER_PC, r_ccy())}</div>
                </div>
                <div className="onboard-peg-s">1 PC = {CORN_PER_PC} units at {row.country}’s reference price ({fmtFiatSafe(row.localPerEar, r_ccy())} each).</div>
              </div>
              <div className="onboard-actions">
                <button className="btn" onClick={() => setStep(1)}><ChevronLeft size={16} /> Back</button>
                <button className="btn btn-gold btn-lg" onClick={() => complete(name, ccy)}>
                  Enter wallet <ArrowRight size={17} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      <div className="onboard-foot">A fixed-price game economy · snapshot 18 Dec 2026</div>
    </div>
  )

  function r_ccy() { return ccy }
}

/* A pure-CSS coin mark that floats behind the onboarding card (no WebGL needed before entry) */
function CoinMark() {
  return (
    <div className="coinmark">
      <div className="coinmark-ring">
        <div className="coinmark-face">
          <svg viewBox="0 0 200 200" width="100%" height="100%">
            <defs>
              <radialGradient id="cg" cx="38%" cy="32%" r="75%">
                <stop offset="0%" stopColor="#f8dfa0" />
                <stop offset="45%" stopColor="#e2b155" />
                <stop offset="100%" stopColor="#96691f" />
              </radialGradient>
            </defs>
            <circle cx="100" cy="100" r="96" fill="url(#cg)" />
            <circle cx="100" cy="100" r="84" fill="none" stroke="rgba(255,235,180,0.7)" strokeWidth="3" />
            <circle cx="100" cy="100" r="74" fill="none" stroke="rgba(60,38,8,0.45)" strokeWidth="2" />
            <polygon points="100,52 140,77 140,123 100,148 60,123 60,77" fill="#f4d27f" stroke="rgba(80,52,10,0.5)" strokeWidth="2" />
            <polygon points="100,52 140,77 100,100 60,77" fill="#fbe4a8" />
            <polygon points="100,52 140,77 140,123 100,148" fill="#d2a246" />
            <polygon points="60,77 100,100 100,148 60,123" fill="#bd8d38" />
            <rect x="106" y="76" width="20" height="38" rx="3" fill="#8a6420" />
            <rect x="106" y="76" width="12" height="12" rx="3" fill="#f8dfa0" />
          </svg>
        </div>
      </div>
    </div>
  )
}
