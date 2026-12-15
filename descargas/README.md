# Instaladores públicos

Aquí van los archivos que la landing ofrece en **Descargar**:

| Archivo | Origen |
|---------|--------|
| `iPaletitas-Setup.exe` | `npm run exe` o `npm run exe:local` → `escritorio/salida/` |
| `iPaletitas.apk` | `npm run apk` o `npm run apk:local` → `movil/salida/` |

## Publicar

```bat
npm run exe:local
npm run apk:local
npm run publicar:descargas
```

Luego reinicia (o rebuild) la app. Los botones apuntan a:

- `/descargas/iPaletitas-Setup.exe`
- `/descargas/iPaletitas.apk`

Los `.exe` / `.apk` **no** se suben al git (pesan mucho). En Docker se montan desde esta carpeta.
