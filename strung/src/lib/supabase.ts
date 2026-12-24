import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://placeholder.supabase.co'
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'placeholder'

// A password-reset link lands with `type=recovery` in the fragment. The client
// strips the fragment as it signs the maker in, so look before it is created.
let recoveryLink = typeof window !== 'undefined' && /[#&?]type=recovery(&|$)/.test(window.location.hash)

/** True once, if this visit began from a password-reset link. */
export function takeRecoveryLink(): boolean {
  const was = recoveryLink
  recoveryLink = false
  return was
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

export type BeadItem = {
  id?: string
  name: string
  type: 'gemstone' | 'crystal' | 'glass' | 'seed' | 'metal' | 'pearl' | 'resin' | 'other'
  colour: string
  hex: string
  size: string
  quantity: number
  shape?: string
  notes?: string
  created_at?: string
}

export type FindingItem = {
  id?: string
  name: string
  type: 'ear_wire' | 'head_pin' | 'eye_pin' | 'jump_ring' | 'clasp' | 'chain' | 'wire' | 'crimp' | 'connector' | 'statement_component' | 'other'
  metal: 'silver' | 'gold_filled' | 'gold' | 'copper' | 'brass' | 'oxidised' | 'other'
  size?: string
  quantity: number
  notes?: string
  created_at?: string
}
