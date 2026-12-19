# More Styles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add four styles (classic_elegant, earthy_natural, coastal, modern_artisan) to the shared style allowlist.

**Architecture:** Extend `VALID_STYLES`, `STYLE_DESCRIPTIONS`, `STYLE_LABELS` in `strung/src/lib/designVocab.ts`; Make chips, `/api/make` validation and the Co-design `STYLE_MENU` all derive from them.

**Tech Stack:** TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-19-more-styles-design.md`

## Global Constraints
- No style descriptor mentions pearls, shells, or wood/seed pods.
- `METAL_COHESION_RULE` unchanged: Bohemian stays the only style allowed a warm/cool metal mix.

## Review Focus
- A descriptor that names an excluded material slips in on a later edit → pinned by the exclusion test.
- Existing saved builds/requests with the old four keys keep validating → existing `isValidStyle` test covers all of `VALID_STYLES`.
- `referencePool` test asserts `style_tags` outnumber `VALID_STYLES` (20 > 8) → run the full suite.

---

### Task 1: Four new styles

**Files:**
- Modify: `strung/src/lib/designVocab.ts`
- Test: `strung/src/__tests__/designVocab.test.ts`
- Modify: `CLAUDE.md` ("The four styles in designVocab.ts" → "The styles in designVocab.ts")

**Interfaces:** Produces `Style` union widened with `'classic_elegant' | 'earthy_natural' | 'coastal' | 'modern_artisan'`.

- [ ] **Step 1: Write failing tests** in `describe('style metadata')`:
  - `it('offers the four added styles')`: `expect(VALID_STYLES).toEqual(expect.arrayContaining(['classic_elegant','earthy_natural','coastal','modern_artisan']))`
  - `it('never calls for pearls, shells or wood')`: for every style, `expect(STYLE_DESCRIPTIONS[s]).not.toMatch(/pearl|shell|wood|seed pod/i)`
- [ ] **Step 2:** `cd strung && npx vitest run src/__tests__/designVocab.test.ts` → first test FAILS.
- [ ] **Step 3:** Add the four keys, labels (Classic Elegant, Earthy Natural, Coastal, Modern Artisan) and descriptors per the spec's material lists.
- [ ] **Step 4:** `npm run lint && npm test && npm run build` → all pass.
- [ ] **Step 5:** Commit.
