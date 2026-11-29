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
| `Codigo.gs` | Base de datos y seguridad |
| `Index.html` | Pantallas del sistema |

## Instalación (sin programar)

1. Crea una **planilla nueva** en [sheets.new](https://sheets.new).
2. Abre **Extensiones > Apps Script**.
3. Copia todo el contenido de `Codigo.gs` y pégalo en `Código.gs`, reemplazando lo que haya.
4. Presiona **+ > HTML**, nómbralo exactamente `Index` y pega todo el contenido de `Index.html`. Guarda con **Ctrl + S**.
5. En `Código.gs`, elige la función `instalar`, presiona **Ejecutar** y acepta los permisos.
6. Copia la **clave temporal** del usuario `admin` que aparece en el registro de ejecución.
7. **Implementar > Nueva implementación > Aplicación web**. Ejecutar como: **Yo**. Acceso: **Cualquier usuario**.
8. Abre la dirección terminada en `/exec`, ingresa, crea tu clave y completa **Ajustes**.

¿Olvidaste la clave? Ejecuta la función `restablecerAdmin` desde Apps Script.

## Importante

- No compartas la planilla ni el proyecto de Apps Script.
- No cambies los nombres de las hojas ni los títulos de las columnas.
- Si actualizas el código: **Implementar > Administrar implementaciones > lápiz > Nueva versión**.
