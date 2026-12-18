// Frontier app shell: header, router, nav, boot.
import './styles.css'
import { el, clear, icon, openSheet, closeSheet, toast, confirmSheet } from './ui/dom.js'
import { getState, commit, subscribe, resetState } from './state.js'
import { COUNTRIES, PIECE_KG } from './data/countries.js'
import { fmtLocal, fmtUsd, pxcLocal, country } from './currency.js'
import { createWallet } from './views/wallet.js'
import { createVault } from './views/vault.js'
import { createCards } from './views/cards.js'
import { createShop } from './views/shop.js'
import { createPlay } from './views/play.js'

const app = document.getElementById('app')

// ── router ──────────────────────────────────────────────────────────────────
let currentId = 'wallet'
const views = {}

function nav(id, params = {}) {
  if (!views[id]) return
  const prev = views[currentId]
  if (prev && prev.id !== id) prev.onHide?.()
  currentId = id
  for (const v of Object.values(views)) v.root.classList.toggle('active', v.id === id)
  views[id].onShow?.(params)
  renderNav()
  window.scrollTo(0, 0)
  refreshBadges()
}
nav._goto = nav

// ── header ──────────────────────────────────────────────────────────────────
function buildHeader() {
  const countryBtn = el('button', { class: 'chip-btn', onclick: openCountrySheet })
  const refreshCountry = () => {
    const c = country(getState().country)
    clear(countryBtn).append(el('span', { class: 'flag' }, c.flag), el('span', {}, c.currency), icon('chev', 12))
  }
  refreshCountry()
  subscribe(refreshCountry)

  const header = el('header', { class: 'header' },
    el('div', { class: 'brand' },
      el('div', { class: 'brand-mark' }, '◆'),
      el('div', { class: 'brand-name' }, 'FRONTIER'),
    ),
    el('div', { class: 'header-right' },
      countryBtn,
      el('button', { class: 'icon-btn', 'aria-label': 'Settings', onclick: openSettings }, icon('gear', 17)),
    ),
  )
  return header
}

function openCountrySheet() {
  const state = getState()
  const body = el('div', {},
    el('p', { class: 'small muted', style: { marginBottom: '10px' } },
      `1 Pixel Coin = 1 piece of corn (0.25 kg) priced at retail in each country — your prices follow local corn.`),
    el('div', { class: 'rows' },
      COUNTRIES.map((c) => {
        const pxc = pxcLocal(c.code)
        return el('div', {
          class: `country-row ${state.country === c.code ? 'sel' : ''}`,
          onclick: () => {
            commit((s) => { s.country = c.code })
            closeSheet()
            toast(`Prices now shown in ${c.currency}`, 'good')
          },
        },
          el('span', { class: 'country-flag' }, c.flag),
          el('div', {},
            el('div', { class: 'country-name' }, c.name),
            el('div', { class: 'country-rate' }, `corn ${c.symbol}${formatNum(c.cornPerKg)}/kg · 1 PXC`),
          ),
          el('div', { class: 'country-pxc' }, `${c.symbol}${formatNum(pxc)}`, el('small', {}, fmtUsd(1) + ' ref')),
        )
      }),
    ),
  )
  openSheet({ title: 'Country & pricing', body })
}

function formatNum(n) {
  if (n >= 100) return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n).replace(/,/g, ' ')
  if (n >= 10) return n.toFixed(1)
  return n.toFixed(2)
}

function openSettings() {
  const state = getState()
  const body = el('div', {},
    el('div', { class: 'card tight', style: { marginBottom: '10px' } },
      el('div', { class: 'spread' },
        el('div', {},
          el('div', { class: 'bold' }, 'How pricing works'),
          el('div', { class: 'small muted mt8' },
            'Pixel Coin is pegged to one piece of corn (0.25 kg) at your local retail price. Gem, gold and token rates are fixed — no floating prices, no slippage. All conversions settle in PXC at the same fixed rates everywhere.'),
        ),
      ),
      el('div', { class: 'divider' }),
      el('div', { class: 'small muted' },
        `Current peg: 1 PXC = ${country(state.country).symbol}${formatNum(pxcLocal(state.country))} (${country(state.country).name}) · ref ${fmtUsd(1)}`),
    ),
    el('button', { class: 'btn solid block', onclick: openCountrySheet }, 'Change country'),
    el('button', { class: 'btn ghost block mt12', onclick: openSources }, 'Market data sources'),
    el('button', { class: 'btn danger block mt12', onclick: confirmReset }, 'Reset wallet progress'),
    el('p', { class: 'small muted center mt16', style: { fontSize: '11px' } },
      `Frontier · standalone test build · corn peg ${PIECE_KG} kg · prices researched 18 Dec 2026`),
  )
  openSheet({ title: 'Settings', body })
}

function openSources() {
  const body = el('div', {},
    el('p', { class: 'small muted' }, 'Every peg number in this build comes from public market data:'),
    el('div', { class: 'rows mt12' },
      COUNTRIES.map((c) => el('div', { class: 'row', style: { cursor: 'default', alignItems: 'flex-start' } },
        el('div', { class: 'row-ico' }, c.flag),
        el('div', { class: 'row-main' },
          el('div', { class: 'row-title' }, `${c.name} · ${c.currency}`),
          el('div', { class: 'row-sub', style: { whiteSpace: 'normal' } }, c.cornSource),
          el('div', { class: 'row-sub', style: { whiteSpace: 'normal', color: 'var(--muted2)' } }, c.fxSource),
        ),
      )),
    ),
    el('div', { class: 'card tight mt12' },
      el('div', { class: 'small' },
        el('b', {}, 'Gold spot '), 'Kitco / GoldPrice.com — $3,650 per troy ounce, 18 Dec 2026 (≈ $117.35/g), plus mint premiums.'),
      ),
    )
  openSheet({ title: 'Data sources', body })
}

function confirmReset() {
  confirmSheet({
    title: 'Reset progress',
    lines: ['All cards, gems, cars and match history will be wiped.', 'This cannot be undone.'],
    confirmLabel: 'Reset everything',
    danger: true,
    onConfirm: () => {
      resetState()
      closeSheet()
      nav('wallet')
      toast('Wallet reset to welcome state')
    },
  })
}

// ── nav bar ─────────────────────────────────────────────────────────────────
const NAV_ITEMS = [
  ['wallet', 'wallet', 'Wallet'],
  ['vault', 'vault', 'Vault'],
  ['cards', 'card', 'Cards'],
  ['shop', 'shop', 'Shop'],
  ['play', 'play', 'Play'],
]

function buildNav() {
  return el('nav', { class: 'nav' },
    NAV_ITEMS.map(([id, ic, label]) => el('button', {
      class: 'nav-item', data: { view: id },
      onclick: () => nav(id),
    }, icon(ic, 22), el('span', {}, label))),
  )
}

function renderNav() {
  document.querySelectorAll('.nav-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === currentId)
  })
}

function refreshBadges() {
  const state = getState()
  const playBtn = document.querySelector('.nav-item[data-view="play"]')
  if (!playBtn) return
  playBtn.querySelector('.nav-badge')?.remove()
  if (!state.play.dailyClaimed) {
    playBtn.append(el('span', { class: 'nav-badge' }, '!'))
  }
}

// ── boot ────────────────────────────────────────────────────────────────────
function boot() {
  try {
    app.append(buildHeader())

    const viewsRoot = el('div', { class: 'views' })
    views.wallet = createWallet(nav)
    views.vault = createVault(nav)
    views.cards = createCards(nav)
    views.shop = createShop(nav)
    views.play = createPlay(nav)
    for (const v of Object.values(views)) viewsRoot.append(v.root)
    app.append(viewsRoot)

    const navBar = buildNav()
    app.append(navBar)

    nav._openTopup = () => views.wallet.openTopup?.()

    subscribe(() => {
      views[currentId]?.refresh?.()
      refreshBadges()
    })

    nav('wallet')
  } catch (err) {
    console.error('Boot failed:', err)
    app.append(el('div', { class: 'empty', style: { paddingTop: '120px' } },
      icon('bolt', 30),
      el('p', {}, 'Something went wrong starting the wallet.'),
      el('p', { class: 'small', style: { marginTop: '8px', color: 'var(--muted2)' } }, String(err?.message || err)),
    ))
  } finally {
    setTimeout(() => document.getElementById('boot')?.classList.add('hide'), 350)
  }
}

boot()
