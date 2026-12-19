import { useMemo, useState } from 'react'
import { ArrowDown, ArrowLeftRight, Copy, Lock, PiggyBank, QrCode, Send, X } from 'lucide-react'
import { fmtPXC, fmtUSD, CONTACTS } from '../lib/data'

const Head = ({ icon: I, title, sub, close }) => (
  <>
    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
      <h2><span style={{ color: 'var(--lime)', display: 'grid', placeItems: 'center' }}><I size={20} /></span>{title}</h2>
      <button className="icon-btn" onClick={close}><X size={16} /></button>
    </div><p className="sub">{sub}</p>
  </>
)

export function SendModal({ balance, price, close, done, initialTo }) {
  const [to, setTo] = useState(initialTo || CONTACTS[0]); const [amt, setAmt] = useState('')
  const n = parseFloat(amt) || 0, fee = n * 0.001, valid = n > 0 && n + fee <= balance
  return <div className="modal">
    <Head icon={Send} title="Send Pixel Coin" sub="Transfers settle on the Pixel network in ~4 seconds. A 0.1% network fee applies." close={close} />
    <div className="field"><label>Recipient</label><select value={to} onChange={e => setTo(e.target.value)}>{CONTACTS.map(c => <option key={c}>{c}</option>)}</select></div>
    <div className="field"><label>Amount · available {fmtPXC(balance)}</label>
      <input type="number" min="0" placeholder="0.00 PX" value={amt} onChange={e => setAmt(e.target.value)} autoFocus />
      <div className="chip-row" style={{ marginTop: 9 }}>{[25, 50, 100, 500].map(v => <button key={v} className="filter-chip" onClick={() => setAmt(String(v))}>{v} PX</button>)}<button className="filter-chip" onClick={() => setAmt(String(Math.floor(balance * .99)))}>Max</button></div>
    </div>
    {n > 0 && <div className="summary">You send <b>{fmtPXC(n)}</b> (≈ {fmtUSD(n * price)})<br />Network fee {fmtPXC(fee, 4)} · {to} receives <b>{fmtPXC(n)}</b></div>}
    <button className="btn primary" style={{ width: '100%', justifyContent: 'center', marginTop: 18, padding: 13 }} disabled={!valid} onClick={() => done({ type: 'send', title: `Sent to ${to}`, from: 'Main Wallet · PX-6023', amount: -(n + fee) })}>
      <Lock size={15} /> {valid ? `Send ${fmtPXC(n)}` : 'Enter an amount'}
    </button>
  </div>
}

export function ReceiveModal({ close, done }) {
  const addr = 'pxc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh'
  const cells = useMemo(() => Array.from({ length: 49 }, (_, i) => ((i * 2654435761) >>> ((i % 5) + 3)) % 3 !== 0), [])
  return <div className="modal">
    <Head icon={QrCode} title="Receive Pixel Coin" sub="Share this address or QR code. Only send Pixel Coin (PXC) to it — other assets will be lost." close={close} />
    <div className="qr">{cells.map((b, i) => <i key={i} className={b ? 'b' : ''} />)}</div>
    <div className="addr"><span className="mono" style={{ flex: 1 }}>{addr}</span><Copy size={15} style={{ flexShrink: 0, color: 'var(--lime)' }} /></div>
    <button className="btn" style={{ width: '100%', justifyContent: 'center', marginTop: 14 }} onClick={() => { navigator.clipboard?.writeText(addr); done(null, 'Address copied to clipboard') }}>Copy address</button>
    <button className="btn primary" style={{ width: '100%', justifyContent: 'center', marginTop: 9, padding: 12 }} onClick={() => done({ type: 'receive', title: 'Received — test deposit', from: 'External wallet · simulated', amount: 250 })}>Simulate incoming 250 PX</button>
  </div>
}

export function SwapModal({ balance, usd, price, close, done }) {
  const [dir, setDir] = useState('buy'); const [amt, setAmt] = useState('')
  const n = parseFloat(amt) || 0
  const out = dir === 'buy' ? n / price : n * price
  const fee = (dir === 'buy' ? out : n) * 0.004
  const valid = n > 0 && (dir === 'buy' ? n <= usd : n <= balance)
  const swapDir = () => { setDir(d => d === 'buy' ? 'sell' : 'buy'); setAmt('') }
  return <div className="modal">
    <Head icon={ArrowLeftRight} title="Swap" sub={`Live rate 1 PXC = ${fmtUSD(price, 4)} · 0.4% swap fee · updates in real time.`} close={close} />
    <div className="swap-box">
      <div className="field" style={{ margin: 0 }}><label>You pay {dir === 'buy' ? `· balance ${fmtUSD(usd)}` : `· balance ${fmtPXC(balance)}`}</label>
        <div style={{ display: 'flex', gap: 9 }}><input type="number" min="0" placeholder="0.00" value={amt} onChange={e => setAmt(e.target.value)} autoFocus /><span className="pill" style={{ alignSelf: 'center' }}>{dir === 'buy' ? 'USD' : 'PXC'}</span></div></div>
    </div>
    <div className="swap-mid"><button className="swap-arrow" onClick={swapDir}><ArrowDown size={16} /></button></div>
    <div className="swap-box"><div className="field" style={{ margin: 0 }}><label>You receive (est.)</label>
      <div style={{ display: 'flex', gap: 9 }}><input readOnly value={n ? out.toFixed(dir === 'buy' ? 4 : 2) : ''} placeholder="0.00" /><span className="pill" style={{ alignSelf: 'center' }}>{dir === 'buy' ? 'PXC' : 'USD'}</span></div></div></div>
    {n > 0 && <div className="summary" style={{ marginTop: 14 }}>Rate 1 PXC = {fmtUSD(price, 4)} · Fee {dir === 'buy' ? fmtPXC(fee, 4) : fmtUSD(fee)}<br />You receive <b>{dir === 'buy' ? fmtPXC(out - fee, 4) : fmtUSD(out - fee)}</b> after fees</div>}
    <button className="btn primary" style={{ width: '100%', justifyContent: 'center', marginTop: 16, padding: 13 }} disabled={!valid} onClick={() => done(dir === 'buy'
      ? { type: 'swap', title: 'Swapped USD → Pixel Coin', from: 'Spot swap · fee 0.4%', amount: out - fee, usdDelta: -n }
      : { type: 'swap', title: 'Swapped Pixel Coin → USD', from: 'Spot swap · fee 0.4%', amount: -(n), usdDelta: out - fee })}>
      {valid ? `Swap ${dir === 'buy' ? fmtUSD(n) : fmtPXC(n)}` : 'Enter an amount'}
    </button>
  </div>
}

export function StakeModal({ balance, staked, close, done }) {
  const [amt, setAmt] = useState(''); const [lock, setLock] = useState('Flexible')
  const n = parseFloat(amt) || 0
  const apy = lock === 'Flexible' ? 12.4 : lock === '90 days' ? 15.8 : 19.2
  const valid = n > 0 && n <= balance
  return <div className="modal">
    <Head icon={PiggyBank} title="Stake Pixel Coin" sub={`Currently staking ${fmtPXC(staked, 0)}. Rewards are paid every Friday and compound automatically.`} close={close} />
    <div className="field"><label>Lock period</label><div className="chip-row">{['Flexible', '90 days', '180 days'].map(l => <button key={l} className={`filter-chip ${lock === l ? 'active' : ''}`} onClick={() => setLock(l)}>{l} · {l === 'Flexible' ? '12.4' : l === '90 days' ? '15.8' : '19.2'}% APY</button>)}</div></div>
    <div className="field"><label>Amount to stake</label><input type="number" min="0" placeholder="0.00 PX" value={amt} onChange={e => setAmt(e.target.value)} autoFocus /></div>
    <input type="range" min="0" max={Math.max(balance, 1)} value={n} onChange={e => setAmt(e.target.value)} />
    {n > 0 && <div className="summary" style={{ marginTop: 12 }}>Est. yearly reward <b>{fmtPXC(n * apy / 100)}</b> at {apy}% APY · ≈ {fmtPXC(n * apy / 100 / 52)} / week</div>}
    <button className="btn primary" style={{ width: '100%', justifyContent: 'center', marginTop: 16, padding: 13 }} disabled={!valid} onClick={() => done({ type: 'stake', title: `Staked to Vault PX-4120`, from: `${lock} staking · ${apy}% APY`, amount: -n, stakeDelta: n })}>
      {valid ? `Stake ${fmtPXC(n)}` : 'Enter an amount'}
    </button>
  </div>
}
