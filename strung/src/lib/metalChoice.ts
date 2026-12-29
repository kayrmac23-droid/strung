// The metal a maker asks Make for. '' means any metal, which is the default.
//
// Metal used to be decided only by the style: "Delicate Gold" is the one style
// built around fine, minimal pieces, so dainty silver could not be asked for.
// The choice sits beside the style and wins where the two disagree.
//
// The prompt asks for the metal and metalViolations() checks the reply, so a
// gold finding in a silver design feeds /api/make's one repair retry and is
// named in the notes if it is still there afterwards.

import { checkComponents, formatLengthCm, norm } from '@/lib/stashCheck'

export const VALID_METALS = ['silver', 'oxidised_silver', 'antique_brass', 'copper', 'gold'] as const

export type Metal = (typeof VALID_METALS)[number]

export const METAL_LABELS: Record<Metal, string> = {
  silver: 'Silver',
  oxidised_silver: 'Oxidised silver',
  antique_brass: 'Antique brass',
  copper: 'Copper',
  gold: 'Gold',
}

export function isValidMetal(metal: string): metal is Metal {
  return (VALID_METALS as readonly string[]).includes(metal)
}

/** The metal as it reads mid-sentence. */
export const metalName = (metal: Metal): string => METAL_LABELS[metal].toLowerCase()

/** Prompt block for a chosen metal, or an empty string when any will do. */
export function metalConstraint(metal: Metal | ''): string {
  if (!metal) return ''
  const name = metalName(metal)
  return `METAL (firm — the maker chose it): ${name}. It overrides any metal the style names, and any allowance for mixing metals; keep the rest of the style.
- Every metal part that shows — ear wires, hoops, connectors, chain, clasps, jump rings, head pins, bead caps, metal spacers — must be ${name}. Hidden beading wire can be anything.
- Use stash findings in ${name} first. Never use a stash finding in a different metal instead.
- If the piece cannot be made without a basic finding the stash lacks in ${name}, assume it and name the metal in the component (e.g. "${name} jump rings"). Never invent a chandelier, connector, chain or other non-basic piece in ${name}: design without it.
- Say plainly in materialsCheck.notes what the stash lacks in ${name}.`
}

type MetalFinding = { name?: string | null; metal?: string | null; type?: string | null; quantity?: number | null; size?: string | null }

const FITS: Record<Metal, readonly string[]> = {
  silver: ['silver'],
  oxidised_silver: [],
  antique_brass: ['brass'],
  copper: ['copper'],
  gold: ['gold', 'gold_filled'],
}

// "oxidised" in the stash doesn't say which metal was oxidised, so the name
// decides, and one that doesn't say could be silver or brass.
function oxidisedFits(name: string, metal: Metal): boolean {
  if (/\b(brass|bronze)\b/.test(name)) return metal === 'antique_brass'
  if (/\bcopper\b/.test(name)) return metal === 'copper'
  if (/\bsilver\b/.test(name)) return metal === 'oxidised_silver'
  return metal === 'oxidised_silver' || metal === 'antique_brass'
}

function isInMetal(f: MetalFinding, metal: Metal): boolean {
  if (f.metal === 'oxidised') return oxidisedFits(norm(f.name), metal)
  if (metal === 'oxidised_silver') return f.metal === 'silver' && /\b(oxidi[sz]ed|antiqued?|blackened)\b/.test(norm(f.name))
  return FITS[metal].includes(f.metal || '')
}

// Strung through the beads, so its metal never shows.
const isHiddenWire = (f: MetalFinding) => f.type === 'wire' && /\b(beading|stringing|tiger|nylon|cord|thread)/.test(norm(f.name))

const isUnknown = (f: MetalFinding) => !f.metal || f.metal === 'other'

/** How many stash findings are known to be in this metal. */
export function findingsInMetal(findings: MetalFinding[], metal: Metal): number {
  return findings.filter((f) => isInMetal(f, metal)).length
}

/**
 * Stash findings a design uses that are in a different metal from the one
 * chosen, or that run short once rows in other metals are left out. The stash
 * check adds up every row with the name, so it can't see that shortage.
 */
export function metalViolations(components: unknown[], findings: MetalFinding[], metal: Metal | ''): string[] {
  if (!metal) return []
  const items = new Map<string, string>()
  for (const raw of components) {
    const item = raw && typeof raw === 'object' ? (raw as { item?: unknown }).item : null
    if (typeof item === 'string' && norm(item)) items.set(norm(item), item.trim())
  }
  const out: string[] = []
  for (const [key, item] of items) {
    const rows = findings.filter((f) => norm(f.name) === key)
    const usable = rows.filter((f) => isUnknown(f) || isHiddenWire(f) || isInMetal(f, metal))
    if (usable.length === rows.length) continue
    if (usable.length > 0) {
      const line = checkComponents(components, [], usable).find((l) => norm(l.item) === key)
      if (line?.status === 'short') {
        const amount = (n: number) => (line.unit === 'cm' ? formatLengthCm(n) : String(n))
        out.push(`You used ${amount(line.need)} of "${item}", but the stash has only ${amount(line.have ?? 0)} in ${metalName(metal)}, the metal the maker asked for`)
      }
      continue
    }
    out.push(`You used "${item}", which is ${String(rows[0].metal).replace(/_/g, ' ')}, but the maker asked for ${metalName(metal)}`)
  }
  return out
}

/** Whether an adjustment is itself about the metal ("make it in brass"). */
export function namesAMetal(text: string): boolean {
  return /\b(silver|gold|golden|brass|bronze|copper|gunmetal|oxidi[sz]ed|metals?)\b/i.test(text)
}
