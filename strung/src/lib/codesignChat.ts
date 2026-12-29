import { PHOTO_PLACEHOLDER, type OutgoingMessage } from '@/lib/chatMessages'

// The Co-design conversation, kept on the device.
//
// It used to live only in the page's memory, so one accidental Back threw the
// whole chat away; the blueprint survived in the journal but nothing led back
// to it. Written at each turn and read when the page opens. Keyed by maker, so
// a shared computer doesn't show one person's chat to another.

export interface ChatMessage extends OutgoingMessage {
  display: string
  imageDataUrl?: string
}

export interface StoredChat<B = unknown> {
  messages: ChatMessage[]
  blueprint: B | null
  /** The journal entry holding the blueprint, once it has saved. */
  buildId: string | null
}

const chatKey = (userId: string) => `strung:codesign:${userId}`
// Apart from the chat, so a keystroke doesn't rewrite every photo in it.
const typedKey = (userId: string) => `strung:codesign:${userId}:typed`

// Backs up localStorage, which throws or is missing in some private modes.
const memory = new Map<string, string>()

function get(key: string): string | null {
  try {
    const v = window.localStorage.getItem(key)
    if (v !== null) return v
  } catch { /* fall through to memory */ }
  return memory.get(key) ?? null
}

function set(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value)
    memory.delete(key)
    return true
  } catch {
    return false
  }
}

function remove(key: string) {
  memory.delete(key)
  try { window.localStorage.removeItem(key) } catch { /* nothing stored there */ }
}

/** The chat without its oldest photo, or null when there are none left to drop. */
function withoutOldestPhoto(messages: ChatMessage[]): ChatMessage[] | null {
  const at = messages.findIndex(m => Array.isArray(m.content) && m.content.some(b => b.type === 'image'))
  if (at < 0) return null
  const m = messages[at]
  const content = (m.content as Exclude<ChatMessage['content'], string>)
    .map(b => (b.type === 'image' ? { type: 'text', text: PHOTO_PLACEHOLDER } : b))
  return messages.map((x, i) => (i === at ? { ...m, content } : x))
}

function write(userId: string, chat: StoredChat) {
  const key = chatKey(userId)
  // The preview is the same bytes as the photo in `content`; loadChat rebuilds it.
  const messages = chat.messages.map(m => ({ role: m.role, content: m.content, display: m.display }))
  const whole = JSON.stringify({ ...chat, messages })
  if (set(key, whole)) return
  // Storage is about 5MB and photos are most of a chat. Losing an old photo
  // beats losing the conversation.
  for (let m = withoutOldestPhoto(messages); m; m = withoutOldestPhoto(m)) {
    if (set(key, JSON.stringify({ ...chat, messages: m }))) return
  }
  // An older copy left in storage would be read back in place of this one.
  remove(key)
  memory.set(key, whole)
}

function photoUrl(content: ChatMessage['content']): string | undefined {
  if (typeof content === 'string') return undefined
  const source = content.find(b => b?.type === 'image')?.source as { media_type?: unknown; data?: unknown } | undefined
  return typeof source?.data === 'string' ? `data:${source.media_type};base64,${source.data}` : undefined
}

export function loadChat<B>(userId: string): StoredChat<B> | null {
  try {
    const v = JSON.parse(get(chatKey(userId)) ?? 'null')
    if (!v || !Array.isArray(v.messages)) return null
    const messages = (v.messages as ChatMessage[])
      .filter(m => (m?.role === 'user' || m?.role === 'assistant')
        && typeof m.display === 'string'
        && (typeof m.content === 'string' || Array.isArray(m.content)))
      .map(m => {
        const imageDataUrl = photoUrl(m.content)
        return imageDataUrl ? { ...m, imageDataUrl } : m
      })
    const usable = Array.isArray(v.blueprint?.steps) && Array.isArray(v.blueprint?.components)
    return {
      messages,
      blueprint: usable ? v.blueprint : null,
      buildId: usable && typeof v.buildId === 'string' ? v.buildId : null,
    }
  } catch {
    return null
  }
}

export function updateChat(userId: string, changes: Partial<StoredChat>) {
  const chat = loadChat(userId) ?? { messages: [], blueprint: null, buildId: null }
  write(userId, { ...chat, ...changes })
}

/**
 * Note where a blueprint was saved. The save can land after the maker has left,
 * cleared the chat or moved on to another piece, so it only applies while the
 * stored chat is still about that design.
 */
export function recordBuild(userId: string, title: string, buildId: string) {
  const chat = loadChat<{ title?: unknown }>(userId)
  if (chat?.blueprint?.title === title) write(userId, { ...chat, buildId })
}

export function clearChat(userId: string) {
  remove(chatKey(userId))
  remove(typedKey(userId))
}

export const loadTyped = (userId: string): string => get(typedKey(userId)) ?? ''
export function saveTyped(userId: string, text: string) {
  const key = typedKey(userId)
  if (!text) remove(key)
  else if (!set(key, text)) memory.set(key, text)
}
