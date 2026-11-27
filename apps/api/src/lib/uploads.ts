import path from 'path'
import { env } from '../env'
import { HttpError } from './errors'

const LIBRARY = [
  { ext: '.txt', mimes: ['text/plain', 'application/octet-stream'] },
  { ext: '.md', mimes: ['text/markdown', 'text/plain', 'text/x-markdown', 'application/octet-stream'] },
  { ext: '.pdf', mimes: ['application/pdf'] },
  { ext: '.docx', mimes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'] },
  { ext: '.mp3', mimes: ['audio/mpeg', 'audio/mp3'] },
  { ext: '.wav', mimes: ['audio/wav', 'audio/x-wav', 'audio/wave'] },
  { ext: '.m4a', mimes: ['audio/mp4', 'audio/x-m4a', 'audio/m4a'] },
  { ext: '.ogg', mimes: ['audio/ogg', 'application/ogg'] },
] as const

const IMAGES = [
  { ext: '.png', mimes: ['image/png'] },
  { ext: '.jpg', mimes: ['image/jpeg'] },
  { ext: '.jpeg', mimes: ['image/jpeg'] },
  { ext: '.gif', mimes: ['image/gif'] },
  { ext: '.webp', mimes: ['image/webp'] },
] as const

export type AcceptedFile = {
  ext: string
  mime: string
  kind: 'library' | 'image'
  audio: boolean
}

function startsWith(buffer: Buffer, bytes: number[]) {
  if (buffer.length < bytes.length) return false
  return bytes.every((byte, index) => buffer[index] === byte)
}

function signatureOk(buffer: Buffer, ext: string) {
  if (ext === '.pdf') return buffer.subarray(0, 5).toString('utf8') === '%PDF-'
  if (ext === '.png') return startsWith(buffer, [137, 80, 78, 71, 13, 10, 26, 10])
  if (ext === '.jpg' || ext === '.jpeg') return startsWith(buffer, [255, 216])
  if (ext === '.gif') return buffer.subarray(0, 3).toString('utf8') === 'GIF'
  if (ext === '.webp') return buffer.subarray(0, 4).toString('utf8') === 'RIFF' && buffer.subarray(8, 12).toString('utf8') === 'WEBP'
  if (ext === '.docx') return startsWith(buffer, [0x50, 0x4b, 0x03, 0x04])
  if (ext === '.wav') return buffer.subarray(0, 4).toString('utf8') === 'RIFF'
  if (ext === '.ogg') return buffer.subarray(0, 4).toString('utf8') === 'OggS'
  if (ext === '.m4a') return buffer.subarray(4, 8).toString('utf8') === 'ftyp'
  if (ext === '.mp3') return buffer.subarray(0, 3).toString('utf8') === 'ID3' || (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)
  if (ext === '.txt' || ext === '.md') return !buffer.subarray(0, Math.min(buffer.length, 8000)).includes(0)
  return false
}

export function acceptUpload(originalName: string, mime: string, buffer: Buffer, requestedKind: 'library' | 'image'): AcceptedFile {
  const ext = path.extname(originalName).toLowerCase()
  const table = requestedKind === 'image' ? IMAGES : LIBRARY
  const match = table.find((item) => item.ext === ext && (item.mimes as readonly string[]).includes(mime))
  if (!match) {
    throw new HttpError(
      400,
      requestedKind === 'image'
        ? 'Envie uma imagem PNG, JPEG, GIF ou WebP.'
        : 'Formato não suportado. Use TXT, MD, PDF, DOCX, MP3, WAV, M4A ou OGG.',
    )
  }
  if (!signatureOk(buffer, ext)) throw new HttpError(400, 'O conteúdo do arquivo não corresponde à extensão.')
  const audio = ['.mp3', '.wav', '.m4a', '.ogg'].includes(ext)
  const maxMb = audio ? env.maxAudioMb : requestedKind === 'image' ? Math.min(env.maxUploadMb, 8) : env.maxUploadMb
  if (buffer.length > maxMb * 1024 * 1024) {
    throw new HttpError(413, `O arquivo excede o limite de ${maxMb} MB.`)
  }
  if (buffer.length === 0) throw new HttpError(400, 'O arquivo está vazio.')
  return { ext, mime, kind: requestedKind, audio }
}

export function safeOriginalName(name: string) {
  const base = path.basename(name).replace(/[^\w.\- ()[\]]+/g, '_').slice(0, 180)
  return base || 'arquivo'
}
