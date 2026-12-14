import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = dirname(fileURLToPath(import.meta.url))
const www = join(aqui, 'www')
const local = process.argv.includes('--local')

const lan = process.env.IPALETITAS_LAN?.trim()
const url = local
  ? lan || readFileSync(join(aqui, 'servidor.local.txt'), 'utf8').trim() || 'http://127.0.0.1:8788'
  : existsSync(join(aqui, 'servidor.txt'))
    ? readFileSync(join(aqui, 'servidor.txt'), 'utf8').trim()
    : 'https://ipaletitas-2gym.onrender.com'

rmSync(www, { recursive: true, force: true })
mkdirSync(www, { recursive: true })
cpSync(join(aqui, '..', 'frontend', 'public', 'icons', 'icon-512.png'), join(www, 'icon.png'))

writeFileSync(
  join(www, 'index.html'),
  `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>iPaletitas</title>
  <style>
    html, body { margin: 0; height: 100%; background: #0b0f17; color: #e2e8f0; font-family: system-ui, sans-serif; }
    main { min-height: 100%; display: grid; place-items: center; padding: 2rem; text-align: center; }
    p { opacity: .7; }
  </style>
  <script>
    // La app real vive en el servidor (mismo modelo que el .exe de Windows).
    location.replace(${JSON.stringify(url)});
  </script>
</head>
<body>
  <main>
    <div>
      <strong>iPaletitas</strong>
      <p>Conectando…</p>
    </div>
  </main>
</body>
</html>
`,
)

const config = {
  appId: 'com.reibertec.ipaletitas',
  appName: 'iPaletitas',
  webDir: 'www',
  server: {
    url,
    cleartext: url.startsWith('http://'),
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: url.startsWith('http://'),
  },
}

writeFileSync(join(aqui, 'capacitor.config.json'), JSON.stringify(config, null, 2) + '\n')
console.log('Capacitor listo →', url)
