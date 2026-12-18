import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  CUR, CARDS, cardDef, tierDef, DAILY_REWARDS, storeItem, basketPc, discountedBasketPc,
  checkCardRights, boostedReward,
  type CurrencyId, type CardId, type CardDef, type SpendCategory, type MatchTierId, type StoreItem, type MatchTier,
} from '../data/economy'
import { BULLION_ITEMS, vaultItem, PC_USD, type VaultItem } from '../data/market'
import { dayKey } from '../lib/format'

/* ------------------------------------------------------------------ */
export type Balances = Record<CurrencyId, number>
export type CardHolding = {
  id: CardId
  /** activated = subscription started */
  active: boolean
  /** the card's own spendable balance, in PC */
  balancePc: number
  /** the card's own renewable energy (draws from this on first use each day) */
  energy: number
  energyDay: string
  issuedAt: string
  /** metered usage → drives the Flow card's colour depth */
  spentPc: number
  usedCount: number
  /** last month-charge date (ISO) so the subscription can be rolled */
  lastChargeAt: string
}
export type Holding = { qty: number; costUsd: number }
export type Txn = {
  id: string
  at: string
  kind: 'reward' | 'topup' | 'purchase' | 'match' | 'subscribe' | 'convert' | 'daily' | 'topup-card' | 'send' | 'issue'
  label: string
  detail?: string
  dir: 'in' | 'out'
  /** what happened, in display terms */
  amountText: string
  pcValue: number
  cardId?: CardId
  itemId?: string
}
export type OwnedItem = { id: string; ownedAt: string; equipped?: boolean }

export type Toast = { id: number; title: string; body?: string; tone: 'ok' | 'warn' | 'info' }

type State = {
  hydrated: boolean
  name: string
  ccy: string
  balances: Balances
  vault: Record<string, Holding>
  cards: Record<string, CardHolding>
  inventory: OwnedItem[]
  equippedSkin: string | null
  txns: Txn[]
  day: string
  streak: number
  claimedToday: boolean
  freeEntries: number
  freeTier: MatchTierId
  lastMatch: { tier: MatchTierId; won: boolean; at: string; rewardPc: number; cardId?: CardId } | null
  matchesPlayed: number
  wins: number
  toasts: Toast[]
  totalRewardsPc: number
  created: boolean

  /* actions */
  completeOnboarding: (name: string, ccy: string) => void
  setCurrency: (ccy: string) => void
  rollDay: () => void
  claimDaily: () => void
  updateBalances: (fn: (b: Balances) => Balances) => void
  addTxn: (t: Omit<Txn, 'id' | 'at'>) => void
  toast: (t: Omit<Toast, 'id'>) => void
  dismissToast: (id: number) => void
  /* vault */
  buyVaultItem: (itemId: string, qty: number) => { ok: boolean; msg: string }
  sellVaultItem: (itemId: string, qty: number) => { ok: boolean; msg: string }
  redeemToken: (itemId: string) => { ok: boolean; msg: string }
  /* subscription cards */
  subscribeCard: (id: CardId) => { ok: boolean; msg: string }
  cancelCard: (id: CardId) => void
  chargeSubscriptions: () => void
  topUpCard: (id: CardId, pc: number) => { ok: boolean; msg: string }
  withdrawCard: (id: CardId, pc: number) => { ok: boolean; msg: string }
  /* spending */
  spendFromCard: (id: CardId, category: SpendCategory, pc: number) => { ok: boolean; msg: string }
  /* matches */
  playMatch: (tier: MatchTierId, useFree: boolean, winRoll?: number) => { ok: boolean; msg: string; won?: boolean; rewardPc?: number; cardId?: CardId }
  /* store */
  buyStoreItem: (itemId: string, cardId: CardId | null) => { ok: boolean; msg: string; paidPc?: number }
  equipSkin: (itemId: string | null) => void
  /* conversion */
  convert: (from: CurrencyId, to: CurrencyId, qty: number) => { ok: boolean; msg: string }
}

const emptyBalances = (): Balances => ({
  pc: 0, jade: 0, amber: 0, emerald: 0, ruby: 0, sapphire: 0, amethyst: 0, diamond: 0,
  mintGold: 0, mintSilver: 0, mintPlatinum: 0,
})

const START_BALANCES: Balances = {
  pc: 6, jade: 0.6, amber: 30, emerald: 0.4, ruby: 0.25, sapphire: 0.5, amethyst: 120, diamond: 0.08,
  mintGold: 0, mintSilver: 0, mintPlatinum: 0,
}

const START_VAULT: Record<string, Holding> = {
  'gold-krugerrand': { qty: 1, costUsd: 3500 },
  'gold-bar-100g': { qty: 1, costUsd: 11700 },
  'silver-bar-1kg': { qty: 2, costUsd: 1300 },
  'gem-jade': { qty: 1, costUsd: 2400 },
  'gem-amber': { qty: 2, costUsd: 110 },
  'gem-amethyst': { qty: 1, costUsd: 480 },
  'token-mint-gold': { qty: 2, costUsd: 7500 },
}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

function freshCard(id: CardId): CardHolding {
  return { id, active: false, balancePc: 0, energy: 3, energyDay: dayKey(), issuedAt: new Date().toISOString(), spentPc: 0, usedCount: 0, lastChargeAt: new Date().toISOString() }
}

export const useWallet = create<State>()(
  persist(
    (set, get) => ({
      hydrated: false,
      name: 'Player One',
      ccy: 'USD',
      balances: START_BALANCES,
      vault: START_VAULT,
      cards: { flow: freshCard('flow') },
      inventory: [],
      equippedSkin: null,
      txns: [],
      day: dayKey(),
      streak: 0,
      claimedToday: false,
      freeEntries: 0,
      freeTier: 'rookie',
      lastMatch: null,
      matchesPlayed: 0,
      wins: 0,
      toasts: [],
      totalRewardsPc: 0,
      created: false,

      completeOnboarding: (name, ccy) => {
        set({ name: name.trim() || 'Player One', ccy, created: true })
        get().rollDay()
      },
      setCurrency: (ccy) => set({ ccy }),

      rollDay: () => {
        const today = dayKey()
        const s = get()
        if (s.day === today) return
        const cards = { ...s.cards }
        for (const k of Object.keys(cards)) {
          const c = cards[k]
          const def = cardDef(k as CardId)
          const energyMax = def.energyPerDay
          cards[k] = { ...c, energy: energyMax, energyDay: today }
        }
        set({
          day: today,
          claimedToday: false,
          freeEntries: 0,
          freeTier: 'rookie',
          cards,
        })
        get().chargeSubscriptions()
      },

      claimDaily: () => {
        const s = get()
        if (s.claimedToday) return
        const nextStreak = s.streak >= 7 ? 1 : s.streak + 1
        const r = DAILY_REWARDS[nextStreak - 1]
        const b = { ...s.balances }
        b.pc = +(b.pc + r.pc).toFixed(4)
        if (r.extra) for (const [k, v] of Object.entries(r.extra)) b[k as CurrencyId] = +((b[k as CurrencyId] ?? 0) + (v as number)).toFixed(4)
        set({
          streak: nextStreak,
          claimedToday: true,
          balances: b,
          freeEntries: r.free,
          freeTier: 'rookie',
          totalRewardsPc: +(s.totalRewardsPc + r.pc).toFixed(4),
        })
        get().addTxn({ kind: 'daily', label: `Daily login · Day ${nextStreak}`, detail: r.label, dir: 'in', amountText: `+${r.pc} PC · ${r.free} free entries`, pcValue: r.pc })
        const perks: string[] = []
        if (s.cards.aurum?.active) perks.push('Aurum +1 free Rookie entry')
        if (s.cards.elite?.active) perks.push('Elite +1 free Elite entry')
        if (s.cards.porto?.active) perks.push('Porto +1 free Pro entry')
        get().toast({ tone: 'ok', title: `Day ${nextStreak} claimed`, body: `${r.pc} PC + ${r.free} free Rookie entries${perks.length ? ' · ' + perks.join(' · ') : ''}` })
      },

      updateBalances: (fn) => set((s) => ({ balances: fn({ ...s.balances }) })),

      addTxn: (t) => set((s) => ({ txns: [{ ...t, id: uid(), at: new Date().toISOString() }, ...s.txns].slice(0, 60) })),

      toast: (t) => {
        const id = Date.now() + Math.random()
        set((s) => ({ toasts: [...s.toasts, { ...t, id }].slice(-3) }))
        setTimeout(() => get().dismissToast(id), 4200)
      },
      dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

      /* ------------------------- VAULT ------------------------- */
      buyVaultItem: (itemId, qty = 1) => {
        const s = get()
        const it = vaultItem(itemId)
        const costUsd = it.buyUsd * qty
        const costPc = costUsd / PC_USD
        if (s.balances.pc < costPc) return { ok: false, msg: `Need ${costPc.toFixed(2)} PC — you have ${s.balances.pc.toFixed(2)} PC` }
        const prev = s.vault[itemId] ?? { qty: 0, costUsd: 0 }
        set({
          balances: { ...s.balances, pc: +(s.balances.pc - costPc).toFixed(4) },
          vault: { ...s.vault, [itemId]: { qty: prev.qty + qty, costUsd: prev.costUsd + costUsd } },
        })
        get().addTxn({ kind: 'purchase', label: `Bought ${it.name}`, detail: `${qty} × ${it.mint}`, dir: 'out', amountText: `−${costPc.toFixed(2)} PC`, pcValue: costPc, itemId })
        get().toast({ tone: 'ok', title: `${it.name} added to vault`, body: `${qty} unit${qty > 1 ? 's' : ''} · paid ${costPc.toFixed(2)} PC` })
        return { ok: true, msg: 'Added to vault' }
      },

      sellVaultItem: (itemId, qty = 1) => {
        const s = get()
        const it = vaultItem(itemId)
        const h = s.vault[itemId]
        if (!h || h.qty < qty) return { ok: false, msg: 'Not enough held' }
        /* Sell at spot/market value, not the purchase premium — like a real dealer buy-back. */
        const proceedsUsd = it.usd * qty * 0.985
        const proceedsPc = proceedsUsd / PC_USD
        const newQty = h.qty - qty
        const vault = { ...s.vault }
        if (newQty <= 0) delete vault[itemId]
        else vault[itemId] = { qty: newQty, costUsd: h.costUsd * (newQty / h.qty) }
        set({ vault, balances: { ...s.balances, pc: +(s.balances.pc + proceedsPc).toFixed(4) } })
        get().addTxn({ kind: 'purchase', label: `Sold ${it.name}`, detail: 'Dealer buy-back at spot −1.5%', dir: 'in', amountText: `+${proceedsPc.toFixed(2)} PC`, pcValue: proceedsPc, itemId })
        get().toast({ tone: 'ok', title: `Sold ${it.name}`, body: `+${proceedsPc.toFixed(2)} PC` })
        return { ok: true, msg: 'Sold' }
      },

      redeemToken: (itemId) => {
        const s = get()
        if (itemId === 'token-mint-gold') {
          const h = s.vault['token-mint-gold']
          if (!h || h.qty < 1) return { ok: false, msg: 'No Gold Mint tokens to redeem' }
          const vault = { ...s.vault }
          const nq = h.qty - 1
          if (nq <= 0) delete vault['token-mint-gold']; else vault['token-mint-gold'] = { ...h, qty: nq }
          const bar = vault['gold-bar-100g'] ?? { qty: 0, costUsd: 0 }
          vault['gold-bar-100g'] = { qty: bar.qty + 1, costUsd: bar.costUsd + 11700 }
          set({ vault })
          get().addTxn({ kind: 'convert', label: 'Redeemed Gold Mint token', detail: '1:1 for a 100 g gold bar', dir: 'in', amountText: '+1 × Gold Bar 100 g', pcValue: 0 })
          get().toast({ tone: 'ok', title: 'Gold Mint redeemed', body: 'Gold Bar 100 g minted into your vault.' })
          return { ok: true, msg: 'Redeemed' }
        }
        if (itemId === 'token-mint-jade') {
          const h = s.vault['token-mint-jade']
          if (!h || h.qty < 1) return { ok: false, msg: 'No Jade Mint tokens to redeem' }
          const vault = { ...s.vault }
          const nq = h.qty - 1
          if (nq <= 0) delete vault['token-mint-jade']; else vault['token-mint-jade'] = { ...h, qty: nq }
          const g = vault['gem-jade'] ?? { qty: 0, costUsd: 0 }
          vault['gem-jade'] = { qty: g.qty + 1, costUsd: g.costUsd + 2400 }
          set({ vault })
          get().toast({ tone: 'ok', title: 'Jade Mint redeemed', body: 'Imperial Jade stone minted into your vault.' })
          return { ok: true, msg: 'Redeemed' }
        }
        return { ok: false, msg: 'This token is not redeemable' }
      },

      /* ------------------------- CARDS ------------------------- */
      subscribeCard: (id) => {
        const s = get()
        const def = cardDef(id)
        const existing = s.cards[id]
        if (existing?.active) return { ok: false, msg: 'Already subscribed' }
        /* issuance cost */
        for (const [k, v] of Object.entries(def.issue)) {
          const have = s.balances[k as CurrencyId] ?? 0
          if (have < (v as number)) return { ok: false, msg: `Not enough ${CUR[k as CurrencyId].name} to issue the card` }
        }
        /* first month, if any */
        if (def.monthlyPc === 0) {
          /* free */
        } else if (s.balances.pc < def.monthlyPc) return { ok: false, msg: `Need ${def.monthlyPc} PC for the first month` }
        const b = { ...s.balances }
        for (const [k, v] of Object.entries(def.issue)) b[k as CurrencyId] = +((b[k as CurrencyId] ?? 0) - (v as number)).toFixed(4)
        if (def.monthlyPc > 0) b.pc = +(b.pc - def.monthlyPc).toFixed(4)
        set({
          balances: b,
          cards: {
            ...s.cards,
            [id]: { ...(existing ?? freshCard(id)), active: true, issuedAt: new Date().toISOString(), lastChargeAt: new Date().toISOString(), energy: def.energyPerDay, energyDay: dayKey() },
          },
        })
        const issueText = [
          ...Object.entries(def.issue).map(([k, v]) => `${fmtIssue(v as number)} ${CUR[k as CurrencyId].name}`),
          ...(def.monthlyPc > 0 ? [`${def.monthlyPc} PC first month`] : []),
        ].join(' + ')
        get().addTxn({ kind: 'subscribe', label: `Issued ${def.name} card`, detail: issueText || 'Free issue', dir: 'out', amountText: issueText || 'Free', pcValue: basketPc(def.issue) + def.monthlyPc, cardId: id })
        get().toast({ tone: 'ok', title: `${def.name} card issued`, body: def.monthlyPc > 0 ? `${def.monthlyPc} PC / month · perks active` : 'Free card activated' })
        return { ok: true, msg: 'Issued' }
      },

      cancelCard: (id) => {
        const s = get()
        const c = s.cards[id]
        if (!c?.active) return
        const def = cardDef(id)
        /* refund the stored balance to the main PC wallet */
        const refund = c.balancePc
        set({
          cards: { ...s.cards, [id]: { ...c, active: false, balancePc: 0 } },
          balances: { ...s.balances, pc: +(s.balances.pc + refund).toFixed(4) },
        })
        get().toast({ tone: 'info', title: `${def.name} cancelled`, body: refund > 0 ? `${refund.toFixed(2)} PC left on the card returned to your wallet` : 'Subscription stopped' })
      },

      chargeSubscriptions: () => {
        /* monthly billing roll — charge every active paid card */
        const s = get()
        const today = new Date()
        let b = { ...s.balances }
        const charged: string[] = []
        const suspended: CardId[] = []
        for (const id of Object.keys(s.cards) as CardId[]) {
          const c = s.cards[id]
          if (!c.active) continue
          const def = cardDef(id)
          if (def.monthlyPc === 0) continue
          const last = new Date(c.lastChargeAt)
          const days = (today.getTime() - last.getTime()) / 86400000
          if (days < 30) continue
          if (b.pc >= def.monthlyPc) {
            b.pc = +(b.pc - def.monthlyPc).toFixed(4)
            charged.push(`${def.name} −${def.monthlyPc} PC`)
            s.cards[id] = { ...c, lastChargeAt: today.toISOString() }
          } else {
            s.cards[id] = { ...c, active: false }
            suspended.push(id)
          }
        }
        if (charged.length || suspended.length) {
          set({ balances: b, cards: { ...s.cards } })
          for (const id of suspended) {
            get().addTxn({ kind: 'subscribe', label: `${cardDef(id).name} suspended`, detail: 'Could not renew — not enough PC', dir: 'out', amountText: '0 PC', pcValue: 0, cardId: id })
          }
          if (charged.length) get().toast({ tone: 'info', title: 'Monthly subscriptions renewed', body: charged.join(' · ') })
          if (suspended.length) get().toast({ tone: 'warn', title: 'Subscription lapsed', body: `${suspended.map((x) => cardDef(x).name).join(', ')} paused — top up PC to renew.` })
        }
      },

      topUpCard: (id, pc) => {
        const s = get()
        const c = s.cards[id]
        const def = cardDef(id)
        if (!c?.active) return { ok: false, msg: 'Card is not active' }
        if (!(pc > 0)) return { ok: false, msg: 'Enter a top-up amount' }
        if (s.balances.pc < pc) return { ok: false, msg: `Not enough PC — you have ${s.balances.pc.toFixed(2)}` }
        const room = def.topUpCapPc - c.balancePc
        if (room <= 0) return { ok: false, msg: `${def.name} is at its top-up cap (${def.topUpCapPc} PC)` }
        const amt = Math.min(pc, room)
        set({
          balances: { ...s.balances, pc: +(s.balances.pc - amt).toFixed(4) },
          cards: { ...s.cards, [id]: { ...c, balancePc: +(c.balancePc + amt).toFixed(4) } },
        })
        get().addTxn({ kind: 'topup-card', label: `Top-up ${def.name}`, detail: 'Wallet → card', dir: 'out', amountText: `−${amt.toFixed(2)} PC → ${def.name}`, pcValue: amt, cardId: id })
        get().toast({ tone: 'ok', title: `${def.name} topped up`, body: `${amt.toFixed(2)} PC moved onto the card` })
        return { ok: true, msg: 'Topped up' }
      },

      withdrawCard: (id, pc) => {
        const s = get()
        const c = s.cards[id]
        const def = cardDef(id)
        if (!c?.active) return { ok: false, msg: 'Card is not active' }
        const amt = Math.min(pc, c.balancePc)
        if (amt <= 0) return { ok: false, msg: 'Nothing on the card' }
        set({
          balances: { ...s.balances, pc: +(s.balances.pc + amt).toFixed(4) },
          cards: { ...s.cards, [id]: { ...c, balancePc: +(c.balancePc - amt).toFixed(4) } },
        })
        get().addTxn({ kind: 'topup-card', label: `Withdraw ${def.name}`, detail: 'Card → wallet', dir: 'in', amountText: `+${amt.toFixed(2)} PC`, pcValue: amt, cardId: id })
        return { ok: true, msg: 'Moved to wallet' }
      },

      /* ------------------------- SPENDING ------------------------- */
      spendFromCard: (id, category, pc) => {
        const s = get()
        const c = s.cards[id]
        if (!c?.active) return { ok: false, msg: 'Card is not active' }
        const def = cardDef(id)
        const rights = checkCardRights(def, category, pc)
        if (!rights.ok) return { ok: false, msg: rights.reason }
        if (c.balancePc < pc) return { ok: false, msg: `${def.name} balance is ${c.balancePc.toFixed(2)} PC — top up first` }
        set({
          cards: {
            ...s.cards,
            [id]: { ...c, balancePc: +(c.balancePc - pc).toFixed(4), spentPc: +(c.spentPc + pc).toFixed(4), usedCount: c.usedCount + 1 },
          },
        })
        return { ok: true, msg: 'Paid with ' + def.name }
      },

      /* ------------------------- MATCHES ------------------------- */
      playMatch: (tier, useFree, winRoll) => {
        const s = get()
        const t = tierDef(tier)
        const roll = winRoll ?? Math.random()

        if (useFree) {
          if (s.freeEntries <= 0) return { ok: false, msg: 'No free entries left today — claim tomorrow or pay with a card.' }
          /* local copies */
          const won = roll < 0.6
          const rewardPc = won ? +(t.rewardPc * 0.5).toFixed(4) : 0
          set({
            freeEntries: s.freeEntries - 1,
            balances: { ...s.balances, pc: +(s.balances.pc + rewardPc).toFixed(4) },
            matchesPlayed: s.matchesPlayed + 1,
            wins: s.wins + (won ? 1 : 0),
            totalRewardsPc: +(s.totalRewardsPc + rewardPc).toFixed(4),
            lastMatch: { tier, won, at: new Date().toISOString(), rewardPc },
          })
          get().addTxn({ kind: 'match', label: `${t.name} · free entry`, detail: won ? 'Victory — half reward (free entry)' : 'Defeat — no cost', dir: won ? 'in' : 'out', amountText: won ? `+${rewardPc} PC` : 'Free entry used', pcValue: rewardPc })
          return { ok: true, msg: won ? 'Victory' : 'Defeat', won, rewardPc }
        }

        /* Paid with a card — pick the best eligible active card.
         * A card with energy left swipes free (issuer allowance); otherwise the
         * entry is drawn from the card's topped-up balance. */
        const candidates = (Object.keys(s.cards) as CardId[])
          .map((k) => s.cards[k])
          .filter((c) => c.active && checkCardRights(cardDef(c.id), 'matches', t.entryPc).ok && (c.energy > 0 || c.balancePc >= t.entryPc))
          .sort((a, b) => {
            const ea = a.energy > 0 ? 1 : 0, eb = b.energy > 0 ? 1 : 0
            if (ea !== eb) return eb - ea
            return cardDef(b.id).rewardBoost - cardDef(a.id).rewardBoost
          })
        const chosen = candidates[0]
        const won = roll < 0.6
        if (chosen) {
          const def = cardDef(chosen.id)
          const rewardPc = won ? boostedReward(t.rewardPc, def, true) : 0
          const swipe = chosen.energy > 0
          const nextCard = swipe
            ? { ...chosen, energy: chosen.energy - 1, usedCount: chosen.usedCount + 1, spentPc: +(chosen.spentPc + t.entryPc).toFixed(4) }
            : { ...chosen, balancePc: +(chosen.balancePc - t.entryPc).toFixed(4), spentPc: +(chosen.spentPc + t.entryPc).toFixed(4), usedCount: chosen.usedCount + 1 }
          set({
            cards: { ...s.cards, [chosen.id]: nextCard },
            balances: { ...s.balances, pc: +(s.balances.pc + rewardPc).toFixed(4) },
            matchesPlayed: s.matchesPlayed + 1,
            wins: s.wins + (won ? 1 : 0),
            totalRewardsPc: +(s.totalRewardsPc + rewardPc).toFixed(4),
            lastMatch: { tier, won, at: new Date().toISOString(), rewardPc, cardId: chosen.id },
          })
          get().addTxn({
            kind: 'match',
            label: `${t.name} · ${def.name}`,
            detail: swipe
              ? `Energy swipe (${nextCard.energy} left today)${won ? ` · +${Math.round(def.rewardBoost * 100)}% boost` : ''}`
              : `Entry from ${def.name} balance${won ? ` · +${Math.round(def.rewardBoost * 100)}% boost` : ''}`,
            dir: won ? 'in' : 'out',
            amountText: won ? `+${rewardPc.toFixed(2)} PC` : swipe ? `0 PC · ${def.name} swipe` : `−${t.entryPc} PC on ${def.name}`,
            pcValue: won ? rewardPc : swipe ? 0 : t.entryPc,
            cardId: chosen.id,
          })
          return { ok: true, msg: won ? 'Victory' : 'Defeat', won, rewardPc, cardId: chosen.id }
        }

        /* Pay from the main PC wallet */
        if (s.balances.pc < t.entryPc) return { ok: false, msg: `Entry is ${t.entryPc} PC. Card balances are short and your wallet has ${s.balances.pc.toFixed(2)} PC.` }
        const rewardPc = won ? t.rewardPc : 0
        const net = +(rewardPc - t.entryPc).toFixed(4)
        set({
          balances: { ...s.balances, pc: +(s.balances.pc + net).toFixed(4) },
          matchesPlayed: s.matchesPlayed + 1,
          wins: s.wins + (won ? 1 : 0),
          totalRewardsPc: +(s.totalRewardsPc + rewardPc).toFixed(4),
          lastMatch: { tier, won, at: new Date().toISOString(), rewardPc },
        })
        get().addTxn({ kind: 'match', label: `${t.name} · PC wallet`, detail: won ? 'Victory' : 'Defeat', dir: won ? 'in' : 'out', amountText: won ? `+${rewardPc} PC (entry −${t.entryPc})` : `−${t.entryPc} PC`, pcValue: won ? rewardPc : t.entryPc })
        return { ok: true, msg: won ? 'Victory' : 'Defeat', won, rewardPc }
      },

      /* ------------------------- STORE ------------------------- */
      buyStoreItem: (itemId, cardId) => {
        const s = get()
        const it = storeItem(itemId)
        if (s.inventory.some((i) => i.id === itemId)) return { ok: false, msg: `You already own ${it.name}` }
        const category: SpendCategory = it.kind === 'vehicle' ? 'vehicles' : 'skins'

        if (cardId) {
          const c = s.cards[cardId]
          const def = cardDef(cardId)
          if (!c?.active) return { ok: false, msg: 'Card is not active' }
          const rights = checkCardRights(def, category, Infinity)
          if (!rights.ok) return { ok: false, msg: rights.reason }
          if (c.balancePc < 0.01) return { ok: false, msg: `${def.name} has no balance — top up to pay by card` }
          /* Card covers the PC leg at its discount, the gem/mint legs come from the vault */
          const total = discountedBasketPc(it.price, def)
          const pcLeg = (it.price.pc ?? 0) * (1 - def.skinDiscount)
          if (c.balancePc + 1e-9 < pcLeg) return { ok: false, msg: `${def.name} needs ${pcLeg.toFixed(2)} PC to cover this purchase — top up first` }
          /* check the non-PC legs */
          for (const [k, v] of Object.entries(it.price)) {
            if (k === 'pc') continue
            const have = s.balances[k as CurrencyId] ?? 0
            const need = (v as number) * (1 - def.skinDiscount)
            if (have + 1e-9 < need) return { ok: false, msg: `Need ${need.toFixed(2)} ${CUR[k as CurrencyId].name} — you have ${have.toFixed(2)}` }
          }
          const b = { ...s.balances }
          for (const [k, v] of Object.entries(it.price)) {
            if (k === 'pc') continue
            b[k as CurrencyId] = +((b[k as CurrencyId] ?? 0) - (v as number) * (1 - def.skinDiscount)).toFixed(4)
          }
          set({
            balances: b,
            cards: { ...s.cards, [cardId]: { ...c, balancePc: +(c.balancePc - pcLeg).toFixed(4), spentPc: +(c.spentPc + total).toFixed(4), usedCount: c.usedCount + 1 } },
            inventory: [...s.inventory, { id: itemId, ownedAt: new Date().toISOString(), equipped: it.kind === 'skin' ? false : undefined }],
          })
          get().addTxn({ kind: 'purchase', label: `Bought ${it.name}`, detail: `Paid with ${def.name}${def.skinDiscount > 0 ? ` · ${Math.round(def.skinDiscount * 100)}% off` : ''}`, dir: 'out', amountText: priceText(it.price, def.skinDiscount), pcValue: total, cardId, itemId })
          get().toast({ tone: 'ok', title: `${it.name} unlocked`, body: `Paid ${priceText(it.price, def.skinDiscount)} · ${Math.round(def.skinDiscount * 100)}% card discount` })
          return { ok: true, msg: 'Purchased', paidPc: total }
        }

        /* pay from the main wallet: pc leg in PC, other legs from their balances */
        for (const [k, v] of Object.entries(it.price)) {
          const have = s.balances[k as CurrencyId] ?? 0
          if (have + 1e-9 < (v as number)) return { ok: false, msg: `Need ${fmtIssue(v as number)} ${CUR[k as CurrencyId].name} — you have ${have.toFixed(2)}` }
        }
        const b = { ...s.balances }
        for (const [k, v] of Object.entries(it.price)) b[k as CurrencyId] = +((b[k as CurrencyId] ?? 0) - (v as number)).toFixed(4)
        set({
          balances: b,
          inventory: [...s.inventory, { id: itemId, ownedAt: new Date().toISOString(), equipped: it.kind === 'skin' ? false : undefined }],
        })
        get().addTxn({ kind: 'purchase', label: `Bought ${it.name}`, detail: 'Paid from wallet balances', dir: 'out', amountText: priceText(it.price, 0), pcValue: basketPc(it.price), itemId })
        get().toast({ tone: 'ok', title: `${it.name} unlocked`, body: `Paid ${priceText(it.price, 0)}` })
        return { ok: true, msg: 'Purchased', paidPc: basketPc(it.price) }
      },

      equipSkin: (itemId) => set((s) => ({ equippedSkin: itemId, inventory: s.inventory.map((i) => (i.equipped !== undefined ? { ...i, equipped: i.id === itemId } : i)) })),

      /* ------------------------- CONVERT ------------------------- */
      convert: (from, to, qty) => {
        const s = get()
        if (from === to) return { ok: false, msg: 'Pick two different currencies' }
        if (!(qty > 0)) return { ok: false, msg: 'Enter an amount' }
        if ((s.balances[from] ?? 0) + 1e-9 < qty) return { ok: false, msg: `You only have ${fmtIssue(s.balances[from])} ${CUR[from].name}` }
        const fee = 0.01 // 1% house spread
        const pcValue = qty * CUR[from].pc
        const out = (pcValue * (1 - fee)) / CUR[to].pc
        const b = { ...s.balances }
        b[from] = +(b[from] - qty).toFixed(6)
        b[to] = +((b[to] ?? 0) + out).toFixed(6)
        set({ balances: b })
        get().addTxn({ kind: 'convert', label: `Converted ${CUR[from].name} → ${CUR[to].name}`, detail: 'Fixed peg · 1% spread', dir: 'out', amountText: `${fmtIssue(qty)} ${CUR[from].symbol} → ${fmtIssue(out)} ${CUR[to].symbol}`, pcValue })
        get().toast({ tone: 'ok', title: 'Converted', body: `${fmtIssue(qty)} ${CUR[from].name} → ${fmtIssue(out)} ${CUR[to].name}` })
        return { ok: true, msg: 'Converted' }
      },
    }),
    {
      name: 'metamark-wallet-v1',
      version: 1,
      partialize: (s) => {
        const { hydrated, toasts, ...rest } = s
        void hydrated; void toasts
        return rest as State
      },
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.hydrated = true
        }
      },
    },
  ),
)

/* helpers used above but declared after for readability */
function fmtIssue(v: number): string {
  if (Math.abs(v) >= 100) return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(v)
  if (Math.abs(v) >= 1) return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(v)
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(v)
}

export function priceText(price: Partial<Record<CurrencyId, number>>, discount = 0): string {
  return (Object.entries(price) as [CurrencyId, number][])
    .map(([k, v]) => `${fmtIssue((v as number) * (1 - discount))} ${CUR[k].symbol}`)
    .join(' + ')
}

/* Vault helpers */
export type VaultSummary = {
  bullionUsd: number
  gemsUsd: number
  tokensUsd: number
  totalUsd: number
  totalPc: number
  units: number
}

export function sumVault(vault: Record<string, Holding>): VaultSummary {
  let bullionUsd = 0, gemsUsd = 0, tokensUsd = 0, units = 0
  for (const [id, h] of Object.entries(vault)) {
    const it: VaultItem | undefined = BULLION_ITEMS.find((b) => b.id === id)
    if (!it) continue
    const v = it.usd * h.qty
    if (it.kind === 'gem') gemsUsd += v
    else if (it.kind === 'token') tokensUsd += v
    else bullionUsd += v
    units += h.qty
  }
  const totalUsd = bullionUsd + gemsUsd + tokensUsd
  return { bullionUsd, gemsUsd, tokensUsd, totalUsd, totalPc: totalUsd / PC_USD, units }
}

export { CARDS }
