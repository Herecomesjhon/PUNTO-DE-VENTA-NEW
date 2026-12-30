/** Catálogo de iconos que el usuario puede asignar a cada producto. */

export const ICONOS_PRODUCTO = [
  { id: 'paleta', etiqueta: 'Paleta' },
  { id: 'paleta-oro', etiqueta: 'Paleta oro' },
  { id: 'paleta-verde', etiqueta: 'Paleta verde' },
  { id: 'helado', etiqueta: 'Helado' },
  { id: 'cafe', etiqueta: 'Café' },
  { id: 'bebida', etiqueta: 'Bebida' },
  { id: 'comida', etiqueta: 'Comida' },
  { id: 'pizza', etiqueta: 'Pizza' },
  { id: 'sandwich', etiqueta: 'Sándwich' },
  { id: 'galleta', etiqueta: 'Galleta' },
  { id: 'pastel', etiqueta: 'Pastel' },
  { id: 'dulce', etiqueta: 'Dulce' },
  { id: 'fruta', etiqueta: 'Fruta' },
  { id: 'ensalada', etiqueta: 'Ensalada' },
  { id: 'sopa', etiqueta: 'Sopa' },
  { id: 'pan', etiqueta: 'Pan' },
  { id: 'pescado', etiqueta: 'Pescado' },
  { id: 'leche', etiqueta: 'Lácteos' },
  { id: 'caja', etiqueta: 'Caja' },
  { id: 'carrito', etiqueta: 'Abarrotes' },
  { id: 'ropa', etiqueta: 'Ropa' },
  { id: 'tech', etiqueta: 'Tech' },
  { id: 'huevo', etiqueta: 'Huevo' },
  { id: 'aceite', etiqueta: 'Líquidos' },
  { id: 'tijeras', etiqueta: 'Corte' },
  { id: 'belleza', etiqueta: 'Belleza y cuidado' },
  { id: 'unas', etiqueta: 'Uñas' },
  { id: 'cuidado', etiqueta: 'Cuidado personal' },
  { id: 'calzado', etiqueta: 'Calzado' },
  { id: 'accesorio', etiqueta: 'Accesorios' },
  { id: 'cuaderno', etiqueta: 'Cuaderno' },
  { id: 'lapiz', etiqueta: 'Lápiz' },
  { id: 'pluma', etiqueta: 'Pluma' },
  { id: 'regla', etiqueta: 'Escolar' },
  { id: 'copias', etiqueta: 'Copias' },
  { id: 'lavadora', etiqueta: 'Lavado' },
  { id: 'blancos', etiqueta: 'Blancos' },
  { id: 'flores', etiqueta: 'Flores' },
  { id: 'plantas', etiqueta: 'Plantas' },
  { id: 'herramienta', etiqueta: 'Herramientas' },
  { id: 'farmacia', etiqueta: 'Farmacia' },
  { id: 'mascotas', etiqueta: 'Mascotas' },
  { id: 'regalos', etiqueta: 'Regalos' },
  { id: 'carnes', etiqueta: 'Carnes' },
  { id: 'autos', etiqueta: 'Autos' },
  { id: 'joyeria', etiqueta: 'Joyería' },
  { id: 'deporte', etiqueta: 'Deporte' },
  { id: 'bebe', etiqueta: 'Bebé' },
  { id: 'lentes', etiqueta: 'Lentes' },
  { id: 'muebles', etiqueta: 'Muebles' },
] as const

export type IconoProductoId = (typeof ICONOS_PRODUCTO)[number]['id']

export function esIconoProducto(v: string | undefined | null): v is IconoProductoId {
  return Boolean(v && ICONOS_PRODUCTO.some((i) => i.id === v))
}

/** Si no eligieron icono, sugiere uno por categoría. */
export function iconoPorCategoria(categoria: string): IconoProductoId {
  const t = categoria.toLowerCase()
  if (t.includes('paleta') || t.includes('nieve') || t.includes('helado')) return 'helado'
  if (t.includes('agua') || t.includes('bebida') || t.includes('refresco')) return 'bebida'
  if (t.includes('café') || t.includes('cafe')) return 'cafe'
  if (t.includes('pizza')) return 'pizza'
  if (t.includes('lavado')) return 'lavadora'
  if (t.includes('planchado') || t.includes('tintor')) return 'ropa'
  if (t.includes('cabello') || t.includes('barber')) return 'tijeras'
  if (t.includes('uñas')) return 'unas'
  if (t.includes('belleza')) return 'belleza'
  if (t.includes('calzado') || t.includes('tenis')) return 'calzado'
  if (t.includes('accesorio')) return 'accesorio'
  if (t.includes('papel')) return 'lapiz'
  if (t.includes('copia')) return 'copias'
  if (t.includes('torta')) return 'sandwich'
  if (t.includes('antojito')) return 'comida'
  if (t.includes('lácteo') || t.includes('lacteo')) return 'leche'
  if (t.includes('botana')) return 'carrito'
  if (t.includes('pan')) return 'pan'
  if (t.includes('abarro')) return 'carrito'
  if (t.includes('ropa')) return 'ropa'
  if (t.includes('comida') || t.includes('taco') || t.includes('rest')) return 'comida'
  if (t.includes('flor') || t.startsWith('ramo')) return 'flores'
  if (t.includes('planta') || t.includes('vivero')) return 'plantas'
  if (t.includes('ferret') || t.includes('herramient') || t.includes('reparac')) return 'herramienta'
  if (t.includes('farmacia') || t.includes('medic')) return 'farmacia'
  if (t.includes('mascota') || t.includes('veterin')) return 'mascotas'
  if (t.includes('regalo')) return 'regalos'
  if (t.includes('carnic') || t === 'carne' || t.startsWith('carnes')) return 'carnes'
  if (t.includes('automot') || t.includes('autolav') || t.includes('mecánic') || t.includes('refacci')) return 'autos'
  if (t.includes('joyer')) return 'joyeria'
  if (t.includes('deport') || t.includes('gimnas')) return 'deporte'
  if (/\bbeb[eé]/.test(t)) return 'bebe'
  if (t.includes('óptica') || t.includes('optica') || t.includes('lentes')) return 'lentes'
  if (t.includes('mueble')) return 'muebles'
  return 'caja'
}
