/**
 * Copia el .exe y el .apk generados a descargas/ con nombres estables
 * para que la landing ofrezca /descargas/iPaletitas-Setup.exe y /descargas/iPaletitas.apk
 *
 * Uso: npm run publicar:descargas
 * Antes: npm run exe:local  y/o  npm run apk:local
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const destino = join(raiz, 'descargas')
mkdirSync(destino, { recursive: true })

function mb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function copiarMasReciente(carpeta, predicado, destinoNombre) {
  if (!existsSync(carpeta)) return null
  const candidatos = readdirSync(carpeta)
    .filter(predicado)
    .map((n) => {
      const ruta = join(carpeta, n)
      return { ruta, mtime: statSync(ruta).mtimeMs, size: statSync(ruta).size }
    })
    .sort((a, b) => b.mtime - a.mtime)
  const mejor = candidatos[0]
  if (!mejor) return null
  const out = join(destino, destinoNombre)
  copyFileSync(mejor.ruta, out)
  return { de: mejor.ruta, a: out, size: mejor.size }
}

const exe =
  copiarMasReciente(join(raiz, 'escritorio', 'salida'), (n) => n.toLowerCase().endsWith('.exe'), 'iPaletitas-Setup.exe') ||
  (() => {
    const directo = join(raiz, 'escritorio', 'salida', 'iPaletitas-Setup-1.1.0.exe')
    if (!existsSync(directo)) return null
    const out = join(destino, 'iPaletitas-Setup.exe')
    copyFileSync(directo, out)
    return { de: directo, a: out, size: statSync(out).size }
  })()

const apkCandidatos = [
  join(raiz, 'movil', 'salida', 'iPaletitas-debug.apk'),
  join(raiz, 'movil', 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
]
let apk = null
for (const ruta of apkCandidatos) {
  if (!existsSync(ruta)) continue
  const out = join(destino, 'iPaletitas.apk')
  copyFileSync(ruta, out)
  apk = { de: ruta, a: out, size: statSync(out).size }
  break
}

console.log('Publicando instaladores en descargas/')
if (exe) console.log(`  Windows: ${mb(exe.size)} ← ${exe.de}`)
else console.log('  Windows: (no hay .exe — corre npm run exe:local)')
if (apk) console.log(`  Android: ${mb(apk.size)} ← ${apk.de}`)
else console.log('  Android: (no hay .apk — corre npm run apk:local)')

if (!exe && !apk) {
  console.error('Nada que publicar.')
  process.exit(1)
}
console.log('Listo. Arranca la app y abre /#descargar')
