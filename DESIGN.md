---
name: iPaletitas
description: Punto de venta e inventario para negocios de mostrador, pintado con el color de cada negocio.
colors:
  marca: "#295bdc"
  marca-hondo: "#1c48bb"
  marca-claro: "#e2ecff"
  papel: "#f2eee7"
  papel-2: "#e9e4db"
  hoja: "#ffffff"
  linea: "#e7e2d9"
  linea-fuerte: "#d4cdc1"
  tinta: "#1d1a16"
  tinta-2: "#5c544a"
  tinta-3: "#786f63"
  folio: "#c42b1c"
  noche-papel: "#0f0d0b"
  noche-hoja: "#1e1b17"
  agotado: "#e11d48"
  por-acabarse: "#ea580c"
  oro-paleta: "#fcd34d"
typography:
  cifra:
    fontFamily: "'Archivo Variable', ui-sans-serif, sans-serif"
    fontStretch: "66%"
    fontWeight: 750
    lineHeight: 1
  display:
    fontFamily: "'Archivo Variable', ui-sans-serif, sans-serif"
    fontStretch: "78%"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.012em"
  body:
    fontFamily: "'Archivo Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "'Archivo Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
radii:
  campo: "0.5rem"
  tarjeta: "0.75rem"
  modal: "0.75rem"
motion:
  ease-out: "cubic-bezier(0.22, 1, 0.36, 1)"
  ease-in-out: "cubic-bezier(0.77, 0, 0.175, 1)"
  ease-drawer: "cubic-bezier(0.32, 0.72, 0, 1)"
---

# Papel y tinta: el mostrador como sistema

iPaletitas se ve como lo que hay junto a cualquier caja en México: la **nota de remisión** con su folio rojo, el **almanaque** de pared con cifras enormes y el negocio que lo patrocina, y una herramienta de trabajo limpia que no estorba. El panel es una herramienta (modo operar); la página pública vende (modo persuadir). Ambos comparten el mismo mundo.

## Reglas que no cambian

- **Marca blanca.** `lib/marca.ts` calcula la escala `--marca-50…950` desde el color o el logo de cada negocio, y las utilidades `blue-*` de Tailwind apuntan a esa escala. El color del negocio vive en lo que se toca: el botón de Punto de venta, el botón principal, el marcador del menú, el saludo de Inicio y las gráficas.
- **Ambientes** (`html[data-ambiente]`): *Clásico* deja el papel neutro; *Tinte* tiñe el papel con la marca; *Vivo* pinta el menú lateral completo con `--marca-700` y el texto del menú en blanco.
- **Avisos de inventario.** Rosa (`rose-600`) para agotado o caducado, naranja (`orange-700`) para por acabarse o por caducar. No se usan para otra cosa.
- **Modo oscuro** en todo: `html.oscuro` cambia los tokens a una noche cálida (`--papel #0f0d0b`, `--hoja #1e1b17`), nunca a pizarra azul.
- **Pali, la taza y PaletaIcon** siguen siendo la voz de la marca; aparecen en Inicio, en la portada y en el login.

## Color

Los neutros son cálidos, de papel: `--papel` es el fondo, `--hoja` el blanco de las superficies y `--tinta`, `--tinta-2` y `--tinta-3` el texto. La escala `slate-*` de Tailwind está redefinida con estos neutros, así que cualquier utilidad `slate` ya es papel y tinta. El rojo `--folio` es del almanaque: folios de venta, domingos y fechas que vencen. No es un color de botón.

## Tipografía

Una sola familia, **Archivo variable**, con su eje de ancho:

- `.ip-cifra`: cifras de almanaque (66 % de ancho, peso 750, dígitos tabulares). Sirve para totales, indicadores y el día del encabezado.
- `.font-display` y `var(--font-display)` + `font-stretch: var(--ancho-display)`: títulos condensados (78 %).
- Texto normal al 100 % de ancho.

Unbounded quedó fuera del sistema.

## Superficies

- Sin sombras de reposo y sin marcos redundantes: las tarjetas son hojas blancas sobre papel. Las sombras quedan solo para lo que flota (modal, cajón móvil, aviso).
- Sin degradados ni vidrio esmerilado.
- Esquinas firmes: campo 0.5rem, tarjeta 0.75rem.
- `.ip-tira` separa sus indicadores con 2px de papel, no con reglas.
- Tablas (`.ip-table`): cabecera en `--tinta-3` sin fondo y renglones separados por `--linea`.

## Firmas

1. **Folio rojo** (`.ip-folio`): todo número de ticket o de pago se escribe `Nº 123` o `F-123` en `--folio`.
2. **Almanaque del encabezado**: el día del mes en cifra grande, el día de la semana (en rojo si es domingo) y el mes.
3. **Arrancar la hoja** (`<Transition name="hoja">`): la sección que se va sube recortándose por arriba (140ms) y la nueva entra desde abajo (220ms).

## Movimiento

- Curva `--ease-out` para casi todo y menos de 300ms en la interfaz.
- Presión `scale(0.97)` en `.ip-boton`.
- Hover solo con `(hover: hover) and (pointer: fine)`.
- Transiciones `hoja`, `renglon` (para `<TransitionGroup>`) y `aviso` en `sistema.css`.
- Modales con `@starting-style`: hoja inferior en celular, `scale(0.98)` en escritorio.
- Todas tienen versión para `prefers-reduced-motion`.
- La página pública revela secciones en 380–480ms con escalonado de 60ms.
