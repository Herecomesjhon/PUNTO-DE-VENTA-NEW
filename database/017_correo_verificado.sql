-- Verificación de correo al registrarse.
-- Al agregar la columna, las filas actuales quedan en true; los registros nuevos usan default false.

ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS correo_verificado boolean NOT NULL DEFAULT true;

ALTER TABLE usuarios
  ALTER COLUMN correo_verificado SET DEFAULT false;
