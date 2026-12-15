import type { IncomingMessage, ServerResponse } from 'node:http'

export type Json = Record<string, unknown> | unknown[] | string | number | boolean | null

const ORIGENES = (process.env.API_ORIGENES ?? 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean)

export function cors(req: IncomingMessage, res: ServerResponse) {
  const origen = req.headers.origin
  if (origen && ORIGENES.includes(origen)) {
    res.setHeader('Access-Control-Allow-Origin', origen)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
}

/** Cabeceras anti-clickjacking / MIME sniffing / fuga de contexto. */
export function cabecerasSeguridad(res: ServerResponse) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()')
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
  res.setHeader("Content-Security-Policy", "frame-ancestors 'none'")
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }
}

export function json(res: ServerResponse, codigo: number, cuerpo: Json) {
  const texto = JSON.stringify(cuerpo)
  res.writeHead(codigo, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(texto),
  })
  res.end(texto)
}

export function error(res: ServerResponse, codigo: number, mensaje: string) {
  json(res, codigo, { error: mensaje })
}

export async function leerCuerpoRaw(req: IncomingMessage, limite = 3 * 1024 * 1024): Promise<Buffer> {
  const trozos: Buffer[] = []
  let total = 0
  for await (const trozo of req) {
    total += (trozo as Buffer).length
    if (total > limite) throw new Error('cuerpo_grande')
    trozos.push(trozo as Buffer)
  }
  return trozos.length ? Buffer.concat(trozos) : Buffer.alloc(0)
}

export async function leerJson(req: IncomingMessage): Promise<unknown> {
  const raw = await leerCuerpoRaw(req)
  if (!raw.length) return {}
  try {
    return JSON.parse(raw.toString('utf8'))
  } catch {
    throw new Error('json_invalido')
  }
}

export function bearer(req: IncomingMessage): string | null {
  const h = req.headers.authorization
  if (!h?.startsWith('Bearer ')) return null
  const token = h.slice(7).trim()
  return token || null
}
