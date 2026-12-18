import { query } from '../db.ts'

/** Columnas de nota de pedido e idempotencia en ventas. */
export async function asegurarPedidoNota() {
  await query(`ALTER TABLE ventas ADD COLUMN IF NOT EXISTS anticipo_hora text NOT NULL DEFAULT ''`)
  await query(`ALTER TABLE ventas ADD COLUMN IF NOT EXISTS clave_cliente text`)
  await query(`
    CREATE UNIQUE INDEX IF NOT EXISTS ventas_clave_cliente_idx
      ON ventas (cuenta_id, clave_cliente)
      WHERE clave_cliente IS NOT NULL AND clave_cliente <> ''
  `)
}
