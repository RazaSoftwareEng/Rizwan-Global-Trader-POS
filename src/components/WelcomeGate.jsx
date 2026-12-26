import { useCallback, useEffect, useState } from 'react'
import { BarChart3, FileText, ShieldCheck, Wallet } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { ROLE_LABELS } from '../lib/format'
import { safe } from '../lib/supabase'
import { disarmGate, gateArmed } from '../lib/gate'

const OPEN_MS = 900 // door animation
const HOLD_MS = 2200 // greeting stays this long, then the doors open by themselves

function greeting(d = new Date()) {
  const h = d.getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

const HINTS = {
  admin: [
    { icon: FileText, text: 'Quotations & invoices' },
    { icon: BarChart3, text: 'Reports & sales' },
    { icon: ShieldCheck, text: 'Users & settings' },
  ],
  cashier: [
    { icon: FileText, text: 'Quotations & invoices' },
    { icon: Wallet, text: 'Daily expenses' },
    { icon: ShieldCheck, text: 'Customers' },
  ],
}

export default function WelcomeGate() {
  const { user } = useAuth()
  const [state, setState] = useState(() => (gateArmed() ? 'closed' : 'gone')) // closed -> opening -> gone
  const open = useCallback(() => {
    setState((s) => {
      if (s !== 'closed') return s
      disarmGate()
      const reduced = safe(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, false)
      setTimeout(() => setState('gone'), reduced ? 150 : OPEN_MS)
      return 'opening'
    })
  }, [])

  // Open automatically after a short greeting; any key opens it early
  useEffect(() => {
    if (state !== 'closed' || !user) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const timer = setTimeout(open, HOLD_MS)
    window.addEventListener('keydown', open)
    return () => {
      document.body.style.overflow = prev
      clearTimeout(timer)
      window.removeEventListener('keydown', open)
    }
  }, [state, user, open])

  if (state === 'gone' || !user) return null

  const firstName = (user.name || user.email || '').split(/[\s@]/)[0]
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const hints = HINTS[user.role] ?? HINTS.cashier

  return (
    <div
      className={`gate gate-${state}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="gate-title"
      onClick={open}
      style={{ '--gate-hold': `${HOLD_MS}ms` }}
    >
      <div className="gate-door gate-door-left" aria-hidden="true">
        <span className="gate-handle" />
      </div>
      <div className="gate-door gate-door-right" aria-hidden="true">
        <span className="gate-handle" />
      </div>

      <div className="gate-card">
        <div className="gate-emblem">
          <div className="logo-mark gate-logo">RG</div>
        </div>
        <p className="gate-eyebrow">Rizwan Global Trader</p>
        <h1 id="gate-title" className="gate-title">
          {greeting()}, <span>{firstName}</span>
        </h1>
        <p className="gate-sub">
          {today} · <span className={`role-pill role-${user.role}`}>{ROLE_LABELS[user.role] ?? user.role}</span>
        </p>

        <ul className="gate-hints">
          {hints.map(({ icon: Icon, text }) => (
            <li key={text}>
              <Icon size={16} /> {text}
            </li>
          ))}
        </ul>

        <div className="gate-progress" aria-hidden="true">
          <span />
        </div>
        <p className="gate-tip" aria-live="polite">Opening your dashboard…</p>
      </div>
    </div>
  )
}
