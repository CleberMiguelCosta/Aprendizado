export const ICONS = [
  'folder',
  'code',
  'database',
  'languages',
  'brain',
  'book',
  'flask',
  'globe',
  'music',
  'star',
  'layers',
  'pen',
] as const

export function fold(input: string) {
  return input
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function buildSearch(...parts: Array<string | null | undefined>) {
  return fold(parts.filter((part): part is string => Boolean(part)).join(' ')).slice(0, 200_000)
}

export function excerpt(text: string, size = 180) {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= size) return clean
  return `${clean.slice(0, size - 1).trimEnd()}…`
}

export function normalizeTag(name: string) {
  return name.trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 40)
}

export function textFromTiptap(node: unknown): string {
  const parts: string[] = []
  const walk = (current: unknown) => {
    if (!current || typeof current !== 'object') return
    const record = current as { text?: unknown; content?: unknown }
    if (typeof record.text === 'string') parts.push(record.text)
    if (Array.isArray(record.content)) record.content.forEach(walk)
  }
  walk(node)
  return parts.join(' ').replace(/\s+/g, ' ').trim()
}

export function emptyDoc() {
  return { type: 'doc', content: [{ type: 'paragraph' }] }
}

export function jsonSize(value: unknown) {
  return Buffer.byteLength(JSON.stringify(value), 'utf8')
}
