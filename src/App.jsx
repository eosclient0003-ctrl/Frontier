import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, BarChart3, Bell, Calendar, CheckCircle2, ChevronRight,
  CircleHelp, Coins, CreditCard, Download, FileText, Fingerprint, LayoutGrid, Lock, MoreVertical,
  PiggyBank, Search, Settings, ShieldCheck, Sparkles, TrendingDown, TrendingUp, Users, Wallet, Workflow, X,
  ArrowDownRight, CircleDollarSign, Landmark, RefreshCw
} from 'lucide-react'
import { PixelMark, Sparkline, MainChart, RouteSpark } from './components/Charts'
import { SendModal, ReceiveModal, SwapModal, StakeModal } from './components/Modals'
import { genSeries, fmtPXC, fmtUSD, fmtNum, INITIAL_TX } from './lib/data'

const NAV_MAIN = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'wallet', label: 'Wallet', icon: Wallet },
  { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight, badge: '4' },
  { id: 'staking', label: 'Staking', icon: PiggyBank },
  { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
  { id: 'cards', label: 'Cards', icon: CreditCard },
]
const RANGES = { '1W': { pts: 28, seed: 3, start: 26800 }, '1M': { pts: 60, seed: 7, start: 24200 }, '3M': { pts: 72, seed: 21, start: 19800 }, '1Y': { pts: 84, seed: 33, start: 12400 } }
const load = (k, d) => { try { const v = localStorage.getItem('pxc-' + k); return v ? JSON.parse(v) : d } catch { return d } }

export default function App() {
  const [view, setView] = useState('dashboard')
  const [modal, setModal] = useState(null) // send|receive|swap|stake
  const [palette, setPalette] = useState(false)
  const [toast, setToast] = useState(null)
  const [range, setRange] = useState('1M')
  const [portTab, setPortTab] = useState('Assets')
  const [balance, setBalance] = useState(() => load('balance', 12840.62))
  const [usd, setUsd] = useState(() => load('usd', 4218.40))
  const [staked, setStaked] = useState(() => load('staked', 5240))
  const [txs, setTxs] = useState(() => load('txs', INITIAL_TX))
  const [price, setPrice] = useState(2.347)
  const [priceHist, setPriceHist] = useState(() => Array.from({ length: 26 }, (_, i) => 2.28 + Math.sin(i / 4) * .05 + i * .003))
  const [query, setQuery] = useState('')
  const [txFilter, setTxFilter] = useState('All')
  const [primaryUsd, setPrimaryUsd] = useState(false)
  const [notifs, setNotifs] = useState(true)
  const toastTimer = useRef(null)

  // live price ticker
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
    const onKey = e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(p => !p) } if (e.key === 'Escape') { setPalette(false); setModal(null) } }
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey)
  }, [])

  const notify = msg => { setToast(msg); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(null), 3400) }
  const totalUSD = (balance + staked) * price + usd
  const priceChange = ((priceHist[priceHist.length - 1] - priceHist[0]) / priceHist[0]) * 100
  const series = useMemo(() => { const r = RANGES[range]; return genSeries(r.pts, r.start, range === '1Y' ? 900 : 430, range === '1Y' ? 210 : 92, r.seed) }, [range])
  const chartDelta = ((series[series.length - 1].value - series[0].value) / series[0].value) * 100

  // Every tx.amount is signed PXC vs the liquid balance (stake: -n + stakeDelta moves it to the vault)
  const handleDone = (tx, msg) => {
    if (!tx) { notify(msg); setModal(null); return }
    setBalance(b => b + tx.amount)
    if (tx.stakeDelta) setStaked(s => s + tx.stakeDelta)
    if (tx.usdDelta) setUsd(u => u + tx.usdDelta)
    setTxs(t => [{ id: 'TX-' + (98420 + t.length * 7), date: 'Just now', status: 'Completed', ...tx }, ...t])
    setModal(null); notify(msg || `${tx.title} completed`)
  }

  const filteredTx = txs.filter(t => (txFilter === 'All' || t.type === txFilter.toLowerCase()) && (t.title + t.from + t.id).toLowerCase().includes(query.toLowerCase()))
  const exportCSV = () => {
    const csv = 'id,title,detail,amount_pxc,date,status\n' + txs.map(t => [t.id, `"${t.title}"`, `"${t.from}"`, t.amount, `"${t.date}"`, t.status].join(',')).join('\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'pixelcoin-transactions.csv'; a.click(); notify('Transactions exported as CSV')
  }

  const actions = [
    { label: 'Send Pixel Coin', icon: ArrowUpRight, run: () => setModal('send') },
    { label: 'Receive Pixel Coin', icon: ArrowDownLeft, run: () => setModal('receive') },
    { label: 'Swap PXC ⇄ USD', icon: ArrowLeftRight, run: () => setModal('swap') },
    { label: 'Stake Pixel Coin', icon: PiggyBank, run: () => setModal('stake') },
    { label: 'Go to Dashboard', icon: LayoutGrid, run: () => setView('dashboard') },
    { label: 'Go to Transactions', icon: FileText, run: () => setView('transactions') },
    { label: 'Go to Analytics', icon: BarChart3, run: () => setView('analytics') },
    { label: 'Export transactions (CSV)', icon: Download, run: exportCSV },
  ]

  return (
    <div className="shell">
      {/* ============ SIDEBAR ============ */}
      <aside className="sidebar">
        <div className="logo-row">
          <div className="pixel-logo"><PixelMark /><span>Pixel Coin<small>Finance OS</small></span></div>
          <button className="icon-btn" title="Notifications" onClick={() => notify(notifs ? 'Price alert: PXC moved +2.1% in the last hour' : 'Notifications are off — enable them in Settings')}><Bell size={16} /></button>
        </div>
        <div className="search-box" onClick={() => setPalette(true)}><Search size={16} /><input placeholder="Search..." readOnly /><span className="kbd">⌘ K</span></div>

        <div className="nav-label">Platform</div>
        {NAV_MAIN.map(n => <button key={n.id} className={`nav-item ${view === n.id ? 'active' : ''}`} onClick={() => setView(n.id)}><n.icon size={18} />{n.label}{n.badge && <span className="nav-badge">{n.badge}</span>}</button>)}
        <button className="nav-item" onClick={() => setModal('swap')}><RefreshCw size={18} />Swap<ChevronRight size={15} className="chev" /></button>
        <button className="nav-item" onClick={() => notify('Pixel Card ships in 5–7 days — virtual card is already active')}><Workflow size={18} />Workflows</button>

        <div className="nav-label">System</div>
        <button className={`nav-item ${view === 'settings' ? 'active' : ''}`} onClick={() => setView('settings')}><Settings size={18} />Settings<ChevronRight size={15} className="chev" /></button>

        <div className="whatsnew">
          <h4><Sparkles size={14} style={{ color: 'var(--lime)' }} /> What&apos;s new?</h4>
          <ul><li onClick={() => setView('staking')}>Vault staking · 19.2% APY</li><li onClick={() => setModal('swap')}>Instant USD ⇄ PXC swaps</li><li onClick={() => setView('cards')}>Pixel Card — full changelog</li></ul>
        </div>

        <div className="side-foot">
          <button className="nav-item" onClick={() => notify('Help Center — support answers in under 2 hours, 24/7')}><CircleHelp size={18} />Help Center</button>
          <button className="nav-item" onClick={() => notify('Documentation opened: docs.pixelcoin.financial')}><FileText size={18} />Documentation</button>
          <div className="price-chip">
            <PixelMark size={30} />
            <div style={{ flex: 1 }}><b className="mono">{fmtUSD(price, 3)}</b><small>1 PXC · live <span className="live-dot" style={{ display: 'inline-block', verticalAlign: 1 }} /></small></div>
            <span className={`delta ${priceChange >= 0 ? 'up' : 'down'}`}>{priceChange >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}{Math.abs(priceChange).toFixed(1)}%</span>
          </div>
        </div>
      </aside>

      {/* ============ MAIN ============ */}
      <main className="main">
        {view === 'dashboard' && <>
          <div className="page-head">
            <div><h1>Dashboard</h1><p>Welcome back, Ron · Your Pixel Coin portfolio at a glance.</p></div>
            <div className="head-actions">
              <button className="btn" onClick={() => setModal('receive')}><ArrowDownLeft size={16} /> Receive</button>
              <button className="btn" onClick={() => setModal('send')}><ArrowUpRight size={16} /> Send</button>
              <button className="btn primary" onClick={() => setModal('swap')}><ArrowLeftRight size={16} /> Swap</button>
            </div>
          </div>

          <div className="grid-stats">
            <Stat label="Total Balance" icon={<Coins size={15} />} delta="+8.0%" up spark={priceHist.map(v => v * 5000)}
              value={primaryUsd ? fmtUSD(totalUSD, 0) : fmtPXC(balance + staked, 0)} sub={<><b>+{fmtNum(Math.round((balance + staked) * .08))} PX</b> vs last week</>} />
            <Stat label="PXC Price" delta={`${priceChange >= 0 ? '+' : ''}${priceChange.toFixed(1)}%`} up={priceChange >= 0} spark={priceHist.map(v => v * 5000)}
              value={fmtUSD(price, 3)} sub={<><b>{priceChange >= 0 ? '+' : ''}{fmtUSD(price * priceChange / 100, 3)}</b> today · live</>} />
            <Stat label="Staking Rewards" delta="+12.4%" up spark={[8, 12, 10, 16, 15, 22, 26, 31]}
              value={fmtPXC(684.20)} sub={<><b>+42.18 PX</b> paid Friday · {fmtPXC(staked, 0)} staked</>} />
          </div>

          <section className="card" style={{ marginTop: 16 }}>
            <div className="card-head">
              <div><h3>Balance over time <CircleHelp size={14} /></h3><div className="big-num">{primaryUsd ? fmtUSD(series[series.length - 1].value * price / 2.347) : `PX ${fmtNum(series[series.length - 1].value)}`}</div></div>
              <div style={{ textAlign: 'right' }}>
                <span className={`delta ${chartDelta >= 0 ? 'up' : 'down'}`}><span className="dot" />{Math.abs(chartDelta).toFixed(1)}% <span style={{ color: 'var(--faint)', fontWeight: 500 }}>vs last period</span></span>
                <div className="range-row" style={{ marginTop: 12 }}>{Object.keys(RANGES).map(r => <button key={r} className={`range-btn ${range === r ? 'active' : ''}`} onClick={() => setRange(r)}>{r}</button>)}</div>
              </div>
            </div>
            <MainChart data={series} />
          </section>

          <div className="grid-2">
            <section className="card">
              <div className="card-head"><h3>Portfolio Management</h3><button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => setView('analytics')}><MoreVertical size={15} /></button></div>
              <div className="tabs">{['Assets', 'Activity', 'Staking'].map(t => <button key={t} className={`tab ${portTab === t ? 'active' : ''}`} onClick={() => setPortTab(t)}>{t}</button>)}</div>
              <div className="progress-segs"><i className="on" style={{ flex: 3 }} /><i className="on" style={{ flex: 2 }} /><i className="on" style={{ flex: 1.4 }} /><i style={{ flex: 1 }} /></div>
              {portTab === 'Assets' && <div className="mini-cards">
                <Mini label="Available" v={fmtNum(Math.round(balance))} unit="PXC liquid" bar="#a3e635" />
                <Mini label="Staked" v={fmtNum(staked)} unit="PXC · 12.4% APY" bar="#e7e7ea" />
                <Mini label="USD Cash" v={fmtUSD(usd, 0)} unit="ready to swap" bar="#63636b" />
                <Mini label="Rewards" v="684" unit="PXC earned total" bar="#34d399" />
              </div>}
              {portTab === 'Activity' && <div>{txs.slice(0, 3).map(t => <TxRow key={t.id} t={t} price={price} />)}{txs.length === 0 && <div className="empty">No activity yet</div>}<button className="btn ghost" style={{ paddingLeft: 6, marginTop: 6 }} onClick={() => setView('transactions')}>View all transactions <ChevronRight size={14} /></button></div>}
              {portTab === 'Staking' && <div>
                <p style={{ fontSize: 13.5, color: 'var(--muted)', lineHeight: 1.7, marginTop: 14 }}>You have <b style={{ color: '#fff' }}>{fmtPXC(staked, 0)}</b> earning <b style={{ color: 'var(--lime)' }}>12.4% APY</b> in Vault PX-4120 — about {fmtPXC(staked * .124 / 52)} every week.</p>
                <div className="progress-line" style={{ margin: '16px 0 8px' }}><i style={{ width: '68%' }} /></div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--faint)' }}><span>Goal {fmtPXC(8000, 0)}</span><span>68%</span></div>
                <button className="btn primary" style={{ marginTop: 16 }} onClick={() => setModal('stake')}><PiggyBank size={15} /> Stake more</button>
              </div>}
            </section>

            <section className="card">
              <div className="card-head"><h3>Allocation</h3><button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => setView('analytics')}><MoreVertical size={15} /></button></div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 14 }}><span style={{ fontSize: 30, fontWeight: 650 }}>72%</span><span className="delta up">12% <span style={{ color: 'var(--faint)', fontWeight: 500 }}>in Pixel Coin vs last month</span></span></div>
              <div className="legend"><span><i style={{ background: '#e9e9ec' }} />Pixel Coin</span><span><i style={{ background: '#6b6b73' }} />Staked</span><span><i style={{ background: '#333338' }} />USD Cash</span></div>
              <AllocBars />
            </section>
          </div>

          <div className="grid-2">
            <Efficiency staked={staked} onStake={() => setModal('stake')} />
            <section className="card">
              <div className="card-head"><h3>Recent Transactions</h3><button className="btn ghost" style={{ padding: '6px 8px', fontSize: 12.5 }} onClick={() => setView('transactions')}>View all <ChevronRight size={14} /></button></div>
              <div style={{ marginTop: 8 }}>{txs.slice(0, 4).map(t => <TxRow key={t.id} t={t} price={price} />)}</div>
            </section>
          </div>
        </>}

        {view === 'wallet' && <WalletView balance={balance} usd={usd} staked={staked} price={price} priceHist={priceHist} open={setModal} notify={notify} />}
        {view === 'transactions' && <>
          <div className="page-head"><div><h1>Transactions</h1><p>{txs.length} movements · balances update instantly after every action.</p></div>
            <div className="head-actions"><button className="btn" onClick={exportCSV}><Download size={15} /> Export CSV</button><button className="btn primary" onClick={() => setModal('send')}><ArrowUpRight size={15} /> Send</button></div></div>
          <section className="card" style={{ marginTop: 22 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'space-between' }}>
              <div className="chip-row">{['All', 'Receive', 'Send', 'Swap', 'Stake'].map(f => <button key={f} className={`filter-chip ${txFilter === f ? 'active' : ''}`} onClick={() => setTxFilter(f)}>{f}</button>)}</div>
              <div className="search-box" style={{ minWidth: 230 }}><Search size={15} /><input placeholder="Search transactions..." value={query} onChange={e => setQuery(e.target.value)} /></div>
            </div>
            <div style={{ marginTop: 10 }}>{filteredTx.map(t => <TxRow key={t.id} t={t} price={price} full />)}{filteredTx.length === 0 && <div className="empty">No transactions match “{query}”.</div>}</div>
          </section>
        </>}
        {view === 'staking' && <StakingView staked={staked} balance={balance} open={setModal} notify={notify} />}
        {view === 'analytics' && <AnalyticsView price={price} balance={balance} staked={staked} usd={usd} txs={txs} />}
        {view === 'cards' && <CardsView notify={notify} />}
        {view === 'settings' && <SettingsView primaryUsd={primaryUsd} setPrimaryUsd={setPrimaryUsd} notifs={notifs} setNotifs={setNotifs} notify={notify} reset={() => { localStorage.clear(); setBalance(12840.62); setUsd(4218.40); setStaked(5240); setTxs(INITIAL_TX); notify('Demo data reset to defaults') }} />}
      </main>

      {/* overlays */}
      {modal && <div className="overlay" onMouseDown={e => e.target === e.currentTarget && setModal(null)}>
        {modal === 'send' && <SendModal balance={balance} price={price} close={() => setModal(null)} done={handleDone} />}
        {modal === 'receive' && <ReceiveModal close={() => setModal(null)} done={handleDone} />}
        {modal === 'swap' && <SwapModal balance={balance} usd={usd} price={price} close={() => setModal(null)} done={handleDone} />}
        {modal === 'stake' && <StakeModal balance={balance} staked={staked} close={() => setModal(null)} done={handleDone} />}
      </div>}
      {palette && <div className="overlay" style={{ alignItems: 'start', paddingTop: '12vh' }} onMouseDown={e => e.target === e.currentTarget && setPalette(false)}>
        <div className="palette"><input autoFocus placeholder="Search actions, pages..." onChange={e => setQuery(e.target.value)} />
          {actions.filter(a => a.label.toLowerCase().includes(query.toLowerCase())).map(a => <button key={a.label} className="palette-item" onClick={() => { setPalette(false); setQuery(''); a.run() }}><a.icon size={17} style={{ color: 'var(--lime)' }} />{a.label}<ChevronRight size={14} style={{ marginLeft: 'auto', color: 'var(--faint)' }} /></button>)}
        </div></div>}
      {toast && <div className="toast"><CheckCircle2 size={18} style={{ color: 'var(--lime)', flexShrink: 0 }} />{toast}</div>}
    </div>
  )
}

/* ---------------- pieces ---------------- */
function Stat({ label, value, sub, delta, up, spark, icon }) {
  return <div className="stat"><div className="stat-top"><span style={{ display: 'flex', gap: 7, alignItems: 'center' }}>{label} <span style={{ color: 'var(--faint)' }}>{icon}</span></span>
    <span className={`delta ${up ? 'up' : 'down'}`}><span className="dot" />{delta}</span></div>
    <div className="stat-value"><strong>{value}</strong><span>{sub}</span></div>{spark && <Sparkline data={spark} />}</div>
}
function Mini({ label, v, unit, bar }) {
  return <div className="mini-card"><div className="bar" style={{ background: bar }} /><label>{label}</label><div className="v">{v} <span>{unit}</span></div></div>
}
export function TxRow({ t, price, full }) {
  const Icon = t.type === 'receive' ? ArrowDownLeft : t.type === 'send' ? ArrowUpRight : t.type === 'swap' ? ArrowLeftRight : PiggyBank
  const pos = t.amount >= 0
  return <div className="tx-row">
    <span className="tx-ic" style={{ color: pos ? 'var(--green)' : '#d4d4d8' }}><Icon size={17} /></span>
    <div style={{ minWidth: 0 }}><h5>{t.title}</h5><p>{t.from} · {t.date}</p></div>
    <div className="tx-amt"><b className={pos ? 'pos' : 'neg'}>{pos ? '+' : '−'}{fmtPXC(Math.abs(t.amount))}</b><small>≈ {fmtUSD(Math.abs(t.amount) * price)} {full && <>· <span className={`status ${t.status === 'Pending' ? 'pend' : ''}`} style={{ marginLeft: 4 }}>{t.status}</span></>}</small></div>
  </div>
}
function AllocBars() {
  const cols = [[72, 44, 20], [50, 82, 30], [88, 38, 14], [62, 58, 24], [95, 70, 34], [44, 90, 18], [78, 50, 28], [58, 66, 40], [92, 44, 22]]
  return <div className="bars">{cols.map((c, i) => <div className="bar-col" key={i}><i style={{ height: c[0] + '%', background: '#e9e9ec' }} /><i style={{ height: c[1] + '%', background: '#6f6f78' }} /><i style={{ height: c[2] + '%', background: '#34343a' }} /></div>)}</div>
}
function Efficiency({ staked, onStake }) {
  const data = useMemo(() => genSeries(70, 52, 14, .55, 11).map(d => d.value), [])
  return <section className="card">
    <div className="card-head"><h3>Savings Goal Efficiency</h3><button className="icon-btn" style={{ width: 30, height: 30 }} onClick={onStake}><ArrowUpRight size={15} /></button></div>
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 18, marginTop: 16, flexWrap: 'wrap' }}>
      <div className="eff-num">78<span>.</span>3<small> %</small></div>
      <div style={{ paddingBottom: 8 }}><div style={{ fontSize: 12, color: 'var(--faint)' }}>Target: 10,000 PX by Dec</div><div className="delta up" style={{ marginTop: 5 }}><TrendingUp size={14} /> On track · +6.2% this month</div></div>
    </div>
    <div style={{ marginTop: 6 }}><Sparkline data={data} w={520} h={74} color="#e9e9ec" /></div>
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--faint)' }}><span>06:00</span><span>09:00</span><span>12:00</span><span>15:00</span><span>18:00</span><span>21:00</span><span style={{ color: '#a1a1aa' }}>Target &gt;80%</span></div>
    <div className="wallet-grid">
      <WalletCard name="Main Wallet" code="PX-6023" id="45623" time="Active now · #6023" bal={null} plain={false} seed={1} />
      <WalletCard name="Staking Vault" code="PX-4120" id="31564" time="Earning 12.4% APY" bal={staked} plain seed={4} />
    </div>
  </section>
}
function WalletCard({ name, code, id, time, bal, plain, seed }) {
  return <div className={`wallet ${plain ? 'plain' : ''}`}>
    <h4>{name}<ArrowUpRight size={16} style={{ color: '#a1a1aa' }} /></h4><time>{code} · {time}</time>
    <div style={{ margin: '18px 0 4px', display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ width: 34, height: 34, borderRadius: '50%', border: '1px solid var(--line2)', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 13 }}>{name[0]}</span>
      <span className="mono" style={{ color: '#c9c9cf', fontSize: 13 }}>{id}</span>
      {bal != null && <b style={{ marginLeft: 'auto', fontSize: 15 }}>{fmtPXC(bal, 0)}</b>}
    </div>
    <RouteSpark seedOffset={seed} />
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
      <span className="pill green">● Online</span><span className="net"><span>◉ PixelNet</span><span>▂▄▆ LTE</span></span>
    </div>
    <div className="timeline"><span>Created Mar 2024</span><span>Last active · now</span></div>
  </div>
}

/* ---------------- views ---------------- */
function WalletView({ balance, usd, staked, price, priceHist, open, notify }) {
  return <>
    <div className="page-head"><div><h1>Wallet</h1><p>Two wallets · secured by PixelNet · biometric unlock enabled.</p></div>
      <div className="head-actions"><button className="btn" onClick={() => open('receive')}><ArrowDownLeft size={15} /> Receive</button><button className="btn primary" onClick={() => open('send')}><ArrowUpRight size={15} /> Send PXC</button></div></div>
    <div className="grid-stats">
      <Stat label="Available Balance" value={fmtPXC(balance)} sub={<>≈ {fmtUSD(balance * price)}</>} delta="+8.0%" up spark={priceHist.map(v => v * 4800)} />
      <Stat label="Staked in Vault" value={fmtPXC(staked, 0)} sub={<>earning 12.4% APY</>} delta="+12.4%" up spark={[4, 7, 6, 10, 13, 12, 17, 20]} />
      <Stat label="USD Cash" value={fmtUSD(usd)} sub={<>ready to swap instantly</>} delta="0.0%" up spark={[10, 10, 11, 10, 12, 11, 12, 12]} />
    </div>
    <div className="wallet-grid" style={{ marginTop: 16 }}>
      <WalletCard name="Main Wallet" code="PX-6023" id="45623" time="Everyday spending" bal={balance} seed={2} />
      <WalletCard name="Staking Vault" code="PX-4120" id="31564" time="Long-term growth" bal={staked} plain seed={6} />
    </div>
    <section className="card" style={{ marginTop: 16 }}><div className="card-head"><h3><ShieldCheck size={15} /> Security</h3></div>
      <p style={{ color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.75, marginTop: 12 }}>Biometric unlock, 2FA and withdrawal allow-listing are on. Your recovery phrase was backed up on <b style={{ color: '#fff' }}>Mar 2, 2026</b>.</p>
      <div className="chip-row" style={{ marginTop: 14 }}><button className="filter-chip" onClick={() => notify('Biometric unlock is already enabled')}><Fingerprint size={13} style={{ verticalAlign: -2, marginRight: 5 }} />Biometrics on</button><button className="filter-chip" onClick={() => notify('2FA via authenticator app is active')}>2FA active</button><button className="filter-chip" onClick={() => notify('Recovery phrase verified — never share it with anyone')}>Recovery backed up</button></div>
    </section>
  </>
}
function StakingView({ staked, balance, open, notify }) {
  const rewards = staked * .124 / 52
  return <>
    <div className="page-head"><div><h1>Staking</h1><p>Earn yield on Pixel Coin you&apos;re holding long-term.</p></div><button className="btn primary" onClick={() => open('stake')}><PiggyBank size={15} /> Stake PXC</button></div>
    <div className="grid-stats">
      <Stat label="Total Staked" value={fmtPXC(staked, 0)} sub={<>in Vault PX-4120</>} delta="+12.4%" up spark={[5, 8, 7, 11, 14, 18]} />
      <Stat label="Weekly Reward" value={fmtPXC(rewards)} sub={<>paid every Friday</>} delta="+6.1%" up spark={[3, 5, 8, 7, 11, 14]} />
      <Stat label="Available to Stake" value={fmtPXC(balance, 0)} sub={<>in Main Wallet</>} delta="Liquid" up spark={[12, 10, 13, 12, 14, 13]} />
    </div>
    <div className="grid-2">
      {[['Flexible', '12.4%', 'Withdraw anytime · rewards weekly'], ['90 days', '15.8%', 'Locked 90 days · rewards weekly'], ['180 days', '19.2%', 'Locked 180 days · best rate']].map(([n, apy, d]) => (
        <section className="card" key={n} style={{ marginTop: 0 }}><h3 style={{ fontSize: 15, fontWeight: 600 }}>{n} Vault</h3>
          <div className="eff-num" style={{ fontSize: 40, marginTop: 14 }}>{apy}<small> APY</small></div>
          <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 10, lineHeight: 1.6 }}>{d}</p>
          <button className="btn" style={{ marginTop: 16 }} onClick={() => open('stake')}>Stake in {n}</button></section>
      ))}
      <section className="card"><h3 style={{ fontSize: 15, fontWeight: 600 }}>How rewards work</h3>
        <p style={{ color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.8, marginTop: 12 }}>Staked Pixel Coin secures the PixelNet validator set. Rewards come from network fees and are paid every Friday at 10:00 UTC, compounding automatically. Unstaking Flexible positions is instant; locked vaults unlock at maturity.</p>
        <button className="btn ghost" style={{ paddingLeft: 0, marginTop: 8 }} onClick={() => notify('Validator docs opened: 214 active validators · 99.98% uptime')}>View validator stats <ChevronRight size={14} /></button></section>
    </div>
  </>
}
function AnalyticsView({ price, balance, staked, usd, txs }) {
  const total = balance + staked + usd / price
  const pct = v => Math.round(v / total * 100)
  const months = [['Oct', 42], ['Nov', 58], ['Dec', 47], ['Jan', 71], ['Feb', 84], ['Mar', 96]]
  return <>
    <div className="page-head"><div><h1>Analytics & Reports</h1><p>Portfolio breakdown at the live price of {fmtUSD(price, 3)} / PXC.</p></div></div>
    <div className="grid-2">
      <section className="card"><div className="card-head"><h3>Allocation</h3></div>
        {[['Pixel Coin (liquid)', balance, '#e9e9ec'], ['Staked PXC', staked, '#6f6f78'], ['USD Cash', usd / price, '#34343a']].map(([l, v, c]) => (
          <div key={l} style={{ marginTop: 18 }}><div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}><span style={{ color: '#c9c9cf' }}>{l}</span><b>{fmtPXC(v, 0)} · {pct(v)}%</b></div>
            <div className="progress-line" style={{ marginTop: 8 }}><i style={{ width: pct(v) + '%', background: c }} /></div></div>))}
        <AllocBars />
      </section>
      <section className="card"><div className="card-head"><h3>Monthly Inflow (PXC)</h3></div>
        <div className="bars" style={{ height: 170 }}>{months.map(([m, v]) => <div key={m} style={{ flex: 1, textAlign: 'center' }}><div style={{ height: v * 1.5, background: 'linear-gradient(180deg,#d9f99d,#65a30d)', borderRadius: '6px 6px 3px 3px' }} /><div style={{ fontSize: 11.5, color: 'var(--faint)', marginTop: 9 }}>{m}</div><b style={{ fontSize: 12 }}>{v * 38}</b></div>)}</div>
        <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 16, lineHeight: 1.7 }}>Inflow is up <b style={{ color: 'var(--green)' }}>128%</b> since October, driven by salary payouts and staking rewards across {txs.length} recorded movements.</p>
      </section>
    </div>
    <Efficiency staked={staked} onStake={() => {}} />
  </>
}
function CardsView({ notify }) {
  const [frozen, setFrozen] = useState(false); const [limit, setLimit] = useState(1200)
  return <>
    <div className="page-head"><div><h1>Cards</h1><p>Spend Pixel Coin anywhere — auto-converted at the live rate.</p></div>
      <button className="btn primary" onClick={() => notify('Virtual card •• 4417 is active — tap to reveal in the mobile app')}>Reveal card</button></div>
    <div className="grid-2">
      <div style={{ background: 'linear-gradient(140deg,#2b3416,#171a10 55%,#101012)', border: '1px solid rgba(163,230,53,.28)', borderRadius: 26, padding: 26, minHeight: 220, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}><PixelMark size={38} /><span className="pill" style={{ color: 'var(--lime)', borderColor: 'rgba(163,230,53,.4)' }}>{frozen ? 'Frozen' : 'Active'}</span></div>
        <div className="mono" style={{ fontSize: 20, letterSpacing: 2, marginTop: 34 }}>5412 •••• •••• 4417</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 'auto', color: '#b7c39a', fontSize: 12.5 }}><span>Ron DUBE<br /><small style={{ color: '#77815e' }}>CARD HOLDER</small></span><span>09 / 29<br /><small style={{ color: '#77815e' }}>EXPIRES</small></span><b style={{ fontSize: 16, color: '#fff' }}>Pixel Card</b></div>
      </div>
      <section className="card"><div className="card-head"><h3>Card controls</h3></div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 18 }}><div><b style={{ fontSize: 14 }}>Freeze card</b><p style={{ color: 'var(--faint)', fontSize: 12.5, marginTop: 3 }}>Instantly blocks all spending</p></div>
          <button className={`filter-chip ${frozen ? 'active' : ''}`} onClick={() => { setFrozen(f => !f); notify(frozen ? 'Card unfrozen — spending enabled' : 'Card frozen — all spending blocked') }}>{frozen ? 'Frozen' : 'Freeze'}</button></div>
        <div style={{ marginTop: 22 }}><div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}><span style={{ color: '#c9c9cf' }}>Monthly spend limit</span><b>{fmtUSD(limit, 0)}</b></div>
          <input type="range" min="200" max="5000" step="100" value={limit} onChange={e => setLimit(+e.target.value)} style={{ marginTop: 12 }} />
          <p style={{ color: 'var(--faint)', fontSize: 12 }}>Spent {fmtUSD(486)} of {fmtUSD(limit, 0)} this month.</p></div>
        <div className="progress-line" style={{ marginTop: 14 }}><i style={{ width: (486 / limit * 100) + '%' }} /></div>
      </section>
    </div>
  </>
}
function SettingsView({ primaryUsd, setPrimaryUsd, notifs, setNotifs, notify, reset }) {
  const Row = ({ t, d, c }) => <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '17px 0', borderBottom: '1px solid var(--line)' }}><div><b style={{ fontSize: 14 }}>{t}</b><p style={{ color: 'var(--faint)', fontSize: 12.5, marginTop: 3 }}>{d}</p></div>{c}</div>
  const Tog = ({ on, fn }) => <button className={`filter-chip ${on ? 'active' : ''}`} onClick={fn} style={{ minWidth: 58, textAlign: 'center' }}>{on ? 'On' : 'Off'}</button>
  return <>
    <div className="page-head"><div><h1>Settings</h1><p>Preferences apply instantly and are saved on this device.</p></div></div>
    <section className="card" style={{ marginTop: 22, maxWidth: 760 }}>
      <Row t="Show USD as primary currency" d="Dashboard headline switches between PX and $" c={<Tog on={primaryUsd} fn={() => { setPrimaryUsd(v => !v); notify('Primary currency updated') }} />} />
      <Row t="Price & security notifications" d="Alerts for large moves, logins and sends" c={<Tog on={notifs} fn={() => { setNotifs(v => !v); notify(notifs ? 'Notifications turned off' : 'Notifications turned on') }} />} />
      <Row t="Biometric unlock" d="Face / fingerprint for sends over 100 PX" c={<span className="pill green"><Lock size={12} /> Enabled</span>} />
      <Row t="Connected network" d="PixelNet mainnet · 214 validators" c={<span className="pill"><span className="live-dot" /> Live</span>} />
      <Row t="Reset demo data" d="Restore the starter balance, wallets and history" c={<button className="btn" onClick={reset}><RefreshCw size={14} /> Reset</button>} />
      <p style={{ color: 'var(--faint)', fontSize: 12, marginTop: 18, display: 'flex', gap: 7, alignItems: 'center' }}><Landmark size={13} /> Pixel Coin Finance OS v1.0 · Demo — no real funds move.</p>
    </section>
  </>
}
