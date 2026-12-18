-- Nota del pedido (cliente/hora) en cualquier venta, y clave para no cobrar dos veces.

ALTER TABLE ventas
  ADD COLUMN IF NOT EXISTS anticipo_hora text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS clave_cliente text;

CREATE UNIQUE INDEX IF NOT EXISTS ventas_clave_cliente_idx
  ON ventas (cuenta_id, clave_cliente)
  WHERE clave_cliente IS NOT NULL AND clave_cliente <> '';

COMMENT ON COLUMN ventas.anticipo_hora IS 'Hora de recolección/entrega HH:MM, para ordenar pedidos.';
COMMENT ON COLUMN ventas.clave_cliente IS 'Idempotencia del cobro (evita tickets duplicados).';
