import type { IncomingMessage, ServerResponse } from 'node:http'
import { query } from '../db.ts'
import { bearer, error } from '../http.ts'
import { sesionViva } from '../mongo/sesiones.ts'
import { verificarSesion, type SesionPayload } from './jwt.ts'

export interface UsuarioSesion {
  id: string
  cuentaId: string
  correo: string
  nombre: string
  rol: string
  sucursalId: string | null
  jti?: string
}

export interface StaffSesion {
  id: string
  correo: string
  nombre: string
  jti?: string
}

export async function leerPayload(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<SesionPayload | null> {
  const token = bearer(req)
  if (!token) {
    error(res, 401, 'Necesitas iniciar sesión.')
    return null
  }

  let payload: SesionPayload
  try {
    payload = await verificarSesion(token)
  } catch {
    error(res, 401, 'Sesión vencida o inválida. Vuelve a entrar.')
    return null
  }

  // Sin jti no se puede revocar desde admin: forzamos nuevo login.
  if (!payload.jti) {
    error(res, 401, 'Esta sesión ya no es válida. Vuelve a entrar.')
    return null
  }

  const viva = await sesionViva(payload.jti)
  if (!viva) {
    error(res, 401, 'Esta sesión fue cerrada. Vuelve a entrar.')
    return null
  }

  return payload
}

export async function exigirUsuario(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<UsuarioSesion | null> {
  const payload = await leerPayload(req, res)
  if (!payload) return null

  if (payload.tipo !== 'usuario' || !payload.cuentaId) {
    error(
      res,
      403,
      payload.tipo === 'staff'
        ? 'Estás en la consola admin. Cierra sesión e inicia con la cuenta del cliente para canjear el código.'
        : 'Esta acción es solo para cuentas de negocio. Inicia sesión con tu cuenta de cliente.',
    )
    return null
  }

  const { rows } = await query<{
    id: string
    cuenta_id: string
    correo: string
    nombre: string
    rol: string
    activo: boolean
    sucursal_id: string | null
    suspendida: boolean
    cancelada: boolean
  }>(
    `SELECT u.id, u.cuenta_id, u.correo, u.nombre, u.rol::text AS rol, u.activo, u.sucursal_id,
            c.suspendida, c.cancelada
     FROM usuarios u
     JOIN cuentas c ON c.id = u.cuenta_id
     WHERE u.id = $1 AND u.cuenta_id = $2
     LIMIT 1`,
    [payload.sub, payload.cuentaId],
  )

  const u = rows[0]
  if (!u?.activo) {
    error(res, 401, 'Sesión no válida.')
    return null
  }
  if (u.suspendida || u.cancelada) {
    error(res, 403, 'La cuenta está suspendida o cancelada.')
    return null
  }

  return {
    id: u.id,
    cuentaId: u.cuenta_id,
    correo: u.correo,
    nombre: u.nombre,
    rol: u.rol,
    sucursalId: u.sucursal_id,
    jti: payload.jti,
  }
}

export async function exigirStaff(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<StaffSesion | null> {
  const payload = await leerPayload(req, res)
  if (!payload) return null

  if (payload.tipo !== 'staff') {
    error(res, 403, 'Esta acción es solo para el equipo de iPaletitas.')
    return null
  }

  const { rows } = await query<{ id: string; nombre: string; correo: string; activo: boolean }>(
    `SELECT id, nombre, correo, activo FROM staff WHERE id = $1 LIMIT 1`,
    [payload.sub],
  )
  const staff = rows[0]
  if (!staff?.activo) {
    error(res, 401, 'Sesión no válida.')
    return null
  }

  return { id: staff.id, correo: staff.correo, nombre: staff.nombre, jti: payload.jti }
}

export function metaCliente(req: IncomingMessage) {
  const ip =
    (typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
      : '') ||
    req.socket.remoteAddress ||
    ''
  const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : ''
  return { ip, userAgent: userAgent.slice(0, 300) }
}
