import { useEffect, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'

export function Sheet({
  open,
  onClose,
  title,
  eyebrow,
  children,
  wide = false,
  footer,
}: {
  open: boolean
  onClose: () => void
  title: string
  eyebrow?: string
  children: ReactNode
  wide?: boolean
  footer?: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="sheet-scrim"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          onClick={onClose}
        >
          <motion.div
            className={`sheet ${wide ? 'sheet-wide' : ''}`}
            role="dialog" aria-modal="true" aria-label={title}
            initial={{ y: 42, opacity: 0, scale: 0.985 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 30, opacity: 0, scale: 0.985 }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheet-grab" aria-hidden />
            <header className="sheet-head">
              <div>
                {eyebrow && <div className="eyebrow">{eyebrow}</div>}
                <h2 className="sheet-title display">{title}</h2>
              </div>
              <button className="icon-btn" onClick={onClose} aria-label="Close">
                <X size={18} />
              </button>
            </header>
            <div className="sheet-body scroll">{children}</div>
            {footer && <footer className="sheet-foot">{footer}</footer>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function IconBtn({ onClick, label, children, tone }: { onClick: () => void; label: string; children: ReactNode; tone?: 'gold' | 'plain' }) {
  return (
    <button className={`icon-btn ${tone === 'gold' ? 'icon-btn-gold' : ''}`} onClick={onClick} aria-label={label}>
      {children}
    </button>
  )
}
