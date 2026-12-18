import { create } from 'zustand'
import type { CardId } from '../data/economy'

export type Tab = 'home' | 'cards' | 'vault' | 'store' | 'play'

type UiState = {
  tab: Tab
  /** which 3D hero is featured on the stage */
  card: CardId
  vaultItem: string
  storeItem: string
  tierIndex: number
  /** overlay sheets */
  sheet: null | 'country' | 'basis' | 'activity' | 'pay' | 'convert' | 'topup' | 'cardTopUp' | 'cardDetail' | 'confirm'
  setTab: (t: Tab) => void
  setCard: (c: CardId) => void
  setVaultItem: (id: string) => void
  setStoreItem: (id: string) => void
  setTierIndex: (i: number) => void
  openSheet: (s: UiState['sheet']) => void
  closeSheet: () => void
}

export const useUi = create<UiState>()((set) => ({
  tab: 'home',
  card: 'flow',
  vaultItem: 'gold-krugerrand',
  storeItem: 'veh-jade-sprint',
  tierIndex: 1,
  sheet: null,
  setTab: (t) => set((s) => ({ tab: t, sheet: s.sheet === 'pay' ? null : s.sheet })),
  setCard: (c) => set({ card: c }),
  setVaultItem: (id) => set({ vaultItem: id }),
  setStoreItem: (id) => set({ storeItem: id }),
  setTierIndex: (i) => set({ tierIndex: i }),
  openSheet: (s) => set({ sheet: s }),
  closeSheet: () => set({ sheet: null }),
}))
