import { describe, it, expect } from 'vitest'
import { EMPTY_BRIEF, briefForAdjustment, splitBrief, withBrief } from '@/lib/makeBrief'
import { VALID_STYLES } from '@/lib/designVocab'

const brief = { pieceType: 'Earrings', style: VALID_STYLES[0], metal: 'silver' as const, mood: 'Dark & moody', timeAvailable: '15min' }

describe('makeBrief', () => {
  it('round-trips the brief and leaves the design as it was', () => {
    const design = { title: 'Vespers', steps: [], components: [] }
    const { design: back, brief: got } = splitBrief(withBrief(design, brief))
    expect(got).toEqual(brief)
    expect(back).toEqual(design)
    expect('brief' in back).toBe(false)
  })

  it('gives null for a design saved before briefs were kept', () => {
    expect(splitBrief({ title: 'Old' }).brief).toBeNull()
    expect(splitBrief({ title: 'Odd', brief: ['x'] }).brief).toBeNull()
  })

  it('drops values that are the wrong type or not on the lists', () => {
    const { brief: got } = splitBrief({ brief: { pieceType: 7, style: 'gothic-rave', metal: 'platinum', mood: 'x'.repeat(201), timeAvailable: 'a week' } })
    expect(got).toEqual(EMPTY_BRIEF)
  })

  it('reads a brief saved before the metal choice as any metal', () => {
    const { brief: got } = splitBrief({ brief: { pieceType: 'Earrings', style: '', mood: '', timeAvailable: '1hour' } })
    expect(got?.metal).toBe('')
  })

  it('lets an adjustment about the metal override the chosen one', () => {
    expect(briefForAdjustment(brief, 'Make it in antique brass')).toEqual({ ...brief, metal: '' })
    expect(briefForAdjustment(brief, 'Fewer steps')).toEqual(brief)
  })
})
