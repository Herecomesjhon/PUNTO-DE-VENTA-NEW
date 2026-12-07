-- Completa la demo Café Aroma+: empleados + historial de ventas.
-- Requiere 011_demo_cafeteria_premium.sql.
-- Idempotente: si ya hay empleados demo o ventas, no duplica.

DO $$
DECLARE
  v_cuenta_id     uuid;
  v_titular_id    uuid;
  v_gerente_id    uuid;
  v_cajero1_id    uuid;
  v_cajero2_id    uuid;
  v_almacen_id    uuid;
  v_matriz_id     uuid;
  v_norte_id      uuid;
  v_sur_id        uuid;
  v_plaza_id      uuid;
  v_uni_id        uuid;
  v_hash          text;
  v_perm_gerente  text[] := ARRAY[
    'ventas.ver','ventas.crear','ventas.editar','ventas.eliminar',
    'productos.ver','productos.crear','productos.editar','productos.eliminar',
    'entradas.ver','entradas.crear','entradas.editar','entradas.eliminar',
    'perdidas.ver','perdidas.crear','perdidas.editar','perdidas.eliminar',
    'historial.ver',
    'usuarios.ver','usuarios.crear','usuarios.editar',
    'sucursales.ver',
    'licencia.ver'
  ];
  v_perm_cajero   text[] := ARRAY['ventas.ver','ventas.crear','productos.ver','historial.ver'];
  v_perm_almacen  text[] := ARRAY[
    'productos.ver','productos.crear','productos.editar',
    'entradas.ver','entradas.crear','entradas.editar',
    'perdidas.ver','perdidas.crear','perdidas.editar'
  ];
  v_productos     uuid[];
  v_sucursales    uuid[];
  v_cajeros       uuid[];
  v_nombres       text[];
  v_metodos       metodo_pago_venta[] := ARRAY['Efectivo','Tarjeta','Transferencia']::metodo_pago_venta[];
  dia             int;
  t               int;
  v_folio         int := 1001;
  v_venta_id      uuid;
  v_sucursal_id   uuid;
  v_cajero_id     uuid;
  v_cajero_nom    text;
  v_prod_a        uuid;
  v_prod_b        uuid;
  v_nom_a         text;
  v_nom_b         text;
  v_precio_a      numeric(12,2);
  v_precio_b      numeric(12,2);
  v_cant_a        int;
  v_total         numeric(12,2);
  v_fecha         timestamptz;
  v_idx           int;
BEGIN
  SELECT c.id, u.id
    INTO v_cuenta_id, v_titular_id
  FROM cuentas c
  JOIN usuarios u ON u.cuenta_id = c.id AND lower(u.correo) = 'cafe.premium@ejemplo.com'
  WHERE lower(c.titular_correo) = 'cafe.premium@ejemplo.com'
  LIMIT 1;

  IF v_cuenta_id IS NULL THEN
    RAISE NOTICE 'No existe la demo café (011). Nada que hacer.';
    RETURN;
  END IF;

  SELECT id INTO v_matriz_id FROM sucursales WHERE cuenta_id = v_cuenta_id AND nombre = 'Matriz Centro' LIMIT 1;
  SELECT id INTO v_norte_id  FROM sucursales WHERE cuenta_id = v_cuenta_id AND nombre = 'Sucursal Norte' LIMIT 1;
  SELECT id INTO v_sur_id    FROM sucursales WHERE cuenta_id = v_cuenta_id AND nombre = 'Sucursal Sur' LIMIT 1;
  SELECT id INTO v_plaza_id  FROM sucursales WHERE cuenta_id = v_cuenta_id AND nombre = 'Sucursal Plaza' LIMIT 1;
  SELECT id INTO v_uni_id    FROM sucursales WHERE cuenta_id = v_cuenta_id AND nombre = 'Sucursal Universidad' LIMIT 1;

  v_hash := crypt('cafe-premium', gen_salt('bf'));

  -- Empleados (si no existen)
  IF NOT EXISTS (SELECT 1 FROM usuarios WHERE cuenta_id = v_cuenta_id AND lower(correo) = 'maria.gerente@ejemplo.com') THEN
    INSERT INTO usuarios (
      cuenta_id, sucursal_id, nombre, correo, telefono, puesto,
      fecha_ingreso, rol, activo, password_hash, permisos
    ) VALUES (
      v_cuenta_id, v_norte_id, 'María López', 'maria.gerente@ejemplo.com', '5511110001',
      'Gerente de operaciones', CURRENT_DATE - 120, 'Gerente', true, v_hash, v_perm_gerente
    ) RETURNING id INTO v_gerente_id;
  ELSE
    SELECT id INTO v_gerente_id FROM usuarios WHERE cuenta_id = v_cuenta_id AND lower(correo) = 'maria.gerente@ejemplo.com';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM usuarios WHERE cuenta_id = v_cuenta_id AND lower(correo) = 'luis.cajero@ejemplo.com') THEN
    INSERT INTO usuarios (
      cuenta_id, sucursal_id, nombre, correo, telefono, puesto,
      fecha_ingreso, rol, activo, password_hash, permisos
    ) VALUES (
      v_cuenta_id, v_matriz_id, 'Luis Hernández', 'luis.cajero@ejemplo.com', '5511110002',
      'Cajero Matriz', CURRENT_DATE - 60, 'Cajero', true, v_hash, v_perm_cajero
    ) RETURNING id INTO v_cajero1_id;
  ELSE
    SELECT id INTO v_cajero1_id FROM usuarios WHERE cuenta_id = v_cuenta_id AND lower(correo) = 'luis.cajero@ejemplo.com';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM usuarios WHERE cuenta_id = v_cuenta_id AND lower(correo) = 'sofia.cajero@ejemplo.com') THEN
    INSERT INTO usuarios (
      cuenta_id, sucursal_id, nombre, correo, telefono, puesto,
      fecha_ingreso, rol, activo, password_hash, permisos
    ) VALUES (
      v_cuenta_id, v_sur_id, 'Sofía Ramírez', 'sofia.cajero@ejemplo.com', '5511110003',
      'Cajera Sur', CURRENT_DATE - 45, 'Cajero', true, v_hash, v_perm_cajero
    ) RETURNING id INTO v_cajero2_id;
  ELSE
    SELECT id INTO v_cajero2_id FROM usuarios WHERE cuenta_id = v_cuenta_id AND lower(correo) = 'sofia.cajero@ejemplo.com';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM usuarios WHERE cuenta_id = v_cuenta_id AND lower(correo) = 'pedro.almacen@ejemplo.com') THEN
    INSERT INTO usuarios (
      cuenta_id, sucursal_id, nombre, correo, telefono, puesto,
      fecha_ingreso, rol, activo, password_hash, permisos
    ) VALUES (
      v_cuenta_id, v_matriz_id, 'Pedro Castillo', 'pedro.almacen@ejemplo.com', '5511110004',
      'Encargado de almacén', CURRENT_DATE - 90, 'Almacén', true, v_hash, v_perm_almacen
    ) RETURNING id INTO v_almacen_id;
  ELSE
    SELECT id INTO v_almacen_id FROM usuarios WHERE cuenta_id = v_cuenta_id AND lower(correo) = 'pedro.almacen@ejemplo.com';
  END IF;

  -- Historial de ventas: solo si aún no hay ventas en la cuenta
  IF EXISTS (SELECT 1 FROM ventas WHERE cuenta_id = v_cuenta_id) THEN
    RAISE NOTICE 'Empleados listos; la cuenta ya tenía ventas. No se duplicó historial.';
    RETURN;
  END IF;

  SELECT array_agg(id ORDER BY sku)
    INTO v_productos
  FROM productos
  WHERE cuenta_id = v_cuenta_id AND activo;

  IF v_productos IS NULL OR array_length(v_productos, 1) < 2 THEN
    RAISE NOTICE 'Faltan productos para generar ventas.';
    RETURN;
  END IF;

  v_sucursales := ARRAY[v_matriz_id, v_norte_id, v_sur_id, v_plaza_id, v_uni_id];
  v_cajeros := ARRAY[v_titular_id, v_gerente_id, v_cajero1_id, v_cajero2_id];
  v_nombres := ARRAY['Ana Ríos', 'María López', 'Luis Hernández', 'Sofía Ramírez'];

  FOR dia IN REVERSE 13..0 LOOP
    FOR t IN 0..(3 + ((dia * 3) % 4)) LOOP
      v_idx := ((dia + t) % array_length(v_sucursales, 1)) + 1;
      v_sucursal_id := v_sucursales[v_idx];

      v_idx := ((dia + t * 2) % array_length(v_cajeros, 1)) + 1;
      v_cajero_id := v_cajeros[v_idx];
      v_cajero_nom := v_nombres[v_idx];

      v_idx := ((dia + t) % array_length(v_productos, 1)) + 1;
      v_prod_a := v_productos[v_idx];
      v_idx := ((dia + t * 5 + 1) % array_length(v_productos, 1)) + 1;
      v_prod_b := v_productos[v_idx];

      SELECT nombre, precio INTO v_nom_a, v_precio_a FROM productos WHERE id = v_prod_a;
      SELECT nombre, precio INTO v_nom_b, v_precio_b FROM productos WHERE id = v_prod_b;

      v_cant_a := 1 + (t % 3);
      v_total := (v_precio_a * v_cant_a);
      IF v_prod_b <> v_prod_a THEN
        v_total := v_total + v_precio_b;
      END IF;

      v_fecha := (CURRENT_DATE - dia) + make_interval(hours => 8 + (t % 10), mins => (t * 11) % 60);

      INSERT INTO ventas (
        cuenta_id, sucursal_id, folio, fecha,
        cajero_id, cajero_nombre, metodo_pago, total, recibido, es_anticipo
      ) VALUES (
        v_cuenta_id, v_sucursal_id, v_folio, v_fecha,
        v_cajero_id, v_cajero_nom,
        v_metodos[((t % 3) + 1)],
        v_total, v_total, false
      ) RETURNING id INTO v_venta_id;

      INSERT INTO venta_partidas (venta_id, producto_id, nombre, cantidad, precio)
      VALUES (v_venta_id, v_prod_a, v_nom_a, v_cant_a, v_precio_a);

      IF v_prod_b <> v_prod_a THEN
        INSERT INTO venta_partidas (venta_id, producto_id, nombre, cantidad, precio)
        VALUES (v_venta_id, v_prod_b, v_nom_b, 1, v_precio_b);
      END IF;

      v_folio := v_folio + 1;
    END LOOP;
  END LOOP;

  UPDATE cuentas
  SET folio_venta = v_folio,
      actualizado_en = now()
  WHERE id = v_cuenta_id;

  INSERT INTO bitacora (autor, accion, detalle, cuenta_id)
  VALUES (
    'Sistema',
    'Semilla demo historial/empleados',
    'Café Aroma+: empleados (gerente, cajeros, almacén) e historial de ventas de 14 días.',
    v_cuenta_id
  );

  RAISE NOTICE 'Demo actualizada: empleados + historial de ventas.';
END $$;
