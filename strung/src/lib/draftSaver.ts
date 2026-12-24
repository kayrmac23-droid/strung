import { getAuthHeaders } from '@/lib/authClient'

// Saves each design to the journal as it is made. A refresh, "Change the brief"
// or a failed "Try another" used to throw away a design the maker had paid an AI
// call for, because it only existed in the page's memory.
//
// One "piece" is one journal row: an adjustment updates the row, a new design
// starts another. Saves run one after the other, so an adjustment made while the
// first save is still out updates that row instead of adding a second.

export interface SaveResult {
  id: string | null
  /** False when a newer design has replaced this one, so the page should ignore the result. */
  current: boolean
}

type Piece = { id: string | null }

async function call(method: 'POST' | 'PATCH', body: unknown): Promise<{ status: number; id?: unknown }> {
  const res = await fetch('/api/builds', {
    method,
    headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  return { status: res.status, id: res.ok ? data?.id : undefined }
}

export function createDraftSaver() {
  let piece: Piece = { id: null }
  let chain: Promise<unknown> = Promise.resolve()

  async function write(p: Piece, design: { title: string }) {
    try {
      if (p.id) {
        const r = await call('PATCH', { id: p.id, title: design.title, design })
        if (typeof r.id === 'string') return p.id
        // Removed from the journal in another tab: save it again as a new row.
        if (r.status !== 404) return null
        p.id = null
      }
      const r = await call('POST', { title: design.title, design, status: 'draft', current_step: 0 })
      if (typeof r.id === 'string') p.id = r.id
      return p.id
    } catch {
      return null
    }
  }

  return {
    /** The next save starts a new journal row; the old one stays where it is. */
    startNew() { piece = { id: null } },
    /** Carry on with a row that already exists (a design reopened after a refresh). */
    adopt(id: string) { piece = { id } },
    save(design: { title: string }): Promise<SaveResult> {
      const p = piece
      const run = chain.then(async () => {
        const id = await write(p, design)
        return { id, current: p === piece }
      })
      chain = run
      return run
    },
    /** The current row's id once any save in progress has settled. */
    async settledId(): Promise<string | null> {
      const p = piece
      await chain
      return p.id
    },
  }
}

export type DraftSaver = ReturnType<typeof createDraftSaver>
