import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const session = vi.hoisted(() => ({ current: { user: { id: 'maker-1' } } as { user: { id: string } } | null }))
vi.mock('@/lib/authClient', () => ({
  getSession: async () => session.current,
  getAuthHeaders: async (base = {}) => base,
}))
vi.mock('@/components/Nav', () => ({ default: () => null, MakeTabs: () => null }))

import CoDesignPage from '@/app/codesign/page'

const BUILD_ID = '11111111-1111-4111-8111-111111111111'
const design = (title: string) => ({
  title, description: '', colourStory: '', difficulty: 'Beginner', estimatedTime: '1 hour', pieceType: 'earrings',
  components: [{ item: 'Moonstone', quantity: 2, note: '' }],
  steps: [{ id: 1, instruction: 'Thread the bead.', material: null, technique: null, tip: null }],
})

let reply: () => Promise<Response> | Response
let buildStatus: number | string
let buildWrites: { method: string; body: Record<string, unknown> }[]

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const streamed = (text: string) => new Response(text, { status: 200 })

beforeEach(() => {
  localStorage.clear()
  session.current = { user: { id: 'maker-1' } }
  buildStatus = 'draft'
  buildWrites = []
  Element.prototype.scrollIntoView = vi.fn()
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    if (url === '/api/inventory') return json({ beads: [], findings: [] })
    if (url === '/api/codesign') return reply()
    if (url.startsWith('/api/builds?id=')) {
      return typeof buildStatus === 'number' ? json({}, buildStatus) : json({ id: BUILD_ID, status: buildStatus })
    }
    if (url === '/api/builds') {
      buildWrites.push({ method: init.method!, body: JSON.parse(String(init.body)) })
      return json({ id: BUILD_ID })
    }
    throw new Error(`unexpected ${url}`)
  }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const box = () => screen.getByLabelText('Message') as HTMLTextAreaElement
async function say(text: string) {
  fireEvent.change(box(), { target: { value: text } })
  await waitFor(() => expect((screen.getByText('Send') as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByText('Send'))
}
const leaveAndComeBack = () => { cleanup(); render(<CoDesignPage />) }

async function chatWithBlueprint() {
  reply = () => streamed(`Try moonstone.<blueprint>${JSON.stringify(design('Tide Drops'))}</blueprint>`)
  render(<CoDesignPage />)
  await say('Something oceanic')
  await screen.findByText('✓ Saved to journal')
}

describe('leaving Co-design and coming back', () => {
  it('brings back the conversation and the blueprint', async () => {
    await chatWithBlueprint()
    leaveAndComeBack()
    expect(await screen.findByText('Something oceanic')).toBeTruthy()
    expect(screen.getByText('Try moonstone.')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Tide Drops' })).toBeTruthy()
  })

  it('brings back a message still being typed', async () => {
    render(<CoDesignPage />)
    await screen.findByText(/Describe what you have in mind/)
    fireEvent.change(box(), { target: { value: 'half a thou' } })
    leaveAndComeBack()
    await waitFor(() => expect(box().value).toBe('half a thou'))
  })

  it('puts a question that never got its reply back in the box', async () => {
    reply = () => new Promise(() => {})
    render(<CoDesignPage />)
    await say('Something oceanic')
    await screen.findByText('Something oceanic', { selector: 'div' })
    leaveAndComeBack()
    await waitFor(() => expect(box().value).toBe('Something oceanic'))
  })

  it('updates the same journal entry when the design is revised after coming back', async () => {
    await chatWithBlueprint()
    leaveAndComeBack()
    await screen.findByText('✓ Saved to journal')
    await say('Longer please')
    await waitFor(() => expect(buildWrites).toHaveLength(2))
    expect(buildWrites[1]).toMatchObject({ method: 'PATCH', body: { id: BUILD_ID } })
  })

  it('never overwrites a piece that has since been built', async () => {
    await chatWithBlueprint()
    buildStatus = 'completed'
    leaveAndComeBack()
    await screen.findByText('✓ Saved to journal')
    await say('Longer please')
    await waitFor(() => expect(buildWrites).toHaveLength(2))
    expect(buildWrites[1].method).toBe('POST')
  })

  it('offers to save again when the entry was removed from the journal', async () => {
    await chatWithBlueprint()
    buildStatus = 404
    leaveAndComeBack()
    expect(await screen.findByText('Save to journal')).toBeTruthy()
  })

  it('does not show one maker’s chat to another', async () => {
    await chatWithBlueprint()
    session.current = { user: { id: 'maker-2' } }
    leaveAndComeBack()
    await screen.findByText(/Describe what you have in mind/)
    expect(screen.queryByText('Something oceanic')).toBeNull()
  })

  it('starts over only after a second tap, and stays started over', async () => {
    await chatWithBlueprint()
    fireEvent.click(screen.getByText('New chat'))
    expect(screen.getByText('Something oceanic')).toBeTruthy()
    fireEvent.click(screen.getByText('Clear'))
    await screen.findByText(/Describe what you have in mind/)
    leaveAndComeBack()
    await screen.findByText(/Describe what you have in mind/)
    expect(screen.queryByText('Something oceanic')).toBeNull()
  })
})
