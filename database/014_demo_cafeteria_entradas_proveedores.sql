-- Café Aroma+: historial de entradas con proveedores por sucursal.
-- Idempotente: si ya hay entradas en la cuenta, no duplica.

DO $$
DECLARE
  v_cuenta_id   uuid;
  v_titular_id  uuid;
  v_matriz      uuid;
  v_norte       uuid;
  v_sur         uuid;
  v_plaza       uuid;
  v_uni         uuid;
  v_productos   uuid[];
  v_costos      numeric[];
  v_nombres     text[];
  v_folio       int := 1;
  dia           int;
  i             int;
  v_sucursal_id uuid;
  v_producto_id uuid;
  v_costo       numeric(12,2);
  v_nombre      text;
  v_cantidad    int;
  v_proveedor   text;
  v_nota        text;
  v_quien       uuid;
  v_fecha       timestamptz;
  v_idx         int;
  v_sucursales  uuid[];
  v_proveedores text[] := ARRAY[
    'Distribuidora Café del Valle',
    'Lácteos La Esperanza',
    'Panificadora San Ángel',
    'Aguas y Jugos del Sur',
    'Abarrotes Mayoristas Centro',
    'Insumos Gourmet MX'
  ];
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

  IF EXISTS (SELECT 1 FROM entradas WHERE cuenta_id = v_cuenta_id) THEN
    RAISE NOTICE 'La cuenta ya tiene entradas. No se duplicó historial.';
    RETURN;
  END IF;

  SELECT id INTO v_matriz FROM sucursales WHERE cuenta_id = v_cuenta_id AND nombre = 'Matriz Centro' LIMIT 1;
  SELECT id INTO v_norte  FROM sucursales WHERE cuenta_id = v_cuenta_id AND nombre = 'Sucursal Norte' LIMIT 1;
  SELECT id INTO v_sur    FROM sucursales WHERE cuenta_id = v_cuenta_id AND nombre = 'Sucursal Sur' LIMIT 1;
  SELECT id INTO v_plaza  FROM sucursales WHERE cuenta_id = v_cuenta_id AND nombre = 'Sucursal Plaza' LIMIT 1;
  SELECT id INTO v_uni    FROM sucursales WHERE cuenta_id = v_cuenta_id AND nombre = 'Sucursal Universidad' LIMIT 1;

  v_sucursales := ARRAY[v_matriz, v_norte, v_sur, v_plaza, v_uni];

  SELECT array_agg(id ORDER BY sku),
         array_agg(costo ORDER BY sku),
         array_agg(nombre ORDER BY sku)
    INTO v_productos, v_costos, v_nombres
  FROM productos
  WHERE cuenta_id = v_cuenta_id AND activo;

  IF v_productos IS NULL OR array_length(v_productos, 1) < 1 THEN
    RAISE NOTICE 'Sin productos; no se generaron entradas.';
    RETURN;
  END IF;

  -- ~3 entradas por día en 14 días, rotando sucursal/producto/proveedor
  FOR dia IN REVERSE 13..0 LOOP
    FOR i IN 0..2 LOOP
      v_idx := ((dia + i) % 5) + 1;
      v_sucursal_id := v_sucursales[v_idx];

      v_idx := ((dia * 3 + i * 7) % array_length(v_productos, 1)) + 1;
      v_producto_id := v_productos[v_idx];
      v_costo := v_costos[v_idx];
      v_nombre := v_nombres[v_idx];

      v_cantidad := 6 + ((dia + i * 4) % 20);
      v_proveedor := v_proveedores[((dia + i) % array_length(v_proveedores, 1)) + 1];
      v_nota := CASE (i % 3)
        WHEN 0 THEN 'Factura ' || to_char(CURRENT_DATE - dia, 'YYMMDD') || '-' || (i + 1)
        WHEN 1 THEN 'Pedido semanal · lote ' || (100 + dia + i)
        ELSE 'Reposición de mostrador'
      END;

      SELECT u.id INTO v_quien
      FROM usuarios u
      WHERE u.cuenta_id = v_cuenta_id
        AND u.activo
        AND u.sucursal_id = v_sucursal_id
        AND u.rol IN ('Almacén', 'Gerente', 'Administrador')
      ORDER BY CASE u.rol WHEN 'Almacén' THEN 0 WHEN 'Gerente' THEN 1 ELSE 2 END, u.nombre
      LIMIT 1;

      IF v_quien IS NULL THEN
        v_quien := v_titular_id;
      END IF;

      v_fecha := (CURRENT_DATE - dia) + make_interval(hours => 7 + i, mins => (i * 13) % 60);

      INSERT INTO entradas (
        cuenta_id, sucursal_id, producto_id, folio, fecha,
        cantidad, costo_unitario, proveedor, nota, registrado_por
      ) VALUES (
        v_cuenta_id, v_sucursal_id, v_producto_id, v_folio, v_fecha,
        v_cantidad, v_costo, v_proveedor, v_nota, v_quien
      );

      v_folio := v_folio + 1;
    END LOOP;
  END LOOP;

  UPDATE cuentas
  SET folio_entrada = v_folio,
      actualizado_en = now()
  WHERE id = v_cuenta_id;

  INSERT INTO bitacora (autor, accion, detalle, cuenta_id)
  VALUES (
    'Sistema',
    'Semilla entradas con proveedores',
    'Café Aroma+: historial de entradas por sucursal con proveedores y notas de factura.',
    v_cuenta_id
  );

  RAISE NOTICE 'Historial de entradas con proveedores creado (% folios).', v_folio - 1;
END $$;
