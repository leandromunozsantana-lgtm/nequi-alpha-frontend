# NequiAlpha Frontend

Build estático del frontend "Nequi Mod" (React/Vite). No requiere build: sirve la carpeta tal cual.

## Cómo corre

El `index.html` carga `/assets/index-CNQKORww.js` con rutas absolutas (`/assets/...`), así que hay que servirlo **en la raíz del dominio** (no en un subdirectorio).

- **Railway (Nginx/Caddy estático)** o cualquier servidor HTTP apuntando a la carpeta.

Todo el contenido está en `assets/`, `index.html`, `manifest.json`, `native-version.json` y `sw.js` (service worker PWA).
