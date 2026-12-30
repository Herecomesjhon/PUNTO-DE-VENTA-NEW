import type { IncomingMessage, ServerResponse } from 'node:http'
import { exigirUsuario } from '../auth/sesion.ts'
import { pool, query } from '../db.ts'
import { error, json, leerJson } from '../http.ts'
import { esPlanId, montoConCupon, nombrePlan, type CicloPago } from '../pagos/precios.ts'
import {
  asegurarVentaPorPeso,
  importeLinea,
  kilosValidos,
  redondearPeso,
} from './venta-peso.ts'
import { registrarCobroPagado } from '../pagos/suscripcion.ts'
import { actualizarNegocioCuenta, actualizarNegocioSesion } from '../mongo/sesiones.ts'
import { activarCuenta, type DatosActivacion } from './activar.ts'
import { canjearCodigoRegalo, ErrorCanje } from './canjear-regalo.ts'
import { snapshotNegocio } from './snapshot.ts'
import { cambiarConceptos } from './conceptos-cuenta.ts'
import { ErrorConceptos } from './conceptos-propios.ts'
import {
  asegurarOfertas,
  ofertasDeCuenta,
  puedeOfertas,
  type TipoOferta,
} from './ofertas.ts'
import { ESTADOS_PEDIDO, asegurarPedidoNota } from './pedido-nota.ts'
import { asegurarServicios, cobroConExtra, leerVariantes, montoCaja, nombreConOpcion } from './servicios.ts'
import {
  enlaceWhatsApp,
  enviarWhatsAppCloud,
  planPermiteWhatsAppAuto,
  planPermiteWhatsAppEnlace,
  whatsappApiActiva,
} from './whatsapp.ts'

type Cuerpo = Record<string, unknown>

async function cuerpo(req: IncomingMessage, res: ServerResponse): Promise<Cuerpo | null> {
  try {
    return (await leerJson(req)) as Cuerpo
  } catch (e) {
    error(
      res,
      400,
      e instanceof Error && e.message === 'cuerpo_grande' ? 'Petición demasiado grande.' : 'JSON inválido.',
    )
    return null
  }
}

async function responderSnapshot(
  res: ServerResponse,
  cuentaId: string,
  correo: string,
  codigo = 200,
) {
  const snap = await snapshotNegocio(cuentaId, correo)
  json(res, codigo, snap)
}

function str(v: unknown, max = 200) {
  return typeof v === 'string' ? v.trim().slice(0, max) : ''
}

let columnaAmbienteLista = false

/** Cuentas viejas no tenían ambiente_marca; la crea al vuelo la primera vez. */
async function asegurarColumnaAmbiente() {
  if (columnaAmbienteLista) return
  await query(`
    ALTER TABLE cuentas
      ADD COLUMN IF NOT EXISTS ambiente_marca text NOT NULL DEFAULT 'clasico'
  `)
  await query(`
    ALTER TABLE cuentas DROP CONSTRAINT IF EXISTS cuentas_ambiente_marca_chk
  `)
  await query(`
    ALTER TABLE cuentas
      ADD CONSTRAINT cuentas_ambiente_marca_chk
      CHECK (ambiente_marca IN ('clasico', 'tinte', 'vivo'))
  `)
  columnaAmbienteLista = true
}

let columnaMascotaLista = false

/** El panel ya no asume paletería: la mascota se elige y, si no hay columna, no se muestra. */
async function asegurarColumnaMascota() {
  if (columnaMascotaLista) return
  await query(`
    ALTER TABLE cuentas
      ADD COLUMN IF NOT EXISTS mascota_panel text NOT NULL DEFAULT 'ninguna'
  `)
  await query(`
    ALTER TABLE cuentas DROP CONSTRAINT IF EXISTS cuentas_mascota_panel_chk
  `)
  await query(`
    ALTER TABLE cuentas
      ADD CONSTRAINT cuentas_mascota_panel_chk
      CHECK (mascota_panel IN ('ninguna', 'pali', 'cafe'))
  `)
  columnaMascotaLista = true
}

let columnaWhatsappLista = false

async function asegurarColumnasWhatsapp() {
  if (columnaWhatsappLista) return
  await query(`
    ALTER TABLE cuentas
      ADD COLUMN IF NOT EXISTS whatsapp_avisos boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS whatsapp_numero text NOT NULL DEFAULT ''
  `)
  columnaWhatsappLista = true
}

function num(v: unknown) {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : NaN
}

export async function manejarNegocio(req: IncomingMessage, res: ServerResponse, ruta: string) {
  const sesion = await exigirUsuario(req, res)
  if (!sesion) return

  const metodo = req.method ?? 'GET'

  if (metodo === 'GET' && ruta === '/api/negocio') {
    await asegurarColumnaMascota()
    await asegurarColumnasWhatsapp()
    return responderSnapshot(res, sesion.cuentaId, sesion.correo)
  }

  if (metodo === 'PUT' && ruta === '/api/negocio/whatsapp') {
    const datos = await cuerpo(req, res)
    if (!datos) return
    await asegurarColumnasWhatsapp()
    const planQ = await query<{ plan_id: string }>(`SELECT plan_id::text AS plan_id FROM cuentas WHERE id = $1`, [
      sesion.cuentaId,
    ])
    const planId = planQ.rows[0]?.plan_id ?? 'basica'
    if (!planPermiteWhatsAppEnlace(planId)) {
      return error(res, 403, 'WhatsApp de avisos está en el plan Doble o superior.')
    }
    const numero = str(datos.numero, 40).replace(/\D/g, '')
    await query(
      `UPDATE cuentas SET whatsapp_avisos = $2, whatsapp_numero = $3, actualizado_en = now() WHERE id = $1`,
      [sesion.cuentaId, datos.avisos === true, numero],
    )
    return responderSnapshot(res, sesion.cuentaId, sesion.correo)
  }

  if (metodo === 'POST' && ruta === '/api/negocio/whatsapp/alerta') {
    const datos = await cuerpo(req, res)
    if (!datos) return
    await asegurarColumnasWhatsapp()
    const cuentaQ = await query<{
      plan_id: string
      telefono: string
      whatsapp_avisos: boolean
      whatsapp_numero: string
      negocio: string
    }>(
      `SELECT plan_id::text AS plan_id, telefono,
              COALESCE(whatsapp_avisos, false) AS whatsapp_avisos,
              COALESCE(whatsapp_numero, '') AS whatsapp_numero,
              negocio
       FROM cuentas WHERE id = $1`,
      [sesion.cuentaId],
    )
    const c = cuentaQ.rows[0]
    if (!c) return error(res, 404, 'Cuenta no encontrada.')
    if (!planPermiteWhatsAppEnlace(c.plan_id)) {
      return error(res, 403, 'WhatsApp de avisos está en el plan Doble o superior.')
    }
    const mensaje = str(datos.mensaje, 3500)
    if (!mensaje) return error(res, 400, 'Falta el mensaje.')
    const telefono =
      str(datos.telefono, 40).replace(/\D/g, '') || c.whatsapp_numero || c.telefono.replace(/\D/g, '')
    if (!telefono) return error(res, 400, 'Configura un número de WhatsApp en Mi licencia.')

    if (planPermiteWhatsAppAuto(c.plan_id) && whatsappApiActiva()) {
      const envio = await enviarWhatsAppCloud(telefono, mensaje)
      if (envio.ok) return json(res, 200, { ok: true, modo: 'enviado' })
      const url = enlaceWhatsApp(telefono, mensaje)
      return json(res, 200, { ok: false, modo: 'enlace', url: url ?? undefined, error: envio.error })
    }

    const url = enlaceWhatsApp(telefono, mensaje)
    if (!url) return error(res, 400, 'Teléfono de WhatsApp inválido.')
    return json(res, 200, { ok: true, modo: 'enlace', url })
  }

  if (metodo === 'POST' && ruta === '/api/negocio/canjear-regalo') {
    const { exigirRateLimit } = await import('../seguridad/rate-limit.ts')
    if (!exigirRateLimit(req, res, { prefijo: 'canje-regalo', max: 15, ventanaMs: 15 * 60_000 })) return
    const datos = await cuerpo(req, res)
    if (!datos) return
    const codigo = str(datos.codigo, 40)
    if (!codigo) return error(res, 400, 'Escribe el código de regalo.')
    const fact = (datos.facturacion ?? {}) as Cuerpo
    try {
      await canjearCodigoRegalo({
        cuentaId: sesion.cuentaId,
        usuarioId: sesion.id,
        correo: sesion.correo,
        nombre: sesion.nombre,
        jti: sesion.jti,
        codigo,
        activacion: {
          negocio: str(datos.negocio, 120),
          giro: str(datos.giro, 80),
          telefono: str(datos.telefono, 40),
          sucursal: str(datos.sucursal, 80),
          facturacion: {
            pais: str(fact.pais, 60) || 'México',
            estado: str(fact.estado, 60),
            direccion: str(fact.direccion, 200),
            codigoPostal: str(fact.codigoPostal, 12),
          },
        },
      })
      return responderSnapshot(res, sesion.cuentaId, sesion.correo)
    } catch (e) {
      if (e instanceof ErrorCanje) return error(res, e.codigoHttp, e.message)
      if (e instanceof Error && e.message === 'ya_activada') {
        return error(res, 409, 'Esta cuenta ya tiene licencia activa.')
      }
      console.error(e)
      return error(res, 500, 'No se pudo canjear el código.')
    }
  }

  if (metodo === 'POST' && ruta === '/api/negocio/activar') {
    const datos = await cuerpo(req, res)
    if (!datos) return
    const planRaw = str(datos.planId) || 'basica'
    const planId = esPlanId(planRaw) ? planRaw : 'basica'
    const ciclo: CicloPago = str(datos.ciclo) === 'anual' ? 'anual' : 'mensual'
    const tarjeta = (datos.tarjeta ?? {}) as Cuerpo
    const fact = (datos.facturacion ?? {}) as Cuerpo
    const payload: DatosActivacion = {
      negocio: str(datos.negocio, 120),
      giro: str(datos.giro, 80),
      telefono: str(datos.telefono, 40),
      sucursal: str(datos.sucursal, 80),
      planId,
      ciclo,
      tarjeta: {
        marca: str(tarjeta.marca, 40) || 'Tarjeta',
        ultimos4: str(tarjeta.ultimos4, 4),
        vence: str(tarjeta.vence, 7),
        titular: str(tarjeta.titular, 120),
      },
      facturacion: {
        pais: str(fact.pais, 60) || 'México',
        estado: str(fact.estado, 60),
        direccion: str(fact.direccion, 200),
        codigoPostal: str(fact.codigoPostal, 12),
      },
    }
    if (!payload.negocio) return error(res, 400, 'El nombre del negocio es obligatorio.')
    try {
      await activarCuenta(sesion.cuentaId, sesion.id, sesion.correo, sesion.nombre, payload)
      const { monto, cupon } = montoConCupon(planId, ciclo, str(datos.cupon, 40))
      const ref = `demo-${sesion.cuentaId}-${Date.now()}`
      await registrarCobroPagado({
        cuentaId: sesion.cuentaId,
        monto,
        concepto: `Contratación plan ${nombrePlan(planId)} (${ciclo})${cupon ? ` · cupón ${cupon}` : ''} · demo`,
        referencia: ref,
      })
      await actualizarNegocioCuenta(sesion.cuentaId, payload.negocio)
      if (sesion.jti) await actualizarNegocioSesion(sesion.jti, payload.negocio)
      return responderSnapshot(res, sesion.cuentaId, sesion.correo)
    } catch (e) {
      if (e instanceof Error && e.message === 'ya_activada') {
        return error(res, 409, 'Esta cuenta ya tiene licencia activa.')
      }
      console.error(e)
      return error(res, 500, 'No se pudo activar la licencia.')
    }
  }

  if (metodo === 'POST' && ruta === '/api/negocio/tutorial/terminar') {
    await query(`UPDATE cuentas SET tutorial_pendiente = false WHERE id = $1`, [sesion.cuentaId])
    return responderSnapshot(res, sesion.cuentaId, sesion.correo)
  }

  if (metodo === 'PUT' && ruta === '/api/negocio/marca') {
    const datos = await cuerpo(req, res)
    if (!datos) return
    const negocio = str(datos.negocio, 120)
    const iconos = str(datos.iconos, 20) === 'genericos' ? 'genericos' : 'paleta'
    const ambienteRaw = str(datos.ambiente, 20)
    const ambiente = ambienteRaw === 'tinte' || ambienteRaw === 'vivo' ? ambienteRaw : 'clasico'
    const mascotaRaw = str(datos.mascota, 20)
    const mascota = mascotaRaw === 'pali' || mascotaRaw === 'cafe' ? mascotaRaw : 'ninguna'
    await asegurarColumnaAmbiente()
    await asegurarColumnaMascota()
    // Un panel viejo en caché no manda leyenda: en ese caso se conserva la que ya había.
    if (typeof datos.leyenda === 'string') {
      await asegurarServicios()
      await query(`UPDATE cuentas SET leyenda_ticket = $2 WHERE id = $1`, [sesion.cuentaId, str(datos.leyenda, 300)])
    }
    if (negocio) {
      await query(
        `UPDATE cuentas SET
           negocio = $2, logo_url = $3, color_marca = $4, iconos_estilo = $5, ambiente_marca = $6,
           mascota_panel = $7, actualizado_en = now()
         WHERE id = $1`,
        [
          sesion.cuentaId,
          negocio,
          typeof datos.logo === 'string' ? datos.logo : null,
          typeof datos.color === 'string' ? datos.color : null,
          iconos,
          ambiente,
          mascota,
        ],
      )
      await actualizarNegocioCuenta(sesion.cuentaId, negocio)
      if (sesion.jti) await actualizarNegocioSesion(sesion.jti, negocio)
    } else {
      await query(
        `UPDATE cuentas SET
           logo_url = $2, color_marca = $3, iconos_estilo = $4, ambiente_marca = $5,
           mascota_panel = $6, actualizado_en = now()
         WHERE id = $1`,
        [
          sesion.cuentaId,
          typeof datos.logo === 'string' ? datos.logo : null,
          typeof datos.color === 'string' ? datos.color : null,
          iconos,
          ambiente,
          mascota,
        ],
      )
    }
    return responderSnapshot(res, sesion.cuentaId, sesion.correo)
  }

  if (metodo === 'DELETE' && ruta === '/api/negocio/marca') {
    await asegurarColumnaAmbiente()
    await asegurarColumnaMascota()
    await query(
      `UPDATE cuentas SET
         logo_url = null, color_marca = null, iconos_estilo = 'paleta', ambiente_marca = 'clasico',
         mascota_panel = 'ninguna', actualizado_en = now()
       WHERE id = $1`,
      [sesion.cuentaId],
    )
    return responderSnapshot(res, sesion.cuentaId, sesion.correo)
  }

  if (metodo === 'PUT' && ruta === '/api/negocio/plan') {
    const datos = await cuerpo(req, res)
    if (!datos) return
    const planId = str(datos.planId)
    const ciclo = str(datos.ciclo) === 'anual' ? 'anual' : 'mensual'
    if (!planId) return error(res, 400, 'Plan inválido.')
    await query(
      `UPDATE cuentas SET plan_id = $2::plan_id, ciclo = $3::ciclo_pago, actualizado_en = now() WHERE id = $1`,
      [sesion.cuentaId, planId, ciclo],
    )
    return responderSnapshot(res, sesion.cuentaId, sesion.correo)
  }

  if (metodo === 'PUT' && ruta === '/api/negocio/sucursal-activa') {
    const datos = await cuerpo(req, res)
    if (!datos) return
    const id = str(datos.id, 40)
    const ok = await query(
      `SELECT 1 FROM sucursales WHERE id = $1 AND cuenta_id = $2 AND activa`,
      [id, sesion.cuentaId],
    )
    if (!ok.rowCount) return error(res, 404, 'Sucursal no encontrada.')
    // Solo persistimos preferencia en el usuario si no es admin/titular fijo; el cliente también la guarda.
    await query(`UPDATE usuarios SET sucursal_id = $2 WHERE id = $1`, [sesion.id, id])
    return responderSnapshot(res, sesion.cuentaId, sesion.correo)
  }

  // ---- Productos ----
  if (metodo === 'POST' && ruta === '/api/negocio/productos') {
    const datos = await cuerpo(req, res)
    if (!datos) return
    return crearProducto(res, sesion, datos)
  }

  const matchProducto = ruta.match(/^\/api\/negocio\/productos\/([^/]+)$/)
  if (matchProducto) {
    const id = matchProducto[1]!
    if (metodo === 'PUT') {
      const datos = await cuerpo(req, res)
      if (!datos) return
      return actualizarProducto(res, sesion, id, datos)
    }
    if (metodo === 'DELETE') {
      await query(
        `UPDATE productos SET activo = false, actualizado_en = now()
         WHERE id = $1 AND cuenta_id = $2`,
        [id, sesion.cuentaId],
      )
      return responderSnapshot(res, sesion.cuentaId, sesion.correo)
    }
  }

  // ---- Conceptos y categorías ----
  if (metodo === 'POST' && ruta === '/api/negocio/conceptos') {
    const datos = await cuerpo(req, res)
    if (!datos) return
    try {
      await cambiarConceptos(sesion, datos)
    } catch (e) {
      if (e instanceof ErrorConceptos) return error(res, e.codigo, e.message)
      console.error(e)
      return error(res, 500, 'No se pudo guardar el cambio. Intenta de nuevo.')
    }
    return responderSnapshot(res, sesion.cuentaId, sesion.correo)
  }

  // ---- Ofertas ----
  if (metodo === 'POST' && ruta === '/api/negocio/ofertas') {
    const datos = await cuerpo(req, res)
    if (!datos) return
    return guardarOferta(res, sesion, null, datos)
  }

  const matchOferta = ruta.match(/^\/api\/negocio\/ofertas\/([^/]+)$/)
  if (matchOferta) {
    const id = matchOferta[1]!
    if (metodo === 'PUT') {
      const datos = await cuerpo(req, res)
      if (!datos) return
      return guardarOferta(res, sesion, id, datos)
    }
    if (metodo === 'DELETE') {
      await asegurarOfertas()
      if (!(await puedeOfertas(sesion.id, sesion.rol, 'eliminar'))) {
        return error(res, 403, 'No puedes borrar ofertas.')
      }
      await query(`DELETE FROM ofertas WHERE id = $1 AND cuenta_id = $2`, [id, sesion.cuentaId])
      return responderSnapshot(res, sesion.cuentaId, sesion.correo)
    }
  }

  // ---- Entradas / pérdidas / ventas ----
  if (metodo === 'POST' && ruta === '/api/negocio/entradas') {
    const datos = await cuerpo(req, res)
    if (!datos) return
    return registrarEntrada(res, sesion, datos)
  }
  if (metodo === 'POST' && ruta === '/api/negocio/perdidas') {
    const datos = await cuerpo(req, res)
    if (!datos) return
    return registrarPerdida(res, sesion, datos)
  }
  if (metodo === 'POST' && ruta === '/api/negocio/ventas') {
    const datos = await cuerpo(req, res)
    if (!datos) return
    return registrarVenta(res, sesion, datos)
  }
  const matchEstado = ruta.match(/^\/api\/negocio\/ventas\/([^/]+)\/estado$/)
  if (matchEstado && metodo === 'PUT') {
    const datos = await cuerpo(req, res)
    if (!datos) return
    return cambiarEstadoPedido(res, sesion, matchEstado[1]!, datos)
  }
  const matchAbono = ruta.match(/^\/api\/negocio\/ventas\/([^/]+)\/abonar$/)
  if (matchAbono && metodo === 'POST') {
    const datos = await cuerpo(req, res)
    if (!datos) return
    return abonar(res, sesion, matchAbono[1]!, datos)
  }

  // ---- Usuarios ----
  if (metodo === 'POST' && ruta === '/api/negocio/usuarios') {
    const datos = await cuerpo(req, res)
    if (!datos) return
    return crearUsuario(res, sesion, datos)
  }
  const matchUsuario = ruta.match(/^\/api\/negocio\/usuarios\/([^/]+)$/)
  if (matchUsuario) {
    const id = matchUsuario[1]!
    if (metodo === 'PUT') {
      const datos = await cuerpo(req, res)
      if (!datos) return
      return actualizarUsuario(res, sesion, id, datos)
    }
    if (metodo === 'DELETE') {
      // Baja lógica: queda en historial (activo = false) y libera cupo del plan.
      await query(
        `UPDATE usuarios SET activo = false, actualizado_en = now()
         WHERE id = $1 AND cuenta_id = $2
           AND lower(correo) <> (SELECT lower(titular_correo) FROM cuentas WHERE id = $2)`,
        [id, sesion.cuentaId],
      )
      return responderSnapshot(res, sesion.cuentaId, sesion.correo)
    }
  }

  const matchInvitar = ruta.match(/^\/api\/negocio\/usuarios\/([^/]+)\/invitar$/)
  if (matchInvitar && metodo === 'POST') {
    const id = matchInvitar[1]!
    const u = await query<{ id: string; correo: string }>(
      `SELECT id, correo FROM usuarios WHERE id = $1 AND cuenta_id = $2 AND activo LIMIT 1`,
      [id, sesion.cuentaId],
    )
    if (!u.rows[0]) return error(res, 404, 'Usuario no encontrado.')
    try {
      const { crearTokenPassword } = await import('../auth/password.ts')
      const { enlace } = await crearTokenPassword({ usuarioId: u.rows[0].id, proposito: 'invitar' })
      console.log(`[auth] Enlace invitar (${u.rows[0].correo}): ${enlace}`)
      const snap = await snapshotNegocio(sesion.cuentaId, sesion.correo)
      return json(res, 200, { ...snap, enlaceInvitacion: enlace })
    } catch (e) {
      console.error(e)
      return error(res, 500, 'No se pudo guardar el enlace de invitación.')
    }
  }

  const matchReactivar = ruta.match(/^\/api\/negocio\/usuarios\/([^/]+)\/reactivar$/)
  if (matchReactivar && metodo === 'POST') {
    const id = matchReactivar[1]!
    const cupo = await query<{ activos: string; limite: number | null }>(
      `SELECT
         (SELECT count(*)::text FROM usuarios WHERE cuenta_id = $1 AND activo) AS activos,
         (SELECT limite_usuarios FROM planes p JOIN cuentas c ON c.plan_id = p.id WHERE c.id = $1) AS limite`,
      [sesion.cuentaId],
    )
    const activos = Number(cupo.rows[0]?.activos ?? 0)
    const limite = cupo.rows[0]?.limite
    if (limite != null && activos >= limite) {
      return error(res, 409, 'Llegaste al límite de usuarios de tu plan. Mejora el plan o da de baja a alguien más.')
    }
    await query(
      `UPDATE usuarios SET activo = true, actualizado_en = now()
       WHERE id = $1 AND cuenta_id = $2`,
      [id, sesion.cuentaId],
    )
    return responderSnapshot(res, sesion.cuentaId, sesion.correo)
  }

  // ---- Sucursales ----
  if (metodo === 'POST' && ruta === '/api/negocio/sucursales') {
    const datos = await cuerpo(req, res)
    if (!datos) return
    const nombre = str(datos.nombre, 80)
    if (!nombre) return error(res, 400, 'El nombre de la sucursal es obligatorio.')
    await query(
      `INSERT INTO sucursales (cuenta_id, nombre, direccion) VALUES ($1, $2, $3)`,
      [sesion.cuentaId, nombre, str(datos.direccion, 200)],
    )
    return responderSnapshot(res, sesion.cuentaId, sesion.correo)
  }

  error(res, 404, 'Ruta no encontrada.')
}

async function sucursalActivaId(sesion: { id: string; cuentaId: string; sucursalId: string | null }) {
  if (sesion.sucursalId) return sesion.sucursalId
  const { rows } = await query<{ id: string }>(
    `SELECT id FROM sucursales WHERE cuenta_id = $1 AND activa ORDER BY creado_en LIMIT 1`,
    [sesion.cuentaId],
  )
  return rows[0]?.id ?? null
}

async function crearProducto(
  res: ServerResponse,
  sesion: { cuentaId: string; correo: string; id: string; sucursalId: string | null },
  datos: Cuerpo,
) {
  const sku = str(datos.sku, 40)
  const nombre = str(datos.nombre, 120)
  if (!sku || !nombre) return error(res, 400, 'SKU y nombre son obligatorios.')
  const sucursalId = await sucursalActivaId(sesion)
  if (!sucursalId) return error(res, 400, 'No hay sucursal activa.')
  await asegurarVentaPorPeso()
  await asegurarServicios()

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const p = await client.query<{ id: string }>(
      `INSERT INTO productos (
         cuenta_id, sku, nombre, categoria, precio, costo, stock_minimo, caducidad, icono, venta_por_peso,
         es_servicio, precio_abierto, variantes
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, NULLIF($8, '')::date, $9, $10, $11, $12, $13)
       RETURNING id`,
      [
        sesion.cuentaId,
        sku,
        nombre,
        str(datos.categoria, 80),
        num(datos.precio) || 0,
        num(datos.costo) || 0,
        Math.max(0, Math.floor(num(datos.stockMinimo) || 0)),
        str(datos.caducidad, 10),
        str(datos.icono, 40),
        Boolean(datos.ventaPorPeso),
        ...datosServicio(datos),
      ],
    )
    const existencia = Math.max(0, Math.floor(num(datos.existenciaInicial) || 0))
    await client.query(
      `INSERT INTO existencias (producto_id, sucursal_id, cantidad) VALUES ($1, $2, $3)`,
      [p.rows[0]!.id, sucursalId, existencia],
    )
    await client.query('COMMIT')
  } catch (e) {
    await client.query('ROLLBACK')
    console.error(e)
    const codigo = e && typeof e === 'object' && 'code' in e ? String((e as { code: unknown }).code) : ''
    if (codigo === '23505') {
      return error(res, 409, `Ya existe un producto con el SKU ${sku}. Elige otro.`)
    }
    if (codigo === '22007' || codigo === '22008') {
      return error(res, 400, 'La fecha de caducidad no es válida.')
    }
    return error(res, 500, 'No se pudo crear el producto. Intenta de nuevo.')
  } finally {
    client.release()
  }
  return responderSnapshot(res, sesion.cuentaId, sesion.correo)
}

/** es_servicio, precio_abierto y variantes, en ese orden. Por kilo y precio al momento no se combinan. */
function datosServicio(datos: Cuerpo) {
  return [
    Boolean(datos.esServicio),
    Boolean(datos.precioAbierto) && !datos.ventaPorPeso,
    JSON.stringify(leerVariantes(datos.variantes)),
  ]
}

async function actualizarProducto(
  res: ServerResponse,
  sesion: { cuentaId: string; correo: string },
  id: string,
  datos: Cuerpo,
) {
  await asegurarVentaPorPeso()
  await asegurarServicios()
  await query(
    `UPDATE productos SET
       sku = $3, nombre = $4, categoria = $5, precio = $6, costo = $7,
       stock_minimo = $8, caducidad = NULLIF($9, '')::date, icono = $10,
       venta_por_peso = $11, es_servicio = $12, precio_abierto = $13, variantes = $14,
       actualizado_en = now()
     WHERE id = $1 AND cuenta_id = $2 AND activo`,
    [
      id,
      sesion.cuentaId,
      str(datos.sku, 40),
      str(datos.nombre, 120),
      str(datos.categoria, 80),
      num(datos.precio) || 0,
      num(datos.costo) || 0,
      Math.max(0, Math.floor(num(datos.stockMinimo) || 0)),
      str(datos.caducidad, 10),
      str(datos.icono, 40),
      Boolean(datos.ventaPorPeso),
      ...datosServicio(datos),
    ],
  )
  return responderSnapshot(res, sesion.cuentaId, sesion.correo)
}

async function registrarEntrada(
  res: ServerResponse,
  sesion: { cuentaId: string; correo: string; id: string; sucursalId: string | null },
  datos: Cuerpo,
) {
  const productoId = str(datos.productoId, 40)
  const cantidad = Math.floor(num(datos.cantidad))
  const costo = num(datos.costoUnitario)
  const sucursalId = str(datos.sucursalId, 40) || (await sucursalActivaId(sesion))
  if (!productoId || !sucursalId || !(cantidad > 0) || !(costo >= 0)) {
    return error(res, 400, 'Datos de entrada incompletos.')
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const folioQ = await client.query<{ folio_entrada: number }>(
      `UPDATE cuentas SET folio_entrada = folio_entrada + 1
       WHERE id = $1 RETURNING folio_entrada - 1 AS folio_entrada`,
      [sesion.cuentaId],
    )
    const folio = folioQ.rows[0]!.folio_entrada
    await client.query(
      `INSERT INTO entradas (
         cuenta_id, sucursal_id, producto_id, folio, cantidad, costo_unitario,
         proveedor, nota, registrado_por
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        sesion.cuentaId,
        sucursalId,
        productoId,
        folio,
        cantidad,
        costo,
        str(datos.proveedor, 120),
        str(datos.nota, 300),
        sesion.id,
      ],
    )
    await client.query(
      `INSERT INTO existencias (producto_id, sucursal_id, cantidad) VALUES ($1, $2, $3)
       ON CONFLICT (producto_id, sucursal_id)
       DO UPDATE SET cantidad = existencias.cantidad + EXCLUDED.cantidad`,
      [productoId, sucursalId, cantidad],
    )
    await client.query(`UPDATE productos SET costo = $2, actualizado_en = now() WHERE id = $1`, [
      productoId,
      costo,
    ])
    await client.query('COMMIT')
  } catch (e) {
    await client.query('ROLLBACK')
    console.error(e)
    return error(res, 500, 'No se pudo registrar la entrada.')
  } finally {
    client.release()
  }
  return responderSnapshot(res, sesion.cuentaId, sesion.correo)
}

async function registrarPerdida(
  res: ServerResponse,
  sesion: { cuentaId: string; correo: string; id: string; sucursalId: string | null },
  datos: Cuerpo,
) {
  const productoId = str(datos.productoId, 40)
  let cantidad = Math.floor(num(datos.cantidad))
  const sucursalId = str(datos.sucursalId, 40) || (await sucursalActivaId(sesion))
  const motivo = str(datos.motivo, 40) || 'Caducidad'
  if (!productoId || !sucursalId || !(cantidad > 0)) {
    return error(res, 400, 'Datos de pérdida incompletos.')
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const stockQ = await client.query<{ cantidad: number; costo: string }>(
      `SELECT e.cantidad, p.costo::text
       FROM existencias e JOIN productos p ON p.id = e.producto_id
       WHERE e.producto_id = $1 AND e.sucursal_id = $2 AND p.cuenta_id = $3
       FOR UPDATE OF e`,
      [productoId, sucursalId, sesion.cuentaId],
    )
    const stock = stockQ.rows[0]
    if (!stock) {
      await client.query('ROLLBACK')
      return error(res, 404, 'Producto sin existencias en esta sucursal.')
    }
    cantidad = Math.min(cantidad, stock.cantidad)
    if (cantidad <= 0) {
      await client.query('ROLLBACK')
      return error(res, 400, 'No hay existencias para dar de baja.')
    }

    const folioQ = await client.query<{ folio_perdida: number }>(
      `UPDATE cuentas SET folio_perdida = folio_perdida + 1
       WHERE id = $1 RETURNING folio_perdida - 1 AS folio_perdida`,
      [sesion.cuentaId],
    )
    await client.query(
      `INSERT INTO perdidas (
         cuenta_id, sucursal_id, producto_id, folio, cantidad, costo_unitario,
         motivo, nota, registrado_por
       ) VALUES ($1, $2, $3, $4, $5, $6, $7::motivo_perdida, $8, $9)`,
      [
        sesion.cuentaId,
        sucursalId,
        productoId,
        folioQ.rows[0]!.folio_perdida,
        cantidad,
        Number(stock.costo),
        motivo,
        str(datos.nota, 300),
        sesion.id,
      ],
    )
    await client.query(
      `UPDATE existencias SET cantidad = cantidad - $3
       WHERE producto_id = $1 AND sucursal_id = $2`,
      [productoId, sucursalId, cantidad],
    )
    await client.query('COMMIT')
  } catch (e) {
    await client.query('ROLLBACK')
    console.error(e)
    return error(res, 500, 'No se pudo registrar la pérdida.')
  } finally {
    client.release()
  }
  return responderSnapshot(res, sesion.cuentaId, sesion.correo)
}

async function registrarVenta(
  res: ServerResponse,
  sesion: { cuentaId: string; correo: string; id: string; nombre: string; sucursalId: string | null },
  datos: Cuerpo,
) {
  const partidas = Array.isArray(datos.partidas) ? datos.partidas : []
  const metodoPago = str(datos.metodoPago, 20) || 'Efectivo'
  const recibido = num(datos.recibido)
  const sucursalId = str(datos.sucursalId, 40) || (await sucursalActivaId(sesion))
  const anticipo = datos.anticipo as Cuerpo | undefined
  const pedido = (datos.pedido as Cuerpo | undefined) ?? anticipo
  const claveCliente = str(datos.claveCliente, 80)
  if (!sucursalId || !partidas.length) return error(res, 400, 'La venta no tiene partidas.')
  await asegurarVentaPorPeso()
  await asegurarPedidoNota()
  await asegurarServicios()

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    if (claveCliente) {
      const ya = await client.query<{ id: string }>(
        `SELECT id FROM ventas WHERE cuenta_id = $1 AND clave_cliente = $2 LIMIT 1`,
        [sesion.cuentaId, claveCliente],
      )
      if (ya.rows[0]) {
        await client.query('ROLLBACK')
        return responderSnapshot(res, sesion.cuentaId, sesion.correo)
      }
    }
    const lineas: {
      productoId: string
      nombre: string
      cantidad: number
      precio: number
      unidad: 'pza' | 'kg'
      descuentaStock: boolean
      importe: number
      precioLista: number
      ofertaNombre: string
    }[] = []
    let total = 0
    const ofertas = await ofertasDeCuenta(sesion.cuentaId)
    for (const raw of partidas) {
      const p = raw as Cuerpo
      const productoId = str(p.productoId, 40)
      const precio = num(p.precio)
      const nombre = str(p.nombre, 120)
      if (!productoId || !(precio >= 0)) continue

      const prod = await client.query<{
        venta_por_peso: boolean
        es_servicio: boolean
        precio_abierto: boolean
        variantes: string
        nombre: string
        precio: string
      }>(
        `SELECT COALESCE(venta_por_peso, false) AS venta_por_peso, es_servicio, precio_abierto, variantes,
                nombre, precio::text
         FROM productos WHERE id = $1 AND cuenta_id = $2 AND activo LIMIT 1`,
        [productoId, sesion.cuentaId],
      )
      const fila = prod.rows[0]
      if (!fila) continue

      const porPeso = Boolean(fila.venta_por_peso)
      const cantidad = porPeso ? redondearPeso(num(p.cantidad)) : Math.floor(num(p.cantidad))
      if (porPeso ? !kilosValidos(cantidad) : !(cantidad > 0)) continue

      const precioServidor = Number(fila.precio)
      const unidad = porPeso ? 'kg' : 'pza'
      let precioBase = Number.isFinite(precioServidor) ? precioServidor : precio
      if (fila.precio_abierto) {
        const acordado = montoCaja(p.precioAcordado)
        if (!acordado) {
          await client.query('ROLLBACK')
          return error(res, 400, `Escribe el precio de ${fila.nombre} en la caja.`)
        }
        precioBase = acordado
      }
      // Solo los productos con opciones aceptan cargo extra desde la caja; el resto cobra su precio de catálogo.
      const conOpciones = leerVariantes(fila.variantes).length > 0
      const opcion = conOpciones ? str(p.opcion, 60) : ''
      const extra = conOpciones ? (montoCaja(p.extra) ?? 0) : 0
      const cobro = cobroConExtra(
        productoId,
        precioBase,
        extra,
        cantidad,
        unidad,
        fila.precio_abierto ? [] : ofertas,
        sucursalId,
      )
      lineas.push({
        productoId,
        nombre: nombreConOpcion(nombre || fila.nombre, opcion, extra, unidad),
        cantidad,
        precio: cobro.precio,
        unidad,
        descuentaStock: !porPeso && !fila.es_servicio,
        importe: cobro.importe,
        precioLista: cobro.precioLista,
        ofertaNombre: cobro.ofertaNombre,
      })
      total += cobro.importe
    }
    if (!lineas.length) {
      await client.query('ROLLBACK')
      return error(res, 400, 'Partidas inválidas.')
    }
    total = Math.round(total * 100) / 100

    for (const linea of lineas) {
      if (!linea.descuentaStock) continue
      await client.query(
        `INSERT INTO existencias (producto_id, sucursal_id, cantidad) VALUES ($1, $2, 0)
         ON CONFLICT (producto_id, sucursal_id) DO NOTHING`,
        [linea.productoId, sucursalId],
      )
      const stock = await client.query<{ cantidad: number }>(
        `SELECT cantidad FROM existencias
         WHERE producto_id = $1 AND sucursal_id = $2 FOR UPDATE`,
        [linea.productoId, sucursalId],
      )
      const disponible = stock.rows[0]?.cantidad ?? 0
      await client.query(
        `UPDATE existencias SET cantidad = $3
         WHERE producto_id = $1 AND sucursal_id = $2`,
        [linea.productoId, sucursalId, Math.max(0, disponible - linea.cantidad)],
      )
    }

    const folioQ = await client.query<{ folio_venta: number }>(
      `UPDATE cuentas SET folio_venta = folio_venta + 1
       WHERE id = $1 RETURNING folio_venta - 1 AS folio_venta`,
      [sesion.cuentaId],
    )

    const esAnticipo = Boolean(anticipo)
    const montoAnticipo = esAnticipo ? num(anticipo!.monto) : total
    const cobrado = esAnticipo ? montoAnticipo : total
    // $0 anticipo = solo ticket (paga al entregar): no se recibe dinero ahora.
    const recibidoFinal =
      esAnticipo && !(montoAnticipo > 0)
        ? 0
        : metodoPago === 'Efectivo' && Number.isFinite(recibido)
          ? recibido
          : cobrado
    const notaCliente = str(pedido?.cliente, 120)
    const notaTelefono = str(pedido?.telefono, 40)
    const notaEntrega = str(pedido?.entrega, 10)
    const notaHora = str(pedido?.hora, 5)
    if (esAnticipo && !notaCliente) {
      await client.query('ROLLBACK')
      return error(res, 400, 'El encargo necesita el nombre del cliente.')
    }
    if (esAnticipo && (!(montoAnticipo >= 0) || montoAnticipo >= total)) {
      await client.query('ROLLBACK')
      return error(
        res,
        400,
        'El anticipo puede ser $0 (paga al entregar) o menor al total. Si paga todo, cobra como venta normal.',
      )
    }

    const v = await client.query<{ id: string }>(
      `INSERT INTO ventas (
         cuenta_id, sucursal_id, folio, cajero_id, cajero_nombre, metodo_pago,
         total, recibido, es_anticipo, anticipo_cliente, anticipo_telefono, anticipo_entrega,
         anticipo_hora, clave_cliente
       ) VALUES (
         $1, $2, $3, $4, $5, $6::metodo_pago_venta, $7, $8, $9, $10, $11, NULLIF($12, '')::date,
         $13, NULLIF($14, '')
       ) RETURNING id`,
      [
        sesion.cuentaId,
        sucursalId,
        folioQ.rows[0]!.folio_venta,
        sesion.id,
        sesion.nombre,
        metodoPago,
        total,
        recibidoFinal,
        esAnticipo,
        notaCliente || null,
        notaTelefono || null,
        notaEntrega,
        notaHora,
        claveCliente,
      ],
    )
    const ventaId = v.rows[0]!.id
    for (const linea of lineas) {
      await client.query(
        `INSERT INTO venta_partidas (
           venta_id, producto_id, nombre, cantidad, precio, unidad, importe, precio_lista, oferta_nombre
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          ventaId,
          linea.productoId,
          linea.nombre,
          linea.cantidad,
          linea.precio,
          linea.unidad,
          linea.importe,
          linea.precioLista,
          linea.ofertaNombre,
        ],
      )
    }
    if (esAnticipo && montoAnticipo > 0) {
      await client.query(
        `INSERT INTO anticipo_pagos (venta_id, monto, metodo, recibido)
         VALUES ($1, $2, $3::metodo_pago_venta, $4)`,
        [ventaId, montoAnticipo, metodoPago, recibidoFinal],
      )
    }
    await client.query('COMMIT')
  } catch (e) {
    await client.query('ROLLBACK')
    const codigo = (e as { code?: string } | null)?.code
    if (codigo === '23505' && claveCliente) {
      return responderSnapshot(res, sesion.cuentaId, sesion.correo)
    }
    console.error(e)
    return error(res, 500, 'No se pudo registrar la venta.')
  } finally {
    client.release()
  }
  return responderSnapshot(res, sesion.cuentaId, sesion.correo)
}

/** El pedido puede avanzar o regresar a cualquier estado, por si alguien se equivoca de botón. */
async function cambiarEstadoPedido(
  res: ServerResponse,
  sesion: { id: string; cuentaId: string; correo: string; rol: string },
  ventaId: string,
  datos: Cuerpo,
) {
  const estado = str(datos.estado, 20)
  if (!(ESTADOS_PEDIDO as readonly string[]).includes(estado)) return error(res, 400, 'Estado de pedido no válido.')
  await asegurarPedidoNota()
  if (sesion.rol !== 'Administrador') {
    const u = await query<{ permisos: string[] | null }>(`SELECT permisos FROM usuarios WHERE id = $1`, [sesion.id])
    const permisos = u.rows[0]?.permisos ?? []
    if (!permisos.includes('historial.ver') || !permisos.includes('ventas.crear')) {
      return error(res, 403, 'No puedes cambiar el estado de los pedidos.')
    }
  }
  const r = await query(
    `UPDATE ventas SET estado_pedido = $3
     WHERE id = $1 AND cuenta_id = $2 AND COALESCE(anticipo_cliente, '') <> ''`,
    [ventaId, sesion.cuentaId, estado],
  )
  if (!r.rowCount) return error(res, 404, 'Pedido no encontrado.')
  return responderSnapshot(res, sesion.cuentaId, sesion.correo)
}

async function abonar(
  res: ServerResponse,
  sesion: { cuentaId: string; correo: string },
  ventaId: string,
  datos: Cuerpo,
) {
  const monto = num(datos.monto)
  const metodo = str(datos.metodo, 20) || 'Efectivo'
  const recibido = num(datos.recibido)
  if (!(monto > 0)) return error(res, 400, 'Monto inválido.')

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const v = await client.query<{
      id: string
      total: string
      es_anticipo: boolean
    }>(
      `SELECT id, total::text, es_anticipo FROM ventas
       WHERE id = $1 AND cuenta_id = $2 FOR UPDATE`,
      [ventaId, sesion.cuentaId],
    )
    const venta = v.rows[0]
    if (!venta?.es_anticipo) {
      await client.query('ROLLBACK')
      return error(res, 404, 'Anticipo no encontrado.')
    }
    const pagadoQ = await client.query<{ s: string }>(
      `SELECT COALESCE(SUM(monto), 0)::text AS s FROM anticipo_pagos WHERE venta_id = $1`,
      [ventaId],
    )
    const saldo = Math.max(0, Number(venta.total) - Number(pagadoQ.rows[0]!.s))
    const abono = Math.min(monto, saldo)
    if (abono <= 0) {
      await client.query('ROLLBACK')
      return error(res, 400, 'Este anticipo ya está liquidado.')
    }
    const recibidoFinal = metodo === 'Efectivo' && Number.isFinite(recibido) ? recibido : abono
    await client.query(
      `INSERT INTO anticipo_pagos (venta_id, monto, metodo, recibido)
       VALUES ($1, $2, $3::metodo_pago_venta, $4)`,
      [ventaId, abono, metodo, recibidoFinal],
    )
    await client.query('COMMIT')
  } catch (e) {
    await client.query('ROLLBACK')
    console.error(e)
    return error(res, 500, 'No se pudo registrar el abono.')
  } finally {
    client.release()
  }
  return responderSnapshot(res, sesion.cuentaId, sesion.correo)
}

async function crearUsuario(
  res: ServerResponse,
  sesion: { cuentaId: string; correo: string },
  datos: Cuerpo,
) {
  const correo = str(datos.correo, 120).toLowerCase()
  const nombre = str(datos.nombre, 120)
  if (!correo || !nombre) return error(res, 400, 'Nombre y correo son obligatorios.')
  const permisos = Array.isArray(datos.permisos) ? datos.permisos.map((p) => str(p, 40)).filter(Boolean) : []

  // Contraseña aleatoria: el usuario la define con el enlace de invitación (punto 7).
  const { hashPassword, passwordTemporal, crearTokenPassword } = await import('../auth/password.ts')
  let enlaceInvitacion: string | undefined

  try {
    const hash = await hashPassword(str(datos.password, 100) || passwordTemporal())
    const insertado = await query<{ id: string }>(
      `INSERT INTO usuarios (
         cuenta_id, sucursal_id, nombre, correo, telefono, puesto, fecha_ingreso,
         rol, activo, password_hash, permisos
       ) VALUES (
         $1, NULLIF($2, '')::uuid, $3, $4, $5, $6, COALESCE($7, '')::date,
         $8::rol_usuario, $9, $10, $11::text[]
       ) RETURNING id`,
      [
        sesion.cuentaId,
        str(datos.sucursalId, 40),
        nombre,
        correo,
        str(datos.telefono, 40).replace(/\D/g, ''),
        str(datos.puesto, 80),
        str(datos.fechaIngreso, 10) || new Date().toLocaleDateString('en-CA'),
        str(datos.rol, 40) || 'Cajero',
        datos.activo !== false,
        hash,
        permisos,
      ],
    )
    const { enlace } = await crearTokenPassword({
      usuarioId: insertado.rows[0]!.id,
      proposito: 'invitar',
    })
    enlaceInvitacion = enlace
    console.log(`[auth] Enlace invitar (${correo}): ${enlace}`)
  } catch (e) {
    console.error(e)
    return error(res, 409, 'No se pudo crear el usuario (¿correo ya en uso?).')
  }

  const snap = await snapshotNegocio(sesion.cuentaId, sesion.correo)
  json(res, 200, { ...snap, enlaceInvitacion })
}

async function actualizarUsuario(
  res: ServerResponse,
  sesion: { cuentaId: string; correo: string },
  id: string,
  datos: Cuerpo,
) {
  const permisos = Array.isArray(datos.permisos) ? datos.permisos.map((p) => str(p, 40)).filter(Boolean) : []
  await query(
    `UPDATE usuarios SET
       nombre = $3, correo = $4, telefono = $5, puesto = $6,
       fecha_ingreso = COALESCE(NULLIF($7, '')::date, fecha_ingreso),
       rol = $8::rol_usuario, sucursal_id = NULLIF($9, '')::uuid,
       activo = $10, permisos = $11::text[], actualizado_en = now()
     WHERE id = $1 AND cuenta_id = $2`,
    [
      id,
      sesion.cuentaId,
      str(datos.nombre, 120),
      str(datos.correo, 120).toLowerCase(),
      str(datos.telefono, 40).replace(/\D/g, ''),
      str(datos.puesto, 80),
      str(datos.fechaIngreso, 10),
      str(datos.rol, 40) || 'Cajero',
      str(datos.sucursalId, 40),
      datos.activo !== false,
      permisos,
    ],
  )
  return responderSnapshot(res, sesion.cuentaId, sesion.correo)
}

function fechaOferta(v: unknown) {
  const texto = str(v, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(texto) ? texto : ''
}

async function guardarOferta(
  res: ServerResponse,
  sesion: { cuentaId: string; correo: string; id: string; rol: string },
  id: string | null,
  datos: Cuerpo,
) {
  await asegurarOfertas()
  const accion = id ? 'editar' : 'crear'
  if (!(await puedeOfertas(sesion.id, sesion.rol, accion))) {
    return error(res, 403, id ? 'No puedes editar ofertas.' : 'No puedes crear ofertas.')
  }

  const nombre = str(datos.nombre, 80)
  const tipo = str(datos.tipo, 20) as TipoOferta
  if (!nombre) return error(res, 400, 'Ponle nombre a la oferta.')
  if (tipo !== 'porcentaje' && tipo !== 'precio' && tipo !== 'nxm') {
    return error(res, 400, 'Elige si la oferta es porcentaje, precio especial o lleva y paga.')
  }

  const productoIds = Array.isArray(datos.productoIds)
    ? [...new Set(datos.productoIds.map((p) => str(p, 40)).filter(Boolean))]
    : []
  if (!productoIds.length) return error(res, 400, 'Elige al menos un producto.')

  const productos = await query<{ id: string; precio: string; venta_por_peso: boolean }>(
    `SELECT id, precio::text, COALESCE(venta_por_peso, false) AS venta_por_peso
     FROM productos WHERE cuenta_id = $1 AND activo AND id = ANY($2::uuid[])`,
    [sesion.cuentaId, productoIds],
  )
  if (productos.rowCount !== productoIds.length) return error(res, 400, 'Hay un producto que ya no está en el catálogo.')

  const valor = num(datos.valor)
  const lleva = Math.floor(num(datos.lleva) || 0)
  const paga = Math.floor(num(datos.paga) || 0)
  if (tipo === 'porcentaje' && !(valor >= 1 && valor <= 99)) {
    return error(res, 400, 'El descuento tiene que ser de 1% a 99%.')
  }
  if (tipo === 'precio') {
    if (!(valor > 0)) return error(res, 400, 'El precio de oferta tiene que ser mayor a cero.')
    const caros = productos.rows.filter((p) => Number(p.precio) <= valor)
    if (caros.length) return error(res, 400, 'El precio de oferta tiene que ser menor al precio de cada producto.')
  }
  if (tipo === 'nxm') {
    if (lleva < 2 || paga < 1 || paga >= lleva || lleva > 20) {
      return error(res, 400, 'En lleva y paga, lo que se lleva tiene que ser más de lo que se paga.')
    }
    if (productos.rows.some((p) => p.venta_por_peso)) {
      return error(res, 400, 'Lleva y paga no aplica a productos que se venden por kilo.')
    }
  }

  const desde = fechaOferta(datos.desde)
  const hasta = fechaOferta(datos.hasta)
  if (desde && hasta && hasta < desde) return error(res, 400, 'La fecha final no puede ser antes de la inicial.')

  const sucursalId = str(datos.sucursalId, 40)
  if (sucursalId) {
    const suc = await query(`SELECT 1 FROM sucursales WHERE id = $1 AND cuenta_id = $2 AND activa`, [
      sucursalId,
      sesion.cuentaId,
    ])
    if (!suc.rowCount) return error(res, 404, 'Sucursal no encontrada.')
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    let ofertaId = id
    if (id) {
      const actual = await client.query(
        `UPDATE ofertas SET
           nombre = $3, tipo = $4, valor = $5, lleva = $6, paga = $7,
           desde = NULLIF($8, '')::date, hasta = NULLIF($9, '')::date,
           activa = $10, sucursal_id = NULLIF($11, '')::uuid, actualizado_en = now()
         WHERE id = $1 AND cuenta_id = $2
         RETURNING id`,
        [
          id,
          sesion.cuentaId,
          nombre,
          tipo,
          tipo === 'nxm' ? 0 : valor,
          tipo === 'nxm' ? lleva : 0,
          tipo === 'nxm' ? paga : 0,
          desde,
          hasta,
          datos.activa !== false,
          sucursalId,
        ],
      )
      if (!actual.rowCount) {
        await client.query('ROLLBACK')
        return error(res, 404, 'Oferta no encontrada.')
      }
      await client.query(`DELETE FROM oferta_productos WHERE oferta_id = $1`, [id])
    } else {
      const creada = await client.query<{ id: string }>(
        `INSERT INTO ofertas (
           cuenta_id, sucursal_id, nombre, tipo, valor, lleva, paga, desde, hasta, activa
         ) VALUES (
           $1, NULLIF($2, '')::uuid, $3, $4, $5, $6, $7, NULLIF($8, '')::date, NULLIF($9, '')::date, $10
         ) RETURNING id`,
        [
          sesion.cuentaId,
          sucursalId,
          nombre,
          tipo,
          tipo === 'nxm' ? 0 : valor,
          tipo === 'nxm' ? lleva : 0,
          tipo === 'nxm' ? paga : 0,
          desde,
          hasta,
          datos.activa !== false,
        ],
      )
      ofertaId = creada.rows[0]!.id
    }
    for (const productoId of productoIds) {
      await client.query(`INSERT INTO oferta_productos (oferta_id, producto_id) VALUES ($1, $2)`, [
        ofertaId,
        productoId,
      ])
    }
    await client.query('COMMIT')
  } catch (e) {
    await client.query('ROLLBACK')
    console.error(e)
    return error(res, 500, 'No se pudo guardar la oferta.')
  } finally {
    client.release()
  }
  return responderSnapshot(res, sesion.cuentaId, sesion.correo)
}
