import { describe, it, expect } from 'vitest'
import { VALID_METALS, METAL_LABELS, isValidMetal, metalConstraint, metalViolations, findingsInMetal, namesAMetal } from '@/lib/metalChoice'
import { isAssumedBasicFinding } from '@/lib/stashCheck'

const f = (name: string, metal: string, type = 'ear_wire') => ({ name, metal, type, quantity: 2 })
const uses = (...items: string[]) => items.map((item) => ({ item, quantity: 2 }))

describe('metal choices', () => {
  it('labels every choice and rejects anything else', () => {
    expect([...VALID_METALS]).toEqual(['silver', 'oxidised_silver', 'antique_brass', 'copper', 'gold'])
    for (const m of VALID_METALS) expect(METAL_LABELS[m]).toBeTruthy()
    expect(isValidMetal('silver')).toBe(true)
    expect(isValidMetal('platinum')).toBe(false)
  })

  it('asks for nothing when any metal will do', () => {
    expect(metalConstraint('')).toBe('')
  })

  it('names the metal and puts it above the style', () => {
    const text = metalConstraint('oxidised_silver')
    expect(text).toContain('oxidised silver')
    expect(text).toContain('overrides any metal the style names')
  })

  it('suggests names for assumed basics that the stash check accepts', () => {
    expect(isAssumedBasicFinding('oxidised silver ear wires')).toBe(true)
    expect(isAssumedBasicFinding('antique brass jump rings')).toBe(true)
  })
})

describe('metalViolations', () => {
  it('flags a stash finding in another metal', () => {
    const out = metalViolations(uses('Leaf hooks'), [f('Leaf hooks', 'gold_filled')], 'silver')
    expect(out).toHaveLength(1)
    expect(out[0]).toContain('Leaf hooks')
    expect(out[0]).toContain('silver')
  })

  it('matches names the way the stash check does', () => {
    expect(metalViolations(uses(' leaf HOOKS '), [f('Leaf hooks', 'gold')], 'silver')).toHaveLength(1)
  })

  it('passes findings in the chosen metal, and everything when any will do', () => {
    expect(metalViolations(uses('Hooks'), [f('Hooks', 'silver')], 'silver')).toEqual([])
    expect(metalViolations(uses('Hooks'), [f('Hooks', 'gold_filled')], 'gold')).toEqual([])
    expect(metalViolations(uses('Hooks'), [f('Hooks', 'gold')], '')).toEqual([])
  })

  it('passes a name held in two metals when one of them fits', () => {
    expect(metalViolations(uses('Hooks'), [f('Hooks', 'gold'), f('Hooks', 'silver')], 'silver')).toEqual([])
  })

  it('flags a shortage in the chosen metal that another metal was hiding', () => {
    const hooks = [{ ...f('Hooks', 'silver'), quantity: 1 }, { ...f('Hooks', 'gold'), quantity: 10 }]
    const out = metalViolations(uses('Hooks'), hooks, 'silver')
    expect(out).toHaveLength(1)
    expect(out[0]).toContain('used 2 of "Hooks"')
    expect(out[0]).toContain('only 1 in silver')
    // The same item listed twice draws on the same rows.
    expect(metalViolations([{ item: 'Hooks', quantity: 6 }, { item: 'hooks', quantity: 6 }], hooks, 'gold')).toHaveLength(1)
    expect(metalViolations([{ item: 'Hooks', quantity: 5 }, { item: 'hooks', quantity: 5 }], hooks, 'gold')).toEqual([])
  })

  it('measures chain in the chosen metal by length', () => {
    const chain = [{ ...f('Cable chain', 'silver', 'chain'), quantity: 1, size: '20cm' }, { ...f('Cable chain', 'gold', 'chain'), quantity: 1, size: '1m' }]
    const cut = (lengthCm: number) => [{ item: 'Cable chain', quantity: 1, lengthCm }]
    const out = metalViolations(cut(45), chain, 'silver')
    expect(out).toHaveLength(1)
    expect(out[0]).toContain('45cm')
    expect(out[0]).toContain('20cm')
    expect(metalViolations(cut(18), chain, 'silver')).toEqual([])
  })

  it('leaves a plain shortage to the stash check', () => {
    expect(metalViolations([{ item: 'Hooks', quantity: 5 }], [f('Hooks', 'silver')], 'silver')).toEqual([])
  })

  it('reads which metal is oxidised from the name, and gives an unnamed one the benefit of the doubt', () => {
    expect(metalViolations(uses('Oxidised brass hoop'), [f('Oxidised brass hoop', 'oxidised')], 'oxidised_silver')).toHaveLength(1)
    expect(metalViolations(uses('Oxidised brass hoop'), [f('Oxidised brass hoop', 'oxidised')], 'antique_brass')).toEqual([])
    expect(metalViolations(uses('Dark hoop'), [f('Dark hoop', 'oxidised')], 'oxidised_silver')).toEqual([])
    expect(metalViolations(uses('Dark hoop'), [f('Dark hoop', 'oxidised')], 'antique_brass')).toEqual([])
    expect(metalViolations(uses('Dark hoop'), [f('Dark hoop', 'oxidised')], 'gold')).toHaveLength(1)
  })

  it('ignores unknown metals, hidden stringing wire, and items not in the findings', () => {
    expect(metalViolations(uses('Mystery link'), [f('Mystery link', 'other')], 'silver')).toEqual([])
    expect(metalViolations(uses('Gold beading wire'), [f('Gold beading wire', 'gold', 'wire')], 'silver')).toEqual([])
    expect(metalViolations(uses('Garnet'), [f('Hooks', 'gold')], 'silver')).toEqual([])
  })

  it('still checks wire that shows', () => {
    expect(metalViolations(uses('24ga wire'), [f('24ga wire', 'gold', 'wire')], 'silver')).toHaveLength(1)
  })

  it('survives malformed components', () => {
    expect(metalViolations([null, 'x', { item: 4 }], [f('Hooks', 'gold')], 'silver')).toEqual([])
  })
})

describe('findingsInMetal', () => {
  it('counts only rows known to be in that metal', () => {
    const rows = [f('A', 'silver'), f('B', 'gold'), f('C', 'other')]
    expect(findingsInMetal(rows, 'silver')).toBe(1)
    expect(findingsInMetal(rows, 'copper')).toBe(0)
  })
})

describe('namesAMetal', () => {
  it('spots an adjustment that is about the metal', () => {
    for (const s of ['Make it in silver', 'swap to antique BRASS', 'use a different metal', 'golden hooks please']) expect(namesAMetal(s)).toBe(true)
    for (const s of ['Fewer steps', 'Make it longer', 'marigold beads']) expect(namesAMetal(s)).toBe(false)
  })
})
