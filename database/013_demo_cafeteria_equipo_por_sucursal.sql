-- Café Aroma+: un equipo distinto por sucursal + historial con cajeros de esa sucursal.
-- Reemplaza empleados demo previos (correos @ejemplo.com excepto el titular).

DO $$
DECLARE
  v_cuenta_id    uuid;
  v_titular_id   uuid;
  v_hash         text;
  v_matriz       uuid;
  v_norte        uuid;
  v_sur          uuid;
  v_plaza        uuid;
  v_uni          uuid;
  v_perm_gerente text[] := ARRAY[
    'ventas.ver','ventas.crear','ventas.editar','ventas.eliminar',
    'productos.ver','productos.crear','productos.editar','productos.eliminar',
    'entradas.ver','entradas.crear','entradas.editar','entradas.eliminar',
    'perdidas.ver','perdidas.crear','perdidas.editar','perdidas.eliminar',
    'historial.ver',
    'usuarios.ver','usuarios.crear','usuarios.editar',
    'sucursales.ver',
    'licencia.ver'
  ];
  v_perm_cajero  text[] := ARRAY['ventas.ver','ventas.crear','productos.ver','historial.ver'];
  v_perm_almacen text[] := ARRAY[
    'productos.ver','productos.crear','productos.editar',
    'entradas.ver','entradas.crear','entradas.editar',
    'perdidas.ver','perdidas.crear','perdidas.editar'
  ];
  r              record;
  v_productos    uuid[];
  dia            int;
  t              int;
  v_folio        int := 1001;
  v_venta_id     uuid;
  v_sucursal_id  uuid;
  v_cajero_id    uuid;
  v_cajero_nom   text;
  v_prod_a       uuid;
  v_prod_b       uuid;
  v_nom_a        text;
  v_nom_b        text;
  v_precio_a     numeric(12,2);
  v_precio_b     numeric(12,2);
  v_cant_a       int;
  v_total        numeric(12,2);
  v_fecha        timestamptz;
  v_idx          int;
  v_metodos      metodo_pago_venta[] := ARRAY['Efectivo','Tarjeta','Transferencia']::metodo_pago_venta[];
  v_staff_ids    uuid[];
  v_staff_noms   text[];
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

  SELECT id INTO v_matriz FROM sucursales WHERE cuenta_id = v_cuenta_id AND nombre = 'Matriz Centro' LIMIT 1;
  SELECT id INTO v_norte  FROM sucursales WHERE cuenta_id = v_cuenta_id AND nombre = 'Sucursal Norte' LIMIT 1;
  SELECT id INTO v_sur    FROM sucursales WHERE cuenta_id = v_cuenta_id AND nombre = 'Sucursal Sur' LIMIT 1;
  SELECT id INTO v_plaza  FROM sucursales WHERE cuenta_id = v_cuenta_id AND nombre = 'Sucursal Plaza' LIMIT 1;
  SELECT id INTO v_uni    FROM sucursales WHERE cuenta_id = v_cuenta_id AND nombre = 'Sucursal Universidad' LIMIT 1;

  -- Titular fijo en Matriz
  UPDATE usuarios
  SET sucursal_id = v_matriz, actualizado_en = now()
  WHERE id = v_titular_id;

  -- Quitar empleados demo previos (no el titular)
  DELETE FROM usuarios
  WHERE cuenta_id = v_cuenta_id
    AND id <> v_titular_id
    AND lower(correo) LIKE '%@ejemplo.com';

  -- Limpiar ventas previas de la demo para regenerar con cajeros locales
  DELETE FROM ventas WHERE cuenta_id = v_cuenta_id;

  v_hash := crypt('cafe-premium', gen_salt('bf'));

  CREATE TEMP TABLE tmp_equipo (
    nombre text,
    correo text,
    telefono text,
    puesto text,
    rol rol_usuario,
    sucursal_id uuid,
    permisos text[],
    dias_ingreso int
  ) ON COMMIT DROP;

  INSERT INTO tmp_equipo VALUES
    -- Matriz Centro
    ('Diego Navarro',   'diego.matriz@ejemplo.com',   '5522001001', 'Gerente Matriz',           'Gerente', v_matriz, v_perm_gerente, 200),
    ('Valeria Soto',    'valeria.matriz@ejemplo.com',  '5522001002', 'Cajera Matriz',            'Cajero',  v_matriz, v_perm_cajero,  80),
    ('Héctor Ruiz',     'hector.matriz@ejemplo.com',   '5522001003', 'Almacén Matriz',           'Almacén', v_matriz, v_perm_almacen, 150),
    -- Norte
    ('Camila Ortega',   'camila.norte@ejemplo.com',    '5522002001', 'Gerente Norte',            'Gerente', v_norte,  v_perm_gerente, 110),
    ('Bruno Pineda',    'bruno.norte@ejemplo.com',     '5522002002', 'Cajero Norte',             'Cajero',  v_norte,  v_perm_cajero,  55),
    ('Irene Salas',     'irene.norte@ejemplo.com',     '5522002003', 'Almacén Norte',            'Almacén', v_norte,  v_perm_almacen, 70),
    -- Sur
    ('Andrés Vega',     'andres.sur@ejemplo.com',      '5522003001', 'Gerente Sur',              'Gerente', v_sur,    v_perm_gerente, 95),
    ('Paola Méndez',    'paola.sur@ejemplo.com',       '5522003002', 'Cajera Sur',               'Cajero',  v_sur,    v_perm_cajero,  40),
    ('Rodrigo Luna',    'rodrigo.sur@ejemplo.com',     '5522003003', 'Almacén Sur',              'Almacén', v_sur,    v_perm_almacen, 65),
    -- Plaza
    ('Jimena Torres',   'jimena.plaza@ejemplo.com',    '5522004001', 'Gerente Plaza',            'Gerente', v_plaza,  v_perm_gerente, 85),
    ('Kevin Morales',   'kevin.plaza@ejemplo.com',     '5522004002', 'Cajero Plaza',             'Cajero',  v_plaza,  v_perm_cajero,  30),
    ('Nadia Flores',    'nadia.plaza@ejemplo.com',     '5522004003', 'Almacén Plaza',            'Almacén', v_plaza,  v_perm_almacen, 50),
    -- Universidad
    ('Sebastián Cruz',  'sebastian.uni@ejemplo.com',   '5522005001', 'Gerente Universidad',      'Gerente', v_uni,    v_perm_gerente, 75),
    ('Fernanda Díaz',   'fernanda.uni@ejemplo.com',    '5522005002', 'Cajera Universidad',       'Cajero',  v_uni,    v_perm_cajero,  25),
    ('Omar Gutiérrez',  'omar.uni@ejemplo.com',        '5522005003', 'Almacén Universidad',      'Almacén', v_uni,    v_perm_almacen, 45);

  FOR r IN SELECT * FROM tmp_equipo LOOP
    INSERT INTO usuarios (
      cuenta_id, sucursal_id, nombre, correo, telefono, puesto,
      fecha_ingreso, rol, activo, password_hash, permisos
    ) VALUES (
      v_cuenta_id, r.sucursal_id, r.nombre, r.correo, r.telefono, r.puesto,
      CURRENT_DATE - r.dias_ingreso, r.rol, true, v_hash, r.permisos
    );
  END LOOP;

  SELECT array_agg(id ORDER BY sku)
    INTO v_productos
  FROM productos
  WHERE cuenta_id = v_cuenta_id AND activo;

  IF v_productos IS NULL OR array_length(v_productos, 1) < 2 THEN
    RAISE NOTICE 'Equipo listo; faltan productos para ventas.';
    RETURN;
  END IF;

  -- Historial: cajeros solo de la sucursal del ticket
  FOR dia IN REVERSE 13..0 LOOP
    FOR t IN 0..(3 + ((dia * 3) % 4)) LOOP
      -- rotar sucursal
      v_idx := ((dia + t) % 5) + 1;
      v_sucursal_id := (ARRAY[v_matriz, v_norte, v_sur, v_plaza, v_uni])[v_idx];

      SELECT array_agg(u.id), array_agg(u.nombre)
        INTO v_staff_ids, v_staff_noms
      FROM usuarios u
      WHERE u.cuenta_id = v_cuenta_id
        AND u.activo
        AND u.sucursal_id = v_sucursal_id
        AND u.rol IN ('Cajero', 'Gerente', 'Administrador');

      IF v_staff_ids IS NULL OR array_length(v_staff_ids, 1) < 1 THEN
        CONTINUE;
      END IF;

      v_idx := ((dia + t) % array_length(v_staff_ids, 1)) + 1;
      v_cajero_id := v_staff_ids[v_idx];
      v_cajero_nom := v_staff_noms[v_idx];

      v_idx := ((dia + t) % array_length(v_productos, 1)) + 1;
      v_prod_a := v_productos[v_idx];
      v_idx := ((dia + t * 5 + 1) % array_length(v_productos, 1)) + 1;
      v_prod_b := v_productos[v_idx];

      SELECT nombre, precio INTO v_nom_a, v_precio_a FROM productos WHERE id = v_prod_a;
      SELECT nombre, precio INTO v_nom_b, v_precio_b FROM productos WHERE id = v_prod_b;

      v_cant_a := 1 + (t % 3);
      v_total := v_precio_a * v_cant_a;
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

  UPDATE cuentas SET folio_venta = v_folio, actualizado_en = now() WHERE id = v_cuenta_id;

  INSERT INTO bitacora (autor, accion, detalle, cuenta_id)
  VALUES (
    'Sistema',
    'Semilla equipo por sucursal',
    'Café Aroma+: 3 empleados distintos por cada una de las 5 sucursales; historial con cajeros locales.',
    v_cuenta_id
  );

  RAISE NOTICE 'Equipo por sucursal + historial regenerado.';
END $$;
