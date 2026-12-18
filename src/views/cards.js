// Cards: subscription plans, perks, purchase rights, monthly billing.
import { el, clear, icon, openSheet, closeSheet, toast, confirmSheet } from '../ui/dom.js'
import { getState, commit, logActivity } from '../state.js'
import { fmtPxc, fmtLocal, fmtUsd } from '../currency.js'
import { PLANS } from '../data/catalog.js'
import { ref } from '../assets.js'

export function createCards(nav) {
  const root = el('section', { class: 'view', id: 'view-cards' })

  const banner = el('div', { class: 'banner-strip' },
    el('img', { src: ref.phone, alt: 'Card management' }),
    el('div', { class: 'bs-fade' },
      el('h4', {}, 'One wallet. Four cards.'),
      el('p', {}, 'Every card carries its own balance, limits and perks — switch any time.'),
    ),
  )

  const statusCard = el('div', { class: 'section' })
  const listSec = el('div', { class: 'section' })
  const rightsSec = el('div', { class: 'section' })

  root.append(banner, statusCard, listSec, rightsSec)

  function renderStatus(state) {
    const plan = PLANS.find((p) => p.id === state.plan) || PLANS[0]
    const balance = state.cardBalances[state.plan] || 0
    const billing = state.nextBilling
      ? new Date(state.nextBilling).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
      : '—'
    clear(statusCard).append(
      el('div', { class: 'section-head' }, el('h2', { class: 'section-title' }, 'Current card')),
      el('div', { class: 'glow-card' },
        el('div', { class: 'spread' },
          el('div', {},
            el('div', { class: 'flex' },
              el('span', { class: 'tag gold' }, plan.tier),
              plan.pricePxc > 0 ? el('span', { class: 'tag muted' }, 'Active') : el('span', { class: 'tag jade' }, 'Free forever'),
            ),
            el('div', { style: { fontSize: '22px', fontWeight: '750', marginTop: '8px', letterSpacing: '-0.02em' } }, plan.name),
            el('div', { class: 'small muted mt8' }, `Balance ${fmtPxc(balance)} · ${fmtLocal(balance, state.country)}`),
          ),
          el('div', { style: { textAlign: 'right' } },
            el('div', { class: 'small muted' }, 'Next billing'),
            el('div', { class: 'bold' }, billing),
            plan.pricePxc > 0 ? el('div', { class: 'small gold-text bold mt8' }, `${fmtPxc(plan.pricePxc)}/mo`) : null,
          ),
        ),
        el('div', { class: 'detail-actions' },
          el('button', { class: 'btn gold', onclick: () => nav('wallet') }, 'Top up'),
          el('button', { class: 'btn solid', onclick: () => openRights(plan) }, 'Card rights'),
        ),
      ),
    )
  }

  function renderList(state) {
    clear(listSec).append(
      el('div', { class: 'section-head' },
        el('h2', { class: 'section-title' }, 'Subscription cards'),
        el('span', { class: 'section-sub' }, 'pay monthly · get perks'),
      ),
      el('div', { class: 'rows' },
        PLANS.map((plan) => {
          const active = state.plan === plan.id
          const balance = state.cardBalances[plan.id] || 0
          return el('div', { class: `plan-card ${active ? 'active-plan' : ''}`, onclick: () => openPlan(plan) },
            el('div', { class: 'plan-art' },
              el('img', { src: plan.art, alt: plan.name, loading: 'lazy' }),
              el('span', { class: `plan-art-tier tag ${active ? 'gold' : 'muted'}` }, active ? 'Active' : plan.tier),
              el('div', { class: 'plan-art-name' }, plan.name),
            ),
            el('div', { class: 'plan-body' },
              el('div', { class: 'spread' },
                el('div', { class: 'plan-price' },
                  el('span', { class: 'amt' }, plan.pricePxc ? fmtPxc(plan.pricePxc, { symbol: false }) : 'Free'),
                  el('span', { class: 'per' }, plan.pricePxc ? 'PXC / month' : 'no billing'),
                ),
                el('span', { class: 'small muted' }, `Balance ${fmtPxc(balance, { symbol: false })}`),
              ),
              el('ul', { class: 'plan-perks' },
                plan.perks.slice(0, 3).map((p) => el('li', {}, icon('check', 14), el('span', { html: boldFirst(p) }))),
              ),
              el('div', { class: 'plan-actions' },
                active
                  ? el('button', { class: 'btn solid small', onclick: (e) => { e.stopPropagation(); openRights(plan) } }, 'Rights & top-up')
                  : el('button', { class: 'btn gold small', onclick: (e) => { e.stopPropagation(); switchPlan(plan) } }, plan.pricePxc ? `Subscribe · ${fmtPxc(plan.pricePxc)}` : 'Switch to free'),
              ),
            ),
          )
        }),
      ),
    )
  }

  function boldFirst(text) {
    const i = text.indexOf(' ')
    if (i < 0) return text
    return `<b>${text.slice(0, i)}</b> ${text.slice(i + 1)}`
  }

  function switchPlan(plan) {
    const state = getState()
    if (plan.pricePxc > 0 && (state.cardBalances[state.plan] || 0) + state.wallet.pxc < plan.pricePxc) {
      return toast('Not enough PXC for the first month — top up first', 'bad')
    }
    confirmSheet({
      title: plan.pricePxc ? `Subscribe to ${plan.name}` : 'Switch to Pixel Starter',
      lines: plan.pricePxc ? [
        `Monthly fee: <b>${fmtPxc(plan.pricePxc)}</b> (${fmtLocal(plan.pricePxc, state.country)})`,
        'First month charged now, then monthly from card balance.',
        `Perks: ${plan.perks[0]}`,
      ] : ['Free plan · 1 bonus ticket/day · 250 PXC purchase limit.', 'Your current perks will be dropped.'],
      confirmLabel: plan.pricePxc ? 'Subscribe' : 'Switch',
      onConfirm: () => {
        const firstMonth = plan.pricePxc > 0
        commit((s) => {
          if (firstMonth) {
            const fromCard = Math.min(s.cardBalances[s.plan] || 0, plan.pricePxc)
            s.cardBalances[s.plan] -= fromCard
            s.wallet.pxc -= (plan.pricePxc - fromCard)
          }
          s.plan = plan.id
          s.planStarted = Date.now()
          s.nextBilling = firstMonth ? Date.now() + 30 * 86400_000 : null
          if (plan.rights.allowance) {
            const a = plan.rights.allowance
            for (const [g, q] of Object.entries(a.gems || {})) s.wallet.gems[g] = (s.wallet.gems[g] || 0) + q
            if (a.arc) s.wallet.arc += a.arc
          }
          logActivity('sub', `Switched to ${plan.name}`, firstMonth ? `-${fmtPxc(plan.pricePxc, { symbol: false })} ◈` : 'Free')
        })
        closeSheet()
        toast(`${plan.name} is now active`, 'good')
        nav('cards')
      },
    })
  }

  function openPlan(plan) {
    const state = getState()
    const active = state.plan === plan.id
    const r = plan.rights
    const body = el('div', {},
      el('div', { class: 'detail-hero' }, el('img', { src: plan.art, alt: plan.name }), el('div', { class: 'dh-fade' })),
      el('div', { class: 'spread' },
        el('div', { class: 'bold', style: { fontSize: '18px' } }, plan.name),
        el('span', { class: 'tag gold' }, plan.tier),
      ),
      el('ul', { class: 'plan-perks mt12' }, plan.perks.map((p) => el('li', {}, icon('check', 14), el('span', { html: boldFirst(p) }))),
      ),
      el('div', { class: 'divider' }),
      rightsTable(r, state),
      el('div', { class: 'detail-actions' },
        active
          ? el('button', { class: 'btn solid', onclick: () => { closeSheet(); openRights(plan) } }, 'Top up / rights')
          : el('button', { class: 'btn gold', onclick: () => { closeSheet(); switchPlan(plan) } }, plan.pricePxc ? `Subscribe · ${fmtPxc(plan.pricePxc)}/mo` : 'Switch to free'),
      ),
    )
    openSheet({ title: plan.name, body })
  }

  function openRights(plan) {
    const state = getState()
    const active = state.plan === plan.id
    const balance = state.cardBalances[plan.id] || 0
    const body = el('div', {},
      el('div', { class: 'spread' },
        el('div', {}, el('div', { class: 'bold', style: { fontSize: '17px' } }, plan.name), el('div', { class: 'small muted' }, plan.tier)),
        el('div', { style: { textAlign: 'right' } },
          el('div', { class: 'bold gold-text', style: { fontSize: '20px' } }, fmtPxc(balance)),
          el('div', { class: 'small muted' }, fmtLocal(balance, state.country)),
        ),
      ),
      el('div', { class: 'divider' }),
      rightsTable(plan.rights, state),
      active ? el('div', { class: 'detail-actions' },
        el('button', { class: 'btn gold', onclick: () => { closeSheet(); nav('wallet'); setTimeout(() => nav._openTopup?.(), 350) } }, 'Top up'),
        plan.id !== 'starter' ? el('button', { class: 'btn danger', onclick: () => cancelSub(plan) }, 'Cancel plan') : null,
      ) : el('div', { class: 'detail-actions' },
        el('button', { class: 'btn gold block', onclick: () => { closeSheet(); switchPlan(plan) } }, plan.pricePxc ? 'Subscribe' : 'Switch'),
      ),
    )
    openSheet({ title: 'Card rights', body })
  }

  function cancelSub(plan) {
    confirmSheet({
      title: 'Cancel subscription',
      lines: [
        `Your <b>${plan.name}</b> perks end immediately.`,
        'You will fall back to Pixel Starter limits.',
        'Card balance stays on the card.',
      ],
      confirmLabel: 'Cancel plan',
      danger: true,
      onConfirm: () => {
        commit((s) => {
          s.plan = 'starter'
          s.nextBilling = null
          logActivity('sub', `Cancelled ${plan.name}`, '→ Starter')
        })
        closeSheet()
        toast('Plan cancelled — now on Pixel Starter')
        nav('cards')
      },
    })
  }

  function rightsTable(r, state) {
    const line = (k, v) => el('div', { class: 'rights-line' }, el('span', {}, k), el('b', {}, v))
    return el('div', { class: 'rights-table' },
      line('Max single purchase', r.maxPurchasePxc === Infinity ? 'Unlimited' : `${fmtPxc(r.maxPurchasePxc)} · ${fmtLocal(r.maxPurchasePxc, state.country)}`),
      line('Max car price', r.maxCarPxc === Infinity ? 'Unlimited' : fmtPxc(r.maxCarPxc)),
      line('Max skin price', r.maxSkinPxc === Infinity ? 'Unlimited' : fmtPxc(r.maxSkinPxc)),
      line('Gem buying', r.buyGems === 'all' ? 'All gemstones' : r.buyGems.length ? r.buyGems.map(cap).join(', ') : 'None'),
      line('Gold bars', r.buyGold === true ? 'All mints & weights' : r.buyGold ? `Up to ${r.buyGold}` : 'None'),
      line('Arcade tokens', r.buyArc ? 'Buy & convert' : 'Earn only'),
      line('Mint editions', r.collectibles ? 'Allowed' : 'Locked'),
      line('Cashback', r.cashback ? `${Math.round(r.cashback * 100)}%` : 'None'),
      line('Match discount', r.matchDiscount ? `${Math.round(r.matchDiscount * 100)}% off entries` : 'None'),
      line('Daily tickets', `3 + ${r.bonusTickets}`),
      line('Monthly allowance', r.allowance ? allowanceLabel(r.allowance) : 'None'),
    )
  }

  function allowanceLabel(a) {
    const parts = []
    for (const [g, q] of Object.entries(a.gems || {})) parts.push(`${q} ${cap(g)}`)
    if (a.arc) parts.push(`${a.arc} ⬡`)
    return parts.join(' + ') || '—'
  }
  const cap = (s) => s[0].toUpperCase() + s.slice(1)

  // monthly billing tick
  function checkBilling() {
    const state = getState()
    if (!state.nextBilling || state.plan === 'starter') return
    const plan = PLANS.find((p) => p.id === state.plan)
    if (!plan || plan.pricePxc <= 0) return
    if (Date.now() < state.nextBilling) return
    const afford = (state.cardBalances[state.plan] || 0) + state.wallet.pxc >= plan.pricePxc
    commit((s) => {
      if (afford) {
        const fromCard = Math.min(s.cardBalances[s.plan], plan.pricePxc)
        s.cardBalances[s.plan] -= fromCard
        s.wallet.pxc -= (plan.pricePxc - fromCard)
        logActivity('sub', `${plan.name} monthly billing`, `-${fmtPxc(plan.pricePxc, { symbol: false })} ◈`)
        if (plan.rights.allowance) {
          const al = plan.rights.allowance
          for (const [g, q] of Object.entries(al.gems || {})) s.wallet.gems[g] = (s.wallet.gems[g] || 0) + q
          if (al.arc) s.wallet.arc += al.arc
        }
      } else {
        s.plan = 'starter'
        s.nextBilling = null
        logActivity('sub', `${plan.name} payment failed → Starter`, 'auto')
      }
      s.nextBilling = (s.plan === 'starter') ? null : Date.now() + 30 * 86400_000
    })
    toast(afford ? `${plan.name} renewed · perks topped up` : 'Payment failed — moved to Starter', affix(afford))
  }
  const affix = (ok) => (ok ? 'good' : 'bad')

  return {
    id: 'cards',
    root,
    onShow() {
      checkBilling()
      const state = getState()
      renderStatus(state)
      renderList(state)
    },
    refresh() {
      const state = getState()
      renderStatus(state)
      renderList(state)
    },
    dispose() {},
  }
}
