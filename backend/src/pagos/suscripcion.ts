import { query } from '../db.ts'
import type { DatosActivacion } from '../negocio/activar.ts'
import { mercadoPagoActivo, mpFetch, type MpPreapproval } from './mercadopago.ts'

let columnasListas = false

export async function asegurarColumnasMercadoPago() {
  if (columnasListas) return
  await query(`
    ALTER TABLE cuentas
      ADD COLUMN IF NOT EXISTS mp_preapproval_id text,
      ADD COLUMN IF NOT EXISTS activacion_pendiente jsonb
  `)
  await query(`
    CREATE UNIQUE INDEX IF NOT EXISTS cuentas_mp_preapproval_idx
      ON cuentas (mp_preapproval_id) WHERE mp_preapproval_id IS NOT NULL
  `)
  columnasListas = true
}

/** Alinea vence / suspendida / cancelada con el preapproval de Mercado Pago. */
export async function sincronizarSuscripcionMp(cuentaId: string) {
  if (!mercadoPagoActivo()) return false
  await asegurarColumnasMercadoPago()

  const cuenta = await query<{ mp_preapproval_id: string | null }>(
    `SELECT mp_preapproval_id FROM cuentas WHERE id = $1 LIMIT 1`,
    [cuentaId],
  )
  const preId = cuenta.rows[0]?.mp_preapproval_id
  if (!preId) return false

  const sub = await mpFetch<MpPreapproval>(`/preapproval/${encodeURIComponent(preId)}`)
  const status = (sub.status ?? '').toLowerCase()

  let vence: Date
  if (sub.next_payment_date) {
    vence = new Date(sub.next_payment_date)
  } else {
    vence = new Date()
    vence.setMonth(vence.getMonth() + 1)
  }

  const suspendida = status === 'paused' || status === 'payment_required'
  const marcadaCancelada = status === 'cancelled' || status === 'canceled'

  await query(
    `UPDATE cuentas SET
       vence = $2,
       suspendida = $3,
       cancelada = CASE WHEN $4 THEN true ELSE cancelada END,
       actualizado_en = now()
     WHERE id = $1`,
    [cuentaId, vence.toISOString(), suspendida, marcadaCancelada],
  )

  return true
}

export async function guardarPreapprovalMp(
  cuentaId: string,
  preapprovalId: string,
  activacion?: DatosActivacion | null,
) {
  await asegurarColumnasMercadoPago()
  await query(
    `UPDATE cuentas SET
       mp_preapproval_id = $2,
       activacion_pendiente = COALESCE($3::jsonb, activacion_pendiente),
       actualizado_en = now()
     WHERE id = $1`,
    [cuentaId, preapprovalId, activacion ? JSON.stringify(activacion) : null],
  )
}

export async function leerActivacionPendiente(cuentaId: string): Promise<DatosActivacion | null> {
  await asegurarColumnasMercadoPago()
  const { rows } = await query<{ activacion_pendiente: DatosActivacion | null }>(
    `SELECT activacion_pendiente FROM cuentas WHERE id = $1 LIMIT 1`,
    [cuentaId],
  )
  return rows[0]?.activacion_pendiente ?? null
}

export async function limpiarActivacionPendiente(cuentaId: string) {
  await asegurarColumnasMercadoPago()
  await query(
    `UPDATE cuentas SET activacion_pendiente = NULL, actualizado_en = now() WHERE id = $1`,
    [cuentaId],
  )
}

export async function cuentaPorPreapproval(preapprovalId: string, externalRef?: string) {
  await asegurarColumnasMercadoPago()
  if (externalRef) {
    const porRef = await query<{ id: string }>(`SELECT id FROM cuentas WHERE id = $1 LIMIT 1`, [
      externalRef,
    ])
    if (porRef.rows[0]) return porRef.rows[0].id
  }
  const { rows } = await query<{ id: string }>(
    `SELECT id FROM cuentas WHERE mp_preapproval_id = $1 LIMIT 1`,
    [preapprovalId],
  )
  return rows[0]?.id ?? null
}

export async function registrarCobroPagado(opts: {
  cuentaId: string
  monto: number
  concepto: string
  referencia: string
  periodo?: Date
}) {
  const ya = await query(`SELECT 1 FROM cobros WHERE referencia = $1 LIMIT 1`, [opts.referencia])
  if (ya.rowCount) return false

  const folioQ = await query<{ folio: number }>(
    `SELECT COALESCE(MAX(folio), 1000) + 1 AS folio FROM cobros`,
  )
  const folio = folioQ.rows[0]?.folio ?? 1001
  await query(
    `INSERT INTO cobros (
       cuenta_id, folio, concepto, monto, emitido, limite, estado, periodo, metodo, referencia, pagado_el
     ) VALUES (
       $1, $2, $3, $4, now(), now() + interval '3 days', 'Pagado', $5, 'Tarjeta', $6, now()
     )`,
    [
      opts.cuentaId,
      folio,
      opts.concepto,
      opts.monto,
      (opts.periodo ?? new Date()).toISOString(),
      opts.referencia,
    ],
  )
  return true
}
