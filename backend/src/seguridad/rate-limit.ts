import type { IncomingMessage, ServerResponse } from 'node:http'
import { error } from '../http.ts'
import { metaCliente } from '../auth/sesion.ts'

interface Cubo {
  n: number
  reset: number
}

const cubos = new Map<string, Cubo>()

/** Limpia entradas vencidas de vez en cuando (proceso único en Render free). */
function limpiar(ahora: number) {
  if (cubos.size < 500) return
  for (const [k, v] of cubos) {
    if (v.reset <= ahora) cubos.delete(k)
  }
}

export function rateLimit(opts: {
  clave: string
  max: number
  ventanaMs: number
}): { ok: true } | { ok: false; reintentaEnSeg: number } {
  const ahora = Date.now()
  limpiar(ahora)
  const actual = cubos.get(opts.clave)
  if (!actual || actual.reset <= ahora) {
    cubos.set(opts.clave, { n: 1, reset: ahora + opts.ventanaMs })
    return { ok: true }
  }
  if (actual.n >= opts.max) {
    return { ok: false, reintentaEnSeg: Math.max(1, Math.ceil((actual.reset - ahora) / 1000)) }
  }
  actual.n += 1
  return { ok: true }
}

export function ipDe(req: IncomingMessage) {
  return metaCliente(req).ip || 'desconocida'
}

/** Aplica rate limit y responde 429 si se excede. */
export function exigirRateLimit(
  req: IncomingMessage,
  res: ServerResponse,
  opts: { prefijo: string; max: number; ventanaMs: number; extra?: string },
): boolean {
  const clave = `${opts.prefijo}:${ipDe(req)}${opts.extra ? `:${opts.extra}` : ''}`
  const r = rateLimit({ clave, max: opts.max, ventanaMs: opts.ventanaMs })
  if (r.ok) return true
  error(res, 429, `Demasiados intentos. Espera ${r.reintentaEnSeg} s e inténtalo de nuevo.`)
  return false
}
