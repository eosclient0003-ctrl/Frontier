// Shop: cars and skins bought with different currencies, card-rights enforced.
import { el, clear, icon, openSheet, closeSheet, toast, confirmSheet } from '../ui/dom.js'
import { getState, commit, logActivity, canAfford, spend } from '../state.js'
import { fmtPxc, fmtLocal, costLabel, costToPxc, gemName } from '../currency.js'
import { CARS, SKINS, PLANS } from '../data/catalog.js'
import { carSvg } from '../ui/carArt.js'
import { ref } from '../assets.js'

export function createShop(nav) {
  const root = el('section', { class: 'view', id: 'view-shop' })

  const hero = el('div', { class: 'shop-hero' },
    el('img', { src: ref.pair, alt: 'Premium vehicles' }),
    el('div', { class: 'sh-overlay' },
      el('span', { class: 'tag gold' }, 'Garage'),
      el('h3', {}, 'Cars & skins'),
      el('p', {}, 'Every vehicle takes a different currency — PXC, gems, gold or tokens. Your card’s rights decide what you may buy.'),
    ),
  )

  const seg = el('div', { class: 'seg', style: { marginTop: '14px' } })
  const content = el('div', { class: 'section' })
  root.append(hero, seg, content)

  let tab = 'cars'
  let paint = '#3ecf8e' // preview paint for skins

  function renderSeg() {
    clear(seg).append(
      tabBtn('cars', 'Cars'), tabBtn('skins', 'Skins'), tabBtn('garage', `Garage (${getState().wallet.cars.length})`),
    )
  }
  function tabBtn(id, label) {
    return el('button', { class: tab === id ? 'active' : '', onclick: () => { tab = id; renderSeg(); render() } }, label)
  }

  function render() {
    const state = getState()
    clear(content)
    if (tab === 'cars') renderCars(state)
    else if (tab === 'skins') renderSkins(state)
    else renderGarage(state)
  }

  // ── rights check ─────────────────────────────────────────────────────────
  function rights(state) {
    return (PLANS.find((p) => p.id === state.plan) || PLANS[0]).rights
  }

  function blockedReason(state, cost, kind) {
    const r = rights(state)
    const pxc = costToPxc(cost)
    if (kind === 'car' && pxc > r.maxCarPxc) return `Your card limits cars to ${fmtPxc(r.maxCarPxc)}`
    if (kind === 'skin' && pxc > r.maxSkinPxc) return `Your card limits skins to ${fmtPxc(r.maxSkinPxc)}`
    if (pxc > r.maxPurchasePxc) return `Your card limits single purchases to ${fmtPxc(r.maxPurchasePxc)}`
    if (cost.cur.startsWith('gem:') && !(r.buyGems === 'all' || (Array.isArray(r.buyGems) && r.buyGems.includes(cost.cur.slice(4))))) {
      return `Your card can’t buy ${gemName(cost.cur.slice(4))}`
    }
    if (cost.cur.startsWith('gold:') && !r.buyGold) return 'Your card can’t buy with gold'
    if (cost.cur === 'arc' && !r.buyArc) return 'Your card can’t spend tokens in the shop'
    return null
  }

  // ── cars ─────────────────────────────────────────────────────────────────
  function renderCars(state) {
    const owned = new Set(state.wallet.cars)
    content.append(
      el('div', { class: 'section-head' },
        el('h2', { class: 'section-title' }, 'Vehicles'),
        el('span', { class: 'section-sub' }, '9 chassis · 5 currencies'),
      ),
      el('div', { class: 'item-grid' },
        CARS.map((car) => {
          const isOwned = owned.has(car.id)
          const reason = isOwned ? null : blockedReason(state, car.cost, 'car')
          const afford = canAfford(state, car.cost)
          return el('div', { class: `item-card ${isOwned ? 'owned' : ''}`, onclick: () => openCar(car) },
            isOwned ? el('span', { class: 'owned-tag tag jade' }, 'Owned') : null,
            el('div', { class: 'item-art', style: { background: artBg(car) } }, el('div', { html: carSvg(car.art, carColor(car)) })),
            el('div', { class: 'item-info' },
              el('div', { class: 'item-name' }, car.name),
              el('div', { class: 'item-class' }, `${car.class} · ${car.stats[0]} spd`),
              el('div', { class: 'item-cost' },
                el('span', { class: `cost-badge ${badgeClass(car.cost)}` }, costLabel(car.cost)),
                reason ? el('span', { class: 'tag muted', title: reason }, '🔒') : !afford ? el('span', { class: 'tag red' }, 'short') : null,
              ),
              el('div', { class: 'stat-bars' },
                car.stats.map((v) => el('div', { class: 'sb' }, el('i', { style: { width: `${v}%` } }))),
              ),
            ),
          )
        }),
      ),
    )
  }

  function carColor(car) {
    const map = {
      sprout: '#3ecf8e', drift: '#f0a13c', viper: '#2fbf84', cob: '#e0533f',
      arcph: '#5b8cff', stallion: '#ef4463', mintroyal: '#e9b949', phantom: '#25b878', sovereign: '#d9ecff',
    }
    return map[car.id] || '#8b90a0'
  }
  function artBg(car) {
    return `radial-gradient(130% 100% at 50% 0%, ${carColor(car)}22, transparent 65%)`
  }
  function badgeClass(cost) {
    if (cost.cur === 'arc') return 'alt'
    if (cost.cur.startsWith('gem:')) return 'gemc'
    if (cost.cur.startsWith('gold:')) return ''
    return ''
  }

  function openCar(car) {
    const state = getState()
    const isOwned = state.wallet.cars.includes(car.id)
    const reason = isOwned ? null : blockedReason(state, car.cost, 'car')
    const body = el('div', {},
      el('div', {
        style: {
          borderRadius: '16px', padding: '18px 10px', marginBottom: '14px',
          background: artBg(car), border: '1px solid var(--line)', display: 'grid', placeItems: 'center',
        },
      }, el('div', { style: { width: '250px' }, html: carSvg(car.art, carColor(car)) })),
      el('div', { class: 'spread' },
        el('div', {}, el('div', { class: 'bold', style: { fontSize: '18px' } }, car.name), el('div', { class: 'small muted' }, `${car.class} chassis`)),
        isOwned ? el('span', { class: 'tag jade' }, 'Owned') : el('span', { class: 'cost-badge ' + badgeClass(car.cost) }, costLabel(car.cost)),
      ),
      el('div', { class: 'mt12' },
        kvRow('Price', `${costLabel(car.cost)} · ${fmtLocal(costToPxc(car.cost), state.country)}`),
        kvRow('Speed / Grip / Style', car.stats.join(' · ')),
        kvRow('Card rights', reason || 'Allowed'),
        kvRow('Balance check', canAfford(state, car.cost) ? 'Funds available' : 'Not enough funds'),
      ),
      el('div', { class: 'detail-actions' },
        isOwned
          ? el('button', { class: 'btn ghost block' }, 'In your garage')
          : el('button', { class: 'btn gold block', disabled: !!reason || !canAfford(state, car.cost), onclick: () => buyCar(car) },
              reason ? 'Locked by card' : canAfford(state, car.cost) ? 'Buy vehicle' : 'Insufficient funds'),
      ),
      reason ? el('p', { class: 'small muted center mt12' }, reason) : null,
    )
    openSheet({ title: car.name, body })
  }

  function buyCar(car) {
    const state = getState()
    confirmSheet({
      title: 'Confirm purchase',
      lines: [
        `<b>${car.name}</b> · ${car.class}`,
        `Cost: <b>${costLabel(car.cost)}</b> (${fmtLocal(costToPxc(car.cost), state.country)})`,
        `Card: <b>${(PLANS.find((p) => p.id === state.plan) || {}).name}</b>`,
      ],
      confirmLabel: 'Buy car',
      onConfirm: () => {
        const s = getState()
        if (!canAfford(s, car.cost)) return toast('Funds changed — try again', 'bad')
        const reason = blockedReason(s, car.cost, 'car')
        if (reason) return toast(reason, 'bad')
        commit((st) => {
          spend(car.cost)
          st.wallet.cars.push(car.id)
          logActivity('buy', `Bought ${car.name}`, `-${costLabel(car.cost)}`)
          // cashback
          const r = (PLANS.find((p) => p.id === st.plan) || PLANS[0]).rights
          if (r.cashback > 0) {
            const back = Math.round(costToPxc(car.cost) * r.cashback)
            st.wallet.pxc += back
            logActivity('earn', `${Math.round(r.cashback * 100)}% card cashback`, `+${fmtPxc(back, { symbol: false })} ◈`)
          }
        })
        closeSheet()
        toast(`${car.name} delivered to your garage`, 'good')
        renderSeg(); render()
      },
    })
  }

  // ── skins ────────────────────────────────────────────────────────────────
  function renderSkins(state) {
    const owned = new Set(state.wallet.skins)
    content.append(
      el('div', { class: 'section-head' },
        el('h2', { class: 'section-title' }, 'Paint jobs'),
        el('span', { class: 'section-sub' }, 'apply to any owned car'),
      ),
      el('div', { class: 'item-grid' },
        SKINS.map((skin) => {
          const isOwned = owned.has(skin.id)
          const reason = isOwned ? null : blockedReason(state, skin.cost, 'skin')
          const afford = canAfford(state, skin.cost)
          const planLocked = skin.plan && state.plan !== skin.plan
          return el('div', { class: `item-card ${isOwned ? 'owned' : ''}`, onclick: () => openSkin(skin) },
            isOwned ? el('span', { class: 'owned-tag tag jade' }, 'Owned') : planLocked ? el('span', { class: 'owned-tag tag violet' }, 'Obsidian') : null,
            el('div', { class: 'skin-swatch', style: { background: `linear-gradient(135deg, ${skin.from}, ${skin.to})` } },
              el('div', { class: 'skin-gloss' }),
              el('div', { style: { width: '84%' }, html: carSvg('sport', skin.from, skin.to) }),
            ),
            el('div', { class: 'item-info' },
              el('div', { class: 'item-name' }, skin.name),
              el('div', { class: 'item-class' }, 'Universal finish'),
              el('div', { class: 'item-cost' },
                el('span', { class: `cost-badge ${badgeClass(skin.cost)}` }, costLabel(skin.cost)),
                reason && !isOwned ? el('span', { class: 'tag muted' }, '🔒') : !isOwned && !afford ? el('span', { class: 'tag red' }, 'short') : null,
              ),
            ),
          )
        }),
      ),
      el('div', { class: 'banner-strip', style: { margin: '18px 0 0' } },
        el('img', { src: ref.scatter, alt: 'Card rights' }),
        el('div', { class: 'bs-fade' },
          el('h4', {}, 'Some cards can’t buy some things'),
          el('p', {}, 'Locked items follow your card’s purchase rights — upgrade or switch cards to unlock.'),
        ),
      ),
    )
  }

  function openSkin(skin) {
    const state = getState()
    const isOwned = state.wallet.skins.includes(skin.id)
    const reason = isOwned ? null : blockedReason(state, skin.cost, 'skin')
    const body = el('div', {},
      el('div', {
        style: {
          borderRadius: '16px', padding: '22px 10px', marginBottom: '14px',
          background: `linear-gradient(135deg, ${skin.from}, ${skin.to})`, display: 'grid', placeItems: 'center',
        },
      }, el('div', { style: { width: '240px' }, html: carSvg('super', skin.from, skin.to) })),
      el('div', { class: 'spread' },
        el('div', { class: 'bold', style: { fontSize: '18px' } }, skin.name),
        isOwned ? el('span', { class: 'tag jade' }, 'Owned') : el('span', { class: `cost-badge ${badgeClass(skin.cost)}` }, costLabel(skin.cost)),
      ),
      el('div', { class: 'mt12' },
        kvRow('Price', `${costLabel(skin.cost)} · ${fmtLocal(costToPxc(skin.cost), state.country)}`),
        kvRow('Applies to', 'Any owned vehicle'),
        kvRow('Card rights', reason || 'Allowed'),
      ),
      el('div', { class: 'detail-actions' },
        isOwned
          ? el('button', { class: 'btn jade block', onclick: () => { closeSheet(); toast('Finish equipped', 'good') } }, 'Equip finish')
          : el('button', { class: 'btn gold block', disabled: !!reason || !canAfford(state, skin.cost), onclick: () => buySkin(skin) },
              reason ? 'Locked by card' : canAfford(state, skin.cost) ? 'Buy skin' : 'Insufficient funds'),
      ),
    )
    openSheet({ title: skin.name, body })
  }

  function buySkin(skin) {
    const state = getState()
    confirmSheet({
      title: 'Confirm purchase',
      lines: [`<b>${skin.name}</b> finish`, `Cost: <b>${costLabel(skin.cost)}</b> (${fmtLocal(costToPxc(skin.cost), state.country)})`],
      confirmLabel: 'Buy skin',
      onConfirm: () => {
        const s = getState()
        if (!canAfford(s, skin.cost)) return toast('Funds changed — try again', 'bad')
        const reason = blockedReason(s, skin.cost, 'skin')
        if (reason) return toast(reason, 'bad')
        commit((st) => {
          spend(skin.cost)
          st.wallet.skins.push(skin.id)
          logActivity('buy', `Bought skin · ${skin.name}`, `-${costLabel(skin.cost)}`)
          const r = (PLANS.find((p) => p.id === st.plan) || PLANS[0]).rights
          if (r.cashback > 0) {
            const back = Math.round(costToPxc(skin.cost) * r.cashback)
            st.wallet.pxc += back
            logActivity('earn', `${Math.round(r.cashback * 100)}% card cashback`, `+${fmtPxc(back, { symbol: false })} ◈`)
          }
        })
        closeSheet()
        toast('Finish added to your locker', 'good')
        renderSeg(); render()
      },
    })
  }

  // ── garage ───────────────────────────────────────────────────────────────
  function renderGarage(state) {
    const cars = CARS.filter((c) => state.wallet.cars.includes(c.id))
    const skins = SKINS.filter((s) => state.wallet.skins.includes(s.id))
    content.append(
      el('div', { class: 'section-head' },
        el('h2', { class: 'section-title' }, 'Your garage'),
        el('span', { class: 'section-sub' }, `${cars.length} cars · ${skins.length} finishes`),
      ),
      cars.length
        ? el('div', { class: 'item-grid' },
            cars.map((car) => el('div', { class: 'item-card owned' },
              el('div', { class: 'item-art', style: { background: artBg(car) } }, el('div', { html: carSvg(car.art, carColor(car)) })),
              el('div', { class: 'item-info' },
                el('div', { class: 'item-name' }, car.name),
                el('div', { class: 'item-class' }, car.class),
                el('button', { class: 'btn solid small block mt8', onclick: () => toast(`${car.name} selected`, 'good') }, 'Select'),
              ),
            )),
          )
        : el('div', { class: 'empty' }, icon('car', 26), el('p', {}, 'No vehicles yet — visit the shop.')),
      skins.length
        ? el('div', { class: 'mt16' },
            el('div', { class: 'section-head' }, el('h2', { class: 'section-title' }, 'Finishes')),
            el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '8px' } },
              skins.map((s) => el('button', {
                class: 'gem-cell',
                onclick: () => toast(`${s.name} equipped`, 'good'),
              },
                el('div', { style: { height: '34px', borderRadius: '9px', background: `linear-gradient(135deg, ${s.from}, ${s.to})`, marginBottom: '6px' } }),
                el('div', { class: 'gem-name' }, s.name),
              )),
            ),
          )
        : null,
    )
  }

  function kvRow(k, v) {
    return el('div', { class: 'kv' }, el('span', {}, k), el('b', {}, v))
  }

  return {
    id: 'shop',
    root,
    params: null,
    onShow(params = {}) {
      if (params.tab) tab = params.tab
      renderSeg()
      render()
    },
    refresh() { if (root.classList.contains('active') || true) { renderSeg(); render() } },
    dispose() {},
  }
}
