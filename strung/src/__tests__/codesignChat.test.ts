import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PHOTO_PLACEHOLDER } from '@/lib/chatMessages'
import { clearChat, loadChat, loadTyped, recordBuild, saveTyped, updateChat, type ChatMessage } from '@/lib/codesignChat'

const photo = (data: string): ChatMessage => ({
  role: 'user',
  content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } as { data: unknown } }, { type: 'text', text: 'this?' }],
  display: 'this?',
  imageDataUrl: `data:image/jpeg;base64,${data}`,
})
const blueprint = { title: 'Tide Drops', components: [], steps: [] }

beforeEach(() => { clearChat('u'); localStorage.clear() })
afterEach(() => vi.restoreAllMocks())

/** A device whose storage holds at most `max` characters per entry. */
function limitStorage(max: number) {
  const real = Storage.prototype.setItem
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k, v) {
    if (v.length > max) throw new DOMException('full', 'QuotaExceededError')
    real.call(this, k, v)
  })
}

describe('codesignChat', () => {
  it('stores a photo once and rebuilds its preview', () => {
    updateChat('u', { messages: [photo('AAAA')] })
    expect(localStorage.getItem('strung:codesign:u')!.match(/AAAA/g)).toHaveLength(1)
    expect(loadChat('u')!.messages[0]).toEqual(photo('AAAA'))
  })

  it('drops the oldest photo, not the conversation, when storage is full', () => {
    limitStorage(1500)
    updateChat('u', { messages: [photo('A'.repeat(1000)), photo('B'.repeat(1000))] })
    const [first, second] = loadChat('u')!.messages
    expect(first.imageDataUrl).toBeUndefined()
    expect(first.content).toContainEqual({ type: 'text', text: PHOTO_PLACEHOLDER })
    expect(first.display).toBe('this?')
    expect(second.imageDataUrl).toContain('BBBB')
  })

  it('falls back to memory when storage takes nothing, never to an older copy', () => {
    updateChat('u', { messages: [{ role: 'user', content: 'old', display: 'old' }] })
    limitStorage(0)
    updateChat('u', { messages: [{ role: 'user', content: 'new', display: 'new' }] })
    saveTyped('u', 'half')
    expect(loadChat('u')!.messages[0].display).toBe('new')
    expect(loadTyped('u')).toBe('half')
  })

  it('ignores a late save for a design the chat has moved on from', () => {
    updateChat('u', { blueprint })
    recordBuild('u', 'Something Else', 'id-1')
    expect(loadChat('u')!.buildId).toBeNull()
    recordBuild('u', 'Tide Drops', 'id-2')
    expect(loadChat('u')!.buildId).toBe('id-2')
    clearChat('u')
    recordBuild('u', 'Tide Drops', 'id-3')
    expect(loadChat('u')).toBeNull()
  })

  it('reads damaged data as no chat', () => {
    localStorage.setItem('strung:codesign:u', '{"messages":')
    expect(loadChat('u')).toBeNull()
    localStorage.setItem('strung:codesign:u', '{"messages":[null,{"role":"user"}],"blueprint":{"title":"x"}}')
    expect(loadChat('u')).toEqual({ messages: [], blueprint: null, buildId: null })
  })
})
