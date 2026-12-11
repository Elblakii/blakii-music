# Blakii Music

Aplicación web personal tipo biblioteca musical, con interfaz Dark Tech violeta/negro.

## Funciones incluidas
- Biblioteca local: añade archivos de audio desde el dispositivo. Se guardan en IndexedDB del navegador.
- Reproductor: reproducir/pausar, anterior/siguiente y barra de progreso.
- Búsqueda de catálogo: consulta iTunes Search API y reproduce previews cuando están disponibles.
- Enlace de búsqueda a YouTube: abre resultados en YouTube; no extrae audio ni evita sus anuncios o restricciones.
- Favoritos y creación/eliminación de playlists locales.
- Diseño responsive y manifiesto PWA con service worker para instalación/caché básica.

## Cómo probar

La forma más sencilla es publicar esta carpeta en un hosting estático HTTPS como GitHub Pages, Netlify o Cloudflare Pages. También puedes probar localmente con un servidor HTTP:

```bash
python -m http.server 8000
```

Luego abre `http://localhost:8000` en el mismo equipo.

## Instalar en iPhone
1. Publica la carpeta en un hosting HTTPS.
2. Abre la URL en Safari.
3. Pulsa Compartir → Añadir a pantalla de inicio.

## Límites importantes
- Las previews de iTunes son fragmentos de muestra (no catálogo completo).
- La búsqueda de iTunes requiere conexión a Internet.
- La reproducción de archivos locales depende del formato y códecs compatibles con Safari.
- La PWA almacena la interfaz para uso básico sin conexión; las búsquedas externas requieren Internet.
- Los archivos se guardan en el almacenamiento del navegador de ese dispositivo. No se sincronizan automáticamente entre dispositivos.
- No incluye extracción de audio de YouTube, descargas de contenido protegido ni evasión de anuncios/DRM. Para canciones completas de terceros se requiere una fuente con autorización/licencia.

## Privacidad
Los archivos de audio se guardan localmente en IndexedDB. La búsqueda envía el texto consultado a la API pública de iTunes. Abrir YouTube navega al servicio de YouTube.
Actualización de Blakii Music.