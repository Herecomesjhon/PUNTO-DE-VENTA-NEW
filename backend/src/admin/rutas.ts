import type { IncomingMessage, ServerResponse } from 'node:http'
import { exigirStaff } from '../auth/sesion.ts'
import { query } from '../db.ts'
import { error, json, leerJson } from '../http.ts'
import { crearCodigoRegalo, listarCodigosRegalo } from './codigos-regalo.ts'
import {
  backupDisponible,
  configBackups,
  crearBackup,
  leerBackup,
  listarBackups,
  obtenerBackup,
  restaurarBackup,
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

  if (req.method === 'GET' && ruta === '/api/admin/codigos-regalo') {
    try {
      const codigos = await listarCodigosRegalo()
      return json(res, 200, { codigos })
    } catch (e) {
      console.error(e)
      return error(res, 500, 'No se pudieron listar los códigos.')
    }
  }

  if (req.method === 'POST' && ruta === '/api/admin/codigos-regalo') {
    let cuerpo: Record<string, unknown>
    try {
      cuerpo = (await leerJson(req)) as Record<string, unknown>
    } catch {
      return error(res, 400, 'JSON inválido.')
    }
    const planId = str(cuerpo.planId, 40)
    const dias = Number(cuerpo.dias)
    const nota = str(cuerpo.nota, 200)
    if (!planId) return error(res, 400, 'Elige un plan.')
    try {
      const codigo = await crearCodigoRegalo({
        planId,
        dias: Number.isFinite(dias) ? dias : 14,
        nota,
        creadoPor: staff.correo,
      })
      await registrarEvento({
        tipo: 'codigo_regalo_creado',
        autor: staff.correo,
        detalle: `${codigo.codigo} · ${codigo.planId} · ${codigo.dias} días`,
      })
      return json(res, 201, { codigo })
    } catch (e) {
      if (e instanceof Error && e.message === 'plan_invalido') {
        return error(res, 400, 'Plan no válido. Elige Básica, Doble, Doble Especial o Especial Super.')
      }
      console.error(e)
      return error(res, 500, 'No se pudo generar el código.')
    }
  }

  if (req.method === 'GET' && ruta === '/api/admin/cuentas') {
    const { rows } = await query<{
      id: string
      negocio: string
      titular_correo: string
      telefono: string
      giro: string
      plan_id: string
      ciclo: string
      clave_licencia: string
      inicio: Date
      vence: Date
      en_prueba: boolean
      suspendida: boolean
      cancelada: boolean
      garantia_hasta: Date | null
      fact_estado: string
      titular_nombre: string | null
      marca: string | null
      ultimos4: string | null
      tarjeta_vence: string | null
      sucursales: string
      usuarios: string
      productos: string
      ventas_mes: string
      ultimo_acceso: Date | null
    }>(
      `SELECT c.id, c.negocio, c.titular_correo, c.telefono, c.giro,
              c.plan_id::text AS plan_id, c.ciclo::text AS ciclo, c.clave_licencia,
              c.inicio, c.vence, c.en_prueba, c.suspendida, c.cancelada, c.garantia_hasta,
              c.fact_estado,
              (SELECT u.nombre FROM usuarios u WHERE u.cuenta_id = c.id ORDER BY u.creado_en ASC LIMIT 1) AS titular_nombre,
              mp.marca, mp.ultimos4, mp.vence AS tarjeta_vence,
              (SELECT count(*)::text FROM sucursales s WHERE s.cuenta_id = c.id) AS sucursales,
              (SELECT count(*)::text FROM usuarios u WHERE u.cuenta_id = c.id AND u.activo) AS usuarios,
              (SELECT count(*)::text FROM productos p WHERE p.cuenta_id = c.id) AS productos,
              (SELECT coalesce(sum(v.total), 0)::text FROM ventas v
                WHERE v.cuenta_id = c.id AND v.fecha >= now() - interval '30 days') AS ventas_mes,
              (SELECT max(u.actualizado_en) FROM usuarios u WHERE u.cuenta_id = c.id) AS ultimo_acceso
       FROM cuentas c
       LEFT JOIN medios_pago mp ON mp.cuenta_id = c.id
       ORDER BY c.inicio DESC
       LIMIT 500`,
    )
    return json(res, 200, {
      cuentas: rows.map((c) => ({
        id: c.id,
        negocio: c.negocio?.trim() || '(sin activar)',
        titular: c.titular_nombre || c.titular_correo,
        correo: c.titular_correo,
        telefono: c.telefono || '',
        giro: c.giro || '',
        ciudad: c.fact_estado || '',
        planId: c.plan_id,
        ciclo: c.ciclo,
        clave: c.clave_licencia,
        alta: c.inicio.toISOString(),
        vence: c.vence.toISOString(),
        enPrueba: c.en_prueba,
        suspendida: c.suspendida,
        cancelada: c.cancelada,
        garantiaHasta: c.garantia_hasta?.toISOString() ?? null,
        tarjeta:
          c.marca && c.ultimos4 ? `${c.marca} ···· ${c.ultimos4}` : c.marca || null,
        tarjetaVence: c.tarjeta_vence || null,
        medioPago: c.marca || null,
        uso: {
          sucursales: Number(c.sucursales) || 0,
          usuarios: Number(c.usuarios) || 0,
          productos: Number(c.productos) || 0,
        },
        ventasMes: Number(c.ventas_mes) || 0,
        ultimoAcceso: (c.ultimo_acceso ?? c.inicio).toISOString(),
      })),
    })
  }

  if (req.method === 'GET' && ruta === '/api/admin/cobros') {
    const { rows } = await query<{
      id: string
      folio: number
      cuenta_id: string
      negocio: string
      concepto: string
      monto: string
      emitido: Date
      limite: Date
      estado: string
      periodo: Date | null
      metodo: string | null
      referencia: string | null
      pagado_el: Date | null
    }>(
      `SELECT cob.id, cob.folio, cob.cuenta_id, c.negocio, cob.concepto, cob.monto::text AS monto,
              cob.emitido, cob.limite, cob.estado::text AS estado, cob.periodo,
              cob.metodo::text AS metodo, cob.referencia, cob.pagado_el
       FROM cobros cob
       JOIN cuentas c ON c.id = cob.cuenta_id
       ORDER BY cob.emitido DESC
       LIMIT 1000`,
    )
    return json(res, 200, {
      cobros: rows.map((p) => ({
        id: p.id,
        folio: p.folio,
        cuentaId: p.cuenta_id,
        negocio: p.negocio?.trim() || '(sin activar)',
        concepto: p.concepto,
        monto: Number(p.monto) || 0,
        emitido: p.emitido.toISOString(),
        limite: p.limite.toISOString(),
        estado: p.estado,
        periodo: p.periodo?.toISOString() ?? null,
        metodo: p.metodo,
        referencia: p.referencia,
        pagadoEl: p.pagado_el?.toISOString() ?? null,
      })),
    })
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
    return json(res, 200, { backups: await Promise.all(backups.map(publicarBackup)) })
  }

  const matchDescarga = ruta.match(/^\/api\/admin\/backups\/([^/]+)\/descargar$/)
  if (req.method === 'GET' && matchDescarga) {
    const id = matchDescarga[1]!
    const doc = await obtenerBackup(id)
    if (!doc) return error(res, 404, 'Backup no encontrado.')
    try {
      const archivo = await leerBackup(doc)
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': archivo.length,
        'Content-Disposition': `attachment; filename="${doc.archivo}"`,
        'Cache-Control': 'no-store',
      })
      res.end(archivo)
      return
    } catch (e) {
      return errorBackup(res, e, 'No se pudo leer el backup.')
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
    let r: Awaited<ReturnType<typeof restaurarBackup>>
    try {
      r = await restaurarBackup(id, { forzarApp: cuerpo.forzar === true })
    } catch (e) {
      const msg = e instanceof Error ? e.message : ''
      if (msg === 'restaurar_app_requiere_forzar') {
        return error(res, 400, 'Para restaurar toda la aplicación envía { "forzar": true }. Es destructivo.')
      }
      return errorBackup(res, e, 'No se pudo restaurar el backup. Los datos siguen como estaban.')
    }
    await registrarEvento({
      tipo: 'backup_restaurado',
      autor: staff.correo,
      cuentaId: doc.cuentaId,
      detalle: `Restaurado ${doc.tipo} · ${doc.archivo}`,
    }).catch((e) => console.error(e))
    return json(res, 200, r)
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
      return json(res, 201, { backup: await publicarBackup(doc) })
    } catch (e) {
      return errorBackup(res, e, 'No se pudo generar el backup.')
    }
  }

  error(res, 404, 'Ruta no encontrada.')
}

const ERRORES_BACKUP: Record<string, [number, string]> = {
  backup_inexistente: [404, 'Backup no encontrado.'],
  backup_sin_archivo: [404, 'El contenido de este backup ya no está disponible. Genera uno nuevo.'],
  backup_danado: [422, 'Este backup está dañado y no se puede usar.'],
  backup_invalido: [422, 'El contenido de este backup no es válido.'],
  backup_sin_espacio: [507, 'No queda espacio para más backups en Mongo. Revisa BACKUP_MAX_MB o BACKUP_RETENER_DIAS.'],
  restauracion_en_curso: [409, 'Ya hay una restauración en curso. Espera a que termine.'],
  cuenta_inexistente: [404, 'No existe una cuenta con ese id.'],
}

function errorBackup(res: ServerResponse, e: unknown, generico: string) {
  const conocido = e instanceof Error ? ERRORES_BACKUP[e.message] : undefined
  if (conocido) {
    if (conocido[0] >= 500) console.error(e)
    return error(res, conocido[0], conocido[1])
  }
  console.error(e)
  return error(res, 500, generico)
}

async function publicarBackup(b: BackupDoc) {
  return {
    disponible: await backupDisponible(b),
    enMongo: Boolean(b.contenido),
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
