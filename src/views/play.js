// Play: daily login rewards, free tickets, matches with entry costs.
import { el, clear, icon, toast, confirmSheet, openSheet, closeSheet } from '../ui/dom.js'
import { getState, commit, logActivity, canAfford, spend, currentPlan } from '../state.js'
import { fmtPxc, fmtLocal, costLabel, costToPxc, gemName } from '../currency.js'
import { MATCHES, DAILY, PLANS } from '../data/catalog.js'
import { ref } from '../assets.js'

function today() { return new Date().toISOString().slice(0, 10) }

/** Match entries use {type,amount}; wallet costs use {cur,amount} — adapt. */
function asCost(e) { return { cur: e.type, amount: e.amount } }

export function createPlay(nav) {
  const root = el('section', { class: 'view', id: 'view-play' })

  const dailySec = el('div', { class: 'section' })
  const ticketSec = el('div', { class: 'section', style: { paddingTop: '0' } })
  const matchSec = el('div', { class: 'section' })
  root.append(dailySec, ticketSec, matchSec)

  // ── daily login ──────────────────────────────────────────────────────────
  function renderDaily(state) {
    const claimed = state.play.dailyClaimed
    const streak = state.play.streak
    const nextIdx = claimed ? (streak - 1 + 7) % 7 : streak % 7
    const reward = DAILY[nextIdx]

    clear(dailySec).append(
      el('div', { class: 'section-head' },
        el('h2', { class: 'section-title' }, 'Daily login'),
        el('span', { class: 'section-sub' }, claimed ? 'claimed today' : 'ready to claim'),
      ),
      el('div', { class: 'card glow-card' },
        el('div', { class: 'daily-card' },
          el('div', { class: 'row-ico', style: { width: '52px', height: '52px', fontSize: '24px', background: 'rgba(233,185,73,0.14)', borderColor: 'rgba(233,185,73,0.35)' } }, '🎁'),
          el('div', { class: 'grow' },
            el('div', { class: 'bold' }, claimed ? 'Come back tomorrow' : `${reward.label} reward`),
            el('div', { class: 'small muted' }, claimed
              ? `Streak ${streak}/7 · tickets refresh daily`
              : `${fmtPxc(reward.pxc)} + ${reward.tickets} free match tickets${reward.arc ? ` + ${reward.arc} ⬡` : ''}${reward.gem ? ` + 1 ${gemName(reward.gem)}` : ''}`),
          ),
          claimed
            ? el('span', { class: 'tag jade' }, '✓ Done')
            : el('button', { class: 'play-btn', onclick: claimDaily }, 'Claim'),
        ),
        el('div', { class: 'daily-streak' },
          DAILY.map((d, i) => {
            const done = i < (claimed ? streak : streak)
            const isToday = i === nextIdx && !claimed
            return el('div', { class: `day-dot ${done ? 'done' : ''} ${isToday ? 'today' : ''}` },
              el('b', {}, d.pxc),
              `Day ${i + 1}`,
            )
          }),
        ),
      ),
    )
  }

  function claimDaily() {
    const state = getState()
    if (state.play.dailyClaimed) return toast('Already claimed today')
    const idx = state.play.streak % 7
    const reward = DAILY[idx]
    const plan = currentPlan()
    const bonus = plan.rights.bonusTickets
    commit((s) => {
      s.play.dailyClaimed = true
      s.play.streak = (s.play.streak + 1) % 8 === 0 ? 1 : s.play.streak + 1
      if (s.play.streak > 7) s.play.streak = 1
      s.play.tickets = reward.tickets + bonus
      s.play.ticketsDay = today()
      s.wallet.pxc += reward.pxc
      if (reward.arc) s.wallet.arc += reward.arc
      if (reward.gem) s.wallet.gems[reward.gem] = (s.wallet.gems[reward.gem] || 0) + 1
      logActivity('daily', `Daily login · ${reward.label}`, `+${fmtPxc(reward.pxc, { symbol: false })} ◈ · ${reward.tickets + bonus} tickets`)
    })
    toast(`+${fmtPxc(reward.pxc)} · ${reward.tickets + bonus} tickets`, 'good')
    render()
  }

  // ── tickets ──────────────────────────────────────────────────────────────
  function renderTickets(state) {
    const plan = currentPlan()
    clear(ticketSec).append(
      el('div', { class: 'ticket-strip' },
        icon('ticket', 26),
        el('div', { class: 'grow' },
          el('div', { class: 'ticket-count' }, `${state.play.tickets} tickets`),
          el('div', { class: 'small muted' }, `Free entries · ${plan.name} grants 3 + ${plan.rights.bonusTickets} daily`),
        ),
        el('button', { class: 'btn solid small', onclick: () => nav('cards') }, 'Get more'),
      ),
    )
  }

  // ── matches ──────────────────────────────────────────────────────────────
  function renderMatches(state) {
    const rights = currentPlan().rights
    clear(matchSec).append(
      el('div', { class: 'section-head' },
        el('h2', { class: 'section-title' }, 'Matches'),
        el('span', { class: 'section-sub' }, 'entry cost per race'),
      ),
      el('div', { class: 'banner-strip', style: { margin: '0 0 12px' } },
        el('img', { src: ref.elite, alt: 'Featured' }),
        el('div', { class: 'bs-fade' },
          el('span', { class: 'tag violet' }, 'Featured'),
          el('h4', {}, 'Sovereign Cup weekend'),
          el('p', {}, '500 PXC entry · 980 PXC + Sapphire for the winner.'),
        ),
      ),
      el('div', { class: 'rows' },
        MATCHES.map((m) => {
          const freeTicketUsable = state.play.tickets > 0 && m.ticketOk
          const entryLabel = m.entry.type === 'free' ? 'Free' : costLabel(asCost(m.entry))
          const afford = m.entry.type === 'free' || canAfford(state, asCost(m.entry))
          const rightsOk = entryRightsOk(m, rights)
          const rewardTxt = rewardSummary(m)
          return el('div', { class: 'row match-row' },
            el('div', { class: 'row-ico', style: tierColor(m.tier) }, icon('play', 18)),
            el('div', { class: 'row-main' },
              el('div', { class: 'flex', style: { gap: '7px' } },
                el('span', { class: 'row-title' }, m.name),
                el('span', { class: `tag ${tierTag(m.tier)} match-tier` }, m.tier),
              ),
              el('div', { class: 'row-sub' }, m.blurb),
              el('div', { class: 'match-reward' }, `Win: ${rewardTxt}`),
            ),
            el('div', { class: 'row-end', style: { display: 'flex', flexDirection: 'column', gap: '6px', alignItems: 'flex-end' } },
              el('span', { class: 'cost-badge', style: { fontSize: '11px' } }, entryLabel),
              el('button', {
                class: `play-btn ${freeTicketUsable && m.entry.type !== 'free' ? 'free' : ''}`,
                disabled: !rightsOk || (!afford && !freeTicketUsable),
                onclick: () => playMatch(m, freeTicketUsable),
              }, !rightsOk ? 'Locked' : freeTicketUsable && m.entry.type !== 'free' ? 'Use ticket' : 'Enter'),
            ),
          )
        }),
      ),
      state.play.history.length
        ? el('div', { class: 'section-head mt16' },
            el('h2', { class: 'section-title' }, 'Recent results'),
            el('span', { class: 'section-sub' }, `${state.play.history.length} played`),
          )
        : null,
      state.play.history.length
        ? el('div', { class: 'rows' }, state.play.history.slice(0, 5).map((h) => {
            const m = MATCHES.find((x) => x.id === h.match)
            return el('div', { class: 'row', style: { cursor: 'default' } },
              el('div', { class: 'row-ico', style: h.win ? { background: 'rgba(62,207,142,0.14)', color: '#3ecf8e' } : { background: 'rgba(239,68,99,0.12)', color: '#ef4463' } }, h.win ? icon('check', 16) : '–'),
              el('div', { class: 'row-main' },
                el('div', { class: 'row-title' }, m?.name || h.match),
                el('div', { class: 'row-sub' }, new Date(h.ts).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })),
              ),
              el('div', { class: 'row-end' },
                el('div', { class: `act-amount ${h.win ? 'plus' : 'minus'}` }, h.label),
              ),
            );
          }))
        : null,
    )
  }

  function entryRightsOk(m, rights) {
    if (m.entry.type.startsWith('gem:')) {
      const g = m.entry.type.slice(4)
      return rights.buyGems === 'all' || (Array.isArray(rights.buyGems) && rights.buyGems.includes(g))
    }
    if (m.entry.type === 'pxc') return m.entry.amount <= rights.maxPurchasePxc
    return true
  }

  function rewardSummary(m) {
    const parts = []
    if (m.win.pxc) parts.push(`${fmtPxc(m.win.pxc)}`)
    if (m.win.arc) parts.push(`${m.win.arc} ⬡`)
    if (m.win.gemJade) parts.push(`${m.win.gemJade} Jade`)
    if (m.win.gemRuby) parts.push(`${m.win.gemRuby} Ruby`)
    if (m.win.gemSapphire) parts.push(`${m.win.gemSapphire} Sapphire`)
    if (m.bonus) {
      const b = m.bonus
      const bParts = []
      if (b.amber) bParts.push(`${b.amber} Amber`)
      if (b.arc) bParts.push(`${b.arc} ⬡`)
      if (b.gemSapphire) bParts.push(`${b.gemSapphire} Sapphire`)
      if (bParts.length) parts.push(`${Math.round(b.chance * 100)}% ${bParts.join(' + ')}`)
    }
    return parts.join(' · ') || '—'
  }

  const REWARD_LABEL = (key, val) => {
    if (key === 'pxc') return `+${fmtPxc(val)}`
    if (key === 'arc') return `+${val} ⬡`
    if (key === 'amber') return `+${val} Amber`
    if (key === 'gemJade') return `+${val} Jade`
    if (key === 'gemRuby') return `+${val} Ruby`
    if (key === 'gemSapphire') return `+${val} Sapphire`
    return `+${val} ${key}`
  }

  function tierColor(tier) {
    const map = {
      Rookie: 'background:rgba(62,207,142,0.13);color:#3ecf8e',
      Ranked: 'background:rgba(91,140,255,0.14);color:#5b8cff',
      Pro: 'background:rgba(233,185,73,0.14);color:#e9b949',
      Elite: 'background:rgba(176,123,255,0.15);color:#b07bff',
    }
    return map[tier] || ''
  }
  function tierTag(tier) {
    const map = { Rookie: 'jade', Ranked: 'blue', Pro: 'gold', Elite: 'violet' }
    return map[tier] || 'muted'
  }

  // ── playing a match ──────────────────────────────────────────────────────
  function playMatch(m, useTicket) {
    const state = getState()
    const rights = currentPlan().rights

    const entryCost = useTicket && m.entry.type !== 'free' ? null : m.entry
    if (entryCost && entryCost.type !== 'free' && !canAfford(state, asCost(entryCost))) {
      return toast('Not enough funds for the entry', 'bad')
    }

    const discount = rights.matchDiscount || 0
    const lines = [
      `<b>${m.name}</b> · ${m.tier} tier`,
      m.entry.type === 'free'
        ? 'Entry: <b>free</b>'
        : entryCost
          ? `Entry: <b>${costLabel(asCost(entryCost))}</b>${discount ? ` · −${Math.round(discount * 100)}% card discount` : ''}`
          : 'Entry: <b>free ticket</b> — 1 ticket will be used',
      `Win chance: <b>${Math.round(m.winRate * 100)}%</b>`,
      `Win payout: <b>${rewardSummary(m)}</b>`,
    ]
    confirmSheet({
      title: 'Enter match',
      lines,
      confirmLabel: 'Race now',
      onConfirm: () => executeMatch(m, useTicket),
    })
  }

  function executeMatch(m, useTicket) {
    const state = getState()
    // pay entry
    if (m.entry.type !== 'free') {
      if (useTicket && m.entry.type !== 'free') {
        commit((s) => { s.play.tickets -= 1 })
      } else {
        const rights = currentPlan().rights
        const discount = rights.matchDiscount || 0
        commit((s) => {
          if (discount > 0 && m.entry.type === 'pxc') {
            const off = Math.round(m.entry.amount * discount)
            const eff = { cur: 'pxc', amount: m.entry.amount - off }
            spend(eff)
            logActivity('match', `${m.name} entry (−${Math.round(discount * 100)}%)`, `-${fmtPxc(eff.amount, { symbol: false })} ◈`)
          } else {
            spend(asCost(m.entry))
            logActivity('match', `${m.name} entry`, `-${costLabel(asCost(m.entry))}`)
          }
        })
      }
    } else if (useTicket && m.entry.type === 'free') {
      // free matches don't consume tickets unless player wants — keep tickets for priced entries
    }

    const win = Math.random() < m.winRate
    const bonusWon = win && m.bonus && Math.random() < m.bonus.chance ? m.bonus : null

    const applyReward = (st, key, val, chips) => {
      if (key === 'pxc') st.wallet.pxc += val
      else if (key === 'arc') st.wallet.arc += val
      else if (key === 'amber') st.wallet.gems.amber = (st.wallet.gems.amber || 0) + val
      else if (key === 'gemJade') st.wallet.gems.jade = (st.wallet.gems.jade || 0) + val
      else if (key === 'gemRuby') st.wallet.gems.ruby = (st.wallet.gems.ruby || 0) + val
      else if (key === 'gemSapphire') st.wallet.gems.sapphire = (st.wallet.gems.sapphire || 0) + val
      else return
      chips.push(REWARD_LABEL(key, val))
    }

    const chips = []
    commit((st) => {
      if (win) {
        for (const [k, v] of Object.entries(m.win)) applyReward(st, k, v, chips)
        if (bonusWon) for (const [k, v] of Object.entries(bonusWon)) { if (k !== 'chance') applyReward(st, k, v, chips) }
        // cashback on win
        const r = currentPlan().rights
        if (r.cashback > 0 && m.entry.type === 'pxc') {
          const back = Math.round(m.entry.amount * r.cashback)
          if (back > 0) { st.wallet.pxc += back; chips.push(`+${back} cashback`) }
        }
      }
      st.play.history.unshift({
        match: m.id, win, ts: Date.now(),
        label: win ? chips.join(' ') : `−${m.entry.type === 'free' ? 'free' : costLabel(asCost(m.entry))}`,
      })
      st.play.history = st.play.history.slice(0, 20)
      logActivity('match', `${m.name} · ${win ? 'victory' : 'defeat'}`, win ? chips[0] || '+win' : 'entry lost')
    })

    showResult(m, win, chips)
    render()
  }

  function showResult(m, win, chips) {
    const overlay = el('div', { class: 'result-overlay' })
    const box = el('div', { class: 'result-box' })
    const rewardChips = win
      ? chips.map((c, i) => el('span', { class: `reward-chip ${i > 0 && c.includes('Jade') ? 'jade' : c.includes('⬡') ? 'blue' : ''}` }, c))
      : []

    box.append(
      el('div', { class: `result-coin ${win ? '' : 'lose'}` },
        el('div', { class: 'coin-face' }, win ? '◈' : '×'),
      ),
      el('div', { class: 'result-title' }, win ? 'Victory' : 'Defeat'),
      el('div', { class: 'result-sub' }, win ? `${m.name} — payout secured` : `${m.name} — better luck next race`),
      rewardChips.length ? el('div', { class: 'result-rewards' }, rewardChips) : null,
      el('button', { class: 'btn gold block mt16', onclick: () => overlay.remove() }, 'Continue'),
    )
    overlay.append(box)
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove() })
    document.body.append(overlay)
  }

  function render() {
    const state = getState()
    renderDaily(state)
    renderTickets(state)
    renderMatches(state)
  }

  return {
    id: 'play',
    root,
    onShow() { render() },
    refresh() { render() },
    dispose() {},
  }
}
