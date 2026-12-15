import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { error, json } from './http.ts'

const ARCHIVOS = {
  windows: {
    id: 'windows' as const,
    nombre: 'iPaletitas-Setup.exe',
    etiqueta: 'Windows (.exe)',
    tipo: 'application/vnd.microsoft.portable-executable',
  },
  android: {
    id: 'android' as const,
    nombre: 'iPaletitas.apk',
    etiqueta: 'Android (.apk)',
    tipo: 'application/vnd.android.package-archive',
  },
}

const ALIASES: Record<string, keyof typeof ARCHIVOS> = {
  'ipaletitas-setup.exe': 'windows',
  'ipaletitas.exe': 'windows',
  'windows.exe': 'windows',
  'ipaletitas.apk': 'android',
  'android.apk': 'android',
}

/** Carpeta con los instaladores publicados (`npm run publicar:descargas`). */
export function carpetaDescargas() {
  return process.env.DESCARGAS_DIR || join(process.cwd(), '../descargas')
}

function infoArchivo(clave: keyof typeof ARCHIVOS) {
  const meta = ARCHIVOS[clave]
  const ruta = join(carpetaDescargas(), meta.nombre)
  if (!existsSync(ruta) || !statSync(ruta).isFile()) return null
  const st = statSync(ruta)
  return {
    id: meta.id,
    etiqueta: meta.etiqueta,
    archivo: meta.nombre,
    url: `/descargas/${meta.nombre}`,
    bytes: st.size,
    actualizado: st.mtime.toISOString(),
  }
}

export function listarDescargas() {
  return {
    carpeta: carpetaDescargas(),
    windows: infoArchivo('windows'),
    android: infoArchivo('android'),
  }
}

export function hayDescargasPublicadas() {
  const lista = listarDescargas()
  return Boolean(lista.windows || lista.android)
}

function resolverPedido(pathname: string) {
  const pedazo = basename(pathname).toLowerCase()
  const clave = ALIASES[pedazo]
  if (!clave) return null
  const meta = ARCHIVOS[clave]
  const ruta = join(carpetaDescargas(), meta.nombre)
  if (!existsSync(ruta) || !statSync(ruta).isFile()) return null
  return { meta, ruta }
}

export async function manejarDescargas(req: IncomingMessage, res: ServerResponse, ruta: string) {
  if (req.method === 'GET' && (ruta === '/api/descargas' || ruta === '/descargas')) {
    return json(res, 200, listarDescargas())
  }

  if ((req.method === 'GET' || req.method === 'HEAD') && ruta.startsWith('/descargas/')) {
    const hallado = resolverPedido(ruta)
    if (!hallado) return error(res, 404, 'Ese instalador aún no está publicado.')

    const { meta, ruta: archivo } = hallado
    const st = statSync(archivo)
    res.writeHead(200, {
      'Content-Type': meta.tipo,
      'Content-Length': st.size,
      'Content-Disposition': `attachment; filename="${meta.nombre}"`,
      'Cache-Control': 'public, max-age=3600',
    })
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    createReadStream(archivo).pipe(res)
    return
  }

  error(res, 404, 'Ruta no encontrada.')
}

/** Log amigable al arrancar: qué instaladores hay en disco. */
export function resumenDescargasAlArrancar() {
  const dir = carpetaDescargas()
  if (!existsSync(dir)) {
    console.log(`  Descargas: (sin carpeta ${dir})`)
    return
  }
  const nombres = readdirSync(dir).filter((n) => ['.exe', '.apk'].includes(extname(n).toLowerCase()))
  if (!nombres.length) {
    console.log('  Descargas: carpeta vacía (npm run publicar:descargas)')
    return
  }
  console.log(`  Descargas: ${nombres.join(', ')}`)
}
