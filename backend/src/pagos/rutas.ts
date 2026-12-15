import type { IncomingMessage, ServerResponse } from 'node:http'
import { exigirUsuario } from '../auth/sesion.ts'
import { query } from '../db.ts'
import { error, json, leerCuerpoRaw, leerJson } from '../http.ts'
import { activarCuenta, type DatosActivacion } from '../negocio/activar.ts'
import { snapshotNegocio } from '../negocio/snapshot.ts'
import { actualizarNegocioCuenta, actualizarNegocioSesion } from '../mongo/sesiones.ts'
import {
  esPlanId,
  montoConCupon,
  nombrePlan,
  type CicloPago,
  type PlanId,
} from './precios.ts'
import {
  frontendUrl,
  mercadoPagoActivo,
  mpFetch,
  type MpPayment,
  type MpPreapproval,
} from './mercadopago.ts'
import {
  asegurarColumnasMercadoPago,
  cuentaPorPreapproval,
  guardarPreapprovalMp,
  leerActivacionPendiente,
  limpiarActivacionPendiente,
  registrarCobroPagado,
  sincronizarSuscripcionMp,
} from './suscripcion.ts'

type Cuerpo = Record<string, unknown>

function str(v: unknown, max = 200) {
  return typeof v === 'string' ? v.trim().slice(0, max) : ''
}

async function cuerpo(req: IncomingMessage, res: ServerResponse): Promise<Cuerpo | null> {
  try {
    return (await leerJson(req)) as Cuerpo
  } catch {
    error(res, 400, 'JSON inválido.')
    return null
  }
}

export async function manejarPagos(req: IncomingMessage, res: ServerResponse, ruta: string) {
  if (req.method === 'GET' && ruta === '/api/pagos/estado') {
    return json(res, 200, { mercadoPago: mercadoPagoActivo(), stripe: false })
  }

  if (req.method === 'POST' && ruta === '/api/pagos/webhook') {
    return webhook(req, res)
  }

  const sesion = await exigirUsuario(req, res)
  if (!sesion) return

  if (req.method === 'POST' && ruta === '/api/pagos/checkout') {
    return checkout(req, res, sesion)
  }
  if (req.method === 'POST' && ruta === '/api/pagos/confirmar') {
    return confirmar(req, res, sesion)
  }
  if (req.method === 'POST' && ruta === '/api/pagos/portal') {
    return portal(res, sesion)
  }
  if (req.method === 'POST' && ruta === '/api/pagos/sincronizar') {
    return sincronizar(res, sesion)
  }

  error(res, 404, 'Ruta no encontrada.')
}

async function checkout(
  req: IncomingMessage,
  res: ServerResponse,
  sesion: { id: string; cuentaId: string; correo: string; nombre: string },
) {
  if (!mercadoPagoActivo()) {
    return error(
      res,
      503,
      'Mercado Pago no está configurado. Usa el modo demo o pon MP_ACCESS_TOKEN en el servidor.',
    )
  }

  await asegurarColumnasMercadoPago()
  const datos = await cuerpo(req, res)
  if (!datos) return

  const planId = str(datos.planId)
  const ciclo: CicloPago = str(datos.ciclo) === 'anual' ? 'anual' : 'mensual'
  if (!esPlanId(planId)) return error(res, 400, 'Plan inválido.')

  const cuenta = await query<{ negocio: string }>(
    `SELECT negocio FROM cuentas WHERE id = $1 LIMIT 1`,
    [sesion.cuentaId],
  )
  if (!cuenta.rows[0]) return error(res, 404, 'Cuenta no encontrada.')
  if (cuenta.rows[0].negocio?.trim()) {
    return error(res, 409, 'Esta cuenta ya tiene licencia activa.')
  }

  const negocio = str(datos.negocio, 120)
  if (!negocio) return error(res, 400, 'El nombre del negocio es obligatorio.')

  const activacion: DatosActivacion = {
    negocio,
    giro: str(datos.giro, 80),
    telefono: str(datos.telefono, 40),
    sucursal: str(datos.sucursal, 80) || 'Matriz',
    planId,
    ciclo,
    tarjeta: {
      marca: 'Mercado Pago',
      ultimos4: '',
      vence: '',
      titular: sesion.nombre,
    },
    facturacion: {
      pais: str((datos.facturacion as Cuerpo | undefined)?.pais, 60) || 'México',
      estado: str((datos.facturacion as Cuerpo | undefined)?.estado, 60),
      direccion: str((datos.facturacion as Cuerpo | undefined)?.direccion, 200),
      codigoPostal: str((datos.facturacion as Cuerpo | undefined)?.codigoPostal, 12),
    },
  }

  const { monto } = montoConCupon(planId as PlanId, ciclo, str(datos.cupon, 40))
  const base = frontendUrl()
  const reason = `iPaletitas · ${nombrePlan(planId as PlanId)}`.slice(0, 60)

  try {
    const preapproval = await mpFetch<MpPreapproval>('/preapproval', {
      method: 'POST',
      body: JSON.stringify({
        reason,
        external_reference: sesion.cuentaId,
        payer_email: sesion.correo,
        back_url: `${base}/?pago=ok`,
        status: 'pending',
        auto_recurring: {
          frequency: ciclo === 'anual' ? 12 : 1,
          frequency_type: 'months',
          transaction_amount: monto,
          currency_id: 'MXN',
        },
      }),
    })

    if (!preapproval.id || !preapproval.init_point) {
      return error(res, 500, 'Mercado Pago no devolvió el enlace de pago.')
    }

    await guardarPreapprovalMp(sesion.cuentaId, preapproval.id, activacion)
    json(res, 200, {
      url: preapproval.init_point,
      preapprovalId: preapproval.id,
      sessionId: preapproval.id,
    })
  } catch (e) {
    console.error('[pagos] checkout MP', e)
    error(res, 500, e instanceof Error ? e.message : 'No se pudo crear la suscripción.')
  }
}

async function confirmar(
  req: IncomingMessage,
  res: ServerResponse,
  sesion: { id: string; cuentaId: string; correo: string; nombre: string; jti?: string },
) {
  if (!mercadoPagoActivo()) {
    return error(res, 503, 'Mercado Pago no está configurado.')
  }

  await asegurarColumnasMercadoPago()
  const datos = await cuerpo(req, res)
  if (!datos) return

  const cuenta = await query<{ negocio: string; mp_preapproval_id: string | null }>(
    `SELECT negocio, mp_preapproval_id FROM cuentas WHERE id = $1 LIMIT 1`,
    [sesion.cuentaId],
  )
  if (!cuenta.rows[0]) return error(res, 404, 'Cuenta no encontrada.')

  const preapprovalId =
    str(datos.preapprovalId, 200) ||
    str(datos.sessionId, 200) ||
    cuenta.rows[0].mp_preapproval_id ||
    ''
  if (!preapprovalId) return error(res, 400, 'Falta el id de la suscripción.')

  try {
    const sub = await mpFetch<MpPreapproval>(`/preapproval/${encodeURIComponent(preapprovalId)}`)
    const ext = str(sub.external_reference, 80)
    if (ext && ext !== sesion.cuentaId) {
      return error(res, 403, 'Esta suscripción no corresponde a tu cuenta.')
    }

    const status = (sub.status ?? '').toLowerCase()
    if (status !== 'authorized' && status !== 'paused') {
      return error(
        res,
        402,
        status === 'pending'
          ? 'Aún no completaste el pago en Mercado Pago.'
          : `La suscripción está en estado «${status || 'desconocido'}».`,
      )
    }

    await guardarPreapprovalMp(sesion.cuentaId, preapprovalId)

    const pendiente = await leerActivacionPendiente(sesion.cuentaId)
    const planId = pendiente?.planId ?? 'basica'
    const ciclo = pendiente?.ciclo === 'anual' ? 'anual' : 'mensual'

    if (!cuenta.rows[0].negocio?.trim()) {
      const activacion = pendiente ?? activacionMinimaDesdeSub(sesion.nombre)
      activacion.tarjeta = {
        marca: 'Mercado Pago',
        ultimos4: '',
        vence: '',
        titular: sesion.nombre,
      }
      await activarCuenta(sesion.cuentaId, sesion.id, sesion.correo, sesion.nombre, activacion)
      await actualizarNegocioCuenta(sesion.cuentaId, activacion.negocio)
      if (sesion.jti) await actualizarNegocioSesion(sesion.jti, activacion.negocio)
      await limpiarActivacionPendiente(sesion.cuentaId)
    }

    await sincronizarSuscripcionMp(sesion.cuentaId)

    const monto = Number(sub.auto_recurring?.transaction_amount ?? 0)
    await registrarCobroPagado({
      cuentaId: sesion.cuentaId,
      monto: Number.isFinite(monto) ? monto : 0,
      concepto: `Contratación plan ${planId} (${ciclo})`,
      referencia: `mp-preapproval-${preapprovalId}`,
    })

    const snap = await snapshotNegocio(sesion.cuentaId, sesion.correo)
    json(res, 200, snap)
  } catch (e) {
    console.error('[pagos] confirmar MP', e)
    error(res, 500, e instanceof Error ? e.message : 'No se pudo confirmar el pago.')
  }
}

async function portal(res: ServerResponse, sesion: { cuentaId: string }) {
  if (!mercadoPagoActivo()) return error(res, 503, 'Mercado Pago no está configurado.')
  await asegurarColumnasMercadoPago()

  const cuenta = await query<{ mp_preapproval_id: string | null }>(
    `SELECT mp_preapproval_id FROM cuentas WHERE id = $1 LIMIT 1`,
    [sesion.cuentaId],
  )
  const preId = cuenta.rows[0]?.mp_preapproval_id
  if (!preId) {
    return error(
      res,
      400,
      'Esta cuenta aún no tiene suscripción en Mercado Pago. Contrata con tarjeta primero.',
    )
  }

  try {
    const sub = await mpFetch<MpPreapproval>(`/preapproval/${encodeURIComponent(preId)}`)
    if (sub.init_point) {
      return json(res, 200, { url: sub.init_point })
    }
    return json(res, 200, {
      url: 'https://www.mercadopago.com.mx/subscriptions',
    })
  } catch (e) {
    console.error(e)
    error(res, 500, 'No se pudo abrir la administración del pago.')
  }
}

async function sincronizar(res: ServerResponse, sesion: { cuentaId: string; correo: string }) {
  try {
    await sincronizarSuscripcionMp(sesion.cuentaId)
    const snap = await snapshotNegocio(sesion.cuentaId, sesion.correo)
    json(res, 200, snap)
  } catch (e) {
    console.error(e)
    error(res, 500, 'No se pudo sincronizar la suscripción.')
  }
}

async function webhook(req: IncomingMessage, res: ServerResponse) {
  if (!mercadoPagoActivo()) return error(res, 503, 'Mercado Pago no está configurado.')

  try {
    const raw = await leerCuerpoRaw(req)
    const texto = raw.toString('utf8')
    let body: Record<string, unknown> = {}
    if (texto) {
      try {
        body = JSON.parse(texto) as Record<string, unknown>
      } catch {
        body = {}
      }
    }

    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
    const tipo =
      str(body.type) ||
      str(body.topic) ||
      str(body.action) ||
      url.searchParams.get('topic') ||
      url.searchParams.get('type') ||
      ''
    const data = (body.data ?? {}) as Record<string, unknown>
    const id =
      str(data.id, 80) ||
      str(body.id, 80) ||
      url.searchParams.get('id') ||
      url.searchParams.get('data.id') ||
      ''

    console.log(`[pagos] webhook MP tipo=${tipo || '?'} id=${id || '?'}`)

    if (!id) {
      return json(res, 200, { recibido: true })
    }

    const t = tipo.toLowerCase()
    if (
      t.includes('subscription_preapproval') ||
      t === 'preapproval' ||
      t.includes('subscription.preapproval')
    ) {
      await procesarPreapproval(id)
    } else if (
      t.includes('subscription_authorized_payment') ||
      t.includes('authorized_payment') ||
      t === 'payment'
    ) {
      await procesarPago(id)
    }

    json(res, 200, { recibido: true })
  } catch (e) {
    console.error('[pagos] webhook MP', e)
    error(res, 500, 'Error al procesar webhook.')
  }
}

async function procesarPreapproval(preapprovalId: string) {
  const sub = await mpFetch<MpPreapproval>(`/preapproval/${encodeURIComponent(preapprovalId)}`)
  const cuentaId = await cuentaPorPreapproval(preapprovalId, str(sub.external_reference, 80))
  if (!cuentaId) return

  await guardarPreapprovalMp(cuentaId, preapprovalId)
  const status = (sub.status ?? '').toLowerCase()

  if (status === 'authorized') {
    const cuenta = await query<{ negocio: string }>(
      `SELECT negocio FROM cuentas WHERE id = $1 LIMIT 1`,
      [cuentaId],
    )
    if (cuenta.rows[0] && !cuenta.rows[0].negocio?.trim()) {
      const activacion = await leerActivacionPendiente(cuentaId)
      if (activacion) {
        const titular = await query<{ id: string; correo: string; nombre: string }>(
          `SELECT id, correo, nombre FROM usuarios
           WHERE cuenta_id = $1 AND rol = 'Administrador' AND activo
           ORDER BY creado_en ASC LIMIT 1`,
          [cuentaId],
        )
        const u = titular.rows[0]
        if (u) {
          await activarCuenta(cuentaId, u.id, u.correo, u.nombre, activacion)
          await actualizarNegocioCuenta(cuentaId, activacion.negocio)
          await limpiarActivacionPendiente(cuentaId)
        }
      }
    }
  }

  await sincronizarSuscripcionMp(cuentaId)
}

async function procesarPago(paymentId: string) {
  const pago = await mpFetch<MpPayment>(`/v1/payments/${encodeURIComponent(paymentId)}`)
  if ((pago.status ?? '').toLowerCase() !== 'approved') return

  const subId = pago.point_of_interaction?.transaction_data?.subscription_id
  const cuentaId = subId
    ? await cuentaPorPreapproval(subId, str(pago.external_reference, 80))
    : await cuentaPorPreapproval('', str(pago.external_reference, 80))

  if (!cuentaId) return

  if (subId) await guardarPreapprovalMp(cuentaId, subId)
  await sincronizarSuscripcionMp(cuentaId)
  await registrarCobroPagado({
    cuentaId,
    monto: Number(pago.transaction_amount ?? 0),
    concepto: 'Pago Mercado Pago (suscripción)',
    referencia: `mp-payment-${pago.id}`,
  })
}

function activacionMinimaDesdeSub(nombreFallback: string): DatosActivacion {
  return {
    negocio: 'Negocio',
    giro: '',
    telefono: '',
    sucursal: 'Matriz',
    planId: 'basica',
    ciclo: 'mensual',
    tarjeta: { marca: 'Mercado Pago', ultimos4: '', vence: '', titular: nombreFallback },
    facturacion: { pais: 'México', estado: '', direccion: '', codigoPostal: '' },
  }
}
