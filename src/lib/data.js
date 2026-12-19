// Deterministic pseudo-random so charts look designed, not noisy-random each render
export function seeded(seed = 42) {
  let s = seed
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
}

export function genSeries(points = 60, start = 24200, vol = 420, drift = 95, seed = 7) {
  const rnd = seeded(seed)
  let v = start
  return Array.from({ length: points }, (_, i) => {
    v += drift + (rnd() - 0.46) * vol
    v = Math.max(v, start * 0.72)
    return { i, value: Math.round(v), label: dateFor(i, points) }
  })
}
function dateFor(i, total) {
  const base = new Date(2026, 1, 14) // Feb 14
  const d = new Date(base.getTime() + i * (29 / Math.max(total - 1, 1)) * 86400000)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
export const fmtPXC = (n, d = 2) => `PX ${Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`
export const fmtUSD = (n, d = 2) => `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`
export const fmtNum = (n) => Number(n).toLocaleString('en-US')

export const INITIAL_TX = [
  { id: 'TX-98412', type: 'receive', title: 'Received — Salary payout', from: 'Nova Studio · payroll.pxc', amount: 3200, date: 'Today, 09:41', status: 'Completed' },
  { id: 'TX-98407', type: 'send', title: 'Sent to @mira.wallet', from: 'Main Wallet · PX-6023', amount: -184.5, date: 'Today, 08:17', status: 'Completed' },
  { id: 'TX-98398', type: 'swap', title: 'Swapped USD → Pixel Coin', from: 'Spot swap · fee 0.4%', amount: 950, date: 'Yesterday, 21:03', status: 'Completed' },
  { id: 'TX-98390', type: 'stake', title: 'Staked to Vault PX-4120', from: 'Flexible staking · 12.4% APY', amount: -2500, date: 'Yesterday, 14:26', status: 'Completed' },
  { id: 'TX-98381', type: 'receive', title: 'Staking reward', from: 'Vault PX-4120 · weekly', amount: 42.18, date: 'Mar 12, 10:00', status: 'Completed' },
  { id: 'TX-98374', type: 'send', title: 'Pixel Store — checkout', from: 'Card •• 4417', amount: -89.99, date: 'Mar 11, 19:44', status: 'Completed' },
  { id: 'TX-98366', type: 'receive', title: 'Received from @dev.ron', from: 'Main Wallet · PX-6023', amount: 610, date: 'Mar 10, 11:22', status: 'Completed' },
  { id: 'TX-98359', type: 'send', title: 'Sent to @atlasdao', from: 'Main Wallet · PX-6023', amount: -1200, date: 'Mar 09, 16:08', status: 'Pending' },
]
export const CONTACTS = ['@mira.wallet', '@dev.ron', '@atlasdao', '@nova.pxc', '@loop.finance']
