-- Actualiza textos de planes: offline caja + WhatsApp por nivel.
-- Los cupos numéricos no cambian (ver 009_topes_planes.sql).

UPDATE planes SET incluye = ARRAY[
  '1 sucursal',
  'Hasta 2 usuarios',
  'Punto de venta (efectivo, tarjeta y transferencia)',
  'Catálogo de hasta 50 productos',
  'Inventario, entradas y caducados a pérdida',
  'Historial de ventas de los últimos 3 meses',
  'Soporte por correo'
] WHERE id = 'basica';

UPDATE planes SET incluye = ARRAY[
  'Hasta 2 sucursales',
  'Hasta 5 usuarios',
  'Hasta 1,000 productos',
  'Anticipos en el punto de venta',
  'Alertas de stock bajo y por caducar',
  'Caja offline: cobras sin red y sincronizas después',
  'Avisos por WhatsApp (enlace al dueño)',
  'Historial de ventas de 12 meses',
  'Soporte por correo'
] WHERE id = 'doble';

UPDATE planes SET incluye = ARRAY[
  'Hasta 5 sucursales',
  'Hasta 15 usuarios',
  'Roles y permisos por empleado',
  'Marca blanca: logo y colores de tu negocio',
  'Gráficas de ventas en el panel',
  'WhatsApp automático de alertas (con API configurada)',
  'Historial de ventas de 24 meses',
  'Soporte prioritario por correo'
] WHERE id = 'doble-especial';

UPDATE planes SET incluye = ARRAY[
  'Hasta 20 sucursales',
  'Hasta 60 usuarios',
  'Hasta 5,000 productos',
  'Historial de ventas de 36 meses',
  'Todo Doble Especial: offline, WhatsApp, marca blanca y gráficas',
  'Soporte prioritario por correo'
] WHERE id = 'especial-super';

-- Preferencias de avisos WhatsApp por cuenta (el número puede reutilizar telefono).
ALTER TABLE cuentas
  ADD COLUMN IF NOT EXISTS whatsapp_avisos boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS whatsapp_numero text NOT NULL DEFAULT '';
