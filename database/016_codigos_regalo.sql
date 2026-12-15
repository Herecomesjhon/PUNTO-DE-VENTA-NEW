-- Códigos que el staff genera para regalar una licencia en prueba gratis.

CREATE TABLE IF NOT EXISTS codigos_regalo (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo           text NOT NULL,
  plan_id          plan_id NOT NULL DEFAULT 'basica',
  dias             integer NOT NULL DEFAULT 14 CHECK (dias > 0 AND dias <= 365),
  nota             text NOT NULL DEFAULT '',
  creado_por       text NOT NULL,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  usado_en         timestamptz,
  usado_cuenta_id  uuid REFERENCES cuentas (id) ON DELETE SET NULL,
  usado_correo     text
);

CREATE UNIQUE INDEX IF NOT EXISTS codigos_regalo_codigo_uidx
  ON codigos_regalo (upper(codigo));

CREATE INDEX IF NOT EXISTS codigos_regalo_creado_idx
  ON codigos_regalo (creado_en DESC);
