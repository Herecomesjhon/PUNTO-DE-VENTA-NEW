-- Cobro por kilo en el punto de venta (lavandería, granel, etc.).

ALTER TABLE productos
  ADD COLUMN IF NOT EXISTS venta_por_peso boolean NOT NULL DEFAULT false;

ALTER TABLE venta_partidas
  ALTER COLUMN cantidad TYPE numeric(12, 3)
  USING cantidad::numeric(12, 3);

ALTER TABLE venta_partidas
  ADD COLUMN IF NOT EXISTS unidad text NOT NULL DEFAULT 'pza';

ALTER TABLE venta_partidas DROP CONSTRAINT IF EXISTS venta_partidas_unidad_chk;
ALTER TABLE venta_partidas
  ADD CONSTRAINT venta_partidas_unidad_chk CHECK (unidad IN ('pza', 'kg'));

COMMENT ON COLUMN productos.venta_por_peso IS 'Precio por kilo; en caja se captura el peso real.';
COMMENT ON COLUMN venta_partidas.cantidad IS 'Piezas o kilos (3 decimales).';
COMMENT ON COLUMN venta_partidas.unidad IS 'pza o kg, para ticket e historial.';
