# Control de acuses de recibo · LTVs no publicadas (ICECOF)

El supervisor sube el PDF del boletín; cada mesa pulsa **Confirmar enterado** en su propio puesto;
el supervisor ve en directo qué mesa, quién (nombre) y a qué hora, y cuánto tardó desde la publicación.

## Cómo funciona (dos páginas)
- **`/` (mesas)**: todas las mesas abren la misma página. Ven el boletín y el PDF original y cada mesa pulsa
  **Confirmar enterado** en su tarjeta. No hay identificación: cualquiera puede pulsar cualquier mesa, y también
  «Deshacer» durante 2 minutos (después solo el supervisor). Suena un aviso cuando llega un boletín nuevo y la pestaña
  muestra `(acusadas/total)`.
- **`/supervisor`**: página del supervisor, protegida con PIN. Es la única que permite **subir el PDF**, editar cabecera/filas,
  anular acuses, vaciar y restaurar del historial. Muestra el **registro de acuses**: orden de llegada, mesa, hora y
  cuánto tardó desde la publicación, y quién falta.
- Las pantallas se refrescan solas cada 4 s.

## Probar en local (sin instalar nada)
    SUPERVISOR_PIN=1234 node server.js        # http://localhost:3000
    node test/smoke.mjs                       # prueba del backend

## 1) Subir a GitHub
    git init && git add . && git commit -m "LTV acuses"
    git branch -M main
    git remote add origin https://github.com/TU_USUARIO/ltv-acuses.git
    git push -u origin main

## 2) Netlify (pruebas)
1. Netlify → *Add new site → Import from Git* → elige el repo (detecta `netlify.toml`; no hay comando de build).
2. *Site configuration → Environment variables*: crea `SUPERVISOR_PIN` (y opcional `TOKEN_SECRET`, cadena larga aleatoria).
3. Despliega. Los datos se guardan en **Netlify Blobs** (se activa solo).
4. Límite: el PDF viaja en una petición de ≤ 6 MB (los boletines ICECOF pesan unos KB).

## 3) Servidor de la oficina
Requisitos: Node 18+ (no hay que instalar paquetes: `server.js` no tiene dependencias).

    git clone https://github.com/TU_USUARIO/ltv-acuses.git && cd ltv-acuses
    cp .env.example .env        # edita SUPERVISOR_PIN (y PORT si quieres)
    node server.js

- Para que arranque siempre: `pm2 start server.js --name ltv` (+ `pm2 save`), servicio systemd, o NSSM en Windows.
- Los datos están en `data/` (JSON + PDFs): haz copia de esa carpeta. Se puede cambiar con `DATA_DIR`.
- Abre el puerto en el firewall interno y usa la IP/nombre del servidor desde las mesas.
- Recomendado poner HTTPS (nginx/Caddy/IIS) delante: el PIN viaja en cada login.
- `NUM_MESAS` (por defecto 7) cambia el número de mesas.

## Seguridad
- Subir, editar, vaciar y restaurar exigen el PIN del supervisor **en el servidor** (token firmado, caduca a las 12 h):
  aunque alguien abra la página de mesas y toque la API a mano, recibe 401.
- Las mesas no tienen contraseña ni identificación (decisión de diseño, red interna).
- Un acuse siempre se refiere al boletín que la mesa tenía en pantalla: si llega uno nuevo justo antes del clic, el servidor lo rechaza.

## Estructura
    public/index.html        página de las mesas
    public/supervisor.html   página del supervisor (sube el PDF)
    public/pdf*.js           pdf.js (copiados de tus ficheros)
    lib/core.js              API (idéntica en Netlify y en el servidor)
    lib/store-fs.js          datos en ficheros (servidor)
    lib/store-netlify.js     datos en Netlify Blobs
    netlify/functions/api.mjs  función de Netlify
    server.js                servidor de la oficina
    test/smoke.mjs           prueba del backend
