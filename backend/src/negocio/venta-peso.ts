import { query } from '../db.ts'

let listo = false

export async function asegurarVentaPorPeso() {
  if (listo) return
  await query(`ALTER TABLE productos ADD COLUMN IF NOT EXISTS venta_por_peso boolean NOT NULL DEFAULT false`)
  await query(`
    ALTER TABLE venta_partidas
      ALTER COLUMN cantidad TYPE numeric(12, 3)
      USING cantidad::numeric(12, 3)
  `)
  await query(`ALTER TABLE venta_partidas ADD COLUMN IF NOT EXISTS unidad text NOT NULL DEFAULT 'pza'`)
  await query(`ALTER TABLE venta_partidas DROP CONSTRAINT IF EXISTS venta_partidas_unidad_chk`)
  await query(`
    ALTER TABLE venta_partidas
      ADD CONSTRAINT venta_partidas_unidad_chk CHECK (unidad IN ('pza', 'kg'))
  `)
  listo = true
}

export function kilosValidos(v: number) {
  return Number.isFinite(v) && v >= 0.001 && v <= 999.999
}

export function redondearPeso(v: number) {
  return Math.round(v * 1000) / 1000
}

export function importeLinea(cantidad: number, precio: number) {
  return Math.round(cantidad * precio * 100) / 100
}
