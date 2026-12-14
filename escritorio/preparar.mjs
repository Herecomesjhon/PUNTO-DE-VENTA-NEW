// Arma escritorio/recursos. El panel y la API viven en el servidor; aquí van ícono + URL.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = dirname(fileURLToPath(import.meta.url))
const recursos = join(aqui, 'recursos')
const local = process.argv.includes('--local')

rmSync(recursos, { recursive: true, force: true })
mkdirSync(recursos, { recursive: true })
cpSync(join(aqui, '..', 'frontend', 'public', 'icons', 'icon-512.png'), join(recursos, 'icono.png'))

const archivoLocal = join(aqui, 'servidor.local.txt')
const archivoProd = join(aqui, 'servidor.txt')
const fuente = local && existsSync(archivoLocal) ? archivoLocal : existsSync(archivoProd) ? archivoProd : null
const url = fuente
  ? readFileSync(fuente, 'utf8').trim()
  : local
    ? 'http://127.0.0.1:8788'
    : 'https://ipaletitas-2gym.onrender.com'
writeFileSync(join(recursos, 'servidor.txt'), url + '\n')

console.log('Recursos listos en', recursos)
console.log('Servidor embebido:', url)
