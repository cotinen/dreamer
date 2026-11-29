# Sistema de Asistencias y Mensualidades

Aplicación web responsiva para controlar la asistencia de jugadores y el cobro de mensualidades.
Usa **Google Sheets** como base de datos y **Google Apps Script** como servidor.

## Funciones

- Panel con % de asistencia, % de pagos, deudas y evolución de 6 meses
- Jugadores con foto redonda
- Asistencia: presente, ausente o justificado
- Pagos y abonos, anulación, becados y recordatorio por WhatsApp
- Modo claro y oscuro
- Inicio de sesión con perfiles de administrador y entrenador

## Archivos

| Archivo | Contenido |
| --- | --- |
| `index.html`, `config.js`, `.htaccess` | Página para Hostinger |
| `google/Codigo.gs` | Base de datos y seguridad (Apps Script) |
| `google/Index.html` | Pantallas, solo si publicas directamente en Google |

## Instalación (sin programar)

1. Crea una **planilla nueva** en [sheets.new](https://sheets.new).
2. Abre **Extensiones > Apps Script**.
3. Copia todo el contenido de `google/Codigo.gs` y pégalo en `Código.gs`, reemplazando lo que haya.
4. Presiona **+ > HTML**, nómbralo exactamente `Index` y pega todo el contenido de `google/Index.html`. Guarda con **Ctrl + S**.
5. En `Código.gs`, elige la función `instalar`, presiona **Ejecutar** y acepta los permisos.
6. Copia la **clave temporal** del usuario `admin` que aparece en el registro de ejecución.
7. **Implementar > Nueva implementación > Aplicación web**. Ejecutar como: **Yo**. Acceso: **Cualquier usuario**.
8. Abre la dirección terminada en `/exec`, ingresa, crea tu clave y completa **Ajustes**.

¿Olvidaste la clave? Ejecuta la función `restablecerAdmin` desde Apps Script.

## Opción: publicar en Hostinger (con tu dominio)

Los datos se siguen guardando en Google Sheets.

1. Haz los pasos 1 a 7 de la instalación. Para Hostinger **no necesitas** crear el archivo `Index` (paso 4).
2. Copia la dirección terminada en `/exec`.
3. En Hostinger (hPanel), abre el **Administrador de archivos** y entra a una carpeta **nueva o vacía** (subdominio o `public_html/club`). No reemplaces los archivos de otro sitio.
4. Sube `index.html`, `config.js` y `.htaccess` de la carpeta principal del repositorio.
5. Edita `config.js` y reemplaza `PEGA_AQUI_TU_DIRECCION` por tu dirección `/exec`, dejando las comillas. Guarda.
6. Abre tu dominio, ingresa con `admin` y la clave temporal.

Si ya habías publicado una versión anterior del código en Google, pega el nuevo `google/Codigo.gs` y crea una **Nueva versión** de la implementación.

## Importante

- No compartas la planilla ni el proyecto de Apps Script.
- No cambies los nombres de las hojas ni los títulos de las columnas.
- Si actualizas el código: **Implementar > Administrar implementaciones > lápiz > Nueva versión**.
