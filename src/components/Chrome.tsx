import { Home, CreditCard, Vault, Store, Swords } from 'lucide-react'
import { useUi, type Tab } from '../store/ui'
import { useWallet } from '../store/wallet'
import { fmtPc } from '../lib/format'

const TABS: { id: Tab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'cards', label: 'Cards', icon: CreditCard },
  { id: 'vault', label: 'Vault', icon: Vault },
  { id: 'store', label: 'Store', icon: Store },
  { id: 'play', label: 'Play', icon: Swords },
]

/* Desktop / tablet: slim left rail. Mobile: bottom bar. One component,
 * rendered in both layouts — CSS shows the right one. */
export function NavRail() {
  const tab = useUi((s) => s.tab)
  const setTab = useUi((s) => s.setTab)
  return (
    <nav className="rail" aria-label="Primary">
      <div className="rail-brand" aria-hidden>
        <svg width="26" height="26" viewBox="0 0 32 32" fill="none">
          <path d="M16 4 29 26H3z" stroke="#E8C57A" strokeWidth="2.2" strokeLinejoin="round" />
          <circle cx="16" cy="20.5" r="3" fill="#E8C57A" />
        </svg>
      </div>
      <div className="rail-items">
        {TABS.map((t) => {
          const Icon = t.icon
          const on = tab === t.id
          return (
            <button key={t.id} className={`rail-item ${on ? 'rail-on' : ''}`} onClick={() => setTab(t.id)} aria-current={on ? 'page' : undefined}>
              <Icon size={20} strokeWidth={on ? 2.3 : 1.9} />
              <span>{t.label}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}

export function BottomBar() {
  const tab = useUi((s) => s.tab)
  const setTab = useUi((s) => s.setTab)
  return (
    <nav className="bottombar" aria-label="Primary">
      {TABS.map((t) => {
        const Icon = t.icon
        const on = tab === t.id
        return (
          <button key={t.id} className={`bb-item ${on ? 'bb-on' : ''}`} onClick={() => setTab(t.id)} aria-current={on ? 'page' : undefined}>
            <Icon size={21} strokeWidth={on ? 2.3 : 1.9} />
            <span>{t.label}</span>
          </button>
        )
      })}
    </nav>
  )
}

/* Floating wallet pill, shown top-right on desktop, in the content header on mobile */
export function WalletPill() {
  const pc = useWallet((s) => s.balances.pc)
  const setTab = useUi((s) => s.setTab)
  return (
    <button className="wallet-pill" onClick={() => setTab('vault')} aria-label="Wallet balance">
      <span className="wallet-pill-dot" />
      <span className="wallet-pill-v mono">{fmtPc(pc)} PC</span>
    </button>
  )
}

/* Screen transitions wrapper */
export function ScreenWrap({ children, tab }: { children: React.ReactNode; tab: Tab }) {
  return <div className="screen-wrap" key={tab}>{children}</div>
}

export { fmtPc }
