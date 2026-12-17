-- Ofertas que el negocio arma y el punto de venta aplica solo.

CREATE TABLE IF NOT EXISTS ofertas (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id      uuid NOT NULL REFERENCES cuentas (id) ON DELETE CASCADE,
  sucursal_id    uuid REFERENCES sucursales (id) ON DELETE CASCADE,
  nombre         text NOT NULL,
  tipo           text NOT NULL CHECK (tipo IN ('porcentaje', 'precio', 'nxm')),
  valor          numeric(12, 2) NOT NULL DEFAULT 0,
  lleva          integer NOT NULL DEFAULT 0,
  paga           integer NOT NULL DEFAULT 0,
  desde          date,
  hasta          date,
  activa         boolean NOT NULL DEFAULT true,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS oferta_productos (
  oferta_id    uuid NOT NULL REFERENCES ofertas (id) ON DELETE CASCADE,
  producto_id  uuid NOT NULL REFERENCES productos (id) ON DELETE CASCADE,
  PRIMARY KEY (oferta_id, producto_id)
);

CREATE INDEX IF NOT EXISTS ofertas_cuenta_idx ON ofertas (cuenta_id);

ALTER TABLE venta_partidas
  ADD COLUMN IF NOT EXISTS importe numeric(12, 2),
  ADD COLUMN IF NOT EXISTS precio_lista numeric(12, 2),
  ADD COLUMN IF NOT EXISTS oferta_nombre text NOT NULL DEFAULT '';

COMMENT ON TABLE ofertas IS 'Promociones del negocio: porcentaje, precio especial o lleva y paga.';
COMMENT ON COLUMN venta_partidas.importe IS 'Lo cobrado en la línea, ya con la oferta.';
COMMENT ON COLUMN venta_partidas.oferta_nombre IS 'Nombre de la oferta aplicada, vacío si no hubo.';

UPDATE planes SET incluye = ARRAY[
  '1 sucursal',
  'Hasta 2 usuarios',
  'Punto de venta (efectivo, tarjeta y transferencia)',
  'Catálogo de hasta 50 productos',
  'Inventario, entradas y caducados a pérdida',
  'Ofertas en el punto de venta',
  'Historial de ventas de los últimos 3 meses',
  'Soporte por correo'
] WHERE id = 'basica';
