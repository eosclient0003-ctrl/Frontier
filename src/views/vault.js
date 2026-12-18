// Vault: 3D stage + holdings of coins, gemstones, gold bars and tokens.
import { el, clear, icon, openSheet, closeSheet, toast, confirmSheet } from '../ui/dom.js'
import { getState, commit, logActivity } from '../state.js'
import {
  fmtPxc, fmtLocal, fmtUsd, fmtAmount, country, costLabel, costToPxc,
  gemPricePxc, goldBarPricePxc,
} from '../currency.js'
import { GEMS, ARC, MINTS, BAR_WEIGHTS, COLLECTIBLES, GOLD_SPOT_USD_PER_G } from '../data/catalog.js'
import { VaultStage } from '../three/vaultScene.js'
import { ref } from '../assets.js'

export function createVault(nav) {
  const root = el('section', { class: 'view', id: 'view-vault' })

  const stats = el('div', { class: 'vault-stats', style: { paddingTop: '16px' } })
  const stageWrap = el('div', { class: 'stage tall' },
    el('div', { class: 'stage-tag' }, 'Vault'),
    el('div', { class: 'stage-hint' }, 'drag to rotate · tap the item'),
  )
  const seg = el('div', { class: 'seg', style: { marginTop: '4px' } })
  const content = el('div', { class: 'section' })

  root.append(stats, stageWrap, seg, content)

  let stage = null
  let activeTab = 'coins'
  let goldWeight = 10

  const TABS = [
    ['coins', 'Coins'], ['gems', 'Gems'], ['gold', 'Gold'], ['tokens', 'Tokens'],
  ]

  function renderSeg() {
    clear(seg).append(...TABS.map(([id, label]) =>
      el('button', { class: activeTab === id ? 'active' : '', onclick: () => { activeTab = id; renderSeg(); renderContent(); syncStage() } }, label),
    ))
  }

  function renderStats(state) {
    const w = state.wallet
    const gemCount = Object.values(w.gems).reduce((a, b) => a + b, 0)
    const goldG = w.bars.reduce((a, b) => a + b.grams, 0)
    const holdingsPxc = w.pxc + w.arc * ARC.pxcRate
      + Object.entries(w.gems).reduce((a, [id, q]) => a + (GEMS.find((g) => g.id === id)?.pricePxc || 0) * q, 0)
      + w.bars.reduce((a, b) => a + (b.valuePxc || 0), 0)
    clear(stats).append(
      vstat('Held value', fmtLocal(holdingsPxc, state.country), `${fmtUsd(holdingsPxc)} ref`),
      vstat('Pixel Coin', fmtPxc(w.pxc, { symbol: false }), fmtLocal(w.pxc, state.country)),
      vstat('Vault items', String(gemCount + w.bars.length + w.collectibles.length), `${gemCount} gems · ${w.bars.length} bars`),
    )
    void goldG
  }

  function vstat(label, val, sub) {
    return el('div', { class: 'vstat' },
      el('div', { class: 'vs-label' }, label),
      el('div', { class: 'vs-val' }, val),
      el('div', { class: 'vs-sub' }, sub),
    )
  }

  function syncStage() {
    if (!stage) return
    if (activeTab === 'coins') stage.show('coin')
    else if (activeTab === 'gems') stage.show('gem', { gemId: pickRichGem() })
    else if (activeTab === 'gold') stage.show('bar', { grams: goldWeight, mintId: 'pamp' })
    else stage.show('token')
  }

  function pickRichGem() {
    const s = getState()
    const owned = GEMS.filter((g) => (s.wallet.gems[g.id] || 0) > 0)
    if (owned.length) return owned[owned.length - 1].id
    return 'jade'
  }

  // ── tab content ──────────────────────────────────────────────────────────
  function renderContent() {
    const state = getState()
    clear(content)
    if (activeTab === 'coins') renderCoins(state)
    else if (activeTab === 'gems') renderGems(state)
    else if (activeTab === 'gold') renderGold(state)
    else renderTokens(state)
  }

  // Coins ──────────────────────────────────────────────────────────────────
  function renderCoins(state) {
    content.append(
      el('div', { class: 'card glow-card' },
        el('div', { class: 'spread' },
          el('div', {},
            el('div', { class: 'flex' }, el('span', { style: { fontSize: '20px' } }, '◈'), el('span', { class: 'bold' }, 'Pixel Coin')),
            el('div', { style: { fontSize: '30px', fontWeight: '750', letterSpacing: '-0.02em', marginTop: '6px' } }, fmtPxc(state.wallet.pxc)),
            el('div', { class: 'small muted' }, `${fmtLocal(state.wallet.pxc, state.country)} · ${fmtUsd(state.wallet.pxc)} ref`),
          ),
          el('span', { class: 'tag gold' }, 'Corn-pegged'),
        ),
        el('div', { class: 'divider' }),
        el('div', { class: 'spread small muted' },
          el('span', {}, `1 PXC = 1 piece of corn (0.25 kg)`),
          el('span', { class: 'bold gold-text' }, fmtLocal(1, state.country)),
        ),
        el('div', { class: 'detail-actions' },
          el('button', { class: 'btn gold', onclick: () => openConvert('pxc') }, el('span', {}, 'Convert'), icon('swap', 16)),
          el('button', { class: 'btn solid', onclick: () => nav('wallet') }, 'Top up'),
        ),
      ),
      el('div', { class: 'section-head mt16' },
        el('h2', { class: 'section-title' }, 'Mint editions'),
        el('span', { class: 'section-sub' }, 'collectible coins'),
      ),
      el('div', { class: 'collect-scroll' },
        COLLECTIBLES.map((c) => {
          const owned = state.wallet.collectibles.some((x) => x.id === c.id)
          return el('div', { class: 'collect-card', onclick: () => openCollectible(c) },
            el('img', { src: c.art, alt: c.name }),
            el('div', { class: 'collect-meta' },
              el('div', { class: 'collect-name' }, c.name),
              el('div', { class: 'collect-detail' }, c.detail),
              el('div', { class: 'collect-price' }, owned ? '✓ In vault' : `${fmtPxc(c.pricePxc)} · ${fmtLocal(c.pricePxc, state.country)}`),
            ),
          )
        }),
      ),
    )
  }

  function openCollectible(c) {
    const state = getState()
    const owned = state.wallet.collectibles.some((x) => x.id === c.id)
    const body = el('div', {},
      el('div', { class: 'detail-hero' }, el('img', { src: c.art, alt: c.name }), el('div', { class: 'dh-fade' })),
      el('div', { class: 'small muted' }, c.detail),
      el('div', { class: 'mt12' },
        row('Price', `${fmtPxc(c.pricePxc)} · ${fmtLocal(c.pricePxc, state.country)}`),
        row('Status', owned ? 'In your vault' : 'Available'),
      ),
      el('div', { class: 'detail-actions' },
        owned
          ? el('button', { class: 'btn ghost block', onclick: () => { closeSheet(); openConvert('pxc') } }, 'Convert instead')
          : el('button', { class: 'btn gold block', onclick: () => buyCollectible(c) }, 'Buy with PXC'),
      ),
    )
    openSheet({ title: c.name, body })
  }

  function buyCollectible(c) {
    const state = getState()
    const planRights = state.plan
    const rights = rightsOf(state)
    if (!rights.collectibles) {
      closeSheet()
      return toast('Your card can’t buy mint editions — upgrade for rights', 'bad')
    }
    if (state.cardBalances[planRights] + state.wallet.pxc < c.pricePxc) {
      return toast('Not enough PXC — top up first', 'bad')
    }
    confirmSheet({
      title: 'Buy mint edition',
      lines: [
        `<b>${c.name}</b>`,
        `Cost: <b>${fmtPxc(c.pricePxc)}</b> (${fmtLocal(c.pricePxc, state.country)})`,
        `Drawn from ${planName(state)} balance first.`,
      ],
      confirmLabel: 'Buy',
      onConfirm: () => {
        commit((s) => {
          const fromCard = Math.min(s.cardBalances[s.plan], c.pricePxc)
          s.cardBalances[s.plan] -= fromCard
          s.wallet.pxc -= (c.pricePxc - fromCard)
          s.wallet.collectibles.push({ id: c.id, pricePxc: c.pricePxc, ts: Date.now() })
          logActivity('buy', `Bought ${c.name}`, `-${fmtPxc(c.pricePxc, { symbol: false })} ◈`)
        })
        closeSheet()
        toast(`${c.name} added to vault`, 'good')
        refreshAll()
      },
    })
  }

  function rightsOf(s) {
    return (PLANS_BY_ID(s.plan) || {}).rights || {}
  }
  function PLANS_BY_ID(id) {
    return plansMap[id]
  }
  function planName(s) {
    return (plansMap[s.plan] || {}).name || 'card'
  }

  // Gems ────────────────────────────────────────────────────────────────────
  function renderGems(state) {
    content.append(
      el('div', { class: 'gem-grid' },
        GEMS.map((g) => {
          const qty = state.wallet.gems[g.id] || 0
          return el('button', { class: `gem-cell ${qty > 0 ? 'has' : ''}`, onclick: () => openGem(g) },
            el('div', { class: 'gem-orb', style: { background: `radial-gradient(circle at 32% 28%, #ffffffcc, ${g.color} 52%, ${shadeDown(g.color)})`, boxShadow: `0 4px 14px ${g.color}55` } }),
            el('div', { class: 'gem-name' }, g.name),
            el('div', { class: 'gem-qty' }, qty ? `×${qty}` : '—'),
          )
        }),
      ),
      el('div', { class: 'card mt16' },
        el('div', { class: 'spread' },
          el('div', { class: 'small' }, el('b', {}, 'Fixed conversions'), el('div', { class: 'muted small mt8' }, 'Gem prices never float — pegged in PXC, priced locally in your currency.')),
        ),
        el('div', { class: 'divider' }),
        ...GEMS.slice(0, 4).map((g) => el('div', { class: 'kv' },
          el('span', {}, `${g.name} · ${g.rarity}`),
          el('b', {}, `${fmtPxc(g.pricePxc)} · ${fmtLocal(g.pricePxc, state.country)}`),
        )),
        el('button', { class: 'btn ghost block mt12', onclick: () => openConvert('gem') }, 'Open converter'),
      ),
    )
  }

  function openGem(g) {
    const state = getState()
    const qty = state.wallet.gems[g.id] || 0
    const rights = rightsOf(state)
    const canBuy = rights.buyGems === 'all' || (Array.isArray(rights.buyGems) && rights.buyGems.includes(g.id))
    const body = el('div', {},
      el('div', { style: { display: 'grid', placeItems: 'center', padding: '18px 0 6px' } },
        el('div', { class: 'gem-orb', style: { width: '86px', height: '86px', background: `radial-gradient(circle at 32% 28%, #ffffffdd, ${g.color} 55%, ${shadeDown(g.color)})`, boxShadow: `0 12px 40px ${g.color}66` } }),
      ),
      el('div', { class: 'center' },
        el('div', { class: 'bold', style: { fontSize: '19px' } }, g.name),
        el('span', { class: `tag ${g.rarity === 'Mythic' ? 'violet' : g.rarity === 'Legendary' ? 'gold' : g.rarity === 'Epic' ? 'red' : 'jade'}`, style: { marginTop: '6px' } }, g.rarity),
      ),
      el('div', { class: 'mt16' },
        row('You hold', `${qty} ${g.name}`),
        row('Fixed price', `${fmtPxc(g.pricePxc)} · ${fmtLocal(g.pricePxc, state.country)}`),
        row('USD reference', fmtUsd(g.pricePxc)),
        row('Your card rights', canBuy ? 'Allowed' : 'Not allowed on this plan'),
      ),
      el('div', { class: 'detail-actions' },
        qty > 0 ? el('button', { class: 'btn ghost', onclick: () => { closeSheet(); openConvert('gem', g.id) } }, 'Convert') : null,
        el('button', { class: 'btn gold', disabled: !canBuy, onclick: () => buyGem(g) }, canBuy ? 'Buy gem' : 'Locked'),
      ),
    )
    openSheet({ title: `${g.name}`, body })
  }

  function buyGem(g) {
    const state = getState()
    const affordable = state.cardBalances[state.plan] + state.wallet.pxc >= g.pricePxc
    if (!affordable) return toast('Not enough PXC — top up first', 'bad')
    confirmSheet({
      title: `Buy ${g.name}`,
      lines: [
        `Cost: <b>${fmtPxc(g.pricePxc)}</b> (${fmtLocal(g.pricePxc, state.country)})`,
        `You will hold <b>${(state.wallet.gems[g.id] || 0) + 1}</b> ${g.name}.`,
      ],
      confirmLabel: 'Buy',
      onConfirm: () => {
        commit((s) => {
          const fromCard = Math.min(s.cardBalances[s.plan], g.pricePxc)
          s.cardBalances[s.plan] -= fromCard
          s.wallet.pxc -= (g.pricePxc - fromCard)
          s.wallet.gems[g.id] = (s.wallet.gems[g.id] || 0) + 1
          logActivity('buy', `Bought ${g.name}`, `-${fmtPxc(g.pricePxc, { symbol: false })} ◈`)
        })
        closeSheet()
        toast(`${g.name} acquired`, 'good')
        refreshAll()
      },
    })
  }

  // Gold ────────────────────────────────────────────────────────────────────
  function renderGold(state) {
    const spot = fmtUsd(GOLD_SPOT_USD_PER_G)
    content.append(
      el('div', { class: 'card tight' },
        el('div', { class: 'spread' },
          el('div', { class: 'small' }, el('b', {}, 'Gold spot'), el('div', { class: 'muted small' }, 'Kitco bid · 18 Dec 2026')),
          el('b', { class: 'gold-text' }, `${spot} / g`),
        ),
      ),
      el('div', { class: 'section-head mt16' },
        el('h2', { class: 'section-title' }, 'Mints'),
        el('span', { class: 'section-sub' }, 'pick a weight → tap mint'),
      ),
      el('div', { class: 'weight-chips', style: { margin: '0 0 10px', display: 'flex', gap: '6px' } },
        BAR_WEIGHTS.map((w) => el('button', { class: `wchip ${goldWeight === w.grams ? 'sel' : ''}`, onclick: () => { goldWeight = w.grams; renderContent(); syncStage() } }, w.label)),
      ),
      el('div', { class: 'mint-grid' },
        MINTS.map((m) => {
          const price = goldBarPricePxc(goldWeight, m.id)
          const held = state.wallet.bars.filter((b) => b.mint === m.id).reduce((a, b) => a + b.grams, 0)
          return el('div', { class: 'mint-row', onclick: () => openBar(m) },
            el('div', { class: 'mint-logo' }, m.short[0]),
            el('div', { class: 'row-main' },
              el('div', { class: 'row-title' }, m.short),
              el('div', { class: 'row-sub' }, `+${Math.round(m.premium * 100)}% mint premium${held ? ` · held ${fmtGrams(held)}` : ''}`),
            ),
            el('div', { class: 'row-end' },
              el('div', { class: 'row-val gold-text' }, fmtPxc(price, { symbol: false })),
              el('div', { class: 'row-val2' }, fmtLocal(price, state.country)),
            ),
            icon('chev', 16),
          )
        }),
      ),
      el('div', { class: 'section-head mt16' },
        el('h2', { class: 'section-title' }, 'Your bars'),
        el('span', { class: 'section-sub' }, `${state.wallet.bars.length} in vault`),
      ),
      state.wallet.bars.length
        ? el('div', { class: 'rows' }, state.wallet.bars.map((b) => {
            const m = MINTS.find((x) => x.id === b.mint)
            return el('div', { class: 'row', onclick: () => openSellBar(b) },
              el('div', { class: 'row-ico', style: { background: 'linear-gradient(135deg,#f7e3a1,#c08c28)', color: '#4a3208' } }, '▦'),
              el('div', { class: 'row-main' },
                el('div', { class: 'row-title' }, `${m?.short || 'Bar'} · ${fmtGrams(b.grams)}`),
                el('div', { class: 'row-sub' }, `Fine gold 999.9 · No. ${b.serial}`),
              ),
              el('div', { class: 'row-end' },
                el('div', { class: 'row-val' }, fmtPxc(b.valuePxc, { symbol: false })),
                el('div', { class: 'row-val2' }, fmtLocal(b.valuePxc, state.country)),
              ),
              icon('chev', 16),
            )
          }))
        : el('div', { class: 'empty' }, icon('bar', 26), el('p', {}, 'No bars yet — pick a mint above.')),
    )
  }

  const fmtGrams = (g) => (g >= 31 ? `${(g / 31.1035).toFixed(2)} oz` : `${+g.toFixed(2)} g`)

  function openBar(m) {
    const state = getState()
    const price = goldBarPricePxc(goldWeight, m.id)
    const label = goldWeight >= 31 ? `${(goldWeight / 31.1035).toFixed(1)} oz` : `${goldWeight} g`
    const rights = rightsOf(state)
    const maxG = rights.buyGold === true ? Infinity : rights.buyGold ? parseWeight(rights.buyGold) : 0
    const allowed = goldWeight <= maxG + 0.01
    const body = el('div', {},
      el('div', { style: { display: 'grid', placeItems: 'center', padding: '10px 0' } },
        el('div', { style: { width: '170px', height: '86px', borderRadius: '10px', background: 'linear-gradient(135deg,#ffe9a8,#e0ad3f 55%,#a67c2a)', boxShadow: '0 14px 34px rgba(233,185,73,0.28), inset 0 -8px 16px rgba(0,0,0,0.18)', display: 'grid', placeItems: 'center', color: '#5a3f0c', fontWeight: 800, fontSize: '20px', letterSpacing: '0.1em' } },
          `${m.short.toUpperCase()} · ${label}`),
      ),
      el('div', { class: 'mt12' },
        row('Weight', label),
        row('Purity', '999.9 fine gold'),
        row('Mint premium', `+${Math.round(m.premium * 100)}%`),
        row('Price', `${fmtPxc(price)} · ${fmtLocal(price, state.country)}`),
        row('Your card rights', rights.buyGold === false ? 'Not allowed' : allowed ? 'Allowed' : `Only up to ${rights.buyGold}`),
      ),
      el('div', { class: 'detail-actions' },
        el('button', { class: 'btn gold', disabled: !allowed, onclick: () => buyBar(m) }, allowed ? 'Buy bar' : 'Locked'),
      ),
    )
    openSheet({ title: `${m.name}`, body })
  }

  function parseWeight(w) {
    if (w === '10g') return 10
    if (w === '1g') return 1
    if (w === '100g') return 100
    return 0
  }

  function buyBar(m) {
    const state = getState()
    const price = goldBarPricePxc(goldWeight, m.id)
    if (state.cardBalances[state.plan] + state.wallet.pxc < price) return toast('Not enough PXC — top up first', 'bad')
    const label = goldWeight >= 31 ? `${(goldWeight / 31.1035).toFixed(1)} oz` : `${goldWeight} g`
    confirmSheet({
      title: 'Buy gold bar',
      lines: [
        `<b>${m.short} ${label}</b> · fine gold 999.9`,
        `Cost: <b>${fmtPxc(price)}</b> (${fmtLocal(price, state.country)})`,
      ],
      confirmLabel: 'Buy bar',
      onConfirm: () => {
        commit((s) => {
          const fromCard = Math.min(s.cardBalances[s.plan], price)
          s.cardBalances[s.plan] -= fromCard
          s.wallet.pxc -= (price - fromCard)
          s.wallet.bars.push({
            uid: 'B' + Date.now().toString(36).toUpperCase(),
            mint: m.id, grams: goldWeight, valuePxc: price,
            serial: String(Math.floor(Math.random() * 900000) + 100000),
          })
          logActivity('buy', `Bought ${m.short} ${label} bar`, `-${fmtPxc(price, { symbol: false })} ◈`)
        })
        closeSheet()
        toast('Bar secured in your vault', 'good')
        refreshAll()
        stage?.show('bar', { grams: goldWeight, mintId: m.id })
      },
    })
  }

  function openSellBar(b) {
    const state = getState()
    const m = MINTS.find((x) => x.id === b.mint)
    const label = fmtGrams(b.grams)
    confirmSheet({
      title: 'Sell gold bar',
      lines: [
        `<b>${m?.short} ${label}</b>`,
        `Convert back at fixed rate: <b>${fmtPxc(b.valuePxc)}</b> (${fmtLocal(b.valuePxc, state.country)})`,
      ],
      confirmLabel: 'Sell for PXC',
      onConfirm: () => {
        commit((s) => {
          const idx = s.wallet.bars.findIndex((x) => x.uid === b.uid)
          if (idx >= 0) s.wallet.bars.splice(idx, 1)
          s.wallet.pxc += b.valuePxc
          logActivity('sell', `Sold ${m?.short} ${label} bar`, `+${fmtPxc(b.valuePxc, { symbol: false })} ◈`)
        })
        closeSheet()
        toast('Bar sold — PXC credited', 'good')
        refreshAll()
      },
    })
    void state
  }

  // Tokens ──────────────────────────────────────────────────────────────────
  function renderTokens(state) {
    content.append(
      el('div', { class: 'card glow-card' },
        el('div', { class: 'spread' },
          el('div', {},
            el('div', { class: 'flex' }, el('span', { style: { fontSize: '20px' } }, '⬡'), el('span', { class: 'bold' }, 'Arcade Token')),
            el('div', { style: { fontSize: '30px', fontWeight: '750', letterSpacing: '-0.02em', marginTop: '6px' } }, fmtAmount(state.wallet.arc)),
            el('div', { class: 'small muted' }, `1 ⬡ = ${fmtPxc(ARC.pxcRate)} fixed · ${fmtLocal(ARC.pxcRate, state.country)}`),
          ),
          el('span', { class: 'tag blue' }, 'Earned in matches'),
        ),
        el('div', { class: 'detail-actions' },
          el('button', { class: 'btn gold', onclick: () => openConvert('arc') }, 'Convert'),
          el('button', { class: 'btn solid', onclick: () => nav('play') }, 'Earn more'),
        ),
      ),
      el('div', { class: 'banner-strip', style: { margin: '16px 0 0' }, onclick: () => nav('shop', { tab: 'skins' }) },
        el('img', { src: ref.tokens, alt: 'Arcade tokens' }),
        el('div', { class: 'bs-fade' },
          el('h4', {}, 'Spend tokens on skins'),
          el('p', {}, 'Arcade Tokens unlock carbon, violet and aurum finishes in the shop.'),
        ),
      ),
    )
  }

  // ── converter ────────────────────────────────────────────────────────────
  function openConvert(focus = 'pxc', preselectGem = null) {
    const state = getState()
    let mode = 'buy' // buy assets with PXC | sell assets to PXC
    let target = focus === 'pxc' ? 'gem:jade' : focus === 'arc' ? 'arc' : focus === 'gem' ? `gem:${preselectGem || 'jade'}` : 'gold'
    let amount = 1
    let goldMint = 'pamp'

    const body = el('div', {})
    const wrap = openSheet({ title: 'Convert', body })

    function targetPricePxc(t, amt) {
      if (t === 'arc') return amt * ARC.pxcRate
      if (t.startsWith('gem:')) return gemPricePxc(t.slice(4)) * amt
      if (t === 'gold') return goldBarPricePxc(10, goldMint) * amt
      return 0
    }

    function render() {
      const s = getState()
      clear(body)
      const seg1 = el('div', { class: 'seg', style: { margin: '0 0 14px' } },
        el('button', { class: mode === 'buy' ? 'active' : '', onclick: () => { mode = 'buy'; render() } }, 'Buy with PXC'),
        el('button', { class: mode === 'sell' ? 'active' : '', onclick: () => { mode = 'sell'; render() } }, 'Sell to PXC'),
      )

      const targets = ['gem:jade', 'gem:ruby', 'gem:emerald', 'gem:diamond', 'arc', 'gold']
      const chips = el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '14px' } },
        targets.map((t) => el('button', {
          class: `wchip ${target === t ? 'sel' : ''}`,
          onclick: () => { target = t; amount = 1; render() },
        }, t === 'arc' ? '⬡ ARC' : t === 'gold' ? '▦ Gold 10g' : t.slice(4)[0].toUpperCase() + t.slice(5)),
        ),
      )

      const maxSell = mode === 'sell'
        ? target === 'arc' ? s.wallet.arc
          : target === 'gold' ? s.wallet.bars.filter((b) => b.grams >= 9.99).length
          : (s.wallet.gems[target.slice(4)] || 0)
        : Math.floor((s.cardBalances[s.plan] + s.wallet.pxc) / Math.max(1, targetPricePxc(target, 1)))

      const priceEach = target === 'gold' ? goldBarPricePxc(10, goldMint) : targetPricePxc(target, 1)
      const total = mode === 'buy' ? targetPricePxc(target, amount) : targetPricePxc(target, amount)

      const sides = el('div', { class: 'flex', style: { alignItems: 'stretch', gap: '8px' } },
        el('div', { class: 'conv-side' },
          el('div', { class: 'cs-label' }, mode === 'buy' ? 'You pay' : 'You sell'),
          el('div', { class: 'cs-val' }, mode === 'buy' ? fmtPxc(total, { symbol: false }) : `${fmtAmount(amount)} ${target === 'arc' ? '⬡' : target === 'gold' ? 'bar' : '◆'}`),
          el('div', { class: 'small muted' }, mode === 'buy' ? fmtLocal(total, s.country) : fmtUsd(total)),
        ),
        el('div', { class: 'conv-arrow' }, '→'),
        el('div', { class: 'conv-side' },
          el('div', { class: 'cs-label' }, mode === 'buy' ? 'You receive' : 'You get'),
          el('div', { class: 'cs-val' }, mode === 'buy' ? `${fmtAmount(amount)} ${labelFor(target)}` : fmtPxc(total, { symbol: false })),
          el('div', { class: 'small muted' }, mode === 'buy' ? fmtUsd(total) : fmtLocal(total, s.country)),
        ),
      )

      const stepper = el('div', { class: 'spread mt16' },
        el('button', { class: 'btn solid small', onclick: () => { amount = Math.max(1, amount - stepFor(target)); render() } }, '−'),
        el('div', { class: 'center' },
          el('div', { class: 'small muted' }, `Amount · max ${fmtAmount(Math.max(0, maxSell))}`),
          el('div', { class: 'bold', style: { fontSize: '20px' } }, `${fmtAmount(amount)} ${labelFor(target)}`),
          el('div', { class: 'small muted' }, `@ ${fmtPxc(priceEach)} each`),
        ),
        el('button', { class: 'btn solid small', onclick: () => { amount = Math.min(Math.max(1, maxSell), amount + stepFor(target)); render() } }, '+'),
      )

      const confirmBtn = el('button', {
        class: 'btn gold block mt16',
        onclick: () => doConvert(),
      }, mode === 'buy' ? `Convert ${fmtPxc(total)}` : `Sell for ${fmtPxc(total)}`)
      if (mode === 'buy' && total > s.cardBalances[s.plan] + s.wallet.pxc) confirmBtn.disabled = true
      if (mode === 'sell' && amount > maxSell) confirmBtn.disabled = true

      body.append(
        seg1, chips, sides, stepper, confirmBtn,
        el('p', { class: 'small muted center mt12', style: { fontSize: '11px' } }, 'Fixed rates — no slippage, no spread. Pegged to corn & spot gold.'),
      )
    }

    function stepFor(t) { return t === 'gold' ? 1 : t === 'arc' ? 10 : 1 }

    function labelFor(t) {
      if (t === 'arc') return '⬡'
      if (t === 'gold') return '10g bar'
      const g = GEMS.find((x) => x.id === t.slice(4))
      return g ? g.name : t
    }

    function doConvert() {
      const s = getState()
      const total = targetPricePxc(target, amount)
      if (mode === 'buy') {
        if (s.cardBalances[s.plan] + s.wallet.pxc < total) return toast('Not enough PXC', 'bad')
        commit((st) => {
          const fromCard = Math.min(st.cardBalances[st.plan], total)
          st.cardBalances[st.plan] -= fromCard
          st.wallet.pxc -= (total - fromCard)
          if (target === 'arc') st.wallet.arc += amount
          else if (target.startsWith('gem:')) st.wallet.gems[target.slice(4)] = (st.wallet.gems[target.slice(4)] || 0) + amount
          else if (target === 'gold') st.wallet.bars.push({
            uid: 'B' + Date.now().toString(36).toUpperCase(), mint: goldMint, grams: 10,
            valuePxc: goldBarPricePxc(10, goldMint), serial: String(Math.floor(Math.random() * 900000) + 100000),
          })
          logActivity('convert', `Converted → ${labelFor(target)}`, `-${fmtPxc(total, { symbol: false })} ◈`)
        })
        toast(`Received ${fmtAmount(amount)} ${labelFor(target)}`, 'good')
      } else {
        commit((st) => {
          if (target === 'arc') st.wallet.arc -= amount
          else if (target.startsWith('gem:')) st.wallet.gems[target.slice(4)] -= amount
          else if (target === 'gold') {
            const idx = st.wallet.bars.findIndex((b) => b.grams >= 9.99)
            if (idx >= 0) st.wallet.bars.splice(idx, 1)
          }
          st.wallet.pxc += total
          logActivity('sell', `Sold ${fmtAmount(amount)} ${labelFor(target)}`, `+${fmtPxc(total, { symbol: false })} ◈`)
        })
        toast(`Credited ${fmtPxc(total)}`, 'good')
      }
      closeSheet()
      refreshAll()
    }

    render()
    return wrap
  }

  function row(k, v) {
    return el('div', { class: 'kv' }, el('span', {}, k), el('b', {}, v))
  }

  function shadeDown(hex) {
    const h = hex.replace('#', '')
    const n = parseInt(h, 16)
    const r = Math.max(0, ((n >> 16) & 255) - 70)
    const g = Math.max(0, ((n >> 8) & 255) - 70)
    const b = Math.max(0, (n & 255) - 70)
    return `rgb(${r},${g},${b})`
  }

  function refreshAll() {
    renderStats(getState())
    renderContent()
  }

  // imports for plan map (avoid cycles)
  const plansMap = Object.fromEntries(
    (require_plans()).map((p) => [p.id, p]),
  )

  return {
    id: 'vault',
    root,
    params: null,
    onShow(params = {}) {
      if (params.tab) { activeTab = params.tab; renderSeg() }
      if (!stage) {
        try {
          stage = new VaultStage(stageWrap, { onPick: () => {} })
        } catch (err) {
          console.warn('3D vault stage unavailable:', err)
          stageWrap.append(el('div', { class: 'empty' }, el('p', {}, '3D preview unavailable on this device.')))
        }
      }
      renderStats(getState())
      renderSeg()
      renderContent()
      syncStage()
      if (params.convert) setTimeout(() => openConvert('pxc'), 250)
    },
    refresh() {
      renderStats(getState())
      renderContent()
    },
    dispose() { stage?.dispose(); stage = null },
  }
}

// lazy import of PLANS without top-level cycle concerns
import { PLANS } from '../data/catalog.js'
function require_plans() { return PLANS }
