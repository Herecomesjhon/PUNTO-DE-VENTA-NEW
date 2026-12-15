# iPaletitas como aplicación

No es un sitio web para “visitar”. Es la **app del mostrador**: se instala en el dispositivo y se abre a pantalla completa en escritorio, tableta o celular.

## Cómo descargarla

### Instaladores nativos (.exe / .apk)

1. Genera los paquetes: `npm run exe:local` y/o `npm run apk:local`
2. Publícalos en la landing: `npm run publicar:descargas`
3. En la portada → **Descargar** aparecen los botones **Windows (.exe)** y **Android (.apk)**  
   URLs: `/descargas/iPaletitas-Setup.exe` y `/descargas/iPaletitas.apk`

### PWA (navegador)

Con la app publicada (o en `npm run build` + `npm run preview` en HTTPS/localhost):

| Dispositivo | Cómo instalarla |
|-------------|-----------------|
| **Windows / Mac** (Chrome o Edge) | Botón **Instalar aplicación** en la sección Descargar, o menú ⋮ → Instalar iPaletitas / ícono ⊕ en la barra. Queda en el menú Inicio / Applications. |
| **Android** (Chrome) | Igual: Instalar o “Añadir a la pantalla de inicio”. Aparece como ícono de app. |
| **iPhone / iPad** (Safari) | Compartir → **Añadir a pantalla de inicio** → Añadir. |

La PWA es el mismo panel Vue sin pasar por Play Store ni Microsoft Store.

## Idea de descarga a futuro (tiendas)

Cuando haya backend + PostgreSQL estables:

1. **Android (Play Store)** — empaquetar con **Capacitor** → APK / AAB.
2. **Windows (.exe / Microsoft Store)** — **Tauri** o Electron sobre el mismo frontend.
3. **iOS (App Store)** — Capacitor + cuenta de desarrollador Apple (requiere Mac).

Misma interfaz; cada tienda reparte el instalador. La landing seguiría siendo solo el escaparate para crear cuenta y el enlace “Descargar”.

## Qué ya quedó en el código

- Manifest + service worker (`vite-plugin-pwa`)
- Iconos en `frontend/public/icons/`
- Meta de app (Apple / Android)
- Sección **Descargar** en la portada con botón de instalar
- Clase `app-instalada` cuando corre en modo standalone (sin barra del navegador)

## Probar ahora en PC y celular (local)

1. Levanta el stack: `docker compose up -d --wait` (puerto `8788` abierto en la red local).
2. **PC (.exe)**  
   - Generar: `npm run exe:local` → `escritorio/salida/iPaletitas-Setup-*.exe`  
   - O sin instalar: `cd escritorio && npm run start:local`  
   - Menú **Servidor → Usar local** si la app ya apuntaba a Render.
3. **Celular (misma Wi‑Fi, sin APK)**  
   - En Chrome: `http://TU_IP_LAN:8788` (ej. `http://192.168.1.117:8788`)  
   - Menú ⋮ → **Instalar aplicación** / Añadir a pantalla de inicio (PWA).
4. **APK Android** (requiere [Android Studio](https://developer.android.com/studio) + SDK)  
   - Edita `movil/servidor.local.txt` con tu IP LAN.  
   - `cd movil && npm install && npm run apk:local`  
   - APK debug: `movil/android/app/build/outputs/apk/debug/app-debug.apk`  
   - Instálalo en el teléfono (permitir orígenes desconocidos).

Producción: `npm run exe` y `npm run apk` apuntan a `https://ipaletitas.onrender.com` (cámbialo en `escritorio/servidor.txt` y `movil/servidor.txt`).

## Orden recomendado

1. ~~PostgreSQL + API~~ (datos compartidos entre dispositivos).
2. **Publicar en HTTPS** — ver [`DEPLOY.md`](DEPLOY.md) (Render + Postgres en la nube). Ahí los clientes instalan la PWA.
3. ~~APK / instalador de Windows~~ — carpetas `escritorio/` (Electron) y `movil/` (Capacitor). Tiendas (Play / Microsoft) después.

## Producción (mismo origen)

En producción el backend sirve el build del panel (`frontend/dist`) y la API bajo `/api`. Un solo dominio HTTPS = PWA instalable sin líos de CORS.
