// Headless render test: boots every view in jsdom and drives key interactions.
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', { url: 'http://localhost/' })
const { window } = dom
for (const k of ['document', 'window', 'navigator', 'HTMLElement', 'Node', 'Event', 'CustomEvent', 'getComputedStyle']) {
  try { globalThis[k] = window[k] }
  catch {
    Object.defineProperty(globalThis, k, { value: window[k], configurable: true, writable: true })
  }
}
globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16)
globalThis.cancelAnimationFrame = (id) => clearTimeout(id)
globalThis.devicePixelRatio = 1
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}

const ROOT = new URL('../src/', import.meta.url).href
let pass = 0, fail = 0
const ok = (c, m) => { c ? (pass++, console.log('  ✓', m)) : (fail++, console.log('  ✗ FAIL:', m)) }
const clickText = (root, text, tag = 'button') => {
  const nodes = [...root.querySelectorAll(tag)]
  const n = nodes.find((x) => x.textContent.trim().includes(text))
  if (!n) throw new Error(`no <${tag}> with text "${text}"`)
  n.click()
  return n
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const { createWallet } = await import(ROOT + 'views/wallet.js')
const { createVault } = await import(ROOT + 'views/vault.js')
const { createCards } = await import(ROOT + 'views/cards.js')
const { createShop } = await import(ROOT + 'views/shop.js')
const { createPlay } = await import(ROOT + 'views/play.js')
const { getState, commit } = await import(ROOT + 'state.js')

console.log('\n── mount all views ──')
const navLog = []
const nav = (id, params) => { navLog.push([id, params]); }
const views = {
  wallet: createWallet(nav), vault: createVault(nav), cards: createCards(nav),
  shop: createShop(nav), play: createPlay(nav),
}
for (const v of Object.values(views)) {
  document.body.append(v.root)
  v.root.classList.add('active')
}
try { for (const v of Object.values(views)) { v.onShow({}); v.refresh() } ok(true, 'all five views render without throwing') }
catch (e) { ok(false, `view render threw: ${e.message}\n${e.stack?.split('\n')[1]}`) }

console.log('\n── wallet interactions ──')
try {
  ok(views.wallet.root.textContent.includes('Portfolio value'), 'portfolio hero present')
  ok(/R\s?\d/.test(views.wallet.root.textContent), 'local currency (ZAR) shown')
  ok(views.wallet.root.querySelectorAll('.pill').length === 4, '4 balance pills')
  ok(views.wallet.root.querySelectorAll('.qa').length === 3, '3 quick actions')
  // open top-up sheet
  views.wallet.openTopup()
  await sleep(10)
  const sheet = document.querySelector('.sheet')
  ok(!!sheet, 'top-up sheet opens')
  clickText(document.body, 'From wallet')
  clickText(document.body, 'Top up 100')
  await sleep(10)
  const s = getState()
  ok(s.cardBalances.starter === 220, `top-up confirm moves funds (card=${s.cardBalances.starter})`)
  document.querySelector('.sheet-x')?.click()
  await sleep(250)
} catch (e) { ok(false, `wallet interaction: ${e.message}`) }

console.log('\n── vault tabs + gem purchase ──')
try {
  clickText(views.vault.root, 'Gems')
  ok(views.vault.root.querySelectorAll('.gem-cell').length === 7, '7 gem cells')
  clickText(views.vault.root, 'Gold')
  ok(views.vault.root.querySelectorAll('.mint-row').length === 6, '6 mints listed')
  clickText(views.vault.root, 'Tokens')
  ok(views.vault.root.textContent.includes('Arcade Token'), 'token panel renders')
  clickText(views.vault.root, 'Coins')
  ok(views.vault.root.querySelectorAll('.collect-card').length === 4, '4 mint editions')
  // starter cannot buy collectibles
  views.vault.root.querySelector('.collect-card').click()
  await sleep(10)
  const buyBtn = [...document.querySelectorAll('.sheet .btn')].find((b) => b.textContent.includes('Buy'))
  ok(!!buyBtn, 'collectible sheet has buy button')
  buyBtn.click()
  await sleep(10)
  ok(document.body.textContent.includes('upgrade for rights'), 'starter blocked from mint editions')
  document.querySelector('.sheet-x')?.click()
  await sleep(250)
} catch (e) { ok(false, `vault interaction: ${e.message}`) }

console.log('\n── cards: switch plan ──')
try {
  ok(views.cards.root.querySelectorAll('.plan-card').length === 4, '4 subscription cards')
  const metal = [...views.cards.root.querySelectorAll('.plan-card')].find((c) => c.textContent.includes('Metal Elite'))
  ok(!!metal, 'Metal Elite card present')
  metal.querySelector('.btn.gold').click()
  await sleep(10)
  const confirmBtn = [...document.querySelectorAll('.sheet .btn')].find((b) => b.textContent.includes('Subscribe'))
  ok(!!confirmBtn, 'subscribe confirm sheet opens')
  confirmBtn.click()
  await sleep(10)
  ok(getState().plan === 'metal', `plan switched to metal (got ${getState().plan})`)
  ok(getState().nextBilling > Date.now(), 'next billing scheduled')
} catch (e) { ok(false, `cards interaction: ${e.message}`) }

console.log('\n── shop: rights + purchase ──')
try {
  clickText(views.shop.root, 'Cars')
  ok(views.shop.root.querySelectorAll('.item-card').length === 9, '9 cars listed')

  // Metal Elite cannot buy emerald-tier cars → locked
  const phantom = [...views.shop.root.querySelectorAll('.item-card')].find((c) => c.textContent.includes('Emerald Phantom'))
  phantom.click()
  await sleep(10)
  const lockBtn = [...document.querySelectorAll('.sheet .btn')].find((b) => b.textContent.includes('Locked'))
  ok(!!lockBtn, 'emerald phantom locked for Metal Elite (card rights enforced)')
  document.querySelector('.sheet-x')?.click()
  await sleep(250)

  // not enough funds yet
  const cob = [...views.shop.root.querySelectorAll('.item-card')].find((c) => c.textContent.includes('Cob Runner'))
  cob.click()
  await sleep(10)
  const poorBtn = [...document.querySelectorAll('.sheet .btn')].find((b) => b.textContent.includes('Insufficient'))
  ok(!!poorBtn, 'insufficient-funds state shown before top-up')
  document.querySelector('.sheet-x')?.click()
  await sleep(250)

  // top up 3× 2500 test-mode onto metal card
  for (let i = 0; i < 3; i++) {
    views.wallet.openTopup()
    await sleep(10)
    clickText(document.body, 'New funds')
    clickText(document.body, '2 500') // amount preset
    clickText(document.body, 'Top up 2 500') // confirm
    await sleep(10)
    document.querySelector('.sheet-x')?.click()
    await sleep(250)
  }
  ok(getState().cardBalances.metal === 7500, `metal card topped to ${getState().cardBalances.metal} PXC`)

  cob.click()
  await sleep(10)
  const buy2 = [...document.querySelectorAll('.sheet .btn')].find((b) => b.textContent.includes('Buy vehicle'))
  ok(!!buy2, 'buy enabled after top-up')
  const s0 = getState().cardBalances.metal + getState().wallet.pxc
  buy2.click()
  await sleep(10)
  const confirm = [...document.querySelectorAll('.sheet .btn')].find((b) => b.textContent === 'Buy car')
  confirm.click()
  await sleep(10)
  ok(getState().wallet.cars.includes('cob'), 'Cob Runner purchased')
  const s1 = getState().cardBalances.metal + getState().wallet.pxc
  // 6800 spent, 10% metal cashback credited → net 6120
  ok(s0 - s1 === 6120, `6800 spent minus 10% cashback = net ${s0 - s1}`)
} catch (e) { ok(false, `shop interaction: ${e.message}\n${e.stack?.split('\n')[1] || ''}`) }

console.log('\n── play: daily + match ──')
try {
  ok(views.play.root.textContent.includes('Daily login'), 'daily card present')
  clickText(views.play.root, 'Claim')
  ok(getState().play.dailyClaimed === true, 'daily claimed')
  ok(getState().play.tickets >= 3, `tickets granted (${getState().play.tickets})`)
  const rows = views.play.root.querySelectorAll('.match-row')
  ok(rows.length === 8, '8 matches listed')
  // play a free match: Corn Circuit 'Enter'
  const corn = [...rows].find((r) => r.textContent.includes('Corn Circuit'))
  corn.querySelector('.play-btn').click()
  await sleep(10)
  const race = [...document.querySelectorAll('.sheet .btn')].find((b) => b.textContent.includes('Race now'))
  ok(!!race, 'match confirm sheet opens')
  race.click()
  await sleep(10)
  ok(!!document.querySelector('.result-overlay'), 'result overlay shows')
  const cont = document.querySelector('.result-overlay .btn')
  ok(!!cont, 'continue button present')
  cont.click()
  ok(getState().play.history.length === 1, 'match recorded in history')
} catch (e) { ok(false, `play interaction: ${e.message}\n${e.stack?.split('\n')[1] || ''}`) }

console.log('\n── vault: gem purchase + converter ──')
try {
  views.vault.onShow({ tab: 'gems' })
  // buy jade (250 PXC, metal allows)
  const jadeCell = [...views.vault.root.querySelectorAll('.gem-cell')].find((c) => c.textContent.includes('Jade'))
  jadeCell.click()
  await sleep(10)
  const gemBuy = [...document.querySelectorAll('.sheet .btn')].find((b) => b.textContent.includes('Buy gem'))
  ok(!!gemBuy && !gemBuy.disabled, 'jade purchasable on Metal Elite')
  const jadeBefore = getState().wallet.gems.jade || 0
  gemBuy.click()
  await sleep(10)
  const gemConfirm = [...document.querySelectorAll('.sheet .btn')].find((b) => b.textContent === 'Buy')
  gemConfirm.click()
  await sleep(10)
  ok((getState().wallet.gems.jade || 0) === jadeBefore + 1, 'jade credited to vault')

  // converter: PXC → 100 ARC
  const arcBefore = getState().wallet.arc
  const pxcBefore = getState().wallet.pxc + getState().cardBalances.metal
  views.vault.onShow({ tab: 'coins', convert: true })
  await sleep(400) // converter opens on a 250 ms timer
  const convSheet = [...document.querySelectorAll('.sheet')].find((s) => s.textContent.includes('Buy with PXC'))
  ok(!!convSheet, 'converter opens from wallet Convert action')
  const arcChip = [...convSheet.querySelectorAll('.wchip')].find((b) => b.textContent.includes('ARC'))
  arcChip.click()
  await sleep(10)
  const plusBtn = [...document.querySelectorAll('.sheet .btn')].find((b) => b.textContent === '+')
  plusBtn.click(); plusBtn.click() // amount 1 → 21 (step 10)... two clicks = 21? step 10 → 11, 21
  await sleep(10)
  const convBtn = [...document.querySelectorAll('.sheet .btn')].find((b) => b.textContent.includes('Convert '))
  ok(!!convBtn && !convBtn.disabled, `convert button enabled (${convBtn?.textContent})`)
  convBtn.click()
  await sleep(10)
  const arcGained = getState().wallet.arc - arcBefore
  const pxcSpent = pxcBefore - (getState().wallet.pxc + getState().cardBalances.metal)
  ok(arcGained > 0 && pxcSpent === arcGained * 4, `converted ${arcGained} ⬡ for ${pxcSpent} PXC (fixed 1:4)`)
} catch (e) { ok(false, `vault convert: ${e.message}\n${e.stack?.split('\n')[1] || ''}`) }

console.log('\n── nav routing ──')
try {
  nav('vault', { tab: 'gold' })
  ok(navLog.some(([id, p]) => id === 'vault' && p?.tab === 'gold'), 'nav called with params')
  views.vault.onShow({ tab: 'gold' })
  ok([...views.vault.root.querySelectorAll('.seg button')].find((b) => b.classList.contains('active')).textContent === 'Gold', 'vault opens on requested tab')
} catch (e) { ok(false, `nav: ${e.message}`) }

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
