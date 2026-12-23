import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { BUILD_LIST_SELECT, toListBuild } from '@/lib/builds'

const select = vi.fn()
const rows: Record<string, unknown>[] = []

vi.mock('@/lib/auth', () => ({
  getUserFromRequest: async () => ({ id: 'user-1' }),
  getAuthenticatedClient: () => ({
    from: () => ({
      select: (cols: string) => {
        select(cols)
        return { eq: () => ({ order: async () => ({ data: rows, error: null }) }) }
      },
    }),
  }),
}))

const row = {
  id: 'b1', title: 'Low Tide', status: 'draft', current_step: 0, started_at: null, completed_at: null,
  time_taken_minutes: null, rating: null, notes: null, created_at: '2026-09-13T00:00:00Z',
  design_description: 'Pale blues', design_pieceType: 'earrings', design_difficulty: 'Beginner',
  design_estimatedTime: '30 mins', design_components: [{ item: 'Pearl', quantity: 2 }],
  design_steps: [{ id: 1, instruction: 'String it' }],
}

describe('build list', () => {
  beforeEach(() => { select.mockClear(); rows.length = 0 })

  it('never asks for the whole design, so an embedded image cannot come with it', () => {
    const cols = BUILD_LIST_SELECT.split(', ')
    expect(cols).not.toContain('*')
    expect(cols).not.toContain('design')
    expect(BUILD_LIST_SELECT).not.toContain('imageUrl')
  })

  it('rebuilds the design shape the Bench and Journal read', () => {
    const b = toListBuild(row)
    expect(b).toMatchObject({ id: 'b1', title: 'Low Tide', status: 'draft' })
    expect(b.design).toEqual({
      description: 'Pale blues', pieceType: 'earrings', difficulty: 'Beginner', estimatedTime: '30 mins',
      components: [{ item: 'Pearl', quantity: 2 }], steps: [{ id: 1, instruction: 'String it' }],
    })
    expect(Object.keys(b).some((k) => k.startsWith('design_'))).toBe(false)
  })

  it('leaves out design keys an older row does not have', () => {
    expect(toListBuild({ ...row, design_steps: null, design_components: null }).design).not.toHaveProperty('steps')
  })

  it('GET /api/builds uses the narrow select and returns the rebuilt rows', async () => {
    rows.push(row)
    const { GET } = await import('@/app/api/builds/route')
    const res = await GET(new NextRequest('http://localhost/api/builds', { headers: { Authorization: 'Bearer t' } }))
    expect(select).toHaveBeenCalledWith(BUILD_LIST_SELECT)
    expect(await res.json()).toEqual([toListBuild(row)])
  })
})
