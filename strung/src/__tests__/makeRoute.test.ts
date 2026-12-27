import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const create = vi.hoisted(() => vi.fn())
let findings: unknown[]

vi.mock('@anthropic-ai/sdk', () => ({ default: class { messages = { create } } }))
vi.mock('@/lib/dailyCap', async (orig) => ({
  ...(await orig<typeof import('@/lib/dailyCap')>()),
  checkDailyAllowance: async () => ({ allowed: true }),
  recordDailyUse: async () => {},
}))
vi.mock('@/lib/auth', () => ({
  getUserFromRequest: async () => ({ id: 'user-1' }),
  getAuthenticatedClient: () => ({
    from: (t: string) => {
      const q = { select: () => q, eq: () => q, order: () => q, limit: async () => ({ data: t === 'findings' ? findings : [], error: null }) }
      return q
    },
  }),
}))

import { POST } from '@/app/api/make/route'

const post = (body: unknown) => POST(new NextRequest('http://localhost/api/make', { method: 'POST', body: JSON.stringify(body), headers: { Authorization: 'Bearer t' } }))
const reply = (item: string) => ({
  stop_reason: 'end_turn',
  usage: {},
  content: [{ type: 'text', text: JSON.stringify({ title: 'T', pieceType: 'earrings', components: [{ item, quantity: 2 }], steps: [{ id: 1, instruction: 'Open the loop.' }] }) }],
})
const sent = (call: number) => create.mock.calls[call][0].messages[0].content.map((b: { text: string }) => b.text).join('\n')

beforeEach(() => {
  create.mockReset()
  findings = [
    { name: 'Gold hooks', type: 'ear_wire', metal: 'gold', quantity: 4 },
    { name: 'Silver hooks', type: 'ear_wire', metal: 'silver', quantity: 4 },
  ]
})

describe('POST /api/make metal choice', () => {
  it('rejects a metal that is not on the list, before any paid call', async () => {
    for (const metal of ['platinum', ['silver'], 7]) expect((await post({ metal })).status).toBe(400)
    expect(create).not.toHaveBeenCalled()
  })

  it('asks for nothing about metal by default', async () => {
    create.mockResolvedValue(reply('Gold hooks'))
    expect((await post({ pieceType: 'Earrings' })).status).toBe(200)
    expect(create).toHaveBeenCalledTimes(1)
    expect(sent(0)).not.toContain('METAL (firm')
  })

  it('retries a design that used another metal, and returns the corrected one', async () => {
    create.mockResolvedValueOnce(reply('Gold hooks')).mockResolvedValueOnce(reply('Silver hooks'))
    const res = await post({ metal: 'silver' })
    expect((await res.json()).components[0].item).toBe('Silver hooks')
    expect(sent(0)).toContain('METAL (firm')
    expect(sent(1)).toContain('"Gold hooks"')
  })

  it('says so when the retry still uses another metal', async () => {
    create.mockResolvedValue(reply('Gold hooks'))
    const design = await (await post({ metal: 'silver' })).json()
    expect(create).toHaveBeenCalledTimes(2)
    expect(design.materialsCheck.notes).toContain('Gold hooks')
  })
})
