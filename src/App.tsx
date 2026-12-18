import { useEffect } from 'react'
import { motion } from 'framer-motion'
import { useWallet } from './store/wallet'
import { useUi } from './store/ui'
import { ScreenWrap, WalletPill, NavRail, BottomBar } from './components/Chrome'
import { Toasts } from './components/ui/Toast'
import {
  CountrySheet, TopUpSheet, ConvertSheet, BasisSheet, ActivitySheet,
} from './components/screens/Stock'
import { Onboarding } from './components/Onboarding'
import { Stage3D } from './three/Stage3D'
import { HomeScreen } from './screens/Home'
import { CardsScreen } from './screens/Cards'
import { VaultScreen } from './screens/Vault'
import { StoreScreen } from './screens/Store'
import { PlayScreen } from './screens/Play'
import { HomeHero, CardsScene, VaultHero, StoreHero, PlayHero } from './three/VaultScene'

export default function App() {
  const hydrated = useWallet((s) => s.hydrated)
  const created = useWallet((s) => s.created)
  const tab = useUi((s) => s.tab)
  const card = useUi((s) => s.card)
  const vaultItem = useUi((s) => s.vaultItem)
  const storeItem = useUi((s) => s.storeItem)
  const tierIndex = useUi((s) => s.tierIndex)
  const setCard = useUi((s) => s.setCard)
  const sheet = useUi((s) => s.sheet)
  const closeSheet = useUi((s) => s.closeSheet)

  useEffect(() => {
    const unsub = useWallet.persist.onFinishHydration(() => useWallet.setState({ hydrated: true }))
    if (useWallet.persist.hasHydrated()) useWallet.setState({ hydrated: true })
    return unsub
  }, [])

  useEffect(() => {
    if (created) useWallet.getState().rollDay()
  }, [created])

  /* keyboard shortcuts 1–5 switch screens */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return
      const map: Record<string, 'home' | 'cards' | 'vault' | 'store' | 'play'> = { '1': 'home', '2': 'cards', '3': 'vault', '4': 'store', '5': 'play' }
      if (map[e.key]) useUi.getState().setTab(map[e.key])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!hydrated) {
    return (
      <>
        <div className="bg-ambient" />
        <div className="bg-grain" />
        <div className="boot">
          <div className="boot-mark">
            <svg width="40" height="40" viewBox="0 0 32 32" fill="none">
              <path d="M16 4 29 26H3z" stroke="#E8C57A" strokeWidth="2.2" strokeLinejoin="round" />
              <circle cx="16" cy="20.5" r="3" fill="#E8C57A" />
            </svg>
          </div>
        </div>
      </>
    )
  }

  if (!created) {
    return (
      <>
        <div className="bg-ambient" />
        <div className="bg-grain" />
        <Onboarding />
        <Toasts />
      </>
    )
  }

  return (
    <>
      <div className="bg-ambient" />
      <div className="bg-grain" />

      <div className="app">
        <NavRail />

        <main className={`main main-${tab}`}>
          {/* the 3D stage sits behind the content */}
          <div className={`stage stage-${tab}`} aria-hidden>
            <Stage3D mode={tab}>
              {tab === 'home' && <HomeHero />}
              {tab === 'cards' && <CardsScene selected={card} onSelect={setCard} />}
              {tab === 'vault' && <VaultHero itemId={vaultItem} />}
              {tab === 'store' && <StoreHero itemId={storeItem} />}
              {tab === 'play' && <PlayHero tierIndex={tierIndex} />}
            </Stage3D>
            <div className="stage-fade" />
          </div>

          <div className="main-content scroll">
            <div className="topbar">
              <div className="topbar-brand">
                <svg width="22" height="22" viewBox="0 0 32 32" fill="none">
                  <path d="M16 4 29 26H3z" stroke="#E8C57A" strokeWidth="2.4" strokeLinejoin="round" />
                  <circle cx="16" cy="20.5" r="3" fill="#E8C57A" />
                </svg>
                <span className="display">MetaMark</span>
              </div>
              <WalletPill />
            </div>

            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              <ScreenWrap tab={tab}>
                {tab === 'home' && <HomeScreen />}
                {tab === 'cards' && <CardsScreen />}
                {tab === 'vault' && <VaultScreen />}
                {tab === 'store' && <StoreScreen />}
                {tab === 'play' && <PlayScreen />}
              </ScreenWrap>
            </motion.div>
          </div>
        </main>
      </div>

      <BottomBar />

      <CountrySheet open={sheet === 'country'} onClose={closeSheet} />
      <TopUpSheet open={sheet === 'topup'} onClose={closeSheet} />
      <ConvertSheet open={sheet === 'convert'} onClose={closeSheet} />
      <BasisSheet open={sheet === 'basis'} onClose={closeSheet} />
      <ActivitySheet open={sheet === 'activity'} onClose={closeSheet} />

      <Toasts />
    </>
  )
}
