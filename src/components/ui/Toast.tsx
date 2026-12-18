import { AnimatePresence, motion } from 'framer-motion'
import { CircleCheck, AlertTriangle, Info, X } from 'lucide-react'
import { useWallet, type Toast as T } from '../../store/wallet'

const TONE: Record<T['tone'], { icon: typeof CircleCheck; ring: string; glow: string }> = {
  ok: { icon: CircleCheck, ring: 'rgba(69,217,139,0.45)', glow: 'rgba(69,217,139,0.16)' },
  warn: { icon: AlertTriangle, ring: 'rgba(255,170,70,0.5)', glow: 'rgba(255,170,70,0.16)' },
  info: { icon: Info, ring: 'rgba(101,168,255,0.45)', glow: 'rgba(101,168,255,0.14)' },
}

export function Toasts() {
  const toasts = useWallet((s) => s.toasts)
  const dismiss = useWallet((s) => s.dismissToast)
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const cfg = TONE[t.tone]
          const Icon = cfg.icon
          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              className="toast"
              style={{ borderColor: cfg.ring, boxShadow: `0 12px 40px rgba(0,0,0,0.5), 0 0 0 1px ${cfg.ring}, 0 0 24px ${cfg.glow}` }}
            >
              <span className="toast-icon" style={{ color: cfg.ring.replace('0.45', '1').replace('0.5', '1') }}>
                <Icon size={18} strokeWidth={2.2} />
              </span>
              <div className="toast-body">
                <div className="toast-title">{t.title}</div>
                {t.body && <div className="toast-text">{t.body}</div>}
              </div>
              <button className="toast-x" onClick={() => dismiss(t.id)} aria-label="Dismiss">
                <X size={14} />
              </button>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
