import { cpSync, rmSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const result = spawnSync('npm', ['run', 'build', '-w', '@aprendizado/web'], {
  cwd: root,
  stdio: 'inherit',
  shell: true,
})
if (result.status !== 0) process.exit(result.status ?? 1)

const dist = resolve(root, 'apps/web/dist')
const pub = resolve(root, 'public')
if (!existsSync(dist)) {
  console.error('Build não gerou apps/web/dist')
  process.exit(1)
}
rmSync(pub, { recursive: true, force: true })
cpSync(dist, pub, { recursive: true })
console.log('Saída pronta em public/')
