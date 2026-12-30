import { query } from '../db.ts'

export const ESTADOS_PEDIDO = ['recibida', 'en_proceso', 'lista', 'entregada'] as const
export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number]

let listo = false

/** Columnas de nota de pedido, estado e idempotencia en ventas. */
export async function asegurarPedidoNota() {
  if (listo) return
  await query(`ALTER TABLE ventas ADD COLUMN IF NOT EXISTS anticipo_hora text NOT NULL DEFAULT ''`)
  await query(`ALTER TABLE ventas ADD COLUMN IF NOT EXISTS estado_pedido text NOT NULL DEFAULT 'recibida'`)
  await query(`ALTER TABLE ventas ADD COLUMN IF NOT EXISTS clave_cliente text`)
  await query(`
    CREATE UNIQUE INDEX IF NOT EXISTS ventas_clave_cliente_idx
      ON ventas (cuenta_id, clave_cliente)
      WHERE clave_cliente IS NOT NULL AND clave_cliente <> ''
  `)
  listo = true
}
