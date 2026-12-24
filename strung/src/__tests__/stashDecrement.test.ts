import { describe, it, expect } from 'vitest'
import { planStash, planStashDecrements } from '@/lib/stashDecrement'

const beads = [
  { id: 'b1', name: 'Amazonite rounds', quantity: 6 },
  { id: 'b2', name: 'Matte teal seed beads', quantity: 40 },
]
const findings = [
  { id: 'f1', name: 'Silver jump rings', quantity: 20 },
  { id: 'f2', name: 'Silver lobster clasp', quantity: 1 },
]

describe('planStashDecrements', () => {
  it('subtracts matched components from the right table', () => {
    const targets = planStashDecrements(
      [{ item: 'Amazonite rounds', quantity: 6 }, { item: 'Silver lobster clasp', quantity: 1 }],
      beads,
      findings,
    )
    expect(targets).toContainEqual({ table: 'beads', id: 'b1', used: 6 })
    expect(targets).toContainEqual({ table: 'findings', id: 'f2', used: 1 })
  })

  it('rounds to a whole number, which is all the inventory route accepts', () => {
    const targets = planStashDecrements([{ item: 'Matte teal seed beads', quantity: 2.4 }], beads, findings)
    expect(targets).toEqual([{ table: 'beads', id: 'b2', used: 2 }])
  })

  it('aggregates duplicate component references into ONE target (the race bug)', () => {
    // Two components both reference the same stash row: the total used is 8, so
    // the single target must take 8, not 5 or 3 (last-write-wins).
    const targets = planStashDecrements(
      [{ item: 'Silver jump rings', quantity: 5 }, { item: 'silver jump rings', quantity: 3 }],
      beads,
      findings,
    )
    const jump = targets.filter(t => t.id === 'f1')
    expect(jump).toHaveLength(1)
    expect(jump[0].used).toBe(8)
  })

  it('matches case-insensitively and trims whitespace', () => {
    const targets = planStashDecrements([{ item: '  amazonite ROUNDS ', quantity: 2 }], beads, findings)
    expect(targets).toEqual([{ table: 'beads', id: 'b1', used: 2 }])
  })

  it('never takes more than the row holds', () => {
    const targets = planStashDecrements([{ item: 'Silver lobster clasp', quantity: 5 }], beads, findings)
    expect(targets).toEqual([{ table: 'findings', id: 'f2', used: 1 }])
  })

  it('prefers beads over findings on a name collision', () => {
    const b = [{ id: 'bx', name: 'Connector', quantity: 10 }]
    const f = [{ id: 'fx', name: 'Connector', quantity: 10 }]
    const targets = planStashDecrements([{ item: 'Connector', quantity: 2 }], b, f)
    expect(targets).toEqual([{ table: 'beads', id: 'bx', used: 2 }])
  })

  it('skips unmatched, empty, zero, and non-numeric components', () => {
    const targets = planStashDecrements(
      [
        { item: 'Unknown gem', quantity: 3 },
        { item: '', quantity: 2 },
        { item: 'Amazonite rounds', quantity: 0 },
        { item: 'Amazonite rounds', quantity: 'lots' },
        { quantity: 2 },
      ],
      beads,
      findings,
    )
    expect(targets).toEqual([])
  })

  it('spreads the amount across rows that share a name', () => {
    // 15 from 10 + 10 must leave 0 and 5. Only the first row used to change.
    const twice = [{ id: 'a', name: 'Garnet', quantity: 10 }, { id: 'b', name: 'garnet ', quantity: 10 }]
    expect(planStashDecrements([{ item: 'Garnet', quantity: 15 }], twice, [])).toEqual([
      { table: 'beads', id: 'a', used: 10 },
      { table: 'beads', id: 'b', used: 5 },
    ])
  })

  it('leaves the second row alone when the first covers it, and skips empty rows', () => {
    const rows = [{ id: 'a', name: 'Garnet', quantity: 0 }, { id: 'b', name: 'Garnet', quantity: 10 }, { id: 'c', name: 'Garnet', quantity: 10 }]
    expect(planStashDecrements([{ item: 'Garnet', quantity: 4 }], rows, [])).toEqual([{ table: 'beads', id: 'b', used: 4 }])
  })

  it('survives a null component', () => {
    expect(planStashDecrements([null, 'x'], beads, findings)).toEqual([])
  })
})

describe('planStash: chain and wire by length', () => {
  const chainRows = [
    { id: 'c1', name: 'Gold cable chain', quantity: 1, type: 'chain', size: '1m' },
    { id: 'c2', name: 'Silver curb chain', quantity: 1, type: 'chain', size: 'small' },
    { id: 'c3', name: 'Brass rolo chain', quantity: 3, type: 'chain', size: '50cm' },
  ]
  const plan = (components: unknown[]) => planStash(components, [], chainRows)

  it('cuts the length used off a measured chain instead of taking the whole chain', () => {
    expect(plan([{ item: 'Gold cable chain', quantity: 1, lengthCm: 45 }])).toEqual({
      targets: [{ table: 'findings', id: 'c1', used: 0, size: '55cm' }],
      notCounted: [],
    })
  })

  it('takes the piece once less than a centimetre is left', () => {
    expect(plan([{ item: 'Gold cable chain', quantity: 1, lengthCm: 99.5 }]).targets).toEqual([{ table: 'findings', id: 'c1', used: 1 }])
  })

  it('uses whole pieces from a row of several equal lengths', () => {
    expect(plan([{ item: 'Brass rolo chain', quantity: 1, lengthCm: 60 }]).targets).toEqual([{ table: 'findings', id: 'c3', used: 2 }])
  })

  it('leaves a chain alone, and names it, when no length is recorded', () => {
    expect(plan([{ item: 'Silver curb chain', quantity: 1, lengthCm: 45 }])).toEqual({ targets: [], notCounted: ['Silver curb chain'] })
    // An older design that counts chain in pieces can't say how much was cut either.
    expect(plan([{ item: 'Gold cable chain', quantity: 1 }])).toEqual({ targets: [], notCounted: ['Gold cable chain'] })
  })
})
