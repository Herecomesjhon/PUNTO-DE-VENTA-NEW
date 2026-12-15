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

/**
 * URL base de un GitHub Release (sin barra final).
 * Por defecto: release `apps-v1` del repo de deploy.
 * Los archivos deben llamarse iPaletitas-Setup.exe e iPaletitas.apk.
 */
const RELEASE_DEFAULT =
  'https://github.com/Herecomesjhon/PUNTO-DE-VENTA-NEW/releases/download/apps-v1'

function releaseBase() {
  const raw = (process.env.DESCARGAS_RELEASE_URL || RELEASE_DEFAULT).trim().replace(/\/+$/, '')
  return raw
}

function urlRemota(clave: keyof typeof ARCHIVOS) {
  const envKey = clave === 'windows' ? 'DESCARGA_WINDOWS_URL' : 'DESCARGA_ANDROID_URL'
  const directa = (process.env[envKey] || '').trim()
  if (directa) return directa
  const base = releaseBase()
  if (!base) return ''
  return `${base}/${ARCHIVOS[clave].nombre}`
}

/** Tamaños conocidos del release apps-v1 (se pueden sobreescribir con env). */
const BYTES_DEFAULT = {
  windows: 121_252_926,
  android: 4_057_710,
} as const

function bytesRemotos(clave: keyof typeof ARCHIVOS) {
  const envKey = clave === 'windows' ? 'DESCARGA_WINDOWS_BYTES' : 'DESCARGA_ANDROID_BYTES'
  const n = Number(process.env[envKey] || 0)
  if (Number.isFinite(n) && n > 0) return n
  return BYTES_DEFAULT[clave]
}

function infoArchivo(clave: keyof typeof ARCHIVOS) {
  const meta = ARCHIVOS[clave]
  const ruta = join(carpetaDescargas(), meta.nombre)
  if (existsSync(ruta) && statSync(ruta).isFile()) {
    const st = statSync(ruta)
    return {
      id: meta.id,
      etiqueta: meta.etiqueta,
      archivo: meta.nombre,
      url: `/descargas/${meta.nombre}`,
      bytes: st.size,
      actualizado: st.mtime.toISOString(),
      origen: 'local' as const,
    }
  }

  const url = urlRemota(clave)
  if (!url) return null
  return {
    id: meta.id,
    etiqueta: meta.etiqueta,
    archivo: meta.nombre,
    url,
    bytes: bytesRemotos(clave),
    actualizado: new Date().toISOString(),
    origen: 'remoto' as const,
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
    if (!hallado) {
      // Si solo hay URL remota, redirige al Release.
      const pedazo = basename(ruta).toLowerCase()
      const clave = ALIASES[pedazo]
      if (clave) {
        const remota = urlRemota(clave)
        if (remota) {
          res.writeHead(302, { Location: remota, 'Cache-Control': 'no-store' })
          res.end()
          return
        }
      }
      return error(res, 404, 'Ese instalador aún no está publicado.')
    }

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

/** Log amigable al arrancar: qué instaladores hay en disco o por Release. */
export function resumenDescargasAlArrancar() {
  const lista = listarDescargas()
  const partes: string[] = []
  if (lista.windows) partes.push(`Windows (${lista.windows.origen})`)
  if (lista.android) partes.push(`Android (${lista.android.origen})`)
  if (!partes.length) {
    const dir = carpetaDescargas()
    if (!existsSync(dir)) console.log(`  Descargas: (sin carpeta ${dir} ni DESCARGAS_RELEASE_URL)`)
    else {
      const nombres = readdirSync(dir).filter((n) => ['.exe', '.apk'].includes(extname(n).toLowerCase()))
      console.log(
        nombres.length
          ? `  Descargas: ${nombres.join(', ')}`
          : '  Descargas: carpeta vacía — publica local o pon DESCARGAS_RELEASE_URL',
      )
    }
    return
  }
  console.log(`  Descargas: ${partes.join(', ')}`)
}
