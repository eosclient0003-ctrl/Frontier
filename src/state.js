// Persistent app state (localStorage) + transaction helpers.

import { STARTER_BALANCE, PLAN_BY_ID } from './data/catalog.js'

const KEY = 'frontier_wallet_v1'

function today() {
  return new Date().toISOString().slice(0, 10)
}

function defaultState() {
  return {
    v: 1,
    country: 'ZA',
    plan: 'starter',
    planStarted: null,
    nextBilling: null,
    cardBalances: { starter: STARTER_BALANCE.pxc, arcade: 0, metal: 0, obsidian: 0 },
    wallet: {
      pxc: 480,
      arc: STARTER_BALANCE.arc,
      gems: { ...STARTER_BALANCE.gems },
      bars: [],       // { uid, mint, grams }
      collectibles: [],
      cars: ['sprout'],
      skins: [],
    },
    play: {
      tickets: STARTER_BALANCE.tickets,
      ticketsDay: today(),
      streak: 0,
      lastClaim: null,
      dailyClaimed: false,
      history: [],
    },
    activity: [
      { type: 'join', label: 'Welcome bonus credited', amount: '+120 PXC', ts: Date.now() },
    ],
  }
}

let state = load()
const listeners = new Set()

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && parsed.v === 1) {
        // roll daily tickets over
        if (parsed.play.ticketsDay !== today()) {
          parsed.play.ticketsDay = today()
          parsed.play.dailyClaimed = false
          parsed.play.tickets = 0
        }
        return parsed
      }
    }
  } catch (e) { /* corrupted store — fall through */ }
  return defaultState()
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch (e) { /* quota */ }
}

export function getState() { return state }

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) }

export function commit(mutator, { render = true } = {}) {
  mutator(state)
  save()
  if (render) listeners.forEach((fn) => fn(state))
}

export function resetState() {
  state = defaultState()
  save()
  listeners.forEach((fn) => fn(state))
}

// ── Activity log ────────────────────────────────────────────────────────────
export function logActivity(type, label, amount) {
  state.activity.unshift({ type, label, amount, ts: Date.now() })
  state.activity = state.activity.slice(0, 40)
}

// ── Balance helpers ─────────────────────────────────────────────────────────
export function gemCount(state, gemId) {
  return state.wallet.gems[gemId] || 0
}

export function goldGrams(state) {
  return state.wallet.bars.reduce((s, b) => s + b.grams, 0)
}

export function canAfford(state, cost) {
  const w = state.wallet
  if (cost.cur === 'pxc') return (state.cardBalances[state.plan] || 0) + w.pxc >= cost.amount
  if (cost.cur === 'arc') return w.arc >= cost.amount
  if (cost.cur.startsWith('gem:')) return (w.gems[cost.cur.slice(4)] || 0) >= cost.amount
  if (cost.cur.startsWith('gold:')) {
    const need = parseFloat(cost.cur.slice(5))
    return w.bars.some((b) => b.grams >= need - 0.01)
  }
  return false
}

/** Spend a cost. PXC is drawn from the active card balance first, then wallet. */
export function spend(cost) {
  const w = state.wallet
  if (cost.cur === 'pxc') {
    const card = state.plan
    const fromCard = Math.min(state.cardBalances[card] || 0, cost.amount)
    state.cardBalances[card] = (state.cardBalances[card] || 0) - fromCard
    w.pxc -= (cost.amount - fromCard)
  } else if (cost.cur === 'arc') {
    w.arc -= cost.amount
  } else if (cost.cur.startsWith('gem:')) {
    const g = cost.cur.slice(4)
    w.gems[g] = (w.gems[g] || 0) - cost.amount
  } else if (cost.cur.startsWith('gold:')) {
    const need = parseFloat(cost.cur.slice(5))
    const idx = w.bars.findIndex((b) => b.grams >= need - 0.01)
    if (idx >= 0) {
      const bar = w.bars[idx]
      if (bar.grams - need < 0.01) w.bars.splice(idx, 1)
      else bar.grams = +(bar.grams - need).toFixed(4)
    }
  }
}

/** Credit PXC (earn / sell / cashback). */
export function creditPxc(amount) {
  state.wallet.pxc += amount
}

export function currentPlan() {
  return PLAN_BY_ID[state.plan]
}
