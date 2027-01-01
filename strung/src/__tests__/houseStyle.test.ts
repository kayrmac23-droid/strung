import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { HOUSE_STYLE, BUILD_RULES, BASIC_FINDINGS_RULE, METAL_COHESION_RULE } from '@/lib/designVocab'
import { MAKE_SYSTEM_PROMPT } from '@/lib/makePrompt'
import { metalConstraint } from '@/lib/metalChoice'

const stream = vi.hoisted(() => vi.fn())
vi.mock('@anthropic-ai/sdk', () => ({ default: class { messages = { stream } } }))
vi.mock('@/lib/dailyCap', async (orig) => ({
  ...(await orig<typeof import('@/lib/dailyCap')>()),
  checkDailyAllowance: async () => ({ allowed: true }),
  recordDailyUse: async () => {},
}))
vi.mock('@/lib/auth', () => ({
  getUserFromRequest: async () => ({ id: 'user-1' }),
  getAuthenticatedClient: () => ({
    from: () => {
      const q = { select: () => q, eq: () => q, order: () => q, limit: async () => ({ data: [], error: null }) }
      return q
    },
  }),
}))

import { POST } from '@/app/api/codesign/route'

// The prompt Co-design really sends. The stream itself is made to fail.
async function codesignPrompt(): Promise<string> {
  stream.mockImplementation(() => { throw new Error('stop here') })
  await POST(new NextRequest('http://localhost/api/codesign', {
    method: 'POST',
    body: JSON.stringify({ messages: [{ role: 'user', content: 'Hello' }] }),
    headers: { Authorization: 'Bearer t' },
  })).catch(() => {})
  return stream.mock.calls[0][0].system[0].text
}

beforeEach(() => {
  stream.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('house style', () => {
  it('is in the prompts both design tools send', async () => {
    expect(MAKE_SYSTEM_PROMPT).toContain(HOUSE_STYLE)
    expect(await codesignPrompt()).toContain(HOUSE_STYLE)
  })

  it('covers every form and palette family asked for', () => {
    for (const s of ['Linear drop', 'Chain dangle', 'Chandelier', 'Wrapped hoop', 'Fine strand', 'centre focal', 'Linked stations', 'Layered set']) expect(HOUSE_STYLE).toContain(s)
    for (const s of ['garnet/wine', 'teal/turquoise', 'moss/olive', 'grey-blue', 'amber/brown', 'navy', 'amethyst', 'muted multicolour']) expect(HOUSE_STYLE).toContain(s)
  })

  it('puts the stash first, then the maker’s request', () => {
    expect(HOUSE_STYLE).toContain('Never add a bead, finding or metal that is not in the stash')
    expect(HOUSE_STYLE).toContain('pick another form')
    expect(HOUSE_STYLE).toMatch(/what the maker asks for .* outranks it/i)
  })
})

describe('build rules', () => {
  it('are in the prompts both design tools send', async () => {
    expect(BUILD_RULES).toBeTruthy()
    expect(MAKE_SYSTEM_PROMPT).toContain(BUILD_RULES)
    expect(await codesignPrompt()).toContain(BUILD_RULES)
  })
})

describe('missing findings', () => {
  it('shares one rule for basics, which are a last resort and not a default', async () => {
    const codesign = await codesignPrompt()
    for (const prompt of [MAKE_SYSTEM_PROMPT, codesign]) {
      expect(prompt).toContain(BASIC_FINDINGS_RULE)
      expect(prompt).not.toMatch(/assume basic findings are available/i)
    }
    expect(BASIC_FINDINGS_RULE).toContain('materialsCheck.notes')
  })

  it('never tells the model to assume a finding into the right metal', () => {
    expect(METAL_COHESION_RULE).not.toMatch(/assume it exists/i)
    expect(metalConstraint('silver')).toMatch(/cannot be made without/i)
  })
})
