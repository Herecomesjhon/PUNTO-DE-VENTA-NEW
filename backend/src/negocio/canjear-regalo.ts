import { pool, query } from '../db.ts'
import { normalizarCodigo } from '../admin/codigos-regalo.ts'
import { esPlanId, type PlanId } from '../pagos/precios.ts'
import { actualizarNegocioCuenta, actualizarNegocioSesion } from '../mongo/sesiones.ts'
import { activarCuenta, type DatosActivacion } from './activar.ts'

export class ErrorCanje extends Error {
  constructor(
    message: string,
    readonly codigoHttp = 400,
  ) {
    super(message)
  }
}

async function tomarCodigo(codigoRaw: string) {
  const codigo = normalizarCodigo(codigoRaw)
  if (!codigo) throw new ErrorCanje('Escribe el código de regalo.')
  const { rows } = await query<{
    id: string
    codigo: string
    plan_id: string
    dias: number
    usado_en: Date | null
  }>(
    `SELECT id, codigo, plan_id::text AS plan_id, dias, usado_en
     FROM codigos_regalo
     WHERE upper(codigo) = $1
     LIMIT 1`,
    [codigo],
  )
  const fila = rows[0]
  if (!fila) throw new ErrorCanje('Ese código no existe.', 404)
  if (fila.usado_en) throw new ErrorCanje('Ese código ya fue utilizado.', 409)
  const planId: PlanId = esPlanId(fila.plan_id) ? fila.plan_id : 'basica'
  return { ...fila, planId }
}

async function marcarUsado(codigoId: string, cuentaId: string, correo: string) {
  const r = await query(
    `UPDATE codigos_regalo SET
       usado_en = now(),
       usado_cuenta_id = $2,
       usado_correo = $3
     WHERE id = $1 AND usado_en IS NULL`,
    [codigoId, cuentaId, correo],
  )
  if (!r.rowCount) throw new ErrorCanje('Ese código ya fue utilizado.', 409)
}

/**
 * Canjea un código de regalo:
 * - Cuenta sin activar: activa en prueba (requiere datos de negocio).
 * - Cuenta ya activa: pone/extiende prueba gratis con el plan del código.
 */
export async function canjearCodigoRegalo(opts: {
  cuentaId: string
  usuarioId: string
  correo: string
  nombre: string
  jti?: string
  codigo: string
  activacion?: Partial<DatosActivacion>
}) {
  const gift = await tomarCodigo(opts.codigo)

  const cuenta = await query<{ negocio: string; vence: Date }>(
    `SELECT negocio, vence FROM cuentas WHERE id = $1 LIMIT 1`,
    [opts.cuentaId],
  )
  const c = cuenta.rows[0]
  if (!c) throw new ErrorCanje('Cuenta no encontrada.', 404)

  const yaActiva = Boolean(c.negocio?.trim())
  const inicio = new Date()
  const vence = new Date(inicio)
  vence.setDate(vence.getDate() + gift.dias)

  if (!yaActiva) {
    const negocio = (opts.activacion?.negocio ?? '').trim()
    if (!negocio) {
      throw new ErrorCanje('Para activar con el código indica el nombre del negocio.')
    }
    const payload: DatosActivacion = {
      negocio,
      giro: (opts.activacion?.giro ?? '').trim() || 'Comercio',
      telefono: (opts.activacion?.telefono ?? '').trim() || '0000000000',
      sucursal: (opts.activacion?.sucursal ?? '').trim() || 'Matriz',
      planId: gift.planId,
      ciclo: 'mensual',
      tarjeta: {
        marca: 'Regalo',
        ultimos4: '',
        vence: '',
        titular: opts.nombre,
      },
      facturacion: {
        pais: opts.activacion?.facturacion?.pais || 'México',
        estado: opts.activacion?.facturacion?.estado || '',
        direccion: opts.activacion?.facturacion?.direccion || '',
        codigoPostal: opts.activacion?.facturacion?.codigoPostal || '',
      },
    }
    await activarCuenta(opts.cuentaId, opts.usuarioId, opts.correo, opts.nombre, payload, {
      enPrueba: true,
      diasPrueba: gift.dias,
    })
    await marcarUsado(gift.id, opts.cuentaId, opts.correo)
    await actualizarNegocioCuenta(opts.cuentaId, payload.negocio)
    if (opts.jti) await actualizarNegocioSesion(opts.jti, payload.negocio)
    return { planId: gift.planId, dias: gift.dias, vence: vence.toISOString(), activada: true }
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const lock = await client.query<{ usado_en: Date | null }>(
      `SELECT usado_en FROM codigos_regalo WHERE id = $1 FOR UPDATE`,
      [gift.id],
    )
    if (lock.rows[0]?.usado_en) throw new ErrorCanje('Ese código ya fue utilizado.', 409)

    // Si la licencia aún no vence, suma días al vencimiento; si ya venció, parte de hoy.
    const desde = new Date(c.vence).getTime() > Date.now() ? new Date(c.vence) : inicio
    const venceExt = new Date(desde)
    venceExt.setDate(venceExt.getDate() + gift.dias)

    await client.query(
      `UPDATE cuentas SET
         plan_id = $2::plan_id,
         ciclo = 'mensual',
         en_prueba = true,
         suspendida = false,
         cancelada = false,
         vence = $3,
         actualizado_en = now()
       WHERE id = $1`,
      [opts.cuentaId, gift.planId, venceExt.toISOString()],
    )
    await client.query(
      `UPDATE codigos_regalo SET
         usado_en = now(), usado_cuenta_id = $2, usado_correo = $3
       WHERE id = $1`,
      [gift.id, opts.cuentaId, opts.correo],
    )
    await client.query(
      `INSERT INTO bitacora (autor, accion, detalle, cuenta_id)
       VALUES ($1, 'Canjeó código de regalo', $2, $3)`,
      [opts.correo, `${gift.codigo} · plan ${gift.planId} · ${gift.dias} días`, opts.cuentaId],
    )
    await client.query('COMMIT')
    return {
      planId: gift.planId,
      dias: gift.dias,
      vence: venceExt.toISOString(),
      activada: false,
    }
  } catch (e) {
    await client.query('ROLLBACK')
    throw e
  } finally {
    client.release()
  }
}
