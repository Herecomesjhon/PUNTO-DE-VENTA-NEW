/** Peso en kilos a 3 decimales (gramos). */
export function pesoEnKilos(kilos: number, gramos: number) {
  const kg = Number.isFinite(kilos) ? Math.max(0, Math.floor(kilos)) : 0
  const g = Number.isFinite(gramos) ? Math.min(999, Math.max(0, Math.floor(gramos))) : 0
  return Math.round((kg + g / 1000) * 1000) / 1000
}

export function desglosePeso(kilos: number) {
  const totalG = Math.round(Math.max(0, kilos) * 1000)
  return { kilos: Math.floor(totalG / 1000), gramos: totalG % 1000 }
}

/** 1.678 → "1 kg 678 g" */
export function textoPeso(kilos: number) {
  const { kilos: kg, gramos } = desglosePeso(kilos)
  if (kg > 0 && gramos > 0) return `${kg} kg ${gramos} g`
  if (kg > 0) return `${kg} kg`
  return `${gramos} g`
}

export function importePartida(cantidad: number, precio: number) {
  return Math.round(cantidad * precio * 100) / 100
}

export function textoCantidad(partida: { cantidad: number; unidad?: string }) {
  return partida.unidad === 'kg' ? textoPeso(partida.cantidad) : String(partida.cantidad)
}

export function textoVendido(cantidad: number, unidad?: string) {
  if (unidad === 'kg') return textoPeso(cantidad)
  return `${cantidad.toLocaleString('es-MX')} ${cantidad === 1 ? 'pieza' : 'piezas'}`
}
