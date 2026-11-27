import { db } from './prisma'
import { HttpError } from './errors'
import { normalizeTag } from './text'

export async function assertCategories(userId: string, ids: string[]) {
  const unique = [...new Set(ids)]
  if (!unique.length) return unique
  const found = await db().category.count({ where: { userId, id: { in: unique } } })
  if (found !== unique.length) throw new HttpError(400, 'Uma das categorias não existe.')
  return unique
}

export async function assertNotes(userId: string, ids: string[]) {
  const unique = [...new Set(ids)]
  if (!unique.length) return unique
  const found = await db().note.count({ where: { userId, id: { in: unique } } })
  if (found !== unique.length) throw new HttpError(400, 'Uma das notas vinculadas não existe.')
  return unique
}

export async function assertFiles(userId: string, ids: string[]) {
  const unique = [...new Set(ids)]
  if (!unique.length) return unique
  const found = await db().studyFile.count({ where: { userId, id: { in: unique } } })
  if (found !== unique.length) throw new HttpError(400, 'Um dos arquivos vinculados não existe.')
  return unique
}

export async function syncTags(userId: string, names: string[]) {
  const clean = [...new Set(names.map(normalizeTag).filter(Boolean))].slice(0, 20)
  const tags = []
  for (const name of clean) {
    tags.push(
      await db().tag.upsert({
        where: { userId_name: { userId, name } },
        create: { userId, name },
        update: {},
      }),
    )
  }
  return tags
}
