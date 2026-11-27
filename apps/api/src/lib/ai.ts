import { AI_SETUP_MESSAGE, env } from '../env'
import { HttpError } from './errors'
import { db } from './prisma'
import { buildSearch, fold } from './text'
import { storage } from './storage'

export function integrationStatus() {
  const ai = Boolean(env.openai.apiKey)
  return {
    storage: storage().kind,
    registrationOpen: env.allowRegistration,
    ai: {
      configured: ai,
      model: env.openai.model,
      baseUrl: env.openai.baseUrl,
      message: ai ? '' : AI_SETUP_MESSAGE,
    },
    transcription: {
      configured: ai,
      model: env.openai.transcribeModel,
      message: ai ? '' : AI_SETUP_MESSAGE,
    },
  }
}

function stripFence(value: string) {
  return value.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim()
}

async function chat(system: string, user: string) {
  if (!env.openai.apiKey) return null
  let response: Response
  try {
    response = await fetch(`${env.openai.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.openai.apiKey}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(90_000),
      body: JSON.stringify({
        model: env.openai.model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    })
  } catch (error) {
    throw new HttpError(502, `Não foi possível falar com o serviço de IA. ${error instanceof Error ? error.message : ''}`.trim())
  }
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 240)
    throw new HttpError(502, `O serviço de IA recusou o pedido (${response.status}). ${detail}`)
  }
  const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> }
  return payload.choices?.[0]?.message?.content || ''
}

export async function suggestCards(material: string) {
  if (!env.openai.apiKey) return { configured: false as const, message: AI_SETUP_MESSAGE, suggestions: [] }
  const trimmed = material.trim().slice(0, 24_000)
  if (trimmed.length < 20) throw new HttpError(400, 'O material é curto demais para gerar cartões.')
  const content = await chat(
    'Você cria cartões de memorização apenas com fatos presentes no material. Responda somente JSON: {"cards":[{"front":"pergunta curta","back":"resposta objetiva","tags":["termo"]}]}. No máximo 12 cartões. Não invente conteúdo ausente. Use o idioma do material.',
    trimmed,
  )
  let parsed: { cards?: Array<{ front?: string; back?: string; tags?: string[] }> }
  try {
    parsed = JSON.parse(stripFence(content || ''))
  } catch {
    throw new HttpError(502, 'A IA respondeu em um formato que não pôde ser lido. Nada foi salvo.')
  }
  const suggestions = (parsed.cards || [])
    .map((card) => ({
      front: String(card.front || '').trim().slice(0, 2000),
      back: String(card.back || '').trim().slice(0, 4000),
      tags: Array.isArray(card.tags) ? card.tags.map((tag) => String(tag).trim()).filter(Boolean).slice(0, 6) : [],
    }))
    .filter((card) => card.front && card.back)
    .slice(0, 12)
  return { configured: true as const, suggestions }
}

export async function summarizeMaterial(material: string) {
  if (!env.openai.apiKey) return { configured: false as const, message: AI_SETUP_MESSAGE, summary: '' }
  const trimmed = material.trim().slice(0, 24_000)
  if (trimmed.length < 20) throw new HttpError(400, 'O material é curto demais para resumir.')
  const content = await chat(
    'Resuma o material de estudo somente com informações presentes nele. Responda JSON: {"summary":"texto em parágrafos curtos"}. Não invente fatos.',
    trimmed,
  )
  let parsed: { summary?: string }
  try {
    parsed = JSON.parse(stripFence(content || ''))
  } catch {
    throw new HttpError(502, 'A IA respondeu em um formato que não pôde ser lido. Nada foi salvo.')
  }
  return { configured: true as const, summary: String(parsed.summary || '').trim() }
}

const running = new Set<string>()

export async function beginTranscription(userId: string, fileId: string) {
  const file = await db().studyFile.findFirst({ where: { id: fileId, userId } })
  if (!file) throw new HttpError(404, 'Arquivo não encontrado.')
  if (!file.mimeType.startsWith('audio/')) throw new HttpError(400, 'A transcrição vale apenas para arquivos de áudio.')
  if (!env.openai.apiKey) return { configured: false as const, message: AI_SETUP_MESSAGE, status: 'NOT_CONFIGURED' }
  await db().transcript.upsert({
    where: { fileId },
    create: { fileId, status: 'PROCESSING', provider: env.openai.transcribeModel },
    update: { status: 'PROCESSING', error: '', provider: env.openai.transcribeModel },
  })
  if (!running.has(fileId)) {
    running.add(fileId)
    void transcribe(file.id, file.userId, file.storageKey, file.originalName, file.mimeType, file.description, file.annotation, file.contentText)
      .catch((error) => console.error(error))
      .finally(() => running.delete(fileId))
  }
  return { configured: true as const, status: 'PROCESSING' as const }
}

async function transcribe(
  fileId: string,
  userId: string,
  storageKey: string,
  name: string,
  mime: string,
  description: string,
  annotation: string,
  contentText: string,
) {
  try {
    const opened = await storage().open(storageKey)
    const chunks: Buffer[] = []
    for await (const chunk of opened.stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    const form = new FormData()
    form.append('file', new File([Buffer.concat(chunks)], name, { type: mime }))
    form.append('model', env.openai.transcribeModel)
    form.append('language', 'pt')
    const response = await fetch(`${env.openai.baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.openai.apiKey}` },
      body: form,
      signal: AbortSignal.timeout(300_000),
    })
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 240)
      throw new Error(`Serviço de transcrição recusou o pedido (${response.status}). ${detail}`)
    }
    const payload = (await response.json()) as { text?: string }
    const text = String(payload.text || '').slice(0, 200_000)
    const file = await db().studyFile.findFirst({ where: { id: fileId, userId }, include: { tags: { include: { tag: true } } } })
    await db().$transaction([
      db().transcript.upsert({
        where: { fileId },
        create: { fileId, status: 'READY', text, provider: env.openai.transcribeModel },
        update: { status: 'READY', text, error: '', provider: env.openai.transcribeModel },
      }),
      db().studyFile.update({
        where: { id: fileId },
        data: {
          searchText: buildSearch(name, description, annotation, contentText, text, ...(file?.tags.map((item) => item.tag.name) ?? [])),
        },
      }),
    ])
  } catch (error) {
    await db().transcript.upsert({
      where: { fileId },
      create: {
        fileId,
        status: 'FAILED',
        error: error instanceof Error ? error.message.slice(0, 500) : 'Falha na transcrição.',
        provider: env.openai.transcribeModel,
      },
      update: {
        status: 'FAILED',
        error: error instanceof Error ? error.message.slice(0, 500) : 'Falha na transcrição.',
      },
    })
  }
}

export async function sourceText(userId: string, sourceType: string | undefined, sourceId: string | undefined, text: string | undefined) {
  const direct = text?.trim() || ''
  if (sourceType === 'text' || (!sourceType && direct)) return direct
  if (sourceType === 'note' && sourceId) {
    const note = await db().note.findFirst({ where: { id: sourceId, userId } })
    if (!note) throw new HttpError(404, 'Nota não encontrada.')
    return [note.title, note.contentText, direct].filter(Boolean).join('\n\n')
  }
  if (sourceType === 'file' && sourceId) {
    const file = await db().studyFile.findFirst({ where: { id: sourceId, userId }, include: { transcript: true } })
    if (!file) throw new HttpError(404, 'Arquivo não encontrado.')
    return [file.originalName, file.description, file.contentText, file.transcript?.text || '', direct].filter(Boolean).join('\n\n')
  }
  return direct
}

export function queryFold(value: string) {
  return fold(value)
}
