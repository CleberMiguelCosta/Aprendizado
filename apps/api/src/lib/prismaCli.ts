import { execFileSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import { apiRoot, repoRoot } from '../env'

export function runPrisma(args: string[]) {
  const root = repoRoot()
  const cli = path.join(root, 'node_modules', 'prisma', 'build', 'index.js')
  const engines = path.join(root, 'node_modules', '@prisma', 'engines')
  const schemaEngine = path.join(engines, 'schema-engine-windows.exe')
  const queryEngine = path.join(engines, 'query_engine-windows.dll.node')
  const env: NodeJS.ProcessEnv = { ...process.env, PRISMA_ENGINES_CHECKSUM_IGNORE_MISSING: '1' }
  if (fs.existsSync(schemaEngine)) env.PRISMA_SCHEMA_ENGINE_BINARY = schemaEngine
  if (fs.existsSync(queryEngine)) env.PRISMA_QUERY_ENGINE_LIBRARY = queryEngine
  execFileSync(process.execPath, [cli, ...args], {
    cwd: apiRoot(),
    stdio: ['ignore', 'inherit', 'inherit'],
    env,
  })
}
