-- Servicios sin inventario, opciones con cargo extra, precio al momento y leyenda del ticket.
-- La API también crea estas columnas sola la primera vez que las necesita.

ALTER TABLE productos
  ADD COLUMN IF NOT EXISTS es_servicio boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS precio_abierto boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS variantes text NOT NULL DEFAULT '[]';

ALTER TABLE cuentas
  ADD COLUMN IF NOT EXISTS leyenda_ticket text NOT NULL DEFAULT '';

COMMENT ON COLUMN productos.es_servicio IS 'No usa inventario: nunca se agota ni descuenta piezas.';
COMMENT ON COLUMN productos.precio_abierto IS 'El precio se escribe en caja; precio es solo una sugerencia.';
COMMENT ON COLUMN productos.variantes IS 'JSON [{nombre, extra}]. Es text para que los backups lo restauren sin conversión.';
COMMENT ON COLUMN cuentas.leyenda_ticket IS 'Texto al pie del ticket. Vacío = ¡Gracias por su compra!';
