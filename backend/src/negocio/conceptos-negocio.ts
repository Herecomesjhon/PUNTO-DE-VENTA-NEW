/**
 * Conceptos de negocio y sus 5 productos iniciales.
 * Este archivo es idéntico en frontend/src/lib y backend/src/negocio: si cambias uno, copia el otro.
 * Precios de ejemplo en MXN; en los productos por kilo son por cada kilo.
 */

export interface ProductoInicial {
  nombre: string
  categoria: string
  precio: number
  costo: number
  icono: string
  /** Piezas iniciales. Sin este dato ni `porKilo`, es un servicio sin inventario. */
  existencia?: number
  porKilo?: boolean
}

export interface ConceptoNegocio {
  id: string
  /** Se guarda tal cual en cuentas.giro. */
  nombre: string
  descripcion: string
  ejemplo: string
  prefijo: string
  productos: ProductoInicial[]
}

/** Para quien no se identifica con ninguno: empieza con el catálogo vacío. */
export const OTRO_GIRO = 'Otro giro'

export const STOCK_MINIMO_INICIAL = 5

export const CONCEPTOS: ConceptoNegocio[] = [
  {
    id: 'abarrotes',
    nombre: 'Abarrotes',
    descripcion: 'Tienda, miscelánea o minisúper',
    ejemplo: 'Abarrotes Doña Mary',
    prefijo: 'ABA',
    productos: [
      { nombre: 'Refresco de cola 600 ml', categoria: 'Bebidas', precio: 22, costo: 16, icono: 'bebida', existencia: 24 },
      { nombre: 'Leche entera 1 L', categoria: 'Lácteos', precio: 30, costo: 24, icono: 'leche', existencia: 20 },
      { nombre: 'Huevo por kilo', categoria: 'Abarrotes', precio: 48, costo: 38, icono: 'huevo', porKilo: true },
      { nombre: 'Papas fritas 45 g', categoria: 'Botanas', precio: 20, costo: 15, icono: 'carrito', existencia: 30 },
      { nombre: 'Aceite vegetal 1 L', categoria: 'Abarrotes', precio: 45, costo: 36, icono: 'aceite', existencia: 15 },
    ],
  },
  {
    id: 'comida',
    nombre: 'Comida y antojitos',
    descripcion: 'Taquería, fonda o restaurante',
    ejemplo: 'Taquería El Güero',
    prefijo: 'COM',
    productos: [
      { nombre: 'Taco al pastor', categoria: 'Tacos', precio: 22, costo: 8, icono: 'comida' },
      { nombre: 'Torta de milanesa', categoria: 'Tortas', precio: 75, costo: 30, icono: 'sandwich' },
      { nombre: 'Quesadilla', categoria: 'Antojitos', precio: 25, costo: 9, icono: 'comida' },
      { nombre: 'Comida corrida', categoria: 'Comida', precio: 110, costo: 45, icono: 'sopa' },
      { nombre: 'Agua fresca 500 ml', categoria: 'Bebidas', precio: 25, costo: 7, icono: 'bebida' },
    ],
  },
  {
    id: 'belleza',
    nombre: 'Estética y barbería',
    descripcion: 'Salón de belleza, uñas o barbería',
    ejemplo: 'Estética Bella',
    prefijo: 'BEL',
    productos: [
      { nombre: 'Corte de cabello', categoria: 'Cabello', precio: 150, costo: 15, icono: 'tijeras' },
      { nombre: 'Arreglo de barba', categoria: 'Barbería', precio: 100, costo: 10, icono: 'tijeras' },
      { nombre: 'Tinte completo', categoria: 'Cabello', precio: 600, costo: 180, icono: 'belleza' },
      { nombre: 'Manicure', categoria: 'Uñas', precio: 180, costo: 30, icono: 'unas' },
      { nombre: 'Gel para cabello', categoria: 'Productos de belleza', precio: 120, costo: 70, icono: 'cuidado', existencia: 12 },
    ],
  },
  {
    id: 'ropa',
    nombre: 'Tienda de ropa',
    descripcion: 'Boutique, calzado o accesorios',
    ejemplo: 'Boutique Luna',
    prefijo: 'ROP',
    productos: [
      { nombre: 'Playera lisa', categoria: 'Ropa', precio: 199, costo: 90, icono: 'ropa', existencia: 25 },
      { nombre: 'Pantalón de mezclilla', categoria: 'Ropa', precio: 599, costo: 300, icono: 'ropa', existencia: 15 },
      { nombre: 'Vestido casual', categoria: 'Ropa', precio: 549, costo: 260, icono: 'ropa', existencia: 12 },
      { nombre: 'Tenis casuales', categoria: 'Calzado', precio: 899, costo: 500, icono: 'calzado', existencia: 10 },
      { nombre: 'Bolsa de mano', categoria: 'Accesorios', precio: 399, costo: 180, icono: 'accesorio', existencia: 10 },
    ],
  },
  {
    id: 'papeleria',
    nombre: 'Papelería',
    descripcion: 'Artículos escolares, copias o regalos',
    ejemplo: 'Papelería El Lápiz',
    prefijo: 'PAP',
    productos: [
      { nombre: 'Cuaderno profesional', categoria: 'Papelería', precio: 45, costo: 25, icono: 'cuaderno', existencia: 30 },
      { nombre: 'Lápiz del no. 2', categoria: 'Papelería', precio: 8, costo: 4, icono: 'lapiz', existencia: 50 },
      { nombre: 'Pluma azul', categoria: 'Papelería', precio: 10, costo: 5, icono: 'pluma', existencia: 50 },
      { nombre: 'Juego de geometría', categoria: 'Papelería', precio: 60, costo: 35, icono: 'regla', existencia: 15 },
      { nombre: 'Paquete de 20 copias', categoria: 'Copias', precio: 30, costo: 10, icono: 'copias' },
    ],
  },
  {
    id: 'cafeteria',
    nombre: 'Cafetería',
    descripcion: 'Café, pan dulce y desayunos',
    ejemplo: 'Café de la Plaza',
    prefijo: 'CAF',
    productos: [
      { nombre: 'Café americano', categoria: 'Café', precio: 40, costo: 10, icono: 'cafe' },
      { nombre: 'Capuchino', categoria: 'Café', precio: 60, costo: 16, icono: 'cafe' },
      { nombre: 'Frappé de moka', categoria: 'Bebidas frías', precio: 75, costo: 22, icono: 'bebida' },
      { nombre: 'Croissant', categoria: 'Pan dulce', precio: 45, costo: 18, icono: 'pan', existencia: 15 },
      { nombre: 'Galleta con chispas', categoria: 'Pan dulce', precio: 30, costo: 10, icono: 'galleta', existencia: 20 },
    ],
  },
  {
    id: 'paleteria',
    nombre: 'Paletería y nevería',
    descripcion: 'Paletas, helados y aguas',
    ejemplo: 'Paletería La Esquina',
    prefijo: 'PAL',
    productos: [
      { nombre: 'Paleta de mango', categoria: 'Paletas de agua', precio: 20, costo: 7, icono: 'paleta-oro', existencia: 30 },
      { nombre: 'Paleta de limón', categoria: 'Paletas de agua', precio: 20, costo: 7, icono: 'paleta-verde', existencia: 30 },
      { nombre: 'Paleta de chocolate', categoria: 'Paletas de leche', precio: 25, costo: 10, icono: 'paleta', existencia: 25 },
      { nombre: 'Nieve sencilla', categoria: 'Helados', precio: 40, costo: 14, icono: 'helado' },
      { nombre: 'Agua de horchata 1 L', categoria: 'Aguas frescas', precio: 35, costo: 11, icono: 'bebida' },
    ],
  },
  {
    id: 'lavanderia',
    nombre: 'Lavandería y tintorería',
    descripcion: 'Lavado, planchado y tintorería',
    ejemplo: 'Lavandería Sol',
    prefijo: 'LAV',
    productos: [
      { nombre: 'Kilo de ropa', categoria: 'Lavado', precio: 30, costo: 10, icono: 'lavadora', porKilo: true },
      { nombre: 'Planchado de camisa', categoria: 'Planchado', precio: 25, costo: 6, icono: 'ropa' },
      { nombre: 'Lavado de edredón', categoria: 'Lavado', precio: 150, costo: 40, icono: 'blancos' },
      { nombre: 'Lavado de tenis', categoria: 'Lavado', precio: 100, costo: 20, icono: 'calzado' },
      { nombre: 'Tintorería de traje', categoria: 'Tintorería', precio: 220, costo: 70, icono: 'belleza' },
    ],
  },
]

/** Nombres que usaba el formulario anterior. */
const ALIAS: Record<string, string> = { restaurante: 'comida' }

const normalizar = (texto: string) => texto.trim().toLowerCase()

export function conceptoDe(giro: string | null | undefined): ConceptoNegocio | null {
  const clave = normalizar(giro ?? '')
  if (!clave) return null
  const id = Object.hasOwn(ALIAS, clave) ? ALIAS[clave] : clave
  return CONCEPTOS.find((c) => c.id === id || normalizar(c.nombre) === clave) ?? null
}

/** Concepto propio escrito al registrarse. Si coincide con uno de la lista, se usa ese. */
export function giroPropio(texto: string) {
  const limpio = texto.replace(/\s+/g, ' ').trim().slice(0, 60).trim()
  return conceptoDe(limpio)?.nombre ?? limpio
}

/** Mensaje de error, o cadena vacía si el nombre sirve. */
export function errorGiroPropio(texto: string) {
  const limpio = giroPropio(texto)
  if (limpio.length < 2) return 'Escribe el nombre de tu concepto (al menos 2 letras).'
  if (['otro', 'otro giro', 'comercio'].includes(normalizar(limpio))) {
    return 'Usa un nombre más específico, por ejemplo "Ferretería" o "Florería".'
  }
  return ''
}

/** Revisa el concepto elegido antes de activar una cuenta. */
export function errorDeGiro(giro: string) {
  if (conceptoDe(giro)) return ''
  return giro && giro !== OTRO_GIRO ? errorGiroPropio(giro) : 'Elige un concepto o escribe el tuyo.'
}

export function skuInicial(concepto: ConceptoNegocio, indice: number) {
  return `${concepto.prefijo}-${String(indice + 1).padStart(3, '0')}`
}
