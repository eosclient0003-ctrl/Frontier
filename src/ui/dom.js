// Tiny DOM helpers: element builder, bottom sheets, toasts, icons.

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue
    if (k === 'class') node.className = v
    else if (k === 'html') node.innerHTML = v
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v)
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v)
    else if (k === 'data') for (const [dk, dv] of Object.entries(v)) node.dataset[dk] = dv
    else node.setAttribute(k, v === true ? '' : v)
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue
    node.append(child.nodeType ? child : document.createTextNode(child))
  }
  return node
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild)
  return node
}

// ── Toast ───────────────────────────────────────────────────────────────────
let toastTimer = null
export function toast(msg, kind = '') {
  let t = document.querySelector('.toast')
  if (!t) {
    t = el('div', { class: 'toast' })
    document.body.append(t)
  }
  t.textContent = msg
  t.className = `toast show ${kind}`
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400)
}

// ── Bottom sheet ────────────────────────────────────────────────────────────
let sheetEl = null
let sheetOnClose = null

export function openSheet({ title, body, wide = false, onClose = null }) {
  closeSheet()
  sheetOnClose = onClose
  const titleBar = el('div', { class: 'sheet-head' },
    el('div', { class: 'sheet-grab' }),
    title ? el('h3', { class: 'sheet-title' }, title) : null,
    el('button', { class: 'sheet-x', 'aria-label': 'Close', onclick: closeSheet }, '✕'),
  )
  sheetEl = el('div', { class: 'sheet-wrap', onclick: (e) => { if (e.target === sheetEl) closeSheet() } },
    el('div', { class: `sheet ${wide ? 'wide' : ''}` }, titleBar, el('div', { class: 'sheet-body' }, body)),
  )
  document.body.append(sheetEl)
  const thisSheet = sheetEl
  requestAnimationFrame(() => thisSheet?.classList.add('open'))
  return sheetEl
}

export function closeSheet() {
  if (!sheetEl) return
  const s = sheetEl
  sheetEl = null
  s.classList.remove('open')
  setTimeout(() => s.remove(), 220)
  if (sheetOnClose) { const fn = sheetOnClose; sheetOnClose = null; fn() }
}

export function sheetIsOpen() { return !!sheetEl }

// ── Confirm dialog ──────────────────────────────────────────────────────────
export function confirmSheet({ title, lines, confirmLabel = 'Confirm', danger = false, onConfirm }) {
  const body = el('div', { class: 'confirm' },
    lines.map((l) => el('p', { class: 'confirm-line' }, l)),
    el('div', { class: 'confirm-actions' },
      el('button', { class: 'btn ghost', onclick: closeSheet }, 'Cancel'),
      el('button', { class: `btn ${danger ? 'danger' : 'gold'}`, onclick: () => { closeSheet(); onConfirm() } }, confirmLabel),
    ),
  )
  openSheet({ title, body })
}

// ── Icons (inline SVG) ──────────────────────────────────────────────────────
const ICONS = {
  wallet: '<path d="M3 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7zm13 5.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM5 5V4a1 1 0 0 1 1-1h9"/>',
  vault: '<path d="M4 9l8-5 8 5v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V9zm4 3h8v2H8v-2zm0 4h5v2H8v-2z"/>',
  card: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 10h18M7 15h4"/>',
  shop: '<path d="M4 7h16l-1.2 12.2A2 2 0 0 1 16.8 21H7.2a2 2 0 0 1-2-1.8L4 7zm4 0a4 4 0 0 1 8 0"/>',
  play: '<path d="M8 5.5v13l11-6.5-11-6.5z"/>',
  gem: '<path d="M6 3h12l3 6-9 12L3 9l3-6zm-.6 6L12 20.5 18.6 9H5.4z"/>',
  coin: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M9.5 9.5h5M9.5 14.5h5" stroke-width="1.4"/>',
  bar: '<path d="M3 14l3-6h12l3 6v4H3v-4zm3.5-4L8 8h8l1.5 2"/>',
  token: '<path d="M12 3l7.5 4.3v8.6L12 20.2 4.5 15.9V7.3L12 3z"/>',
  car: '<path d="M4 16v-3.2L6 8h12l2 4.8V16h-2v2h-2v-2H8v2H6v-2H4zm3.2-6l-1 2.8h11.6l-1-2.8H7.2z"/>',
  skin: '<path d="M12 3l7 4v6c0 4-3 7-7 8-4-1-7-4-7-8V7l7-4zm0 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/>',
  ticket: '<path d="M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4V8zm10-1v14"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M3 9h18v3H3V9zm9 0V6M9 6a2.5 2.5 0 0 1 5 0c0 2-2.5 2-2.5 3m0 0c0 1-2.5 1-2.5-1 0-1.2 1.2-2 2.5-2z"/>',
  up: '<path d="M12 19V6m0 0l-5.5 5.5M12 6l5.5 5.5"/>',
  swap: '<path d="M7 8h13m0 0l-3.5-3.5M20 8l-3.5 3.5M17 16H4m0 0l3.5 3.5M4 16l3.5-3.5"/>',
  crown: '<path d="M4 18h16l-1.5-9-4.5 3.5L12 6l-4.5 6.5L4 9l-1.5 9H4z" transform="translate(1.5 0)"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  lock: '<rect x="5.5" y="11" width="13" height="9" rx="2"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.4 2.5 14.6 0 17M12 3.5c-2.5 2.4-2.5 14.6 0 17"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3.5l1.2 2.6 2.8-.6 1 2.7 2.7 1-.6 2.8 2.6 1.2-2.6 1.2.6 2.8-2.7 1-1 2.7-2.8-.6L12 20.5l-1.2-2.6-2.8.6-1-2.7-2.7-1 .6-2.8-2.6-1.2 2.6-1.2-.6-2.8 2.7-1 1-2.7 2.8.6L12 3.5z"/>',
  check: '<path d="M5 13l4.5 4.5L19 7"/>',
  bolt: '<path d="M13 3L5 14h6l-1.5 7L18 10h-6l1-7z"/>',
}

export function icon(name, size = 22) {
  const span = el('span', { class: `icon icon-${name}` })
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`
  return span
}
