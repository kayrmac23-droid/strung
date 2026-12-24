import { describe, it, expect } from 'vitest'
import { allInStash, checkComponents, describeLine, formatLengthCm, parseLengthCm, stashViolations } from '@/lib/stashCheck'

const beads = [
  { name: 'Garnet rondelle', quantity: 10, size: 'small' },
  { name: 'Garnet rondelle', quantity: 10, size: 'small' },
  { name: 'Freshwater pearl', quantity: 4, size: 'medium' },
]
const findings = [
  { name: 'Gold cable chain', quantity: 1, size: '1m', type: 'chain' },
  { name: 'Silver curb chain', quantity: 1, size: 'small', type: 'chain' },
  { name: 'Gold lobster clasp', quantity: 2, size: 'small', type: 'clasp' },
]

describe('parseLengthCm', () => {
  it('reads lengths in any common unit', () => {
    expect(parseLengthCm('45cm')).toBe(45)
    expect(parseLengthCm('1 m')).toBe(100)
    expect(parseLengthCm('500mm')).toBe(50)
    expect(parseLengthCm('18in')).toBeCloseTo(45.72)
    expect(parseLengthCm('18"')).toBeCloseTo(45.72)
  })
  it('gives null for size categories and nonsense', () => {
    for (const s of ['small', '', '8mm round', null, 42]) expect(parseLengthCm(s)).toBeNull()
  })
  it('formats a remaining length', () => {
    expect(formatLengthCm(55)).toBe('55cm')
    expect(formatLengthCm(120)).toBe('1.2m')
  })
})

describe('checkComponents', () => {
  it('sums rows that share a name and components that share an item', () => {
    const lines = checkComponents([{ item: 'garnet rondelle', quantity: 12 }, { item: 'Garnet Rondelle ', quantity: 6 }], beads, findings)
    expect(lines).toEqual([{ item: 'garnet rondelle', need: 18, have: 20, unit: 'count', status: 'ok' }])
  })

  it('tells short, assumed and missing apart', () => {
    const lines = checkComponents([
      { item: 'Freshwater pearl', quantity: 6 },
      { item: 'crimp beads', quantity: 2 },
      { item: 'Moonstone drop', quantity: 1 },
    ], beads, findings)
    expect(lines.map(l => l.status)).toEqual(['short', 'assumed', 'missing'])
    expect(allInStash(lines)).toBe(false)
    expect(stashViolations(lines)).toEqual([
      'You used 6 of "Freshwater pearl" but only 4 are owned',
      'You used "Moonstone drop" which is not in the stash',
    ])
  })

  it('does not call a design all in stash when it leans on assumed basics', () => {
    const lines = checkComponents([{ item: 'Freshwater pearl', quantity: 2 }, { item: 'lobster clasp', quantity: 1 }], beads, findings)
    expect(allInStash(lines)).toBe(false)
    expect(stashViolations(lines)).toEqual([])
  })

  it('measures chain by length when the stash records one', () => {
    const [ok] = checkComponents([{ item: 'Gold cable chain', quantity: 1, lengthCm: 45 }], beads, findings)
    expect(ok).toMatchObject({ need: 45, have: 100, unit: 'cm', status: 'ok' })
    expect(describeLine(ok)).toBe('45cm / 1m')
    const [short] = checkComponents([{ item: 'Gold cable chain', quantity: 1, lengthCm: 120 }], beads, findings)
    expect(stashViolations([short])).toEqual(['You used 120cm of "Gold cable chain" but only 100cm is in the stash'])
  })

  it('cannot check a chain whose length is not recorded, and does not fail it', () => {
    const [line] = checkComponents([{ item: 'Silver curb chain', quantity: 1, lengthCm: 45 }], beads, findings)
    expect(line.status).toBe('unmeasured')
    expect(allInStash([line])).toBe(true)
    expect(describeLine(line)).toBe('45cm · length not recorded')
  })
})
