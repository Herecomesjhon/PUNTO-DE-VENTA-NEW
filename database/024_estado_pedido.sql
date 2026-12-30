-- Estado de cada pedido: recibida, en_proceso, lista o entregada.
-- La API también crea esta columna sola la primera vez que la necesita.

ALTER TABLE ventas ADD COLUMN IF NOT EXISTS estado_pedido text NOT NULL DEFAULT 'recibida';

COMMENT ON COLUMN ventas.estado_pedido IS 'Solo aplica a ventas con nombre de cliente. Los pedidos anteriores quedan como recibida.';
