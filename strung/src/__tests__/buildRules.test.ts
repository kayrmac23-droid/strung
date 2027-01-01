// BUILD_RULES is written by hand from the Learn guides, so nothing stops one
// being edited without the other. These pin the figures that appear in both.
import { describe, it, expect } from 'vitest'
import { guides } from '@/data/guides'
import * as vocab from '@/lib/designVocab'

const BUILD_RULES: string = (vocab as Record<string, unknown>).BUILD_RULES as string ?? ''

// [guide, section heading, what the guide says, what the prompt says]
const SHARED: [string, string, string, string][] = [
  ['wrapped-loop', 'What You Need', '24 gauge is standard', '24g wire for most beads'],
  ['wrapped-loop', 'What You Need', '22 gauge for heavier stones', '22g for heavy stones'],
  ['wrapped-loop', 'Step by Step', 'about 3mm', 'about 3mm above the bead'],
  ['wrapped-loop', 'Step by Step', '2-3 times', '2-3 times'],
  ['wrapped-loop', 'Wrapping Briolettes & Teardrops', '26 or 28 gauge', '26g or 28g'],
  ['head-pins', 'Head Pins vs Eye Pins', '10-12mm of wire above the bead for a simple loop', '10-12mm of wire above the bead for a simple loop'],
  ['head-pins', 'Head Pins vs Eye Pins', 'at least 25mm for a wrapped loop', 'at least 25mm for a wrapped loop'],
  ['jump-rings', 'Sizes & Gauges', '4mm, 20g', '4mm 20g'],
  ['jump-rings', 'Sizes & Gauges', '5mm, 18g', '5mm 18g'],
  ['stringing', 'Crimping Step by Step', '2-3mm gap', '2-3mm'],
  ['stringing', 'Crimping Step by Step', 'Rotate the crimp 90°', 'turn it 90°'],
  ['wire-wrapping', 'Wire Types & Gauges for Wrapping', '20-22 gauge', '20-22g'],
  ['wire-wrapping', 'Wire Types & Gauges for Wrapping', '26-28 gauge', '26-28g'],
  ['wire-wrapping', 'Simple Cabochon Wrap', '3x the circumference', '3x the stone\'s circumference'],
]

describe('BUILD_RULES', () => {
  it.each(SHARED)('agrees with the %s guide, "%s": %s', (id, heading, inGuide, inRules) => {
    expect(guides.find(g => g.id === id)?.sections.find(s => s.heading === heading)?.body).toContain(inGuide)
    expect(BUILD_RULES).toContain(inRules)
  })

  it('never lets a preferred size outrank the stash', () => {
    expect(BUILD_RULES).toContain('The stash still wins')
  })

  it('leaves the guides\' shopping advice out', () => {
    expect(BUILD_RULES).not.toMatch(/for your style|packs of|in your kit/i)
  })
})
