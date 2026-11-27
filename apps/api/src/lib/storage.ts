import fs from 'fs'
import fsp from 'fs/promises'
import path from 'path'
import { Readable } from 'stream'
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { absFromRepo, env } from '../env'
import { HttpError } from './errors'

export type ByteRange = { start: number; end?: number }

export type OpenedObject = {
  stream: Readable
  start: number
  end: number
  size: number
}

export interface ObjectStorage {
  kind: 'local' | 's3'
  put(key: string, body: Buffer, mime: string): Promise<void>
  open(key: string, range?: ByteRange): Promise<OpenedObject>
  delete(key: string): Promise<void>
}

function safeKey(key: string) {
  if (!/^[a-zA-Z0-9/_-]+\.[a-z0-9]+$/.test(key) || key.includes('..')) {
    throw new HttpError(400, 'Chave de arquivo inválida.')
  }
  return key
}

class LocalStorage implements ObjectStorage {
  kind = 'local' as const
  constructor(private root: string) {}

  private location(key: string) {
    const resolved = path.resolve(this.root, safeKey(key))
    const root = path.resolve(this.root)
    if (!resolved.startsWith(root + path.sep) && resolved !== root) {
      throw new HttpError(400, 'Caminho de arquivo inválido.')
    }
    return resolved
  }

  async put(key: string, body: Buffer) {
    const target = this.location(key)
    await fsp.mkdir(path.dirname(target), { recursive: true })
    await fsp.writeFile(target, body)
  }

  async open(key: string, range?: ByteRange): Promise<OpenedObject> {
    const target = this.location(key)
    const stat = await fsp.stat(target)
    const size = stat.size
    const start = range?.start ?? 0
    const end = range?.end === undefined ? size - 1 : Math.min(range.end, size - 1)
    if (start < 0 || start >= size || end < start) throw new HttpError(416, 'Intervalo de bytes inválido.')
    return { stream: fs.createReadStream(target, { start, end }), start, end, size }
  }

  async delete(key: string) {
    await fsp.rm(this.location(key), { force: true })
  }
}

class S3Storage implements ObjectStorage {
  kind = 's3' as const
  private client: S3Client
  constructor(
    private bucket: string,
    options: { region: string; endpoint?: string; accessKeyId: string; secretAccessKey: string; forcePathStyle: boolean },
  ) {
    this.client = new S3Client({
      region: options.region,
      endpoint: options.endpoint || undefined,
      forcePathStyle: options.forcePathStyle,
      credentials: { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey },
    })
  }

  async put(key: string, body: Buffer, mime: string) {
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: safeKey(key), Body: body, ContentType: mime }),
    )
  }

  async open(key: string, range?: ByteRange): Promise<OpenedObject> {
    const safe = safeKey(key)
    const head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: safe }))
    const size = Number(head.ContentLength || 0)
    const start = range?.start ?? 0
    const end = range?.end === undefined ? size - 1 : Math.min(range.end, size - 1)
    if (size === 0 || start < 0 || start >= size || end < start) throw new HttpError(416, 'Intervalo de bytes inválido.')
    const object = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: safe,
        Range: range ? `bytes=${start}-${end}` : undefined,
      }),
    )
    const body = object.Body
    if (!body || typeof (body as { pipe?: unknown }).pipe !== 'function') {
      throw new HttpError(500, 'Não foi possível ler o arquivo no armazenamento.')
    }
    return { stream: body as Readable, start, end, size }
  }

  async delete(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: safeKey(key) }))
  }
}

let singleton: ObjectStorage | null = null

export function s3Configured() {
  return Boolean(env.s3.bucket && env.s3.accessKeyId && env.s3.secretAccessKey)
}

export function storage() {
  if (singleton) return singleton
  if (s3Configured()) {
    singleton = new S3Storage(env.s3.bucket, {
      region: env.s3.region,
      endpoint: env.s3.endpoint,
      accessKeyId: env.s3.accessKeyId,
      secretAccessKey: env.s3.secretAccessKey,
      forcePathStyle: env.s3.forcePathStyle,
    })
  } else {
    singleton = new LocalStorage(absFromRepo(env.uploadDir))
  }
  return singleton
}
