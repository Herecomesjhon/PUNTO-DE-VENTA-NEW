-- Mercado Pago: suscripción (preapproval) y datos de activación pendientes del checkout.

ALTER TABLE cuentas
  ADD COLUMN IF NOT EXISTS mp_preapproval_id text,
  ADD COLUMN IF NOT EXISTS activacion_pendiente jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS cuentas_mp_preapproval_idx
  ON cuentas (mp_preapproval_id) WHERE mp_preapproval_id IS NOT NULL;

COMMENT ON COLUMN cuentas.mp_preapproval_id IS 'ID de preapproval / suscripción en Mercado Pago.';
COMMENT ON COLUMN cuentas.activacion_pendiente IS 'JSON con datos del negocio mientras el checkout MP no termina.';
