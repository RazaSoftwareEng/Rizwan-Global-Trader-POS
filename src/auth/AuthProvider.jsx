import { createContext, useContext, useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { USE_MOCK, supabase } from '../lib/supabase'
import { mockAuth } from '../lib/mockApi'
import { getProfile } from '../lib/supabaseApi'
import { armGate } from '../lib/gate'

const AuthContext = createContext(null)

const DEACTIVATED = 'This account is deactivated. Contact your administrator.'
const NO_PROFILE = 'This account has no user profile yet. Ask your administrator to set it up.'
const DB_ERROR = 'Could not load your profile. Check that the database setup has been run.'

// Why the last resolveUser() rejected a session (shown on the login screen)
let lastReason = DEACTIVATED

// Real mode: combine the Supabase session with the user's profile (name, role, active)
async function resolveUser(session) {
  if (!session) return null
  let profile
  try {
    profile = await getProfile(session.user.id)
  } catch {
    lastReason = DB_ERROR
  }
  if (!profile?.active) {
    if (profile) lastReason = DEACTIVATED
    else if (lastReason !== DB_ERROR) lastReason = NO_PROFILE
    await supabase.auth.signOut()
    return null
  }
  lastReason = DEACTIVATED
  return { id: session.user.id, email: session.user.email, name: profile.name, role: profile.role }
}

export function AuthProvider({ children }) {
  // undefined = still checking, null = signed out
  const [user, setUser] = useState(undefined)

  useEffect(() => {
    if (USE_MOCK) {
      setUser(mockAuth.getUser())
      return mockAuth.onChange(setUser)
    }
    supabase.auth.getSession().then(async ({ data }) => setUser(await resolveUser(data.session)))
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      // Defer: calling Supabase inside this callback can deadlock
      setTimeout(async () => setUser(await resolveUser(session)), 0)
    })
    return () => subscription.unsubscribe()
  }, [])

  async function signIn(email, password) {
    if (USE_MOCK) {
      const res = mockAuth.signIn(email, password)
      if (!res?.error) armGate()
      return res
    }
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      return { error: /banned/i.test(error.message) ? { message: DEACTIVATED } : error }
    }
    lastReason = DEACTIVATED
    const resolved = await resolveUser(data.session)
    if (!resolved) return { error: { message: lastReason } }
    armGate()
    setUser(resolved)
    return { error: null }
  }

  const value = {
    user: user ?? null,
    loading: user === undefined,
    isAdmin: user?.role === 'admin',
    signIn,
    signOut: async () => (USE_MOCK ? mockAuth.signOut() : supabase.auth.signOut()),
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)

export function RequireAuth({ children, adminOnly = false }) {
  const { user, loading, isAdmin } = useAuth()
  const location = useLocation()

  if (loading) return <div className="screen-center"><div className="spinner" /></div>
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  if (adminOnly && !isAdmin) return <Navigate to="/" replace />
  return children
}
