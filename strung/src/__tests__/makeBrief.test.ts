import { describe, it, expect } from 'vitest'
import { EMPTY_BRIEF, splitBrief, withBrief } from '@/lib/makeBrief'
import { VALID_STYLES } from '@/lib/designVocab'

const brief = { pieceType: 'Earrings', style: VALID_STYLES[0], mood: 'Dark & moody', timeAvailable: '15min' }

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
    const { brief: got } = splitBrief({ brief: { pieceType: 7, style: 'gothic-rave', mood: 'x'.repeat(201), timeAvailable: 'a week' } })
    expect(got).toEqual(EMPTY_BRIEF)
  })
})
