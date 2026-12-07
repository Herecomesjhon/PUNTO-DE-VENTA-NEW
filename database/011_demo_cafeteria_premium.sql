-- Demo: cafetería con plan Especial Super (tope / «premium»), varias sucursales y 30 productos.
-- Idempotente: si el correo ya existe, no duplica.
--
-- Acceso:
--   Correo:      cafe.premium@ejemplo.com
--   Contraseña:  cafe-premium
--   Plan:        especial-super

DO $$
DECLARE
  v_cuenta_id   uuid;
  v_matriz_id   uuid;
  v_norte_id    uuid;
  v_sur_id      uuid;
  v_plaza_id    uuid;
  v_uni_id      uuid;
  v_permisos    text[] := ARRAY[
    'ventas.ver','ventas.crear','ventas.editar','ventas.eliminar',
    'productos.ver','productos.crear','productos.editar','productos.eliminar',
    'entradas.ver','entradas.crear','entradas.editar','entradas.eliminar',
    'perdidas.ver','perdidas.crear','perdidas.editar','perdidas.eliminar',
    'historial.ver',
    'ganancias.ver','ganancias.crear','ganancias.editar','ganancias.eliminar',
    'usuarios.ver','usuarios.crear','usuarios.editar','usuarios.eliminar',
    'sucursales.ver','sucursales.crear','sucursales.editar','sucursales.eliminar',
    'licencia.ver','licencia.editar'
  ];
  r             record;
  v_producto_id uuid;
BEGIN
  IF EXISTS (
    SELECT 1 FROM usuarios WHERE lower(correo) = 'cafe.premium@ejemplo.com'
  ) THEN
    RAISE NOTICE 'Demo cafetería ya existe (cafe.premium@ejemplo.com). Nada que hacer.';
    RETURN;
  END IF;

  INSERT INTO cuentas (
    negocio, giro, telefono, titular_correo,
    plan_id, ciclo, clave_licencia,
    inicio, vence,
    en_prueba, suspendida, cancelada, prueba_usada, tutorial_pendiente,
    color_marca, iconos_estilo, ambiente_marca,
    fact_pais, fact_estado, fact_direccion, fact_codigo_postal
  ) VALUES (
    'Café Aroma+',
    'Cafetería',
    '5512345678',
    'cafe.premium@ejemplo.com',
    'especial-super',
    'mensual',
    'IPAL-CAFE-PREM-DEMO',
    now(),
    now() + interval '1 year',
    false, false, false, true, false,
    '#83710A',
    'genericos',
    'tinte',
    'México', 'CDMX', 'Av. Insurgentes Sur 1234', '03100'
  )
  RETURNING id INTO v_cuenta_id;

  INSERT INTO sucursales (cuenta_id, nombre, direccion, activa) VALUES
    (v_cuenta_id, 'Matriz Centro', 'Av. Juárez 100, Centro', true)
    RETURNING id INTO v_matriz_id;

  INSERT INTO sucursales (cuenta_id, nombre, direccion, activa) VALUES
    (v_cuenta_id, 'Sucursal Norte', 'Calz. Vallejo 450, Lindavista', true)
    RETURNING id INTO v_norte_id;

  INSERT INTO sucursales (cuenta_id, nombre, direccion, activa) VALUES
    (v_cuenta_id, 'Sucursal Sur', 'Av. Universidad 890, Coyoacán', true)
    RETURNING id INTO v_sur_id;

  INSERT INTO sucursales (cuenta_id, nombre, direccion, activa) VALUES
    (v_cuenta_id, 'Sucursal Plaza', 'Centro Comercial Plaza Sol, Local 12', true)
    RETURNING id INTO v_plaza_id;

  INSERT INTO sucursales (cuenta_id, nombre, direccion, activa) VALUES
    (v_cuenta_id, 'Sucursal Universidad', 'Circuito Escolar s/n, CU', true)
    RETURNING id INTO v_uni_id;

  INSERT INTO usuarios (
    cuenta_id, sucursal_id, nombre, correo, telefono, puesto,
    fecha_ingreso, rol, activo, password_hash, permisos
  ) VALUES (
    v_cuenta_id,
    v_matriz_id,
    'Ana Ríos',
    'cafe.premium@ejemplo.com',
    '5512345678',
    'Titular de la cuenta',
    CURRENT_DATE,
    'Administrador',
    true,
    crypt('cafe-premium', gen_salt('bf')),
    v_permisos
  );

  -- 30 productos de cafetería
  CREATE TEMP TABLE tmp_productos_cafe (
    sku text,
    nombre text,
    categoria text,
    precio numeric(12,2),
    costo numeric(12,2),
    stock_minimo integer,
    caducidad date,
    icono text,
    stock_matriz integer,
    stock_norte integer,
    stock_sur integer,
    stock_plaza integer,
    stock_uni integer
  ) ON COMMIT DROP;

  INSERT INTO tmp_productos_cafe VALUES
    ('CAF-001', 'Café americano',           'Bebidas calientes', 35,  8, 10, NULL, 'cafe',     48, 36, 40, 28, 32),
    ('CAF-002', 'Café latte',               'Bebidas calientes', 48, 12, 10, NULL, 'cafe',     40, 30, 34, 22, 28),
    ('CAF-003', 'Cappuccino',               'Bebidas calientes', 48, 12, 10, NULL, 'cafe',     38, 28, 32, 20, 26),
    ('CAF-004', 'Espresso',                 'Bebidas calientes', 30,  7,  8, NULL, 'cafe',     50, 40, 42, 30, 36),
    ('CAF-005', 'Café moca',                'Bebidas calientes', 55, 14,  8, NULL, 'cafe',     28, 20, 22, 16, 18),
    ('CAF-006', 'Chocolate caliente',       'Bebidas calientes', 45, 11,  8, NULL, 'bebida',   30, 24, 26, 18, 22),
    ('CAF-007', 'Té chai latte',            'Bebidas calientes', 48, 12,  8, NULL, 'bebida',   26, 18, 20, 14, 16),
    ('CAF-008', 'Té verde',                 'Bebidas calientes', 32,  6,  8, NULL, 'bebida',   34, 26, 28, 20, 24),
    ('CAF-009', 'Cold brew',                'Bebidas frías',     52, 13,  8, NULL, 'cafe',     30, 22, 24, 16, 20),
    ('CAF-010', 'Frappé de café',           'Bebidas frías',     58, 15,  8, NULL, 'cafe',     24, 18, 20, 14, 16),
    ('CAF-011', 'Limonada natural',         'Bebidas frías',     38,  9, 10, CURRENT_DATE + 5, 'bebida', 36, 28, 30, 22, 26),
    ('CAF-012', 'Agua de jamaica 500 ml',   'Bebidas frías',     28,  7, 10, CURRENT_DATE + 3, 'bebida', 40, 32, 34, 24, 28),
    ('CAF-013', 'Agua de horchata 500 ml',  'Bebidas frías',     30,  8, 10, CURRENT_DATE + 3, 'bebida', 38, 30, 32, 22, 26),
    ('CAF-014', 'Refresco 355 ml',          'Bebidas frías',     25, 10, 12, NULL, 'bebida',   60, 48, 50, 40, 44),
    ('CAF-015', 'Agua embotellada 600 ml',  'Bebidas frías',     18,  6, 15, NULL, 'bebida',   80, 70, 72, 60, 64),
    ('CAF-016', 'Croissant de mantequilla', 'Panadería',         32, 10,  8, CURRENT_DATE + 1, 'pan', 22, 16, 18, 12, 14),
    ('CAF-017', 'Concha de vainilla',       'Panadería',         22,  7, 10, CURRENT_DATE + 1, 'pan', 30, 24, 26, 18, 20),
    ('CAF-018', 'Cuernito de jamón',        'Panadería',         35, 12,  8, CURRENT_DATE + 1, 'sandwich', 20, 14, 16, 10, 12),
    ('CAF-019', 'Bagel de elote',             'Panadería',         28,  9,  8, CURRENT_DATE + 2, 'pan', 18, 12, 14, 10, 12),
    ('CAF-020', 'Muffin de arándano',       'Panadería',         34, 11,  6, CURRENT_DATE + 2, 'pastel', 16, 12, 14,  8, 10),
    ('CAF-021', 'Brownie de chocolate',     'Repostería',        38, 12,  6, CURRENT_DATE + 4, 'dulce', 20, 14, 16, 10, 12),
    ('CAF-022', 'Cheesecake rebanada',      'Repostería',        55, 18,  5, CURRENT_DATE + 3, 'pastel', 12,  8, 10,  6,  8),
    ('CAF-023', 'Galleta de avena',         'Repostería',        20,  6, 10, CURRENT_DATE + 7, 'galleta', 40, 30, 32, 24, 28),
    ('CAF-024', 'Sándwich de pavo',         'Comida',            65, 22,  6, CURRENT_DATE + 1, 'sandwich', 18, 12, 14, 10, 12),
    ('CAF-025', 'Sándwich vegetariano',     'Comida',            60, 20,  6, CURRENT_DATE + 1, 'sandwich', 16, 10, 12,  8, 10),
    ('CAF-026', 'Ensalada César',           'Comida',            72, 24,  5, CURRENT_DATE + 1, 'ensalada', 14, 10, 12,  8, 10),
    ('CAF-027', 'Sopa del día',             'Comida',            48, 15,  5, CURRENT_DATE, 'sopa', 20, 14, 16, 10, 12),
    ('CAF-028', 'Bagelini con pesto',         'Comida',            78, 26,  5, CURRENT_DATE + 1, 'comida', 12,  8, 10,  6,  8),
    ('CAF-029', 'Yogurt con granola',       'Desayunos',         42, 14,  8, CURRENT_DATE + 2, 'leche', 24, 18, 20, 14, 16),
    ('CAF-030', 'Fruta de temporada',       'Desayunos',         36, 12,  8, CURRENT_DATE + 2, 'fruta', 22, 16, 18, 12, 14);

  FOR r IN SELECT * FROM tmp_productos_cafe LOOP
    INSERT INTO productos (
      cuenta_id, sku, nombre, categoria, precio, costo,
      stock_minimo, caducidad, activo, icono
    ) VALUES (
      v_cuenta_id, r.sku, r.nombre, r.categoria, r.precio, r.costo,
      r.stock_minimo, r.caducidad, true, r.icono
    )
    RETURNING id INTO v_producto_id;

    INSERT INTO existencias (producto_id, sucursal_id, cantidad) VALUES
      (v_producto_id, v_matriz_id, r.stock_matriz),
      (v_producto_id, v_norte_id,  r.stock_norte),
      (v_producto_id, v_sur_id,    r.stock_sur),
      (v_producto_id, v_plaza_id,  r.stock_plaza),
      (v_producto_id, v_uni_id,    r.stock_uni);
  END LOOP;

  INSERT INTO bitacora (autor, accion, detalle, cuenta_id)
  VALUES (
    'Sistema',
    'Semilla demo cafetería',
    'Cuenta Café Aroma+ con plan especial-super, 5 sucursales y 30 productos.',
    v_cuenta_id
  );

  RAISE NOTICE 'Demo cafetería creada: cafe.premium@ejemplo.com / cafe-premium';
END $$;
