import { guides } from '@/data/guides'
import type { Technique } from '@/lib/designVocab'

// Where each technique is taught. Build mode's "Read up on crimping" used to
// open the guides index and leave the maker to find it. `null` means no guide
// covers it yet — better no link than one that goes nowhere useful.
export const TECHNIQUE_GUIDE: Record<Technique, { guide: string; heading: string } | null> = {
  'Stringing': { guide: 'stringing', heading: 'Beading Wire vs Thread' },
  'Simple Loop': { guide: 'head-pins', heading: 'Simple Loop vs Wrapped Loop' },
  'Jump Ring': { guide: 'jump-rings', heading: 'The Golden Rule' },
  'Crimping': { guide: 'stringing', heading: 'Crimping Step by Step' },
  'Wrapped Loop': { guide: 'wrapped-loop', heading: 'Step by Step' },
  'Briolette Wrap': { guide: 'wrapped-loop', heading: 'Wrapping Briolettes & Teardrops' },
  'Linked Chain': { guide: 'head-pins', heading: 'Head Pins vs Eye Pins' },
  'Wire Coiling': { guide: 'wire-wrapping', heading: 'Wire Coiling' },
  'Wire Wrapping': { guide: 'wire-wrapping', heading: 'Simple Cabochon Wrap' },
  'Frame Forming': { guide: 'wire-wrapping', heading: 'Wire Types & Gauges for Wrapping' },
  'Knotting': null,
}

/** The guide section for a step's technique, or null when nothing covers it. */
export function guideHref(technique: string | null | undefined): string | null {
  const t = technique?.trim().toLowerCase()
  const name = (Object.keys(TECHNIQUE_GUIDE) as Technique[]).find(k => k.toLowerCase() === t)
  const target = name && TECHNIQUE_GUIDE[name]
  if (!target) return null
  const section = guides.find(g => g.id === target.guide)?.sections.findIndex(s => s.heading === target.heading) ?? -1
  return section < 0 ? null : `/guides?guide=${target.guide}&section=${section + 1}`
}

/** Reads a guideHref() query back into indexes. Anything unknown falls back to null / the first section. */
export function guideFromQuery(search: string): { guide: number; section: number } | null {
  const q = new URLSearchParams(search)
  const guide = guides.findIndex(g => g.id === q.get('guide'))
  if (guide < 0) return null
  const n = Number(q.get('section')) - 1
  return { guide, section: Number.isInteger(n) && n >= 0 && n < guides[guide].sections.length ? n : 0 }
}

/** The text of one guide section, from an untrusted guide id and section index. */
export function guideSection(id: unknown, section: unknown): { title: string; heading: string; body: string } | null {
  const guide = guides.find(g => g.id === id)
  const found = typeof section === 'number' ? guide?.sections[section] : undefined
  return guide && found ? { title: guide.title, heading: found.heading, body: found.body } : null
}
