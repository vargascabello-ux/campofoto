/**
 * CONFIGURACIÓN — editar antes de desplegar
 *
 * 1. Crear proyecto en console.cloud.google.com
 * 2. Habilitar: Google Sheets API y Google Drive API
 * 3. Crear credencial OAuth 2.0 (Aplicación web)
 *    - Orígenes autorizados: https://www.urbanizate.cl
 * 4. Crear una Hoja de cálculo de Google, compartirla con todos los usuarios
 * 5. Completar los valores abajo
 */
const CONFIG = {
  CLIENT_ID:       'TU_CLIENT_ID.apps.googleusercontent.com',
  SPREADSHEET_ID:  'ID_DE_TU_HOJA_DE_CALCULO',

  // Correos con acceso de administrador (ven todas las rendiciones)
  ADMIN_EMAILS: ['admin@urbanizate.cl'],

  // Nombre de la carpeta en Google Drive donde se guardan las boletas
  DRIVE_FOLDER: 'Rendiciones Urbanizate',

  APP_NAME: 'Rendiciones · Urbanizate',
};
