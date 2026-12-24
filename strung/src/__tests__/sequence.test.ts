import { describe, it, expect } from 'vitest'
import { checkStrand, estimateStrandLength, lengthStatus, normaliseSequence, sizeRangeMm, validateSequence } from '@/lib/sequence'

const beads = [
  { name: 'Garnet rondelle', quantity: 42, size: 'small', shape: 'rondelle' },
  { name: 'Freshwater pearl', quantity: 18, size: 'medium', shape: 'round' },
  { name: 'Matte black seed', quantity: 400, size: 'seed', shape: 'round' },
  { name: 'Labradorite teardrop', quantity: 6, size: 'large', shape: 'teardrop' },
  { name: 'Mystery bead', quantity: 10, size: '', shape: 'round' },
]

// Rondelle, pearl, rondelle, four seeds: ~22–36mm a repeat.
const necklace = (repeat: number, extra: Record<string, unknown> = {}) => ({
  pieceType: 'necklace',
  components: [
    { item: 'Garnet rondelle', quantity: 2 * repeat },
    { item: 'Freshwater pearl', quantity: repeat },
    { item: 'Matte black seed', quantity: 4 * repeat },
    { item: 'Labradorite teardrop', quantity: 1 },
  ],
  sequence: {
    lengthCm: 45,
    segments: [
      { repeat, elements: [{ item: 'Garnet rondelle', quantity: 1 }, { item: 'Freshwater pearl', quantity: 1 }, { item: 'Garnet rondelle', quantity: 1 }, { item: 'Matte black seed', quantity: 4 }] },
      { repeat: 1, elements: [{ item: 'Labradorite teardrop', quantity: 1 }] },
    ],
  },
  ...extra,
})

describe('sizeRangeMm', () => {
  it('reads categories, mm, a pair of mm and seed sizes', () => {
    expect(sizeRangeMm('Medium')).toEqual([5, 7])
    expect(sizeRangeMm('8mm')).toEqual([8, 8])
    expect(sizeRangeMm('6x4mm')).toEqual([4, 6])
    expect(sizeRangeMm('11/0')).toEqual([1.3, 1.8])
    expect(sizeRangeMm('')).toBeNull()
    expect(sizeRangeMm('big')).toBeNull()
  })
})

describe('normaliseSequence', () => {
  it('reads segments and drops what it cannot use', () => {
    const s = normaliseSequence({ sequence: { lengthCm: 'x', segments: [{ repeat: '3', elements: [{ item: ' Pearl ', quantity: 2 }, { quantity: 4 }] }, { elements: [] }, 'junk'] } })
    expect(s).toEqual({ lengthCm: null, segments: [{ repeat: 3, elements: [{ item: 'Pearl', quantity: 2 }] }] })
  })
  it('gives null with no usable segment, as for every design saved before it existed', () => {
    expect(normaliseSequence({})).toBeNull()
    expect(normaliseSequence({ sequence: { segments: [] } })).toBeNull()
  })
  it('keeps a chain section by its length', () => {
    const s = normaliseSequence({ sequence: { segments: [{ elements: [{ item: 'Gold chain', lengthCm: 10 }] }] } })
    expect(s?.segments[0].elements[0]).toEqual({ item: 'Gold chain', quantity: 1, lengthCm: 10 })
  })
})

describe('estimateStrandLength', () => {
  it('adds every bead as a range, plus the clasp', () => {
    const est = estimateStrandLength(normaliseSequence(necklace(12))!, beads, [])
    // 12 × (2 × 1.5–3 + 4.5–7.35 + 4 × 1.3–2.5) + teardrop 3.2–13.2 + clasp 10–25 (mm).
    // Seed sizes are already along the hole, so no shape factor on them.
    expect(est.loCm).toBeCloseTo((12 * (3 + 4.5 + 5.2) + 3.2 + 10) / 10, 1)
    expect(est.hiCm).toBeCloseTo((12 * (6 + 7.35 + 10) + 13.2 + 25) / 10, 1)
    expect(est.unknown).toEqual([])
  })
  it('reads the shape from the stash row before the name', () => {
    const one = (name: string, shape: string) => estimateStrandLength({ lengthCm: 18, segments: [{ repeat: 1, elements: [{ item: name, quantity: 1 }] }] }, [{ name, quantity: 1, size: '10mm', shape }], [])
    expect(one('Freshwater pearl', '').loCm).toBeCloseTo(1.9) // 10mm × 0.9 + clasp, not a drop
    expect(one('Pearl drop', 'rondelle').loCm).toBeCloseTo(1.5)
  })

  it('names beads whose size is unknown rather than guessing', () => {
    const est = estimateStrandLength({ lengthCm: 18, segments: [{ repeat: 20, elements: [{ item: 'Mystery bead', quantity: 1 }] }] }, beads, [])
    expect(est.unknown).toEqual(['Mystery bead'])
    expect(lengthStatus(est, 18)).toBe('unknown')
  })
})

describe('lengthStatus', () => {
  const est = (loCm: number, hiCm: number) => ({ loCm, hiCm, unknown: [] })
  it('only rejects what no reading of the sizes can rescue', () => {
    expect(lengthStatus(est(40, 50), 45)).toBe('fits')
    expect(lengthStatus(est(30, 42), 45)).toBe('close')
    expect(lengthStatus(est(30, 40), 45)).toBe('short')
    expect(lengthStatus(est(50, 60), 45)).toBe('long')
  })
})

describe('validateSequence', () => {
  it('passes a strand that reaches its length', () => {
    expect(validateSequence(necklace(20), beads, [])).toEqual([])
    expect(checkStrand(necklace(20), beads, [])?.status).toBe('fits')
  })

  it('rejects a strand too short under any reading, and names spare stock', () => {
    // The review's necklace: 24 garnets, 12 pearls, 48 seeds and a drop, called 45cm.
    expect(checkStrand(necklace(12), beads, [])?.status).toBe('short')
    const [v] = validateSequence(necklace(6), beads, [])
    expect(v).toMatch(/^The strand comes to about \d+–\d+cm with the clasp, but the target is 45cm/)
    expect(v).toContain('376 × Matte black seed')
  })

  it('asks a necklace for a sequence, and nothing else for one', () => {
    expect(validateSequence({ pieceType: 'necklace', components: [] }, beads, [])[0]).toMatch(/add "sequence"/)
    expect(validateSequence({ pieceType: 'earrings', components: [] }, beads, [])).toEqual([])
  })

  it('holds the sequence to components[]', () => {
    const d = necklace(20)
    ;(d.components as { item: string; quantity: number }[])[1].quantity = 10
    d.sequence.segments.push({ repeat: 1, elements: [{ item: 'Ruby', quantity: 1 }] })
    const v = validateSequence(d, beads, [])
    expect(v).toContain('sequence uses "Ruby" which does not appear in components[] — every item in the sequence must be one of the components')
    expect(v).toContain('sequence strings 20 of "freshwater pearl" but components[] lists only 10 — make the two agree')
  })
})

describe('designProblems', () => {
  it('puts what is short, missing or the wrong length in the maker’s words', async () => {
    const { checkComponents } = await import('@/lib/stashCheck')
    const { designProblems } = await import('@/lib/sequence')
    const d = necklace(12)
    const lines = checkComponents([...d.components, { item: 'Moonstone drop', quantity: 1 }, { item: 'crimp beads', quantity: 2 }], beads, [])
    expect(designProblems(lines, checkStrand(d, beads, []))).toEqual([
      '"Moonstone drop" isn’t in my stash',
      expect.stringMatching(/^the strand comes to about \d+–\d+cm with the clasp, short of 45cm$/),
    ])
  })
})
