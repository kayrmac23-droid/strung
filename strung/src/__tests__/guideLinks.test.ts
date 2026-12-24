import { describe, it, expect } from 'vitest'
import { guides } from '@/data/guides'
import { guideFromQuery, guideHref, TECHNIQUE_GUIDE } from '@/lib/guideLinks'
import { ALLOWED_TECHNIQUES } from '@/lib/designVocab'

describe('guide links', () => {
  it('sends every covered technique to a section that exists', () => {
    for (const t of ALLOWED_TECHNIQUES) {
      const target = TECHNIQUE_GUIDE[t]
      const href = guideHref(t)
      if (!target) { expect(href, t).toBeNull(); continue }
      const at = guideFromQuery(href!.split('?')[1])!
      expect(guides[at.guide].id, t).toBe(target.guide)
      expect(guides[at.guide].sections[at.section].heading, t).toBe(target.heading)
    }
  })

  it('is forgiving about case and strict about unknowns', () => {
    expect(guideHref(' crimping ')).toBe(guideHref('Crimping'))
    expect(guideHref('Soldering')).toBeNull()
    expect(guideHref(null)).toBeNull()
    expect(guideFromQuery('?guide=nope')).toBeNull()
    expect(guideFromQuery('?guide=stringing&section=99')).toMatchObject({ section: 0 })
  })
})
