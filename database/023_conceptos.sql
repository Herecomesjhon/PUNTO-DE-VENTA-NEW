-- Conceptos propios del negocio y las categorías que agrupan.
-- La API también crea esta columna sola la primera vez que la necesita.

ALTER TABLE cuentas ADD COLUMN IF NOT EXISTS conceptos text;

COMMENT ON COLUMN cuentas.conceptos IS
  'JSON [{id, nombre, descripcion, icono, categorias[]}]. NULL = aún sin editar; se deduce de giro. Es text para que los backups lo conserven.';
