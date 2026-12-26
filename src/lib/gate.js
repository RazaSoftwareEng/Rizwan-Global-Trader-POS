import { safe } from './supabase'

// Welcome gate: armed right after a successful sign-in, shown once, then cleared.
const GATE_KEY = 'rgt-gate'
export const armGate = () => safe(() => sessionStorage.setItem(GATE_KEY, '1'))
export const gateArmed = () => safe(() => sessionStorage.getItem(GATE_KEY) === '1', false)
export const disarmGate = () => safe(() => sessionStorage.removeItem(GATE_KEY))
