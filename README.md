# 🌿 CampoFoto — Guía de instalación y configuración

## ¿Qué es CampoFoto?

App web progresiva (PWA) para equipos de terreno. Permite subir fotos directamente a Google Drive desde Android, **preservando los metadatos GPS y EXIF completos** de cada foto. Funciona como app instalada (sin necesidad de tienda).

---

## PASO 1 — Configurar Google OAuth2 (gratuito)

> Esto se hace una sola vez desde el computador. Toma ~10 minutos.

### 1.1 Crear proyecto en Google Cloud
1. Ve a [console.cloud.google.com](https://console.cloud.google.com)
2. Clic en **"Seleccionar proyecto"** → **"Nuevo proyecto"**
3. Nombre: `CampoFoto` → clic **Crear**

### 1.2 Habilitar Google Drive API
1. En el menú lateral: **APIs y servicios** → **Biblioteca**
2. Busca `Google Drive API` → clic **Habilitar**

### 1.3 Configurar pantalla de consentimiento OAuth
1. **APIs y servicios** → **Pantalla de consentimiento de OAuth**
2. Tipo de usuario: **Externo** → **Crear**
3. Nombre de la app: `CampoFoto`
4. Correo de soporte: tu correo
5. Clic **Guardar y continuar** (en las siguientes pantallas, clic Guardar y continuar)
6. En **Usuarios de prueba** → agrega los correos de tu equipo (mientras la app no esté verificada)

### 1.4 Crear credenciales OAuth
1. **APIs y servicios** → **Credenciales** → **+ Crear credenciales** → **ID de cliente OAuth**
2. Tipo: **Aplicación web**
3. Nombre: `CampoFoto Web`
4. **Orígenes de JavaScript autorizados** → Agrega la dirección donde quedará publicada la app, **solo el dominio**: sin `/campofoto` y sin barra al final (ej: `https://tu-usuario.github.io`)
   - Para este repositorio: `https://vargascabello-ux.github.io`
   - No hace falta llenar «URIs de redireccionamiento autorizados»
5. Clic **Crear**
6. Copia el **ID de cliente** (termina en `.apps.googleusercontent.com`)

---

## PASO 2 — Configurar la app

Abre el archivo `app.js` (está en la raíz del repositorio) y reemplaza en la línea de CONFIG:

```javascript
GOOGLE_CLIENT_ID: 'TU_CLIENT_ID.apps.googleusercontent.com',
// Cambia por tu ID real, por ejemplo:
GOOGLE_CLIENT_ID: '123456789-abcdefgh.apps.googleusercontent.com',
```

También puedes personalizar las cuadrillas:
```javascript
CUADRILLAS: [
  { id: 'C1', nombre: 'Cuadrilla Norte', color: '#1a472a' },
  { id: 'C2', nombre: 'Cuadrilla Sur',   color: '#1d4ed8' },
  { id: 'C3', nombre: 'Cuadrilla Este',  color: '#9333ea' }
],
```

---

## PASO 3 — Publicar en GitHub Pages (gratis, con HTTPS)

> Google OAuth requiere HTTPS. GitHub Pages lo da gratis.

1. Crea cuenta en [github.com](https://github.com) si no tienes
2. Crea un repositorio nuevo: **nombre: `campofoto`**, público
3. Sube todos los archivos de esta carpeta al repositorio:
   - Puedes usar la interfaz web: botón **Add file** → **Upload files**
   - O con Git: `git init`, `git add .`, `git commit -m "inicial"`, `git push`
   - Todos los archivos van **en la raíz del repositorio, sin subcarpetas** (`index.html`, `app.js`, `app.css`, `piexif.js`, `sw.js`, `manifest.json` y los dos íconos). Si quedan dentro de una carpeta, la app abre sin estilos y sin botones.
4. Ve a **Settings** → **Pages** → Source: **main branch / root**
5. Tu app estará en: `https://tu-usuario.github.io/campofoto/`
   - Para este repositorio: `https://vargascabello-ux.github.io/campofoto/`

### Publicar un cambio
Cada cambio que llega a la rama `main` se publica solo en 1 a 2 minutos. Los teléfonos lo reciben la próxima vez que abran la app con conexión; no hay que reinstalarla.

### Actualizar el Client ID de Google
Vuelve a Google Cloud Console → Credenciales → tu cliente OAuth → agrega `https://tu-usuario.github.io` a los orígenes autorizados.

---

## PASO 4 — Instalar en Android (como APK)

1. En el celular Android, abre Chrome
2. Ve a `https://tu-usuario.github.io/campofoto`
3. Chrome mostrará un banner **"Instalar CampoFoto"** → toca **Instalar**
4. La app aparecerá en el inicio del celular igual que una app normal
5. **Comparte el link a tus colegas** — ellos también pueden instalarla desde Chrome

> Si no aparece el banner automáticamente:
> Chrome → menú ⋮ → "Agregar a pantalla de inicio"

---

## Estructura de carpetas en Google Drive

La app crea automáticamente:
```
CampoFoto/
├── Cuadrilla 1/
│   ├── 2025-05-29 — Inspección de terreno · Sector Norte/
│   │   ├── DJI_0001.jpg
│   │   ├── DJI_0002.jpg
│   │   └── ...
│   └── 2025-05-31 — Vuelo de drone · Km 45/
│       └── ...
├── Cuadrilla 2/
│   └── ...
└── Cuadrilla 3/
    └── ...
```

---

## ¿Qué pasa con el GPS y los metadatos?

- Las fotos JPG de drone o cámara conservan **todos sus metadatos EXIF** incluyendo:
  - Coordenadas GPS (latitud, longitud, altitud)
  - Fecha y hora exacta de captura
  - Modelo de cámara/drone
  - Parámetros de exposición

- La compresión usa Canvas del navegador + reinserción del bloque EXIF original
- Los archivos RAW/DNG se suben sin comprimir (se preservan intactos)

---

## Reducción de tamaño esperada

| Calidad | Reducción típica | Uso recomendado |
|---------|-----------------|-----------------|
| 95%     | ~15-25%         | Fotos críticas, pericial |
| 82%     | ~45-60%         | **Recomendado** terreno general |
| 70%     | ~65-75%         | Fotos de contexto, referencia |
| 55%     | ~80-85%         | Solo documentación rápida |

Con 200 fotos de drone (~15 MB c/u = 3 GB):
- Sin compresión: 3 GB/semana × 3 cuadrillas = **9 GB/semana**
- Con 82% calidad: ~1.4 GB/semana × 3 cuadrillas = **~4.2 GB/semana**

Google Drive gratuito: 15 GB. Considera Google Workspace para más espacio.

---

## Preguntas frecuentes

**¿Funciona sin internet?**
La app carga sin internet (está en caché), pero necesitas conexión para subir a Drive.

**¿Las fotos quedan en el teléfono también?**
Sí, las fotos originales permanecen en el teléfono. La app solo sube copias.

**¿Cualquier colega puede subir?**
Sí, cada uno se autentica con su cuenta Google. Solo pueden subir y ver archivos creados por la app (permiso `drive.file`).

**¿Las fotos de todos quedan en una misma carpeta de Drive?**
No. Cada persona sube a **su propio** Google Drive: la carpeta `CampoFoto` se crea en «Mi unidad» de la cuenta con la que inició sesión. Para tener todo junto hay dos caminos: que todas las cuadrillas inicien sesión en la app con una misma cuenta de Google, o que cada persona comparta su carpeta `CampoFoto` con quien las revisa.

**El popup de Google no abre**
Habilita ventanas emergentes en Chrome: chrome://settings/content/popups → permite el dominio de la app.

**Google muestra «Acceso bloqueado» al iniciar sesión**
- *Error 400 (`origin_mismatch` o `redirect_uri_mismatch`)*: la dirección de la app no está en **Orígenes de JavaScript autorizados** del cliente OAuth, o está mal escrita (paso 1.4: solo el dominio, sin `/campofoto` y sin barra final).
- *Error 403 (`access_denied`)*: ese correo no está en **Usuarios de prueba** (paso 1.3).

**La app avisa «Falta habilitar Google Drive API»**
Falta el paso 1.2 en el mismo proyecto de Google Cloud del ID de cliente.
