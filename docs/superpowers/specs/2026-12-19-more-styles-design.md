# More style options — short design

**Intent.** The four styles (Vintage Brass, Delicate Gold, Bohemian, Crystal Sparkle) don't cover looks on the maker's own inspiration board, so Delicate Gold ends up as a catch-all (96 of 149 tagged references). Add four styles drawn from the board's most common uncovered tags.

**Goals.** Four new styles available on Make (chip selector), accepted by `/api/make`, and offered in Co-design's style menu.

**Non-goals.** Retagging `strung_style_affinity` in the reference pool; wiring the pool into any prompt; changing the four existing styles.

**Anti-goals (maker's own).** No style description may call for pearls, shells, or wooden seeds.

**The four styles** (`src/lib/designVocab.ts`):
- `classic_elegant` — Classic Elegant: faceted smoky quartz, citrine and pyrite, polished gold or silver, symmetric, refined.
- `earthy_natural` — Earthy Natural: raw or tumbled labradorite, kyanite and jasper, knotted cord or leather, matte finishes, muted earth palette.
- `coastal` — Coastal: sea glass, turquoise, lapis, aquamarine and other blues, bright silver, airy spacing.
- `modern_artisan` — Modern Artisan: hammered or geometric metal, a few bold stones, asymmetric, matte, generous negative space.

**Constraints.** All four keep the one-tone-family metal rule (only Bohemian may mix warm/cool). Stash-wins override applies unchanged. Chip row already wraps (`.chip-row { flex-wrap: wrap }`).

**Approaches.**
1. *Extend the existing allowlist in `designVocab.ts`* (picked) — one source; Make UI, API validation and Co-design menu all derive from it.
2. Separate "extended styles" list — rejected: two lists to keep in sync, which is what `designVocab.ts` exists to prevent.
3. Free-text style — rejected: the style is a firm constraint validated against an allowlist; free text loses that.

**Left to the builder.** Exact descriptor wording, within the materials above; a test that no descriptor mentions pearl/shell/seed/wood.
