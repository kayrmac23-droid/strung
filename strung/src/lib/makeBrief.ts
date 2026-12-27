import { VALID_STYLES, type Style } from '@/lib/designVocab'
import { isValidMetal, namesAMetal, type Metal } from '@/lib/metalChoice'

/** What the maker asked Make for. Adjustments resend it so they keep its constraints. */
export interface MakeBrief { pieceType: string; style: Style | ''; metal: Metal | ''; mood: string; timeAvailable: string }

export const EMPTY_BRIEF: MakeBrief = { pieceType: '', style: '', metal: '', mood: '', timeAvailable: '' }

const TIMES = ['15min', '1hour', 'afternoon']

/**
 * A saved draft carries its brief under `brief`, so a design reopened after a
 * refresh is adjusted within the brief it came from rather than an empty one.
 */
export function withBrief<T extends object>(design: T, brief: MakeBrief): T & { brief: MakeBrief } {
  return { ...design, brief }
}

/**
 * Take the brief back off a saved design. Rows saved before briefs were kept
 * have none (null). Values are checked here only for type and shape: the
 * route still validates every field.
 */
export function splitBrief<T extends Record<string, unknown>>(saved: T): { design: Omit<T, 'brief'>; brief: MakeBrief | null } {
  const { brief: raw, ...design } = saved
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { design, brief: null }
  const b = raw as Record<string, unknown>
  const text = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : '')
  const style = typeof b.style === 'string' && (VALID_STYLES as readonly string[]).includes(b.style) ? b.style as Style : ''
  const timeAvailable = typeof b.timeAvailable === 'string' && TIMES.includes(b.timeAvailable) ? b.timeAvailable : ''
  const metal = typeof b.metal === 'string' && isValidMetal(b.metal) ? b.metal : ''
  return { design, brief: { pieceType: text(b.pieceType, 50), style, metal, mood: text(b.mood, 200), timeAvailable } }
}

/**
 * The brief to send with an adjustment. One that is about the metal ("make it
 * in brass") lifts the metal chosen earlier, which would otherwise forbid it.
 */
export function briefForAdjustment(brief: MakeBrief, adjustment: string): MakeBrief {
  return namesAMetal(adjustment) ? { ...brief, metal: '' } : brief
}
