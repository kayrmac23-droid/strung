# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Is

Strung is an AI-powered beaded jewellery design studio. Stack: Next.js 15 (App Router), TypeScript, Supabase (auth + database), Anthropic SDK (Claude), and OpenAI (GPT Image 2 image generation). The Next.js app lives in the `strung/` subdirectory — all commands below must be run from there.

## Commands

```bash
cd strung
npm install        # install dependencies
npm run dev        # start dev server at localhost:3000
npm run build      # type-check and build for production
npm run start      # serve the production build
```

Lint with `npm run lint` (ESLint) and test with `npm test` (Vitest).

`.github/workflows/ci.yml` runs exactly these three on every pull request and on pushes to `main`: `npm ci`, then lint, test and build, on Node 22 from the `strung/` directory. It installs with `npm ci` rather than `npm install` so a lockfile that has drifted from `package.json` fails the run instead of being silently rewritten, and it sets **no environment variables** — the build must not require API keys or Supabase credentials. If a change makes the build need them, fix the change, not the workflow.

## Required Environment Variables

Create `strung/.env.local`:

```
ANTHROPIC_API_KEY=...
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
OPENAI_API_KEY=...          # required for GPT Image 2 image generation
```

## Core Loop

**Stash → Make → Build → Journal**

0. Signed-in home is the Bench (`/bench`): the stash on one thread, the build in progress, what's running low, saved ideas
1. User adds beads and findings to their Stash (`/inventory`)
2. AI reads the stash and generates a bespoke design on the Make page (`/make`)
3. User steps through the build instructions on the Build page (`/make/build/[id]`)
4. Completed and saved-for-later pieces appear in the Journal (`/journal`)

## Auth

Supabase email/password auth. **Almost everything requires a session.** `/api/sequence` is the only route with no auth check — the Palette page is the one feature that fully works signed out. Every other route calls `getUserFromRequest(req)` and returns 401 when there is no user. The one exception is the **list** form of `/api/builds` GET, which returns `[]` so the journal can render an empty state signed out. `GET ?id=` is *not* an exception — it returns 401 with `'Sign in to open this build.'`, because it answers with a single object and returning `[]` there handed the build page an array where it expects an object; the page's `!record?.id` guard then reported a misleading "Build not found" instead of prompting a sign-in. Match the shape of the response to the shape of the request.

**Password reset:** the Account page's "Forgot your password?" emails a link to `/auth/callback`. `takeRecoveryLink()` in `src/lib/supabase.ts` spots it (before the client strips the URL fragment), and the callback page or `Nav` — whichever page Supabase lands on — sends the maker to `/account?mode=reset`.

Client-side, `getSession()` from `@/lib/authClient` checks auth state before save actions, and `getAuthHeaders()` attaches the bearer token. Pages that can render signed-out (e.g. `/make`) track a `signedOut` flag by checking for `res.status === 401` on their initial fetch.

## Pages

| URL | Nav label | Description |
|---|---|---|
| `/` | — | Public landing (public nav: How it works · Sign in · Start free) |
| `/how-it-works` | How it works | Public five-step explainer |
| `/bench` | Bench | Signed-in home — built only from the maker's own stash and builds. Redirects to `/` when signed out |
| `/inventory` | Stash | Bead + findings ledger with colour-spectrum filter and detail panel (± quantity), photo identification, bulk text stash parsing |
| `/make` | Make | AI design generator + refinement + GPT Image preview |
| `/make/build/[id]` | — | Step-by-step build mode (no nav — its own bar and sticky Back/Next); stash decrement once finished |
| `/sequence` | Palette | Colour palette + repeating bead sequence generator |
| `/codesign` | Co-Design | Conversational AI co-designer |
| `/journal` | Journal | Saved and completed builds |
| `/account` | Account | Sign in / sign up |
| `/auth/callback` | — | Supabase OAuth callback |
| `/guides` | Learn | Jewellery guides + streaming AI advisor scoped to the open guide section |
| `/glossary` | — | Static glossary (active under Learn nav item) |
| `/calculator` | — | Bead count, wire length and approximate weight (`src/lib/beadMath.ts`). Under Learn; linked from the footer as "Bead math" |
| `/not-found` | — | 404 |

`Nav` has two variants. **Studio** (default): Bench · Stash · Make · Journal, with Learn (`/guides`, `/glossary`, `/calculator`, switched by `LearnTabs`) and the account avatar on the right; on phones the four destinations move to a fixed bottom tab bar and Learn stays in the top bar. Anything `position: sticky; bottom` on a studio page must clear `--tabbar-h` at ≤640px. These studio links (and the tab bar) render **only when signed in**; signed out, the studio bar shows the public links instead, and while the session check is pending it shows the wordmark alone. **Public** (`<Nav variant="public" />`, landing and How it works): How it works · Sign in · Start free (`/account?mode=signup`). The labels never change; signed in, both link to `/bench`. Make covers three tools switched by `MakeTabs` (from `@/components/Nav`): Generate `/make`, Co-design `/codesign`, Palette `/sequence` — note `/sequence` is labelled **Palette**. Build mode renders no `Nav`; its `<main>` uses `page-main page-main--bare`.

## API Routes

| Route | Method(s) | Auth | What it does |
|---|---|---|---|
| `/api/inventory` | GET, POST, DELETE, PATCH | yes — 401 on all methods | CRUD for `beads` and `findings` tables. Writes go through `cleanStashInput()` in `src/lib/stashItems.ts` (enum, hex, quantity and length checks — rejects with 400 naming the field). GET answers 500 if either table read fails, never an empty stash |
| `/api/make` | POST | yes — 401 | AI generates one design as structured JSON. Validates `pieceType` and `style` against allowlists (`style` is the firm aesthetic constraint; `mood` stays optional free text underneath it) and the optional `metal` (see Metal Choice). Accepts `previousDesign` + `adjustment` for refinement, and `recentTitles` to avoid repeats. Retries once on a truncated, unparseable, wrongly shaped or stash-violating reply, or a necklace/bracelet/anklet whose strand is missing or can't reach its length (see Strand Sequence & Length); 502 if neither attempt produced a design. The stash check is `checkComponents()` in `src/lib/stashCheck.ts`. Components not in the stash are allowed only when `isAssumedBasicFinding()` (same file, re-exported from `makePrompt.ts`) says the name's head noun is a basic finding (jump ring, ear wire, clasp, crimp, wire…) — a name that merely contains one of those words is still checked |
| `/api/make/image` | POST | yes — 401 | Builds an image prompt via Claude, calls OpenAI GPT Image 2 (`gpt-image-2`) |
| `/api/builds` | GET, POST, DELETE, PATCH | yes — bare `GET` returns `[]` without auth, `GET ?id=` and all other methods 401 | CRUD for `builds` table. The list form returns only the design keys the Bench and Journal cards read (`BUILD_LIST_SELECT` / `toListBuild()` in `src/lib/builds.ts`) — add a key there if a card needs one. `GET ?id=` returns a single build whole, 404, or 401. Writes go through `cleanBuildInput()` in `src/lib/builds.ts`, which strips `design.imageUrl` and caps the design at 100KB |
| `/api/builds/stash` | POST | yes — 401 | Takes a finished build's materials out of the stash, once. 409 if the build isn't finished. See Build Completion & Stash Decrement |
| `/api/sequence` | POST | **no** | Colour palette + bead sequence JSON. Validates `harmonyType` / `pieceType` against allowlists, sanitises `anchorFamily`, caps `beads` at 100. The model reply is shape-checked by `normaliseSequenceResult()` (`src/lib/sequenceResult.ts`) — 502 if no palette came back |
| `/api/codesign` | POST | yes — 401 | Streaming co-design chat (Claude). The history is rebuilt by `sanitiseChatMessages()` (`src/lib/chatMessages.ts`): text and inline base64 images only, empty turns dropped, last turn must be the user's |
| `/api/advice` | POST | yes — 401 | Streaming jewellery advice (Claude). The Learn page sends the open `guide` id and `section` index; the route looks the text up (`guideSection()` in `src/lib/guideLinks.ts`) and puts it in the system prompt, so the advisor agrees with the guide on screen. An unknown section means no guide, not an error |
| `/api/identify` | POST | yes — 401 | Vision identification (Claude). Identifies every distinct bead/finding group in one photo and returns `{ beads: [], findings: [] }` with per-item `confidence` (`certain`/`likely`/`unsure`), normalised via `src/lib/stashItems.ts`. There is only this multi mode — the Stash page sends `mode: 'multi'`, but the route ignores the field |
| `/api/parse-stash` | POST | yes — 401 | Parses a plain-text stash description into `{ beads: [], findings: [] }` for the review flow (Claude) |

There is no `/api/designs` route.

## AI Response Patterns

Two patterns:

1. **JSON** (`/api/make`, `/api/identify`, `/api/sequence`, `/api/parse-stash`): Uses `client.messages.create()`, then parses the reply with `parseJsonLoose()` from `@/lib/colour` — it strips markdown fences (`stripJsonFences()`) and falls back to the outermost `{...}` block when the model wraps the JSON in prose. All four routes use it; never re-inline `.replace(/```json|```/g, '').trim()` + `JSON.parse()`. Prompts say "Return ONLY valid JSON, no markdown, no backticks". Each route checks `stop_reason === 'max_tokens'` before parsing. An AI-side failure (truncated, empty, unparseable or wrongly shaped reply) returns `{ error: '...' }` with **502**; 500 is for exceptions that escape (upstream call threw, database read failed). `/api/make` retries the call once before giving up. Catch the `parseJsonLoose()` throw and answer 502 yourself — letting it escape to the route's outer catch turns an unreadable model reply into a 500. Images are downscaled client-side to 1568px JPEG via `src/lib/imagePrep.ts` before upload — never send raw camera files (Vercel caps request bodies at 4.5MB).

2. **Streaming** (`/api/advice`, `/api/codesign`): Uses `client.messages.stream()` and hands it to `streamTextResponse()` from `@/lib/apiRequest`, which awaits the first event before answering (so an upstream failure is a 502, not a 200 with an empty body), pipes text deltas into a `text/plain` `ReadableStream`, cancels the upstream if the reader goes away, appends `STREAM_ERROR_MARKER` when the reply stops at `max_tokens`, and logs the same `ai-usage` line as `logUsage()`. The client reads with `readTextStream()` from `@/lib/streamText` — never `decoder.decode(value)` without `{ stream: true }`, which corrupts multi-byte characters split across chunks.

Every AI route uses the same model, exported as `MODEL` from `src/lib/apiRequest.ts` (currently `claude-sonnet-5-5`). Import it rather than inlining the id — it was inlined at eight call sites, so a model change meant eight edits and a missed one left a route silently on the old model.

## Image Generation

`/api/make/image`: used by Make and Co-design, both **on demand** via a "Render preview" button — never automatically, since every design or revision would otherwise be a paid render (Make rendered after every design and refine until it was changed). The route rebuilds the design field by field with length caps before prompting. Claude first generates an optimised image prompt (under 850 chars) from the design JSON, then calls OpenAI's `gpt-image-2` model at `1024x1024` / `medium` quality (`high` is ~4× the price for a reference picture). GPT image models always return base64 (`b64_json`) — the `url` response format DALL·E used isn't supported — so the route wraps it in a `data:image/png;base64,…` URI and returns `{ imageUrl }`. The route returns `501` if `OPENAI_API_KEY` is not set, and `429` once the user has used `IMAGE_DAILY_CAP` renders in 24h (see Daily Caps). The OpenAI request has a 120s timeout (`OPENAI_TIMEOUT_MS`); a timeout answers 502. If the Claude prompt-writer call fails, truncates or returns nothing, the route falls back to `buildFallbackImagePrompt()` rather than failing the render. (Note: OpenAI removed `dall-e-3` from the API on 2026-05-12; GPT image models also require organization verification to call.)

## Daily Caps

Every paid AI route except the public `/api/sequence` checks a per-user rolling-24h ceiling before its first paid call: `checkDailyAllowance(supabase, user.id, kind, DAILY_CAPS[kind])` then `dailyCapReached(kind)` (429) — `DAILY_CAPS` in `src/lib/dailyCap.ts` holds `image` 25, `make` 100, `codesign` 200, `identify` 60, `parse-stash` 60. Uses are counted in `usage_events` and recorded by `recordDailyUse()` **only after the call succeeds** (an image came back, a design was returned, the stream's first event arrived), so an upstream failure does not spend the allowance. The check fails open and logs if the table is unreachable. A new paid route must do the same — the per-instance `rateLimit()` alone does not bound a scripted account's daily spend. The caps also exist because RLS alone does not stop a user calling Supabase directly; the README's "data constraints" SQL is the database-side half of that.

## Shared Route Helpers

`src/lib/apiRequest.ts` holds the plumbing every API route repeats. Use it rather than re-inlining a copy:

- `getToken(req)` — bearer token, or `''` when absent.
- `parseBody(req)` — `null` when the body is not valid JSON (answer 400), `{}` when it parses to a non-object (a number, string, `null`, or array) so the caller falls through to its own field validation.
- `firstTextBlock(msg)` — the first `type: 'text'` block of an Anthropic response, `''` if there is none. **Never read `content[0]` directly** — that assumes the first block is text, so a leading non-text block silently yields `''` and the route reports a parse failure for a good response.
- `truncStr(v, max)` — clamp a prompt field; non-strings become `''` rather than being coerced, so an object's `toString` cannot smuggle text past the cap.
- `STREAM_ERROR_MARKER` — appended in-band when a stream dies partway. Past the first chunk the status line is already sent, so this is the only way to tell the reader the text is incomplete.
- `streamTextResponse(stream, label)` — the whole streaming response for `/api/advice` and `/api/codesign`; see AI Response Patterns.
- `withEffort(level)` — spread into every `messages.create()` and `messages.stream()`. On `claude-sonnet-5-5`, omitting `output_config` runs adaptive thinking at default effort: those tokens bill as output and count against `max_tokens`. Levels in use: `medium` for `/api/make`, `/api/identify` and `/api/codesign`, `low` for the image-prompt writer, `/api/parse-stash`, `/api/sequence` and `/api/advice`. Do not pass `temperature`/`top_p`/`top_k` — non-default sampling values are rejected on this model.
- `logUsage(label, msg)` — one `ai-usage` JSON line (input/output tokens, `cacheRead` / `cacheWrite`, stop reason) per call; grep the runtime logs for it to see real cost, whether the cache is hitting, and whether a reply was cut off by `max_tokens`.
- `CACHE_EPHEMERAL` — the `cache_control` marker for a prompt-cache breakpoint (5-minute TTL). Reads bill at 0.1× input, writes at 1.25×, and a prefix under 512 tokens is silently not cached.

## Prompt Caching

Caching is a byte-exact prefix match, so prompts are ordered by how often each part changes: static instructions → the maker's stash → the request. **Never interpolate anything per-request (stash, style, a date) into a cached static block** — it silently turns every read back into a full-price write.

- `/api/make`: `MAKE_SYSTEM` (`src/lib/makePrompt.ts`) is the static rules, example and schema as one cached system block. The user turn is `makeUserContent()`: the stash block (breakpoint), then the request, then on the repair retry the feedback — so the retry and any refine within five minutes read the system prompt and stash from the cache. The retry shows the model the design it is correcting (`retryFeedbackText()`); it used to say "keep everything else the same" without it.
- `/api/codesign`: the static `CODESIGN_SYSTEM_PROMPT` (breakpoint) then the stash as a second system block (`stashSummaryText()`, the same listing `/api/make` sends — don't write a second one), plus top-level `cache_control` so each turn reads the earlier turns, photos included, back from the cache.
- `/api/advice`, `/api/identify`, `/api/parse-stash`, `/api/sequence` and the image-prompt writer are not cached: their static text is near or under the 512-token minimum, and they are one-shot calls.

`src/lib/richText.ts` is the single HTML escaper and formatter for everything rendered through `dangerouslySetInnerHTML` (the guide body, the advisor answer, the co-design chat bubble). Call `formatRichText(text, PRESET)` with `GUIDE_PROSE`, `ADVISOR_ANSWER` or `CHAT_MESSAGE`. **Escaping runs over the raw text before any markdown replacement** — reversing that order would let markup in the source survive as live HTML. Do not add a fourth local escaper.

## Shared Design Vocabulary

`/api/make` and `/api/codesign` both produce buildable designs, so the parts of their prompts that must agree live in `src/lib/designVocab.ts` rather than in each route: `ALLOWED_TECHNIQUES` (also used to validate `steps[].technique`), the technique glossary, `BUILD_RULES`, the difficulty rubric, the repeating-step rule, the `ASSEMBLY_*` and `SEQUENCE_*` blocks, `COMPONENT_LENGTH_RULE`, `HOUSE_STYLE`, `BASIC_FINDINGS_RULE`, and the `VALID_STYLES` allowlist with its descriptors. Change it there — never inline a copy into a prompt, or the two routes drift.

The Make page imports `VALID_STYLES` / `STYLE_LABELS` / `STYLE_DESCRIPTIONS` from the same module for its style selector, so the UI cannot offer a style the API would reject.

## Build Rules

`BUILD_RULES` in `designVocab.ts` is how Strung builds (gauges, loop and crimp method, pin lengths, which clasp), condensed by hand from the Learn guides and in the cached system prompt of `/api/make` and `/api/codesign`. Its sizes choose between what the maker has; they never outrank the stash. When a guide's figure changes, change it here too: `buildRules.test.ts` pins the shared ones. Nothing in code checks that a design's steps follow these rules.

## House Style

`HOUSE_STYLE` in `designVocab.ts` is Strung's own look (forms, palette families, silver preferred when the stash has it) and is in the cached system prompt of both `/api/make` and `/api/codesign`, for every maker. Order of precedence: the stash, then what the maker asks for (piece type, style, metal, mood, adjustment), then the house style. It must never add a bead, finding or metal the stash lacks; a form that needs a missing finding gives way to another form. `BASIC_FINDINGS_RULE` applies the same idea to jump rings, ear wires and the like: assumed only when no form of the requested piece works without them. That is a prompt rule only; `checkComponents()` still accepts an assumed basic and the page marks it as not in the stash.

## Metal Choice

Make's optional metal (`silver`, `oxidised_silver`, `antique_brass`, `copper`, `gold`; default `''`, any) lives in `src/lib/metalChoice.ts`. It wins over a metal the style names. `metalConstraint()` goes in the per-request text, never the cached system prompt, and `metalViolations()` checks the reply: a stash finding in another metal feeds the one repair retry and is named in `materialsCheck.notes` if it is still there. When a name is held in several metals, only the rows in the chosen one count towards the quantity or length. A stash metal of `other`, and hidden beading wire, always pass; `oxidised` is read from the finding's name. Only findings are checked in code, not metal beads. The choice is saved in the design's `brief`; an adjustment that names a metal lifts it (`briefForAdjustment()`). **Keep the default at Any.** Any sets no constraint, but the house style leans to silver when the stash has it; a chosen metal overrides that.

## Design Reference Pool

`src/data/referencePool.json` holds 173 references from a Pinterest inspiration board, read through `src/lib/referencePool.ts`. It is **descriptive, not prescriptive** — it exists to widen the range Strung can draw on. The eight styles in `designVocab.ts` remain the only firm aesthetic constraint; **never feed the pool to a design prompt as a style constraint**, and never let it narrow what the app will generate.

165 records are tagged, 6 are tutorial graphics marked `status: 'excluded'`, and 2 are duplicate images marked `status: 'duplicate'` pointing at the record that carries the tags. Filter with `isTagged()` or use the pre-filtered `TAGGED_REFERENCES`. `pin-158` onwards were added on 2026-12-27 and carry Pinterest's opaque `e1_…` pin ids, because it no longer publishes numeric ones; to find what is new on the board, compare the hash in `image_url`, not the pin id. `strung_style_affinity` still uses only four of the eight styles.

Every value comes from the image, not from the source board's keyword tags (those were unreliable and are not used). Fields are controlled vocabularies published in the JSON's `vocabulary` block so the tags merge with other sources; a test asserts both that nothing uses an unpublished value and that nothing is published that tags nothing. `technique_hints` is constrained to `ALLOWED_TECHNIQUES` and `strung_style_affinity` to `VALID_STYLES`, so neither can drift from `designVocab.ts`.

**Uncertainty is part of the data.** Material and metal names are visual guesses — 262 of 365 material entries are `confidence: 'uncertain'` and carry `alternatives`. Surface them as guesses or not at all; never state one as fact. No measurement was taken from any image: `dimensions.range_mm` is null unless a hand in frame gave a scale reference, and where present `estimated` is true.

`findReferences(query)` ands across fields and ors within one. `sampleVariedReferences(count, seed)` spreads a deterministic sample across distinct forms so a sample reads as a range rather than one silhouette repeated.

**Nothing consumes this yet** — it is data plus a loader, deliberately not wired into any route, because wiring it into `/api/make` is exactly the move that would turn a variety pool into a style constraint. Decide a consumer before it ages into the same dead weight as the palette exports below.

## Design Assembly

`assembly` is an **optional** top-level field on a design: `{ form: 'strand' | 'drop' | 'branched', anchor, strands[] }`, where each strand has an `attachAt`, a `repeat` count and `elements` ordered top to bottom. It describes arrangement only — every item it names must already appear in `components[]`.

`src/lib/assembly.ts` holds everything runtime about it: `validateAssembly()` (called from `validateDesign()` in `/api/make`, so failures feed the existing one-shot repair retry; called again on the parsed blueprint in the codesign page, which streams and so has no retry — an invalid assembly is dropped there), `normaliseAssembly()` and the branched layout maths. The prompt schema and rules live in `designVocab.ts` as `ASSEMBLY_SCHEMA_TEXT` (pretty, for `/api/make`), `ASSEMBLY_SCHEMA_COMPACT` (one line, for the codesign blueprint) and `ASSEMBLY_RULES`; all three derive from one shape object so the routes cannot drift.

`src/components/Schematic.tsx` picks its layout: a usable branched assembly (`normaliseAssembly()`) draws the anchor glyph at top centre with each strand hanging below it; otherwise a strung piece with a `sequence` (`checkStrand()`) draws the strand layout (next section); anything else draws the original single column. `builds.design` is jsonb and rows saved before either field exist, so the single column must stay the default.

Glyph radius scales with the matched stash bead's `size` via `src/lib/beadSize.ts`. `beads.size` is a **category** (`seed`/`small`/`medium`/`large`/`statement`), not a measurement — there is no millimetre column — so each category maps to the midpoint of its Calculator range; free text like `8mm` is read too. `medium` is the reference (scale 1), and an empty or unreadable size draws at the default radius, byte-identical to before. Findings never scale (their `size` is a gauge, length or ring diameter). Rows and the column margin widen only when a glyph is above the default radius. The size comes from the live stash, not from `builds.design`, so a design's diagram changes if the matched stash bead's size changes.

Each element resolves to a stash item in this order: a bead it names (both-ways name substring), then a finding it names, then a bead whose colour it contains as a whole word. Colour is the last resort — it once ran in the same pass as the name check, so an earlier bead sharing a colour shadowed the bead or finding the element actually named.

## Supabase Access

### Client-side
`src/lib/supabase.ts` exports the singleton `supabase` client (used for auth session management). `src/lib/authClient.ts` exports `getAuthHeaders()` and `getSession()` for use in `'use client'` components.

### Server-side (API routes)
**All API routes that read or write user data must filter rows by `user_id`.**

Use `getAuthenticatedClient(token)` from `@/lib/auth` to create a Supabase client with the user's JWT in the `Authorization` header so Row Level Security (RLS) applies. Use `getUserFromRequest(request)` to extract the `User` object from the `Authorization: Bearer <token>` header.

```typescript
import { getUserFromRequest, getAuthenticatedClient } from '@/lib/auth'

export async function GET(request: Request) {
  const user = await getUserFromRequest(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const supabase = getAuthenticatedClient(request.headers.get('Authorization')!.replace('Bearer ', ''))
  // ...
}
```

Do **not** use the singleton client from `src/lib/supabase.ts` in API routes — RLS will not apply.

### Database tables

The Supabase database requires three tables (plus an optional fourth, `usage_events`, which backs the daily AI caps — see README):

| Table | Type exported from |
|---|---|
| `beads` | `BeadItem` in `src/lib/supabase.ts` |
| `findings` | `FindingItem` in `src/lib/supabase.ts` |
| `builds` | no exported type — shape defined inline in pages |

`src/lib/supabase.ts` exports only `BeadItem` and `FindingItem`. There is no `DesignItem` type and no `designs` table — saved designs are stored as the `design` jsonb column on `builds`.

Only `beads` and `findings` are writable through `/api/inventory`; the allowlist lives in `ALLOWED_TABLES` / `isAllowedTable()` in `@/lib/colour`, and any new table reachable by a `?table=` param must be added there — along with its field rules in `cleanStashInput()`.

The canonical `CREATE TABLE` SQL — including the `user_id` column on every table, `user_id` indexes, and per-user RLS policies — lives in README.md → "Set up the database". All three tables are per-user: the API filters every query by `user_id` and RLS enforces it. A table created without `user_id`/RLS will not work with these routes, and a missing table surfaces as PostgREST error `PGRST205` (logged server-side; the UI shows the sanitized "Database error").

`builds.rating` is `text` (`loved_it` / `good` / `could_be_better`), not an integer.

## Build Mode Progress

Build mode is device-first: `src/lib/buildProgress.ts` writes each change to localStorage, the page shows it at once, and `syncBuild()` sends it (one request at a time per build; retried on `online` and every 20s). Never make a step change wait for the network. `withPending(build)` lays unsent changes over a server row — the Bench and Journal use it too, and send what is pending. A row the server says is `completed` is never reopened by an older pending step. A reload with no signal still fails: there is no service worker.

`time_taken_minutes` is time at the bench, not finish minus start. `useBenchSession()` runs the clock (stops after 30 minutes without a touch; a silence over 15 minutes is a break) and holds the screen wake lock. Show it with `formatBenchTime()`.

"Read up on …" links come from `guideHref()` in `src/lib/guideLinks.ts`, which maps each technique to a section of `src/data/guides.ts` by heading; a test fails if a heading is renamed without it.

## Design Autosave

Make and Co-design save every design to `builds` as a `draft` the moment it arrives, through `createDraftSaver()` (`src/lib/draftSaver.ts`). An adjustment updates the same row; a new design (or, in Co-design, a changed title or piece type) starts another. Make keeps the id in the URL (`/make?design=<id>`) so a refresh reopens it, and only clears the design on screen once its replacement has arrived.

## Co-design Conversation

The chat is kept on the device by `src/lib/codesignChat.ts` (localStorage, keyed by user id) and put back when `/codesign` opens, so Back, a refresh or a closed tab doesn't lose it. It holds the messages, the blueprint, its journal id and, under a separate key, the unsent text. A question whose reply never arrived goes back in the message box. When storage is full the oldest photos are dropped first, never the conversation. It does not sync between devices, and a rendered preview is not kept.

A restored blueprint goes back to updating its journal entry only if that entry is still a `draft`; otherwise a revision starts a new one, so an old chat can't change a piece already being built. Because a reload no longer clears the chat, "New chat" is the only way to start over, and it asks first.

## Strand Sequence & Length

`sequence` is an optional top-level field, required by the prompts for a necklace, bracelet or anklet: `{ lengthCm, segments: [{ repeat, elements: [{ item, quantity } | { item, lengthCm }] }] }`, the strand from one clasp end to the other. Every item must be in `components[]`, and an item's sequence total must not exceed its component quantity. `src/lib/sequence.ts` reads it (`normaliseSequence()`), estimates the finished length (`estimateStrandLength()`) and validates it for `/api/make`'s retry (`validateSequence()`).

**Bead sizes are categories and must never be required**, so lengths are ranges: each category maps to the range in the Calculator's size guide (seed beads by their length along the hole), times a shape factor (a rondelle takes half to three-quarters of its size along the strand), plus 1–2.5cm for the clasp. Typed sizes are read too (`8mm`, `6x4mm`, `11/0`). A strand is rejected only when even the most generous reading misses the target by 10% (`lengthStatus()` → `short`/`long`); anything closer is left to the maker's ruler, which is why the prompt asks for repeating steps written to a length. A bead with no readable size makes the status `unknown`, never `short`. Show the middle of the range first (`midCm()`) and the range after it.

The Make and Co-design pages show the same check (`checkStrand()`), and `designProblems()` turns it and the stash check into sentences Co-design can send back with "Ask to fix these", since its streaming route has no retry.

## Stash Check

"All in stash" is worked out by `checkComponents()` in `src/lib/stashCheck.ts`, never read from the model's `materialsCheck.allAvailable`. It matches names exactly (trim + lowercase, like the stash decrement) and gives each item `ok`, `short`, `missing`, `assumed` (a basic finding not in the stash — allowed, but it means the design is *not* all in stash) or `unmeasured`. Chain and wire are measured by length: a component's `lengthCm` against the length written in the stash row's size (`parseLengthCm()`: "1m", "45cm", "18in"). A chain row with no length recorded is `unmeasured` — in stash, but the length used can't be checked.

## Build Completion & Stash Decrement

A finished build offers to subtract the materials used from the stash until it has been done (`builds.stash_updated_at`). `POST /api/builds/stash` matches `design.components[].item` against bead and finding **names** using a trim + lowercase comparison, checking beads first, then findings (`planStashDecrements()`). Rows that share a name are drained in order. Unmatched components are skipped, and quantities are rounded to whole numbers and floor at 0.

The subtraction runs in one transaction in the `take_build_from_stash` database function (README SQL), which also sets `stash_updated_at` — so it happens once, all or nothing. Do not go back to one PATCH per row from the client. Because matching is name-based, a design component whose wording drifts from the stash entry will simply not decrement. Keep that in mind before relying on stash counts being exact.

Chain and wire come off by length (`planStash()`): a measured row of one piece has the cut taken off its size ("1m" → "55cm"; once less than 1cm would be left, the piece itself is taken), a row of several equal pieces loses whole pieces, and a row with no recorded length — or a design that gives no `lengthCm` — is left alone and returned in `notCounted`, which build mode names. Taking the whole chain for a 45cm cut was the bug this replaced.

## Styling Conventions

No CSS framework. Two layers:

- **Utility classes** in `src/app/globals.css`: `.btn-primary` (oxblood) / `.btn-outline` / `.btn-ghost` with `.btn-md` / `.btn-lg`, `.chip` (state via `aria-pressed` / `aria-selected` / `.is-on`), `.display` + size classes `.d-hero` `.d-1` `.d-2` `.d-3` `.d-card`, `.eyebrow`, `.aside-line`, `.link-under`, `.panel` / `.panel-head` / `.well` / `.row-line`, `.tray-grid` (2px mosaic; tune with `--min`), `.split`, `.wrap`, `.ss-up`, plus `.card`, `.tag`, `.input-base`, `.select-base`, `.label`, `.prose`. `.btn-silver` and `.spinner` survive as legacy aliases.
- **Beads are drawn in CSS** by `<Bead hex shape size />` (`src/components/Bead.tsx`, style from `beadStyle()` in `src/lib/bead.ts`), threaded with `<Strand>`; `<StepStrand>` is the build-progress strand. `beadFormFor()` maps a stash row's free-text shape to one of six forms; `colourFamily()` drives the Stash spectrum filter; `strandFromComponents()` / `stepColours()` colour a design from the stash by name. Public pages draw only the illustrative beads in `src/lib/demoBeads.ts` — never real stash data.
- **Inline styles** for layout, spacing, and one-off values — used heavily throughout.

CSS custom properties (`:root`) handle the colour palette — the mocha ladder in DESIGN.md (`--bean` `--roast` `--mocha` `--umber` `--seam` `--saddle` `--tan`, `--cream` `--text2` `--meta`, `--button-accent` oxblood, `--sage`, `--ochre`). Use variables in all new code; the legacy names (`--surface`, `--border`, `--silver`, …) are aliases onto the ladder.

Fonts: `var(--font-display)` = Gloock (every heading), `var(--font-body)` = Instrument Sans (UI + prose, and the `strung` wordmark), `var(--font-serif)` = Newsreader italic (marginalia, AI replies, accent words inside headlines), `var(--font-mono)` = DM Mono (labels/tags/meta/buttons).

**Type scale.** Every font size comes from the `--fs-*` tokens on `:root` in `globals.css` — text `--fs-3xs` (10px) … `--fs-lg` (20px) plus fluid `--fs-intro`, headings `--fs-heading-sm/-/-lg` (24/30/36px), and fluid `--fs-display-xs` … `--fs-display-hero` (the `.d-*` classes use these). Inline styles take them as strings: `fontSize: 'var(--fs-md)'`. Never write a px or `clamp()` font size in a page — pick the nearest token, or add a step to the scale if none fits. Two knobs scale the whole app: `--text-scale` and `--display-scale` (both `1`); "make the type smaller" is a change to one of those lines. Exceptions kept literal on purpose: `.input-base` / the phone `.select-base` stay at 16px (iOS zooms any field under 16px on focus), the 7px difficulty dot in Guides is a glyph, and `Schematic.tsx` SVG `fontSize` values are diagram units inside its viewBox.

The `next/font` variable classes go on `<html>`, not `<body>`: `globals.css` composes them into `--font-body` / `--font-mono` / `--font-serif` on `:root`, and a `var()` that is undefined where it is declared invalidates the whole property. On `<body>` every face silently fell back to Times New Roman.

Fonts are **self-hosted** via `next/font/local` from `src/app/fonts/` (latin-subset woff2 plus each family's OFL licence). Do not switch back to `next/font/google`: it downloads from Google during the build, and a failed download fails the whole build with "Build failed because of webpack errors". The CSP `font-src` is `'self'` only, so a font loaded from a third-party URL will also be blocked at runtime. To add a weight, download its woff2 into that folder and add it to `layout.tsx`.

**Text colour vs UI colour.** `--madder` (#C4564C) is 3.74:1 on `--mocha` cards — fine for borders, dots and focus rings (WCAG 1.4.11 asks 3:1 of non-text) but under the 4.5:1 AA floor for the 10–11px mono caps it was being used at. Small text on the accent uses `--madder-text` (#D17A72, 5.60:1); `--madder` itself is unchanged and stays for every non-text use. Likewise `--field-edge` (#6E6A66, 3.31:1 on `--roast`) is the input/select border — `--seam` was 1.62:1 there, an effectively invisible control boundary. Every token keeps R > G ≥ B per DESIGN Rule 1.

**Responsive layout.** Redesigned pages use `.wrap` (max 1280px, fluid `clamp(18px,4vw,44px)` sides; `.wrap--wide` is 1360 for public pages) and fluid grids (`.tray-grid`, `.split`) built on `repeat(auto-fit, minmax(min(100%, var(--min)), 1fr))`. Never combine an auto-fit grid with `grid-column: span 2` — it overflows once the grid drops to one column (`.bench-grid` uses a media query instead). The older `.page-pad` / `.blueprint-grid` / `.form-grid-3` / `.stats-grid-4` remain for the Learn pages and forms. The handoff's sizes were written in container units (`cqw`); they are ported as `vw` because `container-type` on `<main>` would make it the containing block for every `position: fixed` descendant.

**Page shell.** Every page renders `<main id="main" className="page-main">` (`page-main--public` under the public nav, `page-main--bare` in build mode) rather than repeating the nav offset / `minHeight` inline. `.page-main` carries both (`--nav-h` 64px, `--nav-h-public` 68px, plus bottom padding for the phone tab bar), and `id="main"` is the target of the `.skip-link` that `Nav` renders as the first focusable element on the page. Use `100dvh`, never `100vh` — mobile browser chrome makes `100vh` overflow the viewport.

## Path Alias

`@/` maps to `src/`. Examples: `@/lib/supabase`, `@/lib/auth`, `@/lib/authClient`, `@/components/Nav`.

## Known Constraints

- **Vercel**: Root directory must be set to `strung/`. Do not add a `vercel.json` with a `builds` key. `vercel.json` pins functions to `syd1` because the Supabase project is in `ap-southeast-2`; Vercel's default (`iad1`) put a Pacific crossing on every query. Move both together.
- **Next.js 15**: Components that use event handlers or browser APIs must have `'use client'` at the top.
- All pages are `'use client'` React components.
