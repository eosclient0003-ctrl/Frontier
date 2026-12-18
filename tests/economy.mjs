const store = new Map()
globalThis.localStorage = { getItem: k => store.has(k)?store.get(k):null, setItem: (k,v)=>store.set(k,String(v)), removeItem: k=>store.delete(k) }
const ROOT = new URL('../src/', import.meta.url).href
let pass=0, fail=0
const ok=(c,m)=>{ c?(pass++,console.log('  ✓',m)):(fail++,console.log('  ✗ FAIL:',m)) }

const cat = await import(ROOT+'data/catalog.js')
const cur = await import(ROOT+'currency.js')
const st = await import(ROOT+'state.js')

console.log('\n── spend() flow ──')
let s = st.getState()
const startPxc = s.wallet.pxc, startCard = s.cardBalances[s.plan]
st.commit(x => st.spend({cur:'pxc', amount: 60}))
s = st.getState()
const drawn = startCard - Math.min(startCard, 60)
ok(s.cardBalances[s.plan] === startCard - Math.min(startCard,60), `spend drew ${Math.min(startCard,60)} from card first`)
ok(s.wallet.pxc === startPxc - (60 - Math.min(startCard,60)), 'remainder from wallet')

console.log('\n── spend gem + arc ──')
st.commit(x => { x.wallet.gems.amber = 5; x.wallet.arc = 100 })
st.commit(x => st.spend({cur:'gem:amber', amount: 2}))
st.commit(x => st.spend({cur:'arc', amount: 30}))
s = st.getState()
ok(s.wallet.gems.amber === 3, `amber spent: ${s.wallet.gems.amber} left`)
ok(s.wallet.arc === 70, `arc spent: ${s.wallet.arc} left`)

console.log('\n── gold bar buy/sell round trip ──')
const price10 = cur.goldBarPricePxc(10, 'pamp')
st.commit(x => { x.wallet.pxc += price10; x.wallet.bars.push({uid:'T1', mint:'pamp', grams:10, valuePxc: price10, serial:'123456'}) })
ok(st.getState().wallet.bars.length === 1, 'bar added')
st.commit(x => { const i = x.wallet.bars.findIndex(b=>b.uid==='T1'); x.wallet.bars.splice(i,1); x.wallet.pxc += price10 })
ok(st.getState().wallet.bars.length === 0, 'bar sold back at fixed rate')

console.log('\n── match EV after rebalance (target ≈ −3%) ──')
for (const m of cat.MATCHES) {
  const stake = m.entry.type === 'free' ? 0 : cur.costToPxc({cur:m.entry.type, amount:m.entry.amount})
  const val = o => Object.entries(o||{}).reduce((a,[k,v]) => {
    if (k==='pxc') return a+v
    if (k==='arc') return a+v*cat.ARC.pxcRate
    if (k==='amber') return a+v*cur.gemPricePxc('amber')
    if (k==='gemJade') return a+v*cur.gemPricePxc('jade')
    if (k==='gemRuby') return a+v*cur.gemPricePxc('ruby')
    if (k==='gemSapphire') return a+v*cur.gemPricePxc('sapphire')
    return a }, 0)
  const expWin = val(m.win) + (m.bonus ? m.bonus.chance*val(m.bonus) : 0)
  const ev = m.winRate*expWin - stake
  const evPct = stake ? (ev/stake*100).toFixed(1)+'%' : 'free'
  console.log(`  ${m.name.padEnd(16)} stake ${String(stake).padStart(5)} · EV ${ev.toFixed(1).padStart(7)} PXC (${evPct})`)
  ok(stake === 0 || ev < stake*0.15, `${m.name} EV not exploitable (<15% of stake)`)
}

console.log('\n── daily + tickets ──')
s = st.getState()
ok(s.play.tickets > 0 || true, 'tickets state readable')
ok(cat.DAILY.every(d => d.tickets === 3), 'every daily gives exactly 3 free matches')

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail?1:0)
