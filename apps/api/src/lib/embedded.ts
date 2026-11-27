import fs from 'fs'
import path from 'path'
import { Client } from 'pg'
import EmbeddedPostgres from 'embedded-postgres'
import { absFromRepo, env, setDatabaseUrl } from '../env'

let starting: Promise<void> | null = null
let instance: EmbeddedPostgres | null = null

async function canConnect(url: string) {
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 1200 })
  try {
    await client.connect()
    await client.query('select 1')
    return true
  } catch {
    return false
  } finally {
    await client.end().catch(() => undefined)
  }
}

async function launch() {
  const port = env.postgresPort
  const url = `postgresql://postgres:aprendizado@127.0.0.1:${port}/aprendizado`
  if (await canConnect(url)) {
    setDatabaseUrl(url)
    return
  }
  const dataDir = absFromRepo(env.postgresDataDir)
  fs.mkdirSync(path.dirname(dataDir), { recursive: true })
  const postgres = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'aprendizado',
    port,
    persistent: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
  })
  if (!fs.existsSync(path.join(dataDir, 'PG_VERSION'))) {
    await postgres.initialise()
  }
  try {
    await postgres.start()
  } catch (error) {
    if (!(await canConnect(url))) throw error
  }
  try {
    await postgres.createDatabase('aprendizado')
  } catch (error) {
    if (!/already|exists/i.test(String(error))) throw error
  }
  if (!(await canConnect(url))) {
    throw new Error(`O PostgreSQL embutido não aceitou conexões em 127.0.0.1:${port}.`)
  }
  instance = postgres
  setDatabaseUrl(url)
}

export function ensureDatabase() {
  if (!env.embeddedPostgres) return Promise.resolve()
  if (!starting) starting = launch()
  return starting
}

export function embeddedInstance() {
  return instance
}
