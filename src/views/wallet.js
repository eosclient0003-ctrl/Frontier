// Wallet home: portfolio, 3D card carousel, balances, activity.
import { el, clear, icon, openSheet, closeSheet, toast } from '../ui/dom.js'
import { getState, commit, logActivity, currentPlan } from '../state.js'
import { fmtPxc, fmtLocal, fmtUsd, country, pxcLocal, pxcUsd } from '../currency.js'
import { PLANS, GEMS, ARC, DAILY } from '../data/catalog.js'
import { CardStack } from '../three/cardStack.js'
import { ref } from '../assets.js'

export function createWallet(nav) {
  const root = el('section', { class: 'view', id: 'view-wallet' })

  const portfolio = el('div', { class: 'portfolio' })
  const stageWrap = el('div', { class: 'stage' }, el('div', { class: 'stage-tag' }, 'Your cards'), el('div', { class: 'stage-hint' }, 'drag to spin · tap a card'))
  const pills = el('div', { class: 'pill-row' })
  const actions = el('div', { class: 'qa-row' })
  const activitySec = el('div', { class: 'section' })

  root.append(portfolio, stageWrap, pills, actions, activitySec)

  let stack = null

  // ── portfolio ────────────────────────────────────────────────────────────
  function portfolioValue(state) {
    const w = state.wallet
    let v = w.pxc + Object.values(state.cardBalances).reduce((a, b) => a + b, 0)
    v += w.arc * ARC.pxcRate
    for (const [id, qty] of Object.entries(w.gems)) {
      const gem = GEMS.find((g) => g.id === id)
      if (gem) v += gem.pricePxc * qty
    }
    for (const b of w.bars) v += b.valuePxc || 0
    for (const c of w.collectibles) v += c.pricePxc || 0
    return v
  }

  function renderPortfolio(state) {
    const total = portfolioValue(state)
    const c = country(state.country)
    clear(portfolio).append(
      el('div', { class: 'spread' },
        el('div', {},
          el('div', { class: 'portfolio-label' }, 'Portfolio value'),
          el('div', { class: 'portfolio-value' }, fmtLocal(total, state.country)),
        ),
        el('span', { class: 'tag gold' }, `${c.flag} ${c.currency}`),
      ),
      el('div', { class: 'portfolio-sub' },
        el('span', {}, '1 PXC = ', el('b', {}, fmtLocal(1, state.country))),
        el('span', {}, '≈ ', el('b', {}, fmtUsd(1)), ' ref'),
        el('span', {}, 'Corn-pegged', el('b', {}, ' ·0.25 kg')),
      ),
    )
  }

  // ── balance pills ────────────────────────────────────────────────────────
  function renderPills(state) {
    const gemTotal = Object.values(state.wallet.gems).reduce((a, b) => a + b, 0)
    const goldG = state.wallet.bars.reduce((a, b) => a + b.grams, 0)
    clear(pills).append(
      pill('◈', fmtPxc(state.wallet.pxc, { symbol: false }), 'Pixel Coin', () => nav('vault', { tab: 'coins' })),
      pill('⬡', String(state.wallet.arc), 'Tokens', () => nav('vault', { tab: 'tokens' })),
      pill('◆', String(gemTotal), 'Gemstones', () => nav('vault', { tab: 'gems' })),
      pill('▦', goldG >= 1 ? `${fmtGold(goldG)}` : '0 g', 'Gold', () => nav('vault', { tab: 'gold' })),
    )
  }
  const fmtGold = (g) => (g >= 31.1 ? `${(g / 31.1035).toFixed(2)} oz` : `${+g.toFixed(1)} g`)

  function pill(ico, val, name, onclick) {
    return el('button', { class: 'pill', onclick },
      el('div', { class: 'p-ico' }, ico),
      el('div', { class: 'p-val' }, val),
      el('div', { class: 'p-name' }, name),
    )
  }

  // ── quick actions ────────────────────────────────────────────────────────
  function renderActions(state) {
    const canClaim = !state.play.dailyClaimed
    clear(actions).append(
      qa('up', 'Top up', () => openTopup(), false),
      qa('swap', 'Convert', () => nav('vault', { tab: 'coins', convert: true }), false),
      qa('gift', canClaim ? 'Daily reward' : 'Claimed', () => nav('play'), canClaim),
    )
  }

  function qa(ic, label, onclick, badge) {
    return el('button', { class: 'qa', onclick },
      badge ? el('span', { class: 'dot' }) : null,
      icon(ic, 22),
      el('span', {}, label),
    )
  }

  // ── top-up sheet ─────────────────────────────────────────────────────────
  function openTopup() {
    const state = getState()
    const plan = currentPlan()
    let amount = 100
    let source = 'wallet'

    const grid = el('div', { class: 'amount-grid' })
    const srcSeg = el('div', { class: 'seg', style: { margin: '0' } })
    const confirmBtn = el('button', { class: 'btn gold block mt16' }, 'Top up card')

    function presetLocal(pxc) { return fmtLocal(pxc, state.country) }

    function renderGrid() {
      const presets = [50, 100, 250, 500, 1000, 2500]
      clear(grid).append(...presets.map((p) =>
        el('button', { class: `amount-opt ${amount === p ? 'sel' : ''}`, onclick: () => { amount = p; renderGrid(); renderSrc() } },
          fmtPxc(p, { symbol: false }), el('small', {}, presetLocal(p)),
        )))
    }
    function renderSrc() {
      clear(srcSeg).append(
        srcBtn('wallet', `From wallet · ${fmtPxc(state.wallet.pxc)}`),
        srcBtn('pay', 'New funds · test mode'),
      )
      confirmBtn.textContent = `Top up ${fmtPxc(amount)} → ${plan.name}`
      confirmBtn.disabled = source === 'wallet' && state.wallet.pxc < amount
    }
    function srcBtn(id, label) {
      return el('button', { class: source === id ? 'active' : '', onclick: () => { source = id; renderSrc() } }, label)
    }

    confirmBtn.onclick = () => {
      if (source === 'wallet') {
        if (state.wallet.pxc < amount) return toast('Not enough PXC in wallet', 'bad')
        commit((s) => {
          s.wallet.pxc -= amount
          s.cardBalances[s.plan] += amount
          logActivity('topup', `Topped up ${plan.name} from wallet`, `+${fmtPxc(amount, { symbol: false })} ◈`)
        })
        toast(`${fmtPxc(amount)} added to ${plan.name}`, 'good')
      } else {
        commit((s) => {
          s.cardBalances[s.plan] += amount
          logActivity('topup', `Test top-up · ${plan.name}`, `+${fmtPxc(amount, { symbol: false })} ◈`)
        })
        toast(`Test top-up of ${fmtPxc(amount)} success`, 'good')
      }
      closeSheet()
    }

    const body = el('div', {},
      el('p', { class: 'small muted' }, `Move Pixel Coins onto ${plan.name} to spend in the shop. Purchases draw from your card first.`),
      el('div', { class: 'mt12' }, srcSeg),
      grid,
      confirmBtn,
      el('p', { class: 'small muted center mt12', style: { fontSize: '11px' } }, 'Test mode — no real payment is processed.'),
    )
    renderGrid(); renderSrc()
    return openSheet({ title: 'Top up card', body })
  }

  // ── card detail sheet ────────────────────────────────────────────────────
  function openCardSheet(plan) {
    const state = getState()
    const isActive = state.plan === plan.id
    const balance = state.cardBalances[plan.id] || 0
    const r = plan.rights

    const body = el('div', {},
      el('div', { class: 'detail-hero' },
        el('img', { src: plan.art, alt: plan.name }),
        el('div', { class: 'dh-fade' }),
      ),
      el('div', { class: 'spread' },
        el('div', {}, el('div', { class: 'bold', style: { fontSize: '17px' } }, plan.name), el('div', { class: 'small muted' }, plan.tier)),
        isActive ? el('span', { class: 'tag gold' }, 'Active') : null,
      ),
      el('div', { class: 'mt12' },
        kv('Card balance', `${fmtPxc(balance)} · ${fmtLocal(balance, state.country)}`),
        kv('Max single purchase', r.maxPurchasePxc === Infinity ? 'No limit' : fmtPxc(r.maxPurchasePxc)),
        kv('Cashback', r.cashback ? `${Math.round(r.cashback * 100)}% on every purchase` : '—'),
        kv('Free tickets / day', `3 base${r.bonusTickets ? ` + ${r.bonusTickets}` : ''}`),
        kv('Gem buying rights', r.buyGems === 'all' ? 'All gemstones' : r.buyGems.length ? r.buyGems.map((g) => g[0].toUpperCase() + g.slice(1)).join(', ') : 'None'),
        kv('Gold bars', r.buyGold === true ? 'All weights' : r.buyGold ? `Up to ${r.buyGold}` : 'Not allowed'),
      ),
      el('div', { class: 'detail-actions' },
        el('button', { class: 'btn solid', onclick: () => { closeSheet(); openTopup() } }, 'Top up'),
        el('button', { class: 'btn gold', onclick: () => { closeSheet(); nav('cards') } }, isActive ? 'Manage plan' : 'View plan'),
      ),
    )
    openSheet({ title: plan.name, body })
  }

  function kv(k, v) {
    return el('div', { class: 'kv' }, el('span', {}, k), el('b', {}, v))
  }

  // ── activity ─────────────────────────────────────────────────────────────
  function renderActivity(state) {
    const items = state.activity.slice(0, 6)
    clear(activitySec).append(
      el('div', { class: 'section-head' },
        el('h2', { class: 'section-title' }, 'Activity'),
        el('span', { class: 'section-sub' }, 'latest first'),
      ),
      el('div', { class: 'rows' },
        items.length ? items.map((a) => {
          const plus = String(a.amount || '').trim().startsWith('+')
          const minus = String(a.amount || '').trim().startsWith('-')
          return el('div', { class: 'row', style: { cursor: 'default' } },
            el('div', { class: 'row-ico' }, actIcon(a.type)),
            el('div', { class: 'row-main' },
              el('div', { class: 'row-title' }, a.label),
              el('div', { class: 'row-sub' }, timeAgo(a.ts)),
            ),
            el('div', { class: 'row-end' },
              el('div', { class: `act-amount ${plus ? 'plus' : minus ? 'minus' : ''}` }, a.amount || ''),
            ),
          )
        }) : el('div', { class: 'empty' }, icon('bolt', 26), el('p', {}, 'No activity yet.')),
      ),
    )
  }

  function actIcon(type) {
    const map = { topup: 'up', match: 'play', buy: 'shop', sell: 'swap', daily: 'gift', convert: 'swap', sub: 'card', earn: 'coin' }
    return icon(map[type] || 'coin', 18)
  }

  function timeAgo(ts) {
    const s = Math.floor((Date.now() - ts) / 1000)
    if (s < 60) return 'just now'
    if (s < 3600) return `${Math.floor(s / 60)} min ago`
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`
    return `${Math.floor(s / 86400)} d ago`
  }

  function refresh() {
    const state = getState()
    renderPortfolio(state)
    renderPills(state)
    renderActions(state)
    renderActivity(state)
  }

  return {
    id: 'wallet',
    root,
    onShow() {
      if (!stack) {
        try {
          stack = new CardStack(stageWrap, PLANS, { onSelect: openCardSheet })
        } catch (err) {
          console.warn('3D card stage unavailable:', err)
          stageWrap.append(el('div', { class: 'empty' }, el('p', {}, '3D preview unavailable on this device.')))
        }
      }
      refresh()
    },
    onHide() { /* keep the scene alive */ },
    refresh,
    openTopup,
    dispose() { stack?.dispose(); stack = null },
  }
}
