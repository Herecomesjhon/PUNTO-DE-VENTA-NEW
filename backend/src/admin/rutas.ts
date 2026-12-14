import { createReadStream } from 'node:fs'
import { access } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { exigirStaff } from '../auth/sesion.ts'
import { query } from '../db.ts'
import { error, json, leerJson } from '../http.ts'
import {
  configBackups,
  crearBackup,
  listarBackups,
  obtenerBackup,
  restaurarBackup,
  rutaArchivoBackup,
  type BackupDoc,
} from '../mongo/backups.ts'
import {
  listarConectadosAhora,
  listarSesionesActivas,
  resumenPresencia,
  revocarSesion,
  revocarTodasDeCuenta,
  revocarTodasDeUsuario,
} from '../mongo/sesiones.ts'
import { mongo } from '../mongo.ts'

function str(v: unknown, max = 120) {
  return typeof v === 'string' ? v.trim().slice(0, max) : ''
}

export async function manejarAdmin(req: IncomingMessage, res: ServerResponse, ruta: string) {
  const staff = await exigirStaff(req, res)
  if (!staff) return

  if (req.method === 'GET' && ruta === '/api/admin/presencia') {
    const resumen = await resumenPresencia()
    const conectados = await listarConectadosAhora()
    return json(res, 200, {
      ...resumen,
      conectados: conectados.map(publicarSesion),
    })
  }

  if (req.method === 'GET' && ruta === '/api/admin/sesiones') {
    const sesiones = await listarSesionesActivas()
    return json(res, 200, { sesiones: sesiones.map(publicarSesion) })
  }

  if (req.method === 'POST' && ruta === '/api/admin/sesiones/revocar') {
    let cuerpo: Record<string, unknown>
    try {
      cuerpo = (await leerJson(req)) as Record<string, unknown>
    } catch {
      return error(res, 400, 'JSON inválido.')
    }
    const jti = str(cuerpo.jti, 80)
    if (!jti) return error(res, 400, 'Falta el identificador de sesión.')
    const doc = await revocarSesion(jti, staff.correo)
    if (!doc) return error(res, 404, 'La sesión ya no está activa.')
    await registrarEvento({
      tipo: 'sesion_revocada',
      autor: staff.correo,
      cuentaId: doc.cuentaId,
      detalle: `Expulsó a ${doc.correo}`,
    })
    return json(res, 200, { ok: true, sesion: publicarSesion(doc) })
  }

  if (req.method === 'POST' && ruta === '/api/admin/sesiones/revocar-usuario') {
    let cuerpo: Record<string, unknown>
    try {
      cuerpo = (await leerJson(req)) as Record<string, unknown>
    } catch {
      return error(res, 400, 'JSON inválido.')
    }
    const usuarioId = str(cuerpo.usuarioId, 80)
    if (!usuarioId) return error(res, 400, 'Falta el usuario.')
    const n = await revocarTodasDeUsuario(usuarioId, staff.correo)
    await registrarEvento({
      tipo: 'sesiones_usuario_revocadas',
      autor: staff.correo,
      detalle: `Cerró ${n} sesión(es) del usuario ${usuarioId}`,
    })
    return json(res, 200, { ok: true, cerradas: n })
  }

  if (req.method === 'POST' && ruta === '/api/admin/sesiones/revocar-cuenta') {
    let cuerpo: Record<string, unknown>
    try {
      cuerpo = (await leerJson(req)) as Record<string, unknown>
    } catch {
      return error(res, 400, 'JSON inválido.')
    }
    const cuentaId = str(cuerpo.cuentaId, 80)
    if (!cuentaId) return error(res, 400, 'Falta la cuenta.')
    const n = await revocarTodasDeCuenta(cuentaId, staff.correo)
    await registrarEvento({
      tipo: 'sesiones_cuenta_revocadas',
      autor: staff.correo,
      cuentaId,
      detalle: `Cerró ${n} sesión(es) de la cuenta`,
    })
    return json(res, 200, { ok: true, cerradas: n })
  }

  if (req.method === 'POST' && ruta === '/api/admin/usuarios/baja') {
    let cuerpo: Record<string, unknown>
    try {
      cuerpo = (await leerJson(req)) as Record<string, unknown>
    } catch {
      return error(res, 400, 'JSON inválido.')
    }
    const usuarioId = str(cuerpo.usuarioId, 80)
    if (!usuarioId) return error(res, 400, 'Falta el usuario.')
    const r = await query<{ id: string; correo: string; cuenta_id: string; nombre: string }>(
      `UPDATE usuarios SET activo = false, actualizado_en = now()
       WHERE id = $1 AND activo
       RETURNING id, correo, cuenta_id, nombre`,
      [usuarioId],
    )
    const u = r.rows[0]
    if (!u) return error(res, 404, 'Usuario no encontrado o ya estaba dado de baja.')
    const cerradas = await revocarTodasDeUsuario(u.id, staff.correo)
    await query(
      `INSERT INTO bitacora (autor, accion, detalle, cuenta_id, staff_id)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        staff.correo,
        'Dio de baja a un usuario',
        `${u.nombre} (${u.correo}). Sesiones cerradas: ${cerradas}.`,
        u.cuenta_id,
        staff.id,
      ],
    )
    await registrarEvento({
      tipo: 'usuario_baja',
      autor: staff.correo,
      cuentaId: u.cuenta_id,
      detalle: `Baja de ${u.correo}; ${cerradas} sesión(es) cerradas`,
    })
    return json(res, 200, { ok: true, usuarioId: u.id, cerradas })
  }

  if (req.method === 'GET' && ruta === '/api/admin/backups/config') {
    return json(res, 200, { config: configBackups() })
  }

  if (req.method === 'GET' && ruta === '/api/admin/backups') {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
    const cuentaId = str(url.searchParams.get('cuentaId'), 80) || undefined
    const backups = await listarBackups(cuentaId)
    return json(res, 200, { backups: backups.map(publicarBackup) })
  }

  const matchDescarga = ruta.match(/^\/api\/admin\/backups\/([^/]+)\/descargar$/)
  if (req.method === 'GET' && matchDescarga) {
    const id = matchDescarga[1]!
    const doc = await obtenerBackup(id)
    if (!doc) return error(res, 404, 'Backup no encontrado.')
    try {
      const archivo = rutaArchivoBackup(doc.archivo)
      await access(archivo)
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${doc.archivo}"`,
        'Cache-Control': 'no-store',
      })
      createReadStream(archivo).pipe(res)
      return
    } catch {
      return error(res, 404, 'El archivo del backup ya no está en el servidor.')
    }
  }

  const matchRestaurar = ruta.match(/^\/api\/admin\/backups\/([^/]+)\/restaurar$/)
  if (req.method === 'POST' && matchRestaurar) {
    let cuerpo: Record<string, unknown> = {}
    try {
      cuerpo = (await leerJson(req)) as Record<string, unknown>
    } catch {
      /* cuerpo vacío ok */
    }
    const id = matchRestaurar[1]!
    const doc = await obtenerBackup(id)
    if (!doc) return error(res, 404, 'Backup no encontrado.')
    try {
      const r = await restaurarBackup(id, { forzarApp: cuerpo.forzar === true })
      await registrarEvento({
        tipo: 'backup_restaurado',
        autor: staff.correo,
        cuentaId: doc.cuentaId,
        detalle: `Restaurado ${doc.tipo} · ${doc.archivo}`,
      })
      return json(res, 200, { ok: true, ...r })
    } catch (e) {
      const msg = e instanceof Error ? e.message : ''
      if (msg === 'restaurar_app_requiere_forzar') {
        return error(res, 400, 'Para restaurar toda la aplicación envía { "forzar": true }. Es destructivo.')
      }
      if (msg === 'backup_inexistente') return error(res, 404, 'Backup no encontrado.')
      console.error(e)
      return error(res, 500, 'No se pudo restaurar el backup.')
    }
  }

  if (req.method === 'POST' && ruta === '/api/admin/backups') {
    let cuerpo: Record<string, unknown>
    try {
      cuerpo = (await leerJson(req)) as Record<string, unknown>
    } catch {
      return error(res, 400, 'JSON inválido.')
    }
    const tipo = cuerpo.tipo === 'aplicacion' ? 'aplicacion' : cuerpo.tipo === 'cuenta' ? 'cuenta' : null
    if (!tipo) return error(res, 400, 'Tipo de backup inválido.')
    const cuentaId = str(cuerpo.cuentaId, 80) || undefined
    if (tipo === 'cuenta' && !cuentaId) return error(res, 400, 'Falta la cuenta para el backup.')
    try {
      const doc = await crearBackup({ tipo, cuentaId, creadoPor: staff.correo })
      await registrarEvento({
        tipo: 'backup_creado',
        autor: staff.correo,
        cuentaId,
        detalle: `Backup ${tipo} · ${doc.archivo} · offsite=${doc.offsite ?? 'omitido'}`,
      })
      return json(res, 201, { backup: publicarBackup(doc) })
    } catch (e) {
      console.error(e)
      return error(res, 500, 'No se pudo generar el backup.')
    }
  }

  error(res, 404, 'Ruta no encontrada.')
}

function publicarBackup(b: BackupDoc) {
  return {
    id: b.id,
    tipo: b.tipo,
    cuentaId: b.cuentaId ?? null,
    negocio: b.negocio ?? null,
    archivo: b.archivo,
    bytes: b.bytes,
    estado: b.estado,
    creadoEn: b.creadoEn.toISOString(),
    creadoPor: b.creadoPor,
    offsite: b.offsite ?? 'omitido',
    offsiteDetalle: b.offsiteDetalle ?? null,
  }
}

function publicarSesion(s: {
  jti: string
  tipo: string
  usuarioId: string
  correo: string
  nombre: string
  cuentaId?: string
  negocio?: string
  ip?: string
  userAgent?: string
  creadaEn: Date
  ultimoVisto: Date
  revocada: boolean
}) {
  const onlineMs = 90_000
  return {
    jti: s.jti,
    tipo: s.tipo,
    usuarioId: s.usuarioId,
    correo: s.correo,
    nombre: s.nombre,
    cuentaId: s.cuentaId ?? null,
    negocio: s.negocio ?? null,
    ip: s.ip ?? null,
    userAgent: s.userAgent ?? null,
    creadaEn: s.creadaEn.toISOString(),
    ultimoVisto: s.ultimoVisto.toISOString(),
    conectado: !s.revocada && Date.now() - s.ultimoVisto.getTime() <= onlineMs,
    revocada: s.revocada,
  }
}

async function registrarEvento(datos: {
  tipo: string
  autor: string
  cuentaId?: string
  detalle: string
}) {
  const db = await mongo()
  await db.collection('eventos').insertOne({
    ...datos,
    creadoEn: new Date(),
  })
}
