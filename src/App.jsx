import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUp, ArrowUpRight, BarChart3, Bell, CheckCircle2, ChevronRight,
  CircleHelp, Copy, CreditCard, Download, Eye, EyeOff, FileText, Home, Landmark, Lock, PiggyBank,
  Plus, QrCode, RefreshCw, Search, Settings2, ShieldCheck, Snowflake, TrendingUp, Wallet, X
} from 'lucide-react'
import { PixelMark, Sparkline, MainChart } from './components/Charts'
import { SendModal, ReceiveModal, SwapModal, StakeModal } from './components/Modals'
import { genSeries, fmtPXC, fmtUSD, fmtNum, INITIAL_TX } from './lib/data'

const NAV = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'activity', label: 'Activity', icon: ArrowLeftRight },
  { id: 'cards', label: 'Cards', icon: CreditCard },
  { id: 'grow', label: 'Grow', icon: PiggyBank },
  { id: 'insights', label: 'Insights', icon: BarChart3 },
]
const PEOPLE = [
  { name: 'Mira', handle: '@mira.wallet', c: '#f0abfc' }, { name: 'Ron', handle: '@dev.ron', c: '#7dd3fc' },
  { name: 'Atlas', handle: '@atlasdao', c: '#fda4af' }, { name: 'Nova', handle: '@nova.pxc', c: '#fcd34d' },
  { name: 'Loop', handle: '@loop.finance', c: '#86efac' },
]
const load = (k, d) => { try { const v = localStorage.getItem('pxc-' + k); return v ? JSON.parse(v) : d } catch { return d } }
const dayGroup = d => d.includes('Just now') || d.startsWith('Today') ? 'Today' : d.startsWith('Yesterday') ? 'Yesterday' : 'Earlier'

export default function App() {
  const [view, setView] = useState('home')
  const [modal, setModal] = useState(null)
  const [sendTo, setSendTo] = useState(null)
  const [selectedTx, setSelectedTx] = useState(null)
  const [palette, setPalette] = useState(false)
  const [paletteQ, setPaletteQ] = useState('')
  const [toast, setToast] = useState(null)
  const [balance, setBalance] = useState(() => load('balance', 12840.62))
  const [usd, setUsd] = useState(() => load('usd', 4218.40))
  const [staked, setStaked] = useState(() => load('staked', 5240))
  const [txs, setTxs] = useState(() => load('txs', INITIAL_TX))
  const [price, setPrice] = useState(2.347)
  const [priceHist, setPriceHist] = useState(() => Array.from({ length: 26 }, (_, i) => 2.28 + Math.sin(i / 4) * .05 + i * .003))
  const [query, setQuery] = useState('')
  const [txFilter, setTxFilter] = useState('All')
  const [showUsd, setShowUsd] = useState(false)
  const [hideBal, setHideBal] = useState(false)
  const [primaryUsd, setPrimaryUsd] = useState(false)
  const [notifs, setNotifs] = useState(true)
  const [frozen, setFrozen] = useState(false)
  const [cardLimit, setCardLimit] = useState(1200)
  const toastTimer = useRef(null)

  useEffect(() => {
    const t = setInterval(() => setPrice(p => {
      const np = Math.max(1.6, p + (Math.random() - 0.485) * 0.036)
      setPriceHist(h => [...h.slice(-25), np]); return np
    }), 2800)
    return () => clearInterval(t)
  }, [])
  useEffect(() => { localStorage.setItem('pxc-balance', JSON.stringify(balance)) }, [balance])
  useEffect(() => { localStorage.setItem('pxc-usd', JSON.stringify(usd)) }, [usd])
  useEffect(() => { localStorage.setItem('pxc-staked', JSON.stringify(staked)) }, [staked])
  useEffect(() => { localStorage.setItem('pxc-txs', JSON.stringify(txs)) }, [txs])
  useEffect(() => {
    const onKey = e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(p => !p) } if (e.key === 'Escape') { setPalette(false); setModal(null); setSelectedTx(null) } }
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey)
  }, [])

  const notify = msg => { setToast(msg); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(null), 3400) }
  const totalPXC = balance + staked
  const totalUSD = totalPXC * price + usd
  const priceChange = ((priceHist[priceHist.length - 1] - priceHist[0]) / priceHist[0]) * 100

  const handleDone = (tx, msg) => {
    if (!tx) { notify(msg); setModal(null); return }
    setBalance(b => b + tx.amount)
    if (tx.stakeDelta) setStaked(s => s + tx.stakeDelta)
    if (tx.usdDelta) setUsd(u => u + tx.usdDelta)
    setTxs(t => [{ id: 'TX-' + (98420 + t.length * 7), date: 'Just now', status: 'Completed', ...tx }, ...t])
    setModal(null); notify(msg || `${tx.title} completed`)
  }
  const openSend = handle => { setSendTo(handle || null); setModal('send') }
  const filteredTx = txs.filter(t => (txFilter === 'All' || t.type === txFilter.toLowerCase()) && (t.title + t.from + t.id).toLowerCase().includes(query.toLowerCase()))
  const exportCSV = () => {
    const csv = 'id,title,detail,amount_pxc,date,status\n' + txs.map(t => [t.id, `"${t.title}"`, `"${t.from}"`, t.amount, `"${t.date}"`, t.status].join(',')).join('\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'pixelcoin-activity.csv'; a.click(); notify('Activity exported as CSV')
  }
  const actions = [
    { label: 'Add money', icon: Plus, run: () => setModal('receive') },
    { label: 'Send Pixel Coin', icon: ArrowUp, run: () => openSend() },
    { label: 'Request / Receive', icon: QrCode, run: () => setModal('receive') },
    { label: 'Swap PXC ⇄ USD', icon: ArrowLeftRight, run: () => setModal('swap') },
    { label: 'Grow — stake Pixel Coin', icon: PiggyBank, run: () => setModal('stake') },
    { label: 'Go to Activity', icon: FileText, run: () => setView('activity') },
    { label: 'Go to Cards', icon: CreditCard, run: () => setView('cards') },
    { label: 'Go to Insights', icon: BarChart3, run: () => setView('insights') },
    { label: 'Export activity (CSV)', icon: Download, run: exportCSV },
  ]
  const shared = { txs, price, openTx: setSelectedTx, notify }

  return (
    <div className="app">
      {/* ===== top bar ===== */}
      <header className="topbar">
        <button className="brand" onClick={() => setView('home')}><PixelMark size={34} /><span>Pixel Coin<small>PIXEL FINANCE</small></span></button>
        <nav className="topnav">{NAV.map(n => <button key={n.id} className={view === n.id ? 'active' : ''} onClick={() => setView(n.id)}>{n.label}</button>)}</nav>
        <div className="top-actions">
          <button className="icon-btn" title="Search (⌘K)" onClick={() => setPalette(true)}><Search size={17} /></button>
          <button className="icon-btn" title="Notifications" onClick={() => notify(notifs ? '🔔 PXC is up 2.1% today · Staking reward lands Friday' : 'Notifications are off — turn them on in Profile')}><Bell size={17} /><span className="ping" /></button>
          <button className="avatar" title="Profile" onClick={() => setView('profile')}>RD</button>
        </div>
      </header>

      {view === 'home' && <HomeView {...shared} balance={balance} usd={usd} staked={staked} totalPXC={totalPXC} totalUSD={totalUSD}
        priceHist={priceHist} priceChange={priceChange} showUsd={showUsd} setShowUsd={setShowUsd} hideBal={hideBal} setHideBal={setHideBal}
        open={setModal} openSend={openSend} go={setView} frozen={frozen} />}
      {view === 'activity' && <Activity {...shared} filteredTx={filteredTx} query={query} setQuery={setQuery} txFilter={txFilter} setTxFilter={setTxFilter} exportCSV={exportCSV} openSend={openSend} />}
      {view === 'cards' && <Cards {...shared} frozen={frozen} setFrozen={setFrozen} limit={cardLimit} setLimit={setCardLimit} />}
      {view === 'grow' && <Grow balance={balance} staked={staked} price={price} open={setModal} notify={notify} />}
      {view === 'insights' && <Insights {...shared} balance={balance} staked={staked} usd={usd} />}
      {view === 'profile' && <Profile primaryUsd={primaryUsd} setPrimaryUsd={setPrimaryUsd} notifs={notifs} setNotifs={setNotifs} notify={notify}
        reset={() => { localStorage.clear(); setBalance(12840.62); setUsd(4218.40); setStaked(5240); setTxs(INITIAL_TX); notify('App reset to starter balances') }} />}

      {/* ===== bottom nav (mobile) ===== */}
      <nav className="bottomnav">{NAV.map(n => <button key={n.id} className={view === n.id ? 'active' : ''} onClick={() => setView(n.id)}><n.icon size={20} />{n.label}</button>)}</nav>

      {/* ===== overlays ===== */}
      {modal && <div className="overlay" onMouseDown={e => e.target === e.currentTarget && setModal(null)}>
        {modal === 'send' && <SendModal balance={balance} price={price} close={() => setModal(null)} done={handleDone} initialTo={sendTo} />}
        {modal === 'receive' && <ReceiveModal close={() => setModal(null)} done={handleDone} />}
        {modal === 'swap' && <SwapModal balance={balance} usd={usd} price={price} close={() => setModal(null)} done={handleDone} />}
        {modal === 'stake' && <StakeModal balance={balance} staked={staked} close={() => setModal(null)} done={handleDone} />}
      </div>}
      {selectedTx && <TxDetail tx={selectedTx} price={price} close={() => setSelectedTx(null)} notify={notify} />}
      {palette && <div className="overlay" style={{ alignItems: 'start', paddingTop: '12vh' }} onMouseDown={e => e.target === e.currentTarget && setPalette(false)}>
        <div className="palette"><input autoFocus placeholder="Search actions and pages..." value={paletteQ} onChange={e => setPaletteQ(e.target.value)} />
          {actions.filter(a => a.label.toLowerCase().includes(paletteQ.toLowerCase())).map(a => <button key={a.label} className="palette-item" onClick={() => { setPalette(false); setPaletteQ(''); a.run() }}><a.icon size={17} style={{ color: 'var(--lime)' }} />{a.label}<ChevronRight size={14} style={{ marginLeft: 'auto', color: 'var(--faint)' }} /></button>)}
          {actions.filter(a => a.label.toLowerCase().includes(paletteQ.toLowerCase())).length === 0 && <div className="empty">Nothing matches “{paletteQ}”</div>}
        </div></div>}
      {toast && <div className="toast"><CheckCircle2 size={18} style={{ color: 'var(--lime)', flexShrink: 0 }} />{toast}</div>}
    </div>
  )
}

/* ================= HOME ================= */
function HomeView({ balance, usd, staked, totalPXC, totalUSD, price, priceHist, priceChange, txs, open, openSend, go, notify, openTx, showUsd, setShowUsd, hideBal, setHideBal, frozen }) {
  const mask = v => hideBal ? '••••••' : v
  return <>
    <section className="hero">
      <p className="greet">Good evening, Ron 👋</p>
      <button className="balance-label" onClick={() => setHideBal(h => !h)}>Total balance {hideBal ? <Eye size={14} /> : <EyeOff size={14} />}</button>
      <div className="balance-big" title="Tap to switch currency" onClick={() => setShowUsd(s => !s)}>
        {mask(showUsd ? fmtUSD(totalUSD) : fmtPXC(totalPXC))}
      </div>
      <p className="balance-sub">{mask(showUsd ? fmtPXC(totalPXC) : fmtUSD(totalUSD))} · <b>▲ {fmtUSD(totalUSD * .08, 0)}</b> this week · PXC {fmtUSD(price, 3)} <span className={priceChange >= 0 ? 'pos' : ''} style={priceChange < 0 ? { color: 'var(--red)' } : {}}>({priceChange >= 0 ? '+' : ''}{priceChange.toFixed(1)}%)</span></p>

      <div className="quick">
        <button className="primary" onClick={() => open('receive')}><span className="qic"><Plus size={21} /></span>Add money</button>
        <button onClick={() => openSend()}><span className="qic"><ArrowUp size={20} /></span>Send</button>
        <button onClick={() => open('swap')}><span className="qic"><ArrowLeftRight size={19} /></span>Swap</button>
        <button onClick={() => open('receive')}><span className="qic"><QrCode size={19} /></span>Request</button>
        <button onClick={() => go('grow')}><span className="qic"><PiggyBank size={20} /></span>Grow</button>
      </div>
    </section>

    <div className="home-grid">
      <div className="stack">
        <section className="card">
          <div className="sec-head"><h2>Your money</h2><span className="pill lime">1 PXC = {fmtUSD(price, 3)} · live <span className="live-dot" /></span></div>
          <Account icon={<PixelMark size={24} />} bg="rgba(163,230,53,.12)" title="Pixel Coin" sub="Main wallet · pxc1…hx0wlh" amt={mask(fmtPXC(balance))} amtSub={mask(fmtUSD(balance * price))} onClick={() => openSend()} />
          <Account icon={<span style={{ fontWeight: 800, fontSize: 17 }}>$</span>} bg="rgba(255,255,255,.07)" title="US Dollar" sub="Cash · ready to swap" amt={mask(fmtUSD(usd))} amtSub={'≈ ' + mask(fmtPXC(usd / price, 0))} onClick={() => open('swap')} />
          <Account icon={<PiggyBank size={20} color="#a3e635" />} bg="rgba(163,230,53,.12)" title="Grow Vault" sub="Staking · earning 12.4% APY" amt={mask(fmtPXC(staked, 0))} amtSub={'+' + fmtPXC(staked * .124 / 52) + ' / week'} onClick={() => go('grow')} />
        </section>

        <section className="card">
          <div className="sec-head"><h2>Send again</h2><button className="see-all" onClick={() => openSend()}>New payment <ChevronRight size={14} /></button></div>
          <div className="people">
            {PEOPLE.map(p => <button key={p.handle} className="person" onClick={() => openSend(p.handle)}>
              <span className="avatar" style={{ background: p.c }}>{p.name[0]}</span>{p.name}</button>)}
          </div>
        </section>

        <section className="banner">
          <span className="pot-ic"><TrendingUp size={22} /></span>
          <div style={{ flex: 1, minWidth: 210 }}><h3>Your PXC could be earning 19.2%</h3>
            <p>Move idle Pixel Coin into a Grow vault and get paid every Friday. Withdraw Flexible stakes anytime.</p></div>
          <button className="btn primary" onClick={() => open('stake')}>Start growing</button>
        </section>

        <section className="card">
          <div className="sec-head"><h2>Recent activity</h2><button className="see-all" onClick={() => go('activity')}>See all <ChevronRight size={14} /></button></div>
          <Feed txs={txs.slice(0, 5)} price={price} openTx={openTx} />
        </section>
      </div>

      <aside className="rail">
        <div>
          <div className="sec-head"><h2>Pixel Card</h2><button className="see-all" onClick={() => go('cards')}>Manage <ChevronRight size={14} /></button></div>
          <BankCard frozen={frozen} />
          <p className="small faint" style={{ marginTop: 10, display: 'flex', gap: 6, alignItems: 'center' }}><ShieldCheck size={13} /> {frozen ? 'Card is frozen — spending blocked' : 'Virtual card active · tap-to-pay enabled'}</p>
        </div>

        <section className="card">
          <div className="sec-head"><h2>Pixel Coin price</h2><span className="pill green">● Live</span></div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 9 }}><b style={{ fontSize: 27, letterSpacing: '-.02em' }}>{fmtUSD(price, 3)}</b>
            <span className={priceChange >= 0 ? 'pos' : ''} style={{ fontWeight: 700, fontSize: 13, ...(priceChange < 0 && { color: 'var(--red)' }) }}>{priceChange >= 0 ? '▲' : '▼'} {Math.abs(priceChange).toFixed(1)}% today</span></div>
          <div style={{ position: 'relative', height: 56, margin: '8px 0 4px' }}><Sparkline data={priceHist} w={310} h={52} color="#a3e635" /></div>
          <div style={{ display: 'flex', gap: 9, marginTop: 12 }}>
            <button className="btn primary" style={{ flex: 1 }} onClick={() => open('swap')}>Buy PXC</button>
            <button className="btn" style={{ flex: 1 }} onClick={() => open('swap')}>Sell</button>
          </div>
        </section>

        <section className="card">
          <div className="sec-head"><h2>Spending · March</h2><button className="see-all" onClick={() => go('insights')}>Insights <ChevronRight size={14} /></button></div>
          <b style={{ fontSize: 24 }}>{fmtUSD(486.20)}</b> <span className="small muted">of {fmtUSD(1200, 0)} card limit</span>
          <div className="progress" style={{ margin: '13px 0 4px' }}><i style={{ width: '40%' }} /></div>
          <CatRow label="Shopping" pct={46} color="#e9e9ec" /><CatRow label="Transfers" pct={33} color="#8b8b94" /><CatRow label="Food & drink" pct={21} color="#45454d" />
        </section>

        <section className="card">
          <div className="pot">
            <span className="pot-ic"><PiggyBank size={22} /></span>
            <div style={{ flex: 1 }}><div className="sec-head" style={{ margin: 0 }}><h2 style={{ fontSize: 15 }}>New laptop goal</h2><b>78%</b></div>
              <p className="small muted" style={{ margin: '5px 0 11px' }}>{fmtPXC(staked, 0)} of 6,700 PX · on track for December</p>
              <div className="progress thin"><i style={{ width: '78%' }} /></div></div>
          </div>
          <button className="btn block" style={{ marginTop: 16 }} onClick={() => open('stake')}>Add to goal</button>
        </section>
      </aside>
    </div>
  </>
}

function Account({ icon, bg, title, sub, amt, amtSub, onClick }) {
  return <button className="acct" onClick={onClick}>
    <span className="acct-ic" style={{ background: bg }}>{icon}</span>
    <span><h4>{title}</h4><p>{sub}</p></span>
    <span className="amt"><b>{amt}</b><small>{amtSub}</small></span><ChevronRight size={17} className="chev" />
  </button>
}
function CatRow({ label, pct, color }) {
  return <div className="cat-row"><div className="lbl"><span>{label}</span><b>{pct}%</b></div><div className="progress thin" style={{ marginTop: 7 }}><i style={{ width: pct + '%', background: color }} /></div></div>
}
export function TxIcon({ type, pos }) {
  const I = type === 'receive' ? ArrowDownLeft : type === 'send' ? ArrowUpRight : type === 'swap' ? ArrowLeftRight : PiggyBank
  return <span className="tx-ic" style={{ color: pos ? 'var(--green)' : '#dcdce0' }}><I size={17} /></span>
}
export function Feed({ txs, price, openTx, grouped }) {
  if (!txs.length) return <div className="empty">No activity yet — add money to get started.</div>
  const groups = grouped ? ['Today', 'Yesterday', 'Earlier'].map(g => [g, txs.filter(t => dayGroup(t.date) === g)]).filter(([, v]) => v.length) : [[null, txs]]
  return <>{groups.map(([g, list]) => <div key={g || 'all'}>{g && <div className="day-label">{g}</div>}
    {list.map(t => { const pos = t.amount >= 0; return (
      <button key={t.id} className="tx" onClick={() => openTx(t)}>
        <TxIcon type={t.type} pos={pos} />
        <span style={{ minWidth: 0 }}><h4>{t.title}{t.status === 'Pending' && <span className="status pend">Pending</span>}</h4><p>{t.from}</p></span>
        <span className="amt"><b className={pos ? 'pos' : ''}>{pos ? '+' : '−'}{fmtPXC(Math.abs(t.amount))}</b><small>{fmtUSD(Math.abs(t.amount) * price)} · {t.date.replace('Today, ', '').replace('Yesterday, ', '')}</small></span>
      </button>)})}
  </div>)}</>
}
function BankCard({ frozen }) {
  return <div className={`bank-card ${frozen ? 'frozen' : ''}`}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', position: 'relative', zIndex: 1 }}>
      <PixelMark size={36} /><span className="pill lime">{frozen ? 'Frozen' : 'Active'}</span></div>
    <div className="chip" style={{ marginTop: 18 }} />
    <div className="card-num">5412 •••• •••• 4417</div>
    <div className="card-meta"><span>Ron DUBE<b>Card holder</b></span><span>09/29<b>Expires</b></span><span style={{ textAlign: 'right' }}>PIXEL<b>Debit</b></span></div>
  </div>
}

/* ================= ACTIVITY ================= */
function Activity({ filteredTx, query, setQuery, txFilter, setTxFilter, exportCSV, price, openTx, openSend }) {
  return <>
    <h1 className="page-title">Activity</h1><p className="page-sub">Every payment, swap and reward — tap any item for details.</p>
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 20 }}>
      <div className="chip-row">{['All', 'Receive', 'Send', 'Swap', 'Stake'].map(f => <button key={f} className={`filter-chip ${txFilter === f ? 'active' : ''}`} onClick={() => setTxFilter(f)}>{f}</button>)}</div>
      <div style={{ display: 'flex', gap: 9 }}>
        <div className="search-box" style={{ minWidth: 210 }}><Search size={15} /><input placeholder="Search activity..." value={query} onChange={e => setQuery(e.target.value)} /></div>
        <button className="btn" onClick={exportCSV}><Download size={15} /> Export</button>
        <button className="btn primary" onClick={() => openSend()}>Send</button>
      </div>
    </div>
    <section className="card" style={{ marginTop: 18 }}>
      <Feed txs={filteredTx} price={price} openTx={openTx} grouped />
      {filteredTx.length === 0 && <div className="empty">No activity matches “{query}”.</div>}
    </section>
  </>
}

/* ================= CARDS ================= */
function Cards({ txs, price, openTx, frozen, setFrozen, limit, setLimit, notify }) {
  const cardTx = txs.filter(t => t.from.includes('Card'))
  return <>
    <h1 className="page-title">Cards</h1><p className="page-sub">Spend Pixel Coin anywhere cards are accepted — converted at the live rate, no FX fees.</p>
    <div className="grid2" style={{ marginTop: 22 }}>
      <div><BankCard frozen={frozen} />
        <div style={{ display: 'flex', gap: 9, marginTop: 14 }}>
          <button className="btn" style={{ flex: 1 }} onClick={() => { navigator.clipboard?.writeText('5412 0000 0000 4417'); notify('Card number copied') }}><Copy size={15} /> Copy number</button>
          <button className="btn" style={{ flex: 1 }} onClick={() => notify('PIN is managed in the mobile app with biometrics')}><Lock size={15} /> View PIN</button>
        </div></div>
      <section className="card">
        <div className="sec-head"><h2>Card controls</h2><Snowflake size={17} style={{ color: 'var(--faint)' }} /></div>
        <div className="kv"><span>Freeze card</span><button className={`filter-chip ${frozen ? 'active' : ''}`} onClick={() => { setFrozen(f => !f); notify(frozen ? 'Card unfrozen — spending enabled' : 'Card frozen — all spending blocked') }}>{frozen ? 'Frozen' : 'Freeze'}</button></div>
        <div style={{ marginTop: 18 }}><div className="kv" style={{ border: 'none', paddingBottom: 6 }}><span>Monthly spending limit</span><b style={{ color: '#fff' }}>{fmtUSD(limit, 0)}</b></div>
          <input type="range" min="200" max="5000" step="100" value={limit} onChange={e => setLimit(+e.target.value)} />
          <div className="progress" style={{ marginTop: 10 }}><i style={{ width: Math.min(100, 486 / limit * 100) + '%' }} /></div>
          <p className="small faint" style={{ marginTop: 8 }}>Spent {fmtUSD(486.20)} of {fmtUSD(limit, 0)} in March</p></div>
        <div className="kv" style={{ marginTop: 14 }}><span>Online payments</span><span className="pill green">On</span></div>
        <div className="kv"><span>Cash withdrawals</span><span className="pill">Off</span></div>
      </section>
    </div>
    <section className="card" style={{ marginTop: 18 }}>
      <div className="sec-head"><h2>Card spending</h2></div>
      {cardTx.length ? <Feed txs={cardTx} price={price} openTx={openTx} /> : <div className="empty">No card spending yet this period.</div>}
    </section>
  </>
}

/* ================= GROW ================= */
function Grow({ balance, staked, price, open, notify }) {
  const weekly = staked * .124 / 52
  return <>
    <h1 className="page-title">Grow</h1><p className="page-sub">Put idle Pixel Coin to work. Rewards land in your wallet every Friday.</p>
    <section className="banner" style={{ marginTop: 22 }}>
      <div style={{ flex: 1, minWidth: 230 }}><p className="small" style={{ color: '#c7d6a4', fontWeight: 650 }}>TOTAL GROWING</p>
        <div className="goal-num" style={{ marginTop: 8 }}>{fmtPXC(staked, 0)}</div>
        <p>≈ {fmtUSD(staked * price)} · earning <b style={{ color: '#fff' }}>{fmtPXC(weekly)} / week</b> at 12.4% APY</p></div>
      <button className="btn primary" onClick={() => open('stake')}><Plus size={16} /> Add money</button>
    </section>

    <section className="card" style={{ marginTop: 18 }}>
      <div className="pot"><span className="pot-ic"><PiggyBank size={23} /></span>
        <div style={{ flex: 1 }}><div className="sec-head" style={{ margin: 0 }}><h2>New laptop goal</h2><b style={{ fontSize: 19 }}>78.3%</b></div>
          <p className="small muted" style={{ margin: '6px 0 12px' }}>{fmtPXC(staked, 0)} saved of 6,700 PX target · started January · on track for December</p>
          <div className="progress"><i style={{ width: '78.3%' }} /></div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 9 }} className="small faint"><span>Keep saving {fmtPXC(96)} / week to hit it early</span><span>Dec 2026</span></div>
        </div></div>
    </section>

    <h2 style={{ fontSize: 17, margin: '26px 0 12px' }}>Vaults</h2>
    <div className="grid2">
      {[['Flexible Vault', '12.4%', 'Withdraw anytime · no lock-in', 'Best for everyday savers'], ['90-Day Vault', '15.8%', 'Locked 90 days · higher rate', 'Best for near-term goals'], ['180-Day Vault', '19.2%', 'Locked 180 days · best rate', 'Best for long-term holders'], ['Goal Vault', '14.0%', 'Auto-add weekly · goal tracking', 'Best for a specific target']].map(([n, apy, d, best]) => (
        <section className="card" key={n}><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <span className="pot-ic"><Landmark size={21} /></span><span className="pill lime">{apy} APY</span></div>
          <h3 style={{ fontSize: 16.5, marginTop: 16 }}>{n}</h3><p className="small muted" style={{ marginTop: 5, lineHeight: 1.6 }}>{d}<br />{best}</p>
          <button className="btn block" style={{ marginTop: 16 }} onClick={() => open('stake')}>Stake in {n.split(' ')[0]}</button></section>
      ))}
    </div>
    <p className="small faint" style={{ marginTop: 16, display: 'flex', gap: 7, alignItems: 'center' }}><ShieldCheck size={14} /> Available to stake: {fmtPXC(balance)} · Vaults are secured by 214 PixelNet validators (99.98% uptime). <button style={{ color: 'var(--lime)', fontWeight: 650 }} onClick={() => notify('Rewards compound automatically every Friday at 10:00 UTC')}>How rewards work</button></p>
  </>
}

/* ================= INSIGHTS ================= */
function Insights({ txs, price, balance, staked, usd }) {
  const inn = txs.filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0)
  const out = txs.filter(t => t.amount < 0).reduce((s, t) => s - t.amount, 0)
  const series = useMemo(() => genSeries(60, 24200, 430, 92, 7), [])
  const months = [['Oct', 42], ['Nov', 58], ['Dec', 47], ['Jan', 71], ['Feb', 84], ['Mar', 96]]
  return <>
    <h1 className="page-title">Insights</h1><p className="page-sub">A simple view of where your Pixel Coin comes from — and where it goes.</p>
    <div className="grid2" style={{ marginTop: 22 }}>
      <section className="card"><div className="sec-head"><h2>Money in vs out</h2></div>
        <div style={{ display: 'flex', gap: 26, marginTop: 8, flexWrap: 'wrap' }}>
          <div><p className="small faint">IN</p><b className="pos" style={{ fontSize: 23 }}>+{fmtPXC(inn, 0)}</b><p className="small faint">{fmtUSD(inn * price)}</p></div>
          <div><p className="small faint">OUT</p><b style={{ fontSize: 23 }}>−{fmtPXC(out, 0)}</b><p className="small faint">{fmtUSD(out * price)}</p></div>
          <div><p className="small faint">NET</p><b style={{ fontSize: 23 }}>{inn - out >= 0 ? '+' : '−'}{fmtPXC(Math.abs(inn - out), 0)}</b><p className="small faint">all time shown</p></div>
        </div>
        <div className="bars">{months.map(([m, v]) => <div className="col" key={m}><b style={{ fontSize: 12 }}>{fmtNum(v * 38)}</b><i style={{ height: v }} /><span>{m}</span></div>)}</div>
        <p className="small muted" style={{ marginTop: 6 }}>Monthly inflow (PXC) — up <b className="pos">128%</b> since October.</p>
      </section>
      <section className="card"><div className="sec-head"><h2>Where it goes</h2></div>
        <CatRow label="Transfers to people" pct={38} color="#e9e9ec" /><CatRow label="Shopping & card" pct={27} color="#a3e635" />
        <CatRow label="Swaps & fees" pct={19} color="#8b8b94" /><CatRow label="Grow vaults" pct={16} color="#45454d" />
        <div className="kv" style={{ marginTop: 20 }}><span>Biggest single payment</span><b>{fmtPXC(Math.max(...txs.map(t => Math.abs(t.amount)), 0), 0)}</b></div>
        <div className="kv"><span>Payments this month</span><b>{txs.length}</b></div>
        <div className="kv"><span>Average payment</span><b>{fmtPXC(txs.length ? (inn + out) / txs.length : 0, 0)}</b></div>
      </section>
    </div>
    <section className="card" style={{ marginTop: 18 }}>
      <div className="sec-head"><h2>Balance trend</h2><span className="pill green"><TrendingUp size={13} /> +24.8% · 30 days</span></div>
      <MainChart data={series} />
      <p className="small faint">Total across Main Wallet ({fmtPXC(balance, 0)}), Grow Vault ({fmtPXC(staked, 0)}) and USD cash ({fmtUSD(usd, 0)}).</p>
    </section>
  </>
}

/* ================= PROFILE ================= */
function Profile({ primaryUsd, setPrimaryUsd, notifs, setNotifs, notify, reset }) {
  const Tog = ({ on, fn }) => <button className={`filter-chip ${on ? 'active' : ''}`} onClick={fn} style={{ minWidth: 56, textAlign: 'center' }}>{on ? 'On' : 'Off'}</button>
  const Row = ({ icon: I, t, d, c }) => <div className="kv" style={{ alignItems: 'center' }}><span style={{ display: 'flex', gap: 12, alignItems: 'center', color: '#e6e6ea' }}><I size={17} style={{ color: 'var(--lime)' }} /><span><b style={{ color: '#fff', fontSize: 14 }}>{t}</b><br /><small style={{ color: 'var(--faint)' }}>{d}</small></span></span>{c}</div>
  return <>
    <h1 className="page-title">Profile</h1>
    <section className="card" style={{ marginTop: 22, display: 'flex', gap: 16, alignItems: 'center' }}>
      <span className="avatar lg">RD</span>
      <div><h2 style={{ fontSize: 19 }}>Ron</h2><p className="small muted" style={{ marginTop: 3 }}>ron@pixelcoin.financial · @ron.pxc · Member since Mar 2024</p></div>
      <span className="pill lime" style={{ marginLeft: 'auto' }}><ShieldCheck size={13} /> Verified</span>
    </section>
    <section className="card" style={{ marginTop: 18 }}>
      <Row icon={Wallet} t="Show USD first" d="Balance headline in dollars instead of PX" c={<Tog on={primaryUsd} fn={() => { setPrimaryUsd(v => !v); notify('Home balance preference updated — tap the balance to switch anytime') }} />} />
      <Row icon={Bell} t="Notifications" d="Price moves, payments and Friday rewards" c={<Tog on={notifs} fn={() => { setNotifs(v => !v); notify(notifs ? 'Notifications off' : 'Notifications on') }} />} />
      <Row icon={Lock} t="Biometric unlock" d="Required for sends over 100 PX" c={<span className="pill green">Enabled</span>} />
      <Row icon={Settings2} t="Connected network" d="PixelNet mainnet · 214 validators" c={<span className="pill"><span className="live-dot" /> Live</span>} />
      <Row icon={CircleHelp} t="Help & support" d="Replies in under 2 hours, 24/7" c={<button className="btn" onClick={() => notify('Support chat opened — an agent will join shortly')}>Get help</button>} />
      <Row icon={RefreshCw} t="Reset app" d="Restore starter balances and activity" c={<button className="btn" onClick={reset}>Reset</button>} />
    </section>
    <p className="small faint" style={{ marginTop: 16 }}>Pixel Coin Finance · Demo app — no real funds move. Balances are stored only on this device.</p>
  </>
}

/* ================= TX DETAIL SHEET ================= */
function TxDetail({ tx, price, close, notify }) {
  const pos = tx.amount >= 0
  return <div className="overlay" onMouseDown={e => e.target === e.currentTarget && close()}>
    <div className="modal">
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <TxIcon type={tx.type} pos={pos} />
        <button className="icon-btn" onClick={close}><X size={16} /></button>
      </div>
      <div style={{ textAlign: 'center', margin: '16px 0 6px' }}>
        <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: '-.03em' }} className={pos ? 'pos' : ''}>{pos ? '+' : '−'}{fmtPXC(Math.abs(tx.amount))}</div>
        <p className="muted small" style={{ marginTop: 5 }}>≈ {fmtUSD(Math.abs(tx.amount) * price)} · {tx.title}</p>
        <span className={`status ${tx.status === 'Pending' ? 'pend' : ''}`} style={{ display: 'inline-block', marginTop: 10, marginLeft: 0 }}>{tx.status}</span>
      </div>
      <div style={{ marginTop: 14 }}>
        <div className="kv"><span>Details</span><b>{tx.from}</b></div>
        <div className="kv"><span>Date</span><b>{tx.date}</b></div>
        <div className="kv"><span>Transaction ID</span><b className="mono" style={{ fontSize: 12 }}>{tx.id}</b></div>
        <div className="kv"><span>Network</span><b>PixelNet · ~4s finality</b></div>
      </div>
      <div style={{ display: 'flex', gap: 9, marginTop: 20 }}>
        <button className="btn" style={{ flex: 1 }} onClick={() => { navigator.clipboard?.writeText(tx.id); notify('Transaction ID copied') }}><Copy size={15} /> Copy ID</button>
        <button className="btn primary" style={{ flex: 1 }} onClick={() => { close(); notify('Receipt sent to ron@pixelcoin.financial') }}><Download size={15} /> Receipt</button>
      </div>
    </div>
  </div>
}
