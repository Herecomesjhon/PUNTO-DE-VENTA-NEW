import type pg from 'pg'
import { PERMISOS_ADMIN } from '../auth/permisos.ts'
import { pool, query } from '../db.ts'
import { STOCK_MINIMO_INICIAL, conceptoDe, skuInicial, type ConceptoNegocio } from './conceptos-negocio.ts'
import { asegurarServicios } from './servicios.ts'
import { asegurarVentaPorPeso } from './venta-peso.ts'

export interface DatosActivacion {
  negocio: string
  giro: string
  telefono: string
  sucursal: string
  planId: string
  ciclo: 'mensual' | 'anual'
  tarjeta: { marca: string; ultimos4: string; vence: string; titular: string }
  facturacion: { pais: string; estado: string; direccion: string; codigoPostal: string }
}

export async function activarCuenta(
  cuentaId: string,
  usuarioId: string,
  correo: string,
  nombre: string,
  datos: DatosActivacion,
  opciones?: { enPrueba?: boolean; diasPrueba?: number },
) {
  await asegurarVentaPorPeso()
  await asegurarServicios()
  await asegurarIconos()

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    const cuenta = await client.query<{
      prueba_usada: boolean
      clave_licencia: string
      negocio: string
      giro: string
    }>(`SELECT prueba_usada, clave_licencia, negocio, giro FROM cuentas WHERE id = $1 FOR UPDATE`, [cuentaId])
    const c = cuenta.rows[0]
    if (!c) throw new Error('cuenta_no_encontrada')
    if (c.negocio?.trim()) throw new Error('ya_activada')

    // Si no mandan un giro real, vale el concepto que se eligió al registrarse.
    const enviado = (datos.giro ?? '').trim()
    const giro = (!enviado || enviado === 'Comercio') && c.giro?.trim() ? c.giro.trim() : enviado
    const concepto = conceptoDe(giro)

    const enPrueba = Boolean(opciones?.enPrueba)
    const inicio = new Date()
    const vence = new Date(inicio)
    if (enPrueba) {
      const dias = Math.min(365, Math.max(1, opciones?.diasPrueba ?? 14))
      vence.setDate(vence.getDate() + dias)
    } else {
      vence.setMonth(vence.getMonth() + (datos.ciclo === 'anual' ? 12 : 1))
    }
    // Regalo / prueba: sin semana de garantía de devolución. Pago normal: sí (si no usó prueba).
    const garantia =
      enPrueba || c.prueba_usada ? null : new Date(inicio.getTime() + 7 * 86_400_000)

    await client.query(
      `UPDATE cuentas SET
         negocio = $2, giro = $3, telefono = $4,
         plan_id = $5::plan_id, ciclo = $6::ciclo_pago,
         inicio = $7, vence = $8, en_prueba = $9, suspendida = false, cancelada = false,
         prueba_usada = true, tutorial_pendiente = true, garantia_hasta = $10,
         iconos_estilo = $15,
         fact_pais = $11, fact_estado = $12, fact_direccion = $13, fact_codigo_postal = $14,
         actualizado_en = now()
       WHERE id = $1`,
      [
        cuentaId,
        datos.negocio.trim(),
        concepto?.nombre ?? giro,
        datos.telefono.trim(),
        datos.planId,
        datos.ciclo,
        inicio.toISOString(),
        vence.toISOString(),
        enPrueba,
        garantia?.toISOString() ?? null,
        datos.facturacion.pais || 'México',
        datos.facturacion.estado,
        datos.facturacion.direccion,
        datos.facturacion.codigoPostal,
        concepto?.id === 'paleteria' ? 'paleta' : 'genericos',
      ],
    )

    await client.query(`DELETE FROM medios_pago WHERE cuenta_id = $1`, [cuentaId])
    await client.query(
      `INSERT INTO medios_pago (cuenta_id, marca, ultimos4, vence, titular)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        cuentaId,
        datos.tarjeta.marca,
        datos.tarjeta.ultimos4,
        datos.tarjeta.vence,
        datos.tarjeta.titular,
      ],
    )

    let sucursalId: string
    const sucExistente = await client.query<{ id: string }>(
      `SELECT id FROM sucursales WHERE cuenta_id = $1 ORDER BY creado_en LIMIT 1`,
      [cuentaId],
    )
    if (sucExistente.rows[0]) {
      sucursalId = sucExistente.rows[0].id
      await client.query(
        `UPDATE sucursales SET nombre = $2, direccion = 'Dirección por definir' WHERE id = $1`,
        [sucursalId, datos.sucursal.trim() || 'Matriz'],
      )
    } else {
      const s = await client.query<{ id: string }>(
        `INSERT INTO sucursales (cuenta_id, nombre, direccion)
         VALUES ($1, $2, 'Dirección por definir') RETURNING id`,
        [cuentaId, datos.sucursal.trim() || 'Matriz'],
      )
      sucursalId = s.rows[0]!.id
    }

    await client.query(
      `UPDATE usuarios SET
         nombre = $2, telefono = $3, puesto = 'Dueño del negocio',
         rol = 'Administrador', sucursal_id = $4, activo = true, permisos = $5::text[],
         actualizado_en = now()
       WHERE id = $1`,
      [usuarioId, nombre, datos.telefono.replace(/\D/g, ''), sucursalId, [...PERMISOS_ADMIN]],
    )

    if (concepto) await sembrarDemo(client, cuentaId, sucursalId, nombre, concepto)

    await client.query(
      `INSERT INTO bitacora (autor, accion, detalle, cuenta_id)
       VALUES ($1, $2, $3, $4)`,
      [
        correo,
        enPrueba ? 'Activó licencia en prueba (código regalo)' : 'Activó su licencia',
        `${datos.negocio} · plan ${datos.planId}${enPrueba ? ' · prueba' : ''}`,
        cuentaId,
      ],
    )

    await client.query('COMMIT')
  } catch (e) {
    await client.query('ROLLBACK')
    throw e
  } finally {
    client.release()
  }
}

let iconosListos = false

async function asegurarIconos() {
  if (iconosListos) return
  await query(`ALTER TABLE cuentas ADD COLUMN IF NOT EXISTS iconos_estilo text NOT NULL DEFAULT 'paleta'`)
  await query(`ALTER TABLE productos ADD COLUMN IF NOT EXISTS icono text NOT NULL DEFAULT ''`)
  iconosListos = true
}

async function sembrarDemo(
  client: pg.PoolClient,
  cuentaId: string,
  sucursalId: string,
  nombreCajeroDemo: string,
  concepto: ConceptoNegocio,
) {
  // Solo catálogo y ventas de ejemplo. El equipo lo arma el dueño en Usuarios.
  const cajeroDemo = nombreCajeroDemo.trim() || 'Administrador'

  const productos: { id: string; nombre: string; precio: number; unidad: string }[] = []
  for (const [i, item] of concepto.productos.entries()) {
    const conInventario = !item.porKilo && item.existencia !== undefined
    const p = await client.query<{ id: string }>(
      `INSERT INTO productos (
         cuenta_id, sku, nombre, categoria, precio, costo, stock_minimo, icono, venta_por_peso, es_servicio
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        cuentaId,
        skuInicial(concepto, i),
        item.nombre,
        item.categoria,
        item.precio,
        item.costo,
        conInventario ? STOCK_MINIMO_INICIAL : 0,
        item.icono,
        Boolean(item.porKilo),
        !conInventario && !item.porKilo,
      ],
    )
    const id = p.rows[0]!.id
    await client.query(
      `INSERT INTO existencias (producto_id, sucursal_id, cantidad) VALUES ($1, $2, $3)`,
      [id, sucursalId, conInventario ? item.existencia : 0],
    )
    productos.push({ id, nombre: item.nombre, precio: item.precio, unidad: item.porKilo ? 'kg' : 'pza' })
  }

  const metodos = ['Efectivo', 'Tarjeta', 'Transferencia'] as const
  let folio = 1001
  for (let dia = 6; dia >= 0; dia--) {
    const tickets = 3 + ((dia * 7) % 5)
    for (let t = 0; t < tickets; t++) {
      const fecha = new Date()
      fecha.setDate(fecha.getDate() - dia)
      fecha.setHours(10 + t, (t * 17) % 60, 0, 0)
      if (fecha.getTime() > Date.now()) continue

      const a = productos[(dia + t) % productos.length]!
      const b = productos[(dia + t * 3 + 1) % productos.length]!
      const partidas = [{ id: a.id, nombre: a.nombre, cantidad: 1 + (t % 3), precio: a.precio, unidad: a.unidad }]
      if (b.id !== a.id) partidas.push({ id: b.id, nombre: b.nombre, cantidad: 1, precio: b.precio, unidad: b.unidad })
      const total = partidas.reduce((s, p) => s + p.precio * p.cantidad, 0)

      const v = await client.query<{ id: string }>(
        `INSERT INTO ventas (
           cuenta_id, sucursal_id, folio, fecha, cajero_nombre, metodo_pago, total, recibido
         ) VALUES ($1, $2, $3, $4, $5, $6::metodo_pago_venta, $7, $7)
         RETURNING id`,
        [cuentaId, sucursalId, folio++, fecha.toISOString(), cajeroDemo, metodos[t % metodos.length], total],
      )
      for (const p of partidas) {
        await client.query(
          `INSERT INTO venta_partidas (venta_id, producto_id, nombre, cantidad, precio, unidad)
          VALUES ($1, $2, $3, $4, $5, $6)`,
          [v.rows[0]!.id, p.id, p.nombre, p.cantidad, p.precio, p.unidad],
        )
      }
    }
  }

  await client.query(`UPDATE cuentas SET folio_venta = $2 WHERE id = $1`, [cuentaId, folio])
}
