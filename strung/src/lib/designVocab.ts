// Shared design vocabulary for the two AI routes that produce buildable
// designs (/api/make and /api/codesign). Both routes embed the same technique
// list, difficulty rubric, step-granularity rule and style constraint, so they
// live here rather than being copy-pasted into each prompt.

export const ALLOWED_TECHNIQUES = [
  'Stringing',
  'Simple Loop',
  'Jump Ring',
  'Crimping',
  'Wrapped Loop',
  'Briolette Wrap',
  'Linked Chain',
  'Wire Coiling',
  'Wire Wrapping',
  'Frame Forming',
  'Knotting',
] as const

export type Technique = (typeof ALLOWED_TECHNIQUES)[number]

// Quoted, comma-separated — the form every prompt uses inline.
export const TECHNIQUE_LIST_TEXT = ALLOWED_TECHNIQUES.map((t) => `"${t}"`).join(', ')

// Several tags are easy to conflate, so the prompt states what each one means.
// "Wire Wrapping" is decorative binding only — forming a frame is its own tag.
export const TECHNIQUE_GLOSSARY = `Technique meanings (use the tag that matches the actual action):
- "Stringing": beads onto a continuous flexible medium (beading wire, cord, thread, or chain) finished at both ends — NOT a bead loaded onto a head pin or eye pin. A bead on a head pin is finished with "Wrapped Loop" or "Simple Loop", never "Stringing".
- "Simple Loop": a plain round loop turned in a head pin or eye pin and closed, no wrap.
- "Wrapped Loop": a loop turned in wire and secured with two or three wraps around its own stem.
- "Briolette Wrap": wire threaded through a top-drilled bead, crossed above it and wrapped into a stem.
- "Linked Chain": a run of individually wire-wrapped beads joined loop-to-loop into a chain (rosary chain).
- "Wire Coiling": tight decorative coils of fine wire around a stem or core wire.
- "Wire Wrapping": decorative binding, or wrapping a wire tail against a form.
- "Frame Forming": hand-forming a hoop or frame from bare wire and wrapping beads onto it.`

// How Strung builds, condensed from the Learn guides (src/data/guides.ts) so a
// design's steps match what the guide it links to teaches. Written by hand, not
// pasted: the guides also hold shopping advice and full tutorials, which would
// pad every step. buildRules.test.ts pins the figures the two share.
export const BUILD_RULES = `HOW TO BUILD IT — Strung's own methods, the same ones its guides teach the maker. Steps must follow them.
Using them:
- Put the figure or check that matters (gauge, length, number of wraps) in the instruction or tip of the FIRST step that uses a technique. Don't repeat it in later steps, and don't add a step just to hold it.
- The stash still wins. The sizes below are for choosing between what the maker has, or for naming a basic that has to be assumed. If the stash records a size, build with that size and never state a different one. If it cannot do the job (e.g. the only wire is too thick for a briolette's hole), choose another form.
Loops and pins:
- Wrapped loop: 24g wire for most beads, 22g for heavy stones, 26g for tiny holes. Bend the wire 90° about 3mm above the bead, form the loop, hold it still and wrap the tail 2-3 times down towards the bead, then trim flush and press the end in.
- Simple loop: only for lightweight earrings, because it can pull open. Use a wrapped loop for heavy beads and for anything under tension, such as necklace links.
- Pin length: 10-12mm of wire above the bead for a simple loop, at least 25mm for a wrapped loop. Don't stack so many beads on a pin that this is gone.
- Head pins end a dangle; eye pins make links. If a bead slides over the pin's head, put a smaller stash bead on first as a stopper, and count it in components[].
- Briolettes and other top-drilled drops cannot go on a head pin. Thread 26g or 28g wire through the hole, cross the ends above the point, wrap one round the other into a stem, then make a wrapped loop from the stem.
Jump rings:
- Twist them open sideways, never pull the ends apart, and close until the ends meet flush.
- 4mm 20g for earrings and bracelets, 5mm 18g for necklaces and heavier pieces. For a heavy pendant use a thicker ring, or two together.
Stringing and closing:
- Beading wire for most necklaces and bracelets; elastic for stretch bracelets, tied with a surgeon's knot and a dab of glue; silk for pearls, knotted between beads.
- Crimping: pass the wire through the crimp, the clasp loop and back through the crimp. Leave a small loop, with the crimp 2-3mm from the clasp. With crimping pliers, crease it in the inner notch, turn it 90° and fold it in the outer notch, then tug to test before trimming.
- Clasps: a lobster clasp suits most pieces, a spring ring only light necklaces. A toggle suits bracelets. A magnetic clasp cannot hold a heavy necklace.
Wire forms:
- Frames: 20-22g wire for the frame, 26-28g to bind beads onto it. Keep coils tight and even by holding the wire under tension.
- A cabochon has no hole, so it cannot be strung or pinned unless the stash says it is drilled. Hold it in a wrap: 20g wire about 3x the stone's circumference, crossed behind and in front, bound at the top with 4-5 turns of 26g, with a loop above.
Earrings:
- Make every drop first, then join the drops to the connector, hoop or chain, and add the ear wire last.
- Drops round a hoop: thread beads onto the hoop itself only if it opens; otherwise hang each drop from it with its own jump ring.`

// Metal-tone cohesion for structural findings. Stated in warm/cool tone
// families (not exact-metal equality) so brass+copper is fine but silver on a
// brass anchor is a mismatch. The stash metal values are silver, gold_filled,
// gold, copper, brass, oxidised, other.
export const METAL_COHESION_RULE = `Metal tone cohesion: the piece's structural findings — jump rings, ear wires, head pins, eye pins, clasps, and wire — must sit in the SAME tone family as the dominant structural anchor (the chandelier finding, connector, hoop, or frame the piece hangs from). Warm family: gold, gold_filled, brass, copper, and antiqued/oxidised brass. Cool family: silver and oxidised/gunmetal silver. Do not pair a cool-tone finding with a warm-tone anchor (e.g. a silver head pin on an antique-brass chandelier connector is a mismatch); choose findings in the anchor's tone family. Warm metals may mingle with each other (brass with copper, gold with brass) — that is not a mismatch. A deliberate warm/cool mix is only allowed for the bohemian style AND must be named as intentional in colourStory. When a finding the piece needs isn't in the anchor's tone, choose another anchor or another form rather than switching family. Do NOT list a qty:0 'not used' finding as a rejected alternative in the materials.`

// Basics used to be assumed by default, so a design leaned on findings the
// maker didn't have even when another form would have used only their own. The
// stash check still allows an assumed basic (isAssumedBasicFinding), because
// some requests, like earrings with no ear wires logged, have no other form.
export const BASIC_FINDINGS_RULE = `Basic findings (jump rings, ear wires, head pins, clasps, plain wire, crimps): use the ones in the stash. If one is missing, choose a form that doesn't need it. Only when the piece the maker wants cannot be made in any form without it may you assume that basic, in the same metal as the rest of the design, and you must name it as missing from the stash in materialsCheck.notes. Nothing else may ever be assumed.`

// Strung's own taste, in every design from Make and Co-design. It is a default
// and not a constraint: the stash comes first, then what the maker asked for.
export const HOUSE_STYLE = `HOUSE STYLE — the look to aim for wherever the stash and the maker's request leave room.
The stash always wins. Never add a bead, finding or metal that is not in the stash to achieve this style. If a form needs a finding the stash doesn't have, pick another form.
What the maker asks for (piece type, style, metal, mood, or a change to a design) outranks it.

Earrings, one of these forms:
- Linear drop: 2-4 stacked beads with small spacers or bead caps and one focal bead.
- Chain dangle: beads spaced along fine chain, often ending in a teardrop.
- Chandelier: a filigree connector or hoop with 3-7 drops, symmetrical, the longest in the centre.
- Wrapped hoop: tiny stones wired around a ring, with an optional single briolette.

Necklaces and bracelets, one of these forms:
- Fine strand: small stones broken up by metal spacers.
- Quiet strand: one centre focal or pendant on an otherwise quiet strand.
- Linked stations: beads spaced along chain.
- Layered set: 2-5 strands at different lengths, only when the stash has enough for all of them. "sequence" describes the longest strand; give each other strand its own steps with its length.

Palette: pick 2-3 of these families per piece, from the colours the stash holds: garnet/wine, teal/turquoise, moss/olive, grey-blue, amber/brown, navy, amethyst, or a muted multicolour run. If the stash holds none of them, work with the colours it has.

Metal: use the stash's own metal, and prefer silver when the stash has the silver findings the piece needs. Antiqued or textured finishes suit the style.`

export const DIFFICULTY_RUBRIC = `Difficulty gating — assign difficulty from the techniques actually used:
- Beginner: Stringing, Simple Loop, Jump Ring, Crimping, Wrapped Loop, Briolette Wrap
- Intermediate: Linked Chain, Wire Coiling, Wire Wrapping, Knotting
- Advanced: Frame Forming, or any design combining three or more distinct techniques across twelve or more steps`

// Without this, a fourteen-link rosary chain becomes fourteen near-identical steps.
export const REPEAT_STEP_RULE = `One physical action per step — EXCEPT where a step is a repeating unit. Write a repeating unit ONCE and give it an explicit repeat count (e.g. "Repeat steps 3-4 until you have 12 links") instead of enumerating every repetition as its own step.`

// Optional structure field. Without it every design reads as one vertical run,
// so chandeliers and multi-drop earrings cannot be diagrammed. Both design
// routes describe it identically — the schema is generated from one object so
// the pretty (make) and compact (codesign) forms can never drift.
export const ASSEMBLY_FORMS = ['strand', 'drop', 'branched'] as const

export type AssemblyForm = (typeof ASSEMBLY_FORMS)[number]

export const ASSEMBLY_FORM_LIST_TEXT = ASSEMBLY_FORMS.map((f) => `"${f}"`).join(', ')

const ASSEMBLY_SCHEMA_SHAPE = {
  form: ASSEMBLY_FORMS.join('|'),
  anchor: 'exact component name the strands hang from, or null',
  strands: [
    {
      id: 1,
      attachAt: 'left|centre|right',
      repeat: 1,
      elements: [{ item: 'exact component name', quantity: 1 }],
    },
  ],
}

// Pretty-printed, indented two spaces to sit inside a multi-line schema block.
export const ASSEMBLY_SCHEMA_TEXT = `"assembly": ${JSON.stringify(ASSEMBLY_SCHEMA_SHAPE, null, 2).replace(/\n/g, '\n  ')}`

// Single line, for the minified blueprint schema in the codesign system prompt.
export const ASSEMBLY_SCHEMA_COMPACT = `"assembly":${JSON.stringify(ASSEMBLY_SCHEMA_SHAPE)}`

export const ASSEMBLY_RULES = `ASSEMBLY — how the piece hangs together (the "assembly" field):
- assembly is OPTIONAL. Omit it entirely for a plain single-strand necklace or bracelet — those render fine without it.
- form "strand" is one continuous run (necklace, bracelet). "drop" is a single vertical dangle (simple drop earring). "branched" is multiple drops hanging from a shared anchor (chandelier, hoop fringe, tiered earring).
- anchor is the TOP mount point that bears the piece — it must be a structural finding (an ear wire, a hoop, a filigree connector, a chandelier finding, a statement_component). In the stash these are the findings flagged [structural — can be an assembly anchor]. Null for form "strand".
- NEVER put a bead, cabochon, drop, briolette, teardrop or any dangling element in anchor — those hang FROM the anchor as strand elements. Putting a drop or cabochon in anchor builds the piece upside down.
- elements are ordered TOP to BOTTOM as the piece hangs.
- repeat means this identical strand appears N times across the anchor. Use it for evenly spaced fringe rather than listing the same strand repeatedly.
- Vary element counts between strands to make a chandelier taper — that is how the shape is expressed.
- CRITICAL: every item named in assembly must already appear in components[]. assembly describes arrangement only, never introduces new materials.
- Each strand's elements MUST list every bead in that physical drop, top to bottom, exactly as the steps build it — including junction and spacer beads (e.g. rondelles) that sit between other beads. If the steps describe a drop as rondelle → fire-polished → teardrop, the strand must list those three elements in that order, not a single teardrop. The assembly and the steps describe the same physical object and must show the same beads in the same order. Strand element quantities must reconcile with components[] and with the step counts.
- For earrings, assembly describes ONE earring. components[] still covers the pair.
- WORKED EXAMPLE (a chandelier earring): the chandelier finding (or hoop) is the anchor at the top; a central cabochon and pearl drops hang below it. The anchor is the structural finding — NOT the cabochon:
  "assembly": { "form": "branched", "anchor": "brass chandelier finding", "strands": [
    { "id": 1, "attachAt": "left", "repeat": 1, "elements": [{ "item": "freshwater pearls", "quantity": 3 }] },
    { "id": 2, "attachAt": "centre", "repeat": 1, "elements": [{ "item": "amber cabochon", "quantity": 1 }] },
    { "id": 3, "attachAt": "right", "repeat": 1, "elements": [{ "item": "freshwater pearls", "quantity": 3 }] } ] }
  Note the cabochon and pearls are strand elements hanging below; only the chandelier finding is the anchor.`

// Optional for every design, expected for strung pieces. Without it a
// necklace was drawn as one dot per component — six dots for a 36-bead strand,
// with no counts or pattern — and its length was the model's own guess. With
// it, code can draw the real strand and work out its length (src/lib/sequence.ts).
const SEQUENCE_SCHEMA_SHAPE = {
  lengthCm: 45,
  segments: [
    { repeat: 1, elements: [{ item: 'exact component name', quantity: 1 }] },
  ],
}

export const SEQUENCE_SCHEMA_TEXT = `"sequence": ${JSON.stringify(SEQUENCE_SCHEMA_SHAPE, null, 2).replace(/\n/g, '\n  ')}`

export const SEQUENCE_SCHEMA_COMPACT = `"sequence":${JSON.stringify(SEQUENCE_SCHEMA_SHAPE)}`

export const SEQUENCE_RULES = `SEQUENCE — the strand, bead by bead (the "sequence" field):
- REQUIRED for a necklace, bracelet or anklet. Omit it for every other piece type.
- lengthCm is the finished length, clasp included. Bracelets are about 18cm, anklets 24cm and necklaces 40–45cm unless the brief or the design calls for another length.
- segments run in order from one clasp end to the other and together list EVERY bead on the strand. A segment is a run of elements strung in that order, then repeated "repeat" times in a row. Write a repeating pattern once with its repeat count; write a focal or an end section as its own segment with repeat 1.
- Each element names an item exactly as it appears in components[], with how many go on in a row. A section of chain is an element with "lengthCm" in place of "quantity".
- An item's total in the sequence (quantity × repeat, summed over segments) must not exceed its quantity in components[].
- The app works out the strand's length from the sequence using the stash's bead sizes, and rejects a strand that cannot reach lengthCm. Make the counts reach it.
- Write the repeating step to a length as well as a count, e.g. "Repeat until the strand reaches 40cm, about 6 times", so the maker's ruler absorbs any error in bead size.`

// Chain, wire and cord are used by length. Counted as pieces, cutting 45cm off a
// metre of chain used to take the whole chain out of the stash.
export const COMPONENT_LENGTH_RULE = `For chain, wire and cord in components[], add "lengthCm": the centimetres to cut, with quantity 1. Leave lengthCm out for everything else.`

export const VALID_STYLES = [
  'vintage_brass',
  'delicate_gold',
  'bohemian',
  'crystal_sparkle',
  'classic_elegant',
  'earthy_natural',
  'coastal',
  'modern_artisan',
] as const

export type Style = (typeof VALID_STYLES)[number]

// Each descriptor is the LOOK first (palette, finish, proportion, arrangement),
// then "; e.g. " materials that suit it. The materials are illustrations only:
// a style has to be reachable from whatever the maker owns, so naming one
// material as required made a missing one read as a stash shortfall.
export const STYLE_DESCRIPTIONS: Record<Style, string> = {
  vintage_brass:
    'warm and antiqued — aged brass or copper tones, opaque warm colour, ornate detail, short drops with a large focal; e.g. Czech pressed or Picasso glass, filigree, bead caps',
  delicate_gold:
    'fine and minimal — long slim lines, small beads, light chain, warm gold tone, no ornament; e.g. faceted gemstone rondelles, tiny metal spacers',
  bohemian:
    'layered and relaxed — asymmetric, earthy palette, irregular shapes, mixed textures, mixed metals allowed; e.g. gemstone chips, nuggets',
  crystal_sparkle:
    'bright and light-catching — heavily faceted surfaces, high shine, crisp silver or gold; e.g. bicones, briolettes',
  classic_elegant:
    'refined and balanced — symmetric, one clear focal, polished finish, restrained palette; e.g. faceted smoky quartz, citrine, pyrite',
  earthy_natural:
    'organic and grounded — matte or unpolished textures, muted earth palette, irregular shapes; e.g. raw or tumbled stone, knotted cord, leather',
  coastal:
    'light and airy — blues, aquas, sea greens and white, bright metal (silver suits it best), open spacing; e.g. sea glass, turquoise, lapis, aquamarine',
  modern_artisan:
    'bold and pared back — asymmetric, few strong elements, matte or brushed finish, generous negative space; e.g. hammered or geometric metal, a single bold stone',
}

// Display labels for the style selector in the UI.
export const STYLE_LABELS: Record<Style, string> = {
  vintage_brass: 'Vintage Brass',
  delicate_gold: 'Delicate Gold',
  bohemian: 'Bohemian',
  crystal_sparkle: 'Crystal Sparkle',
  classic_elegant: 'Classic Elegant',
  earthy_natural: 'Earthy Natural',
  coastal: 'Coastal',
  modern_artisan: 'Modern Artisan',
}

export function isValidStyle(style: string): style is Style {
  return (VALID_STYLES as readonly string[]).includes(style)
}

// The style is a firm constraint, but never a licence to invent materials —
// the stash wins and any shortfall is reported instead of papered over.
export const STYLE_OVERRIDE_RULE = `Buildability from the actual stash ALWAYS overrides the style. Never invent components to satisfy a style. The style is a look, not a materials list: the materials after "e.g." are examples only. Express the look through palette, finish, proportion and arrangement using whatever the stash holds; lacking an example material is not a shortfall. Only if nothing in the stash can reach the look (e.g. no blues or greens at all for coastal), build the best piece the stash genuinely allows and say so plainly in materialsCheck.notes.`

// Prompt block for a chosen style, or an empty string when none was requested.
export function styleConstraint(style: Style | ''): string {
  if (!style) return ''
  return `STYLE (firm constraint on the look — palette, finish, proportion and arrangement; materials named are examples): ${style} — ${STYLE_DESCRIPTIONS[style]}
${STYLE_OVERRIDE_RULE}`
}

// Every style spelled out, for prompts that let the model pick one.
export const STYLE_MENU = VALID_STYLES.map((s) => `- ${s}: ${STYLE_DESCRIPTIONS[s]}`).join('\n')
