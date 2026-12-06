/**
 * ============================================================================
 * TecNMTokenManager.js - Gestor Centralizado de Tokens para la API del TecNM
 * ============================================================================
 * Descripción:
 * Administra el ciclo de vida del token de acceso (Bearer token) hacia la API
 * del TecNM para evitar llamadas innecesarias o bloqueos por límite de peticiones.
 *
 * REGLAS INSTITUCIONALES CRÍTICAS:
 * 1. El servidor del TecNM solo permite generar 1 token por día calendario.
 * 2. Si se solicitan 2 tokens el mismo día, la API devuelve HTTP 429 (Too Many Requests).
 * 3. Por lo tanto, NUNCA se debe solicitar un token nuevo si el actual aún es válido.
 *
 * LÓGICA DE CONTROL DE EXPIRACIÓN:
 * - Lee token.json y verifica los campos:
 *     - obtenido_en: Fecha ISO de creación (ej. "2026-11-28T00:10:24.338Z")
 *     - expires_in: Duración en segundos (ej. 86400 = 24 horas)
 * - Margen de seguridad: Si le quedan menos de 5 minutos (300 segundos) de vida,
 *   o si ya expiró, solicita uno nuevo a la API de OAuth del TecNM.
 * - Guarda el nuevo token en token.json con la nueva fecha de obtención.
 * - Permite forzar renovación controlada si un endpoint responde 401 (Unauthorized).
 * ============================================================================
 */

require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });
const fs = require('fs');
const path = require('path');

class TecNMTokenManager {
    // Margen de seguridad en segundos antes de que expire el token (5 minutos)
    static MARGEN_SEGURIDAD_SEGUNDOS = 5 * 60; // 300 segundos

    /**
     * Resuelve la ruta absoluta del archivo token.json configurado en .env
     * @returns {string} Ruta absoluta al archivo token.json
     */
    static obtenerRutaArchivoToken() {
        const tokenPathEnv = process.env.TECNM_TOKEN_FILE || './token.json';
        return path.isAbsolute(tokenPathEnv)
            ? tokenPathEnv
            : path.resolve(__dirname, tokenPathEnv);
    }

    /**
     * Lee y parsea el archivo token.json.
     * @returns {object|null} Objeto con la información del token o null si no existe o es inválido.
     */
    static leerDatosToken() {
        try {
            const ruta = this.obtenerRutaArchivoToken();
            if (!fs.existsSync(ruta)) {
                return null;
            }
            const contenido = fs.readFileSync(ruta, 'utf-8');
            return JSON.parse(contenido);
        } catch (error) {
            console.error('[TecNMTokenManager] Error al leer archivo token.json:', error.message);
            return null;
        }
    }

    /**
     * Guarda el nuevo token obtenido en el archivo token.json con su fecha y duración.
     * @param {object} nuevoTokenData - Datos devueltos por OAuth o normalizados
     * @returns {boolean} True si se guardó con éxito, False en caso contrario.
     */
    static guardarDatosToken(nuevoTokenData) {
        try {
            const ruta = this.obtenerRutaArchivoToken();
            const directorio = path.dirname(ruta);
            if (!fs.existsSync(directorio)) {
                fs.mkdirSync(directorio, { recursive: true });
            }

            const tokenAceptado = nuevoTokenData.access_token || nuevoTokenData.token;
            const expiresIn = Number(nuevoTokenData.expires_in) || 86400; // 24 horas por defecto
            const tokenType = nuevoTokenData.token_type || 'Bearer';
            const obtenidoEn = nuevoTokenData.obtenido_en || new Date().toISOString();

            const datosAGuardar = {
                access_token: tokenAceptado,
                token_type: tokenType,
                expires_in: expiresIn,
                obtenido_en: obtenidoEn
            };

            fs.writeFileSync(ruta, JSON.stringify(datosAGuardar, null, 2), 'utf-8');
            console.log(`[TecNMTokenManager] Token renovado exitosamente y guardado en: ${ruta}`);
            return true;
        } catch (error) {
            console.error('[TecNMTokenManager] Error al guardar nuevo token en token.json:', error.message);
            return false;
        }
    }

    /**
     * Evalúa si el token actual almacenado en token.json sigue siendo válido
     * considerando el campo obtenido_en, expires_in y el margen de 5 minutos.
     * 
     * @param {object} tokenData - Contenido parseado de token.json
     * @returns {boolean} True si sigue vigente y tiene más de 5 minutos de vida; False si ya expiró.
     */
    static esTokenValido(tokenData) {
        if (!tokenData) return false;

        const token = tokenData.access_token || tokenData.token;
        if (!token || typeof token !== 'string' || token.trim() === '') {
            return false;
        }

        // Si no tiene fecha de creación (obtenido_en), intentar inspeccionar el exp del JWT si es posible
        let fechaCreacionMs = tokenData.obtenido_en ? new Date(tokenData.obtenido_en).getTime() : NaN;
        const duracionSegundos = Number(tokenData.expires_in) || 86400;

        // Si obtenido_en no es fecha válida, intentar extraer la fecha del payload JWT
        if (isNaN(fechaCreacionMs)) {
            try {
                const partes = token.split('.');
                if (partes.length === 3) {
                    const payload = JSON.parse(Buffer.from(partes[1], 'base64').toString('utf-8'));
                    if (payload.exp) {
                        const tiempoRestante = (payload.exp * 1000) - Date.now();
                        return tiempoRestante > (this.MARGEN_SEGURIDAD_SEGUNDOS * 1000);
                    }
                    if (payload.iat) {
                        fechaCreacionMs = payload.iat * 1000;
                    }
                }
            } catch (_) { }
        }

        // Si aún así no tenemos fecha válida de creación, asumimos inválido para renovar
        if (isNaN(fechaCreacionMs)) {
            return false;
        }

        const ahoraMs = Date.now();
        const expiracionMs = fechaCreacionMs + (duracionSegundos * 1000);
        const margenSeguridadMs = this.MARGEN_SEGURIDAD_SEGUNDOS * 1000; // 5 minutos = 300,000 ms

        // El token es válido si el tiempo actual más el margen de 5 minutos no ha alcanzado la expiración
        const esValido = (ahoraMs + margenSeguridadMs) < expiracionMs;

        if (!esValido) {
            const segundosRestantes = Math.round((expiracionMs - ahoraMs) / 1000);
            console.log(`[TecNMTokenManager] Token próximo a expirar o expirado (segundos restantes: ${segundosRestantes}s, margen: ${this.MARGEN_SEGURIDAD_SEGUNDOS}s). Requiere renovación.`);
        }

        return esValido;
    }

    /**
     * Solicita un nuevo token a la API de OAuth del TecNM usando Client ID y Client Secret del .env.
     * Endpoint estándar: POST {{TECNM_AUTH_URL}}/oauth/token
     * @returns {Promise<string>} El nuevo access_token generado
     */
    static async solicitarNuevoToken() {
        const authUrl = process.env.TECNM_AUTH_URL || 'https://siga.chetumal.tecnm.mx';
        const oauthEndpoint = process.env.TECNM_OAUTH_URL || `${authUrl.replace(/\/+$/, '')}/oauth/token`;
        const clientId = process.env.TECNM_CLIENT_ID;
        const clientSecret = process.env.TECNM_CLIENT_SECRET;

        if (!clientId || !clientSecret) {
            throw new Error('Faltan las credenciales TECNM_CLIENT_ID o TECNM_CLIENT_SECRET en el archivo .env');
        }

        console.log(`[TecNMTokenManager] Solicitando nuevo token a: ${oauthEndpoint}`);

        // Construir payload estándar OAuth2 client_credentials
        const bodyPayload = {
            grant_type: 'client_credentials',
            client_id: clientId,
            client_secret: clientSecret
        };

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);

        try {
            const respuesta = await fetch(oauthEndpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                body: JSON.stringify(bodyPayload),
                signal: controller.signal
            });

            clearTimeout(timeoutId);

            if (!respuesta.ok) {
                let detalleError = `HTTP ${respuesta.status}`;
                try {
                    const errorJson = await respuesta.json();
                    detalleError += `: ${JSON.stringify(errorJson)}`;
                } catch (_) { }

                if (respuesta.status === 429) {
                    console.error('[TecNMTokenManager] ALERTA 429: Se ha superado el límite de 1 token por día calendario del TecNM.');
                }
                throw new Error(`Fallo al generar token OAuth del TecNM (${detalleError})`);
            }

            const data = await respuesta.json();
            const tokenRecibido = data.access_token || data.token;

            if (!tokenRecibido) {
                throw new Error('La respuesta de OAuth del TecNM no contenía access_token ni token.');
            }

            // Guardar en archivo token.json con la fecha actual
            this.guardarDatosToken({
                access_token: tokenRecibido,
                token_type: data.token_type || 'Bearer',
                expires_in: data.expires_in || 86400,
                obtenido_en: new Date().toISOString()
            });

            // Sincronizar automáticamente catálogos en segundo plano al renovar token diario
            try {
                const TecNMAuthService = require('./TecNMAuthService');
                // Alumnos
                TecNMAuthService.descargarYActualizarCacheAlumnos().catch(err => {
                    console.warn('[TecNMTokenManager] Advertencia en actualización de catálogo de alumnos:', err.message);
                });
                // Docentes
                TecNMAuthService.descargarYActualizarCacheDocentes().catch(err => {
                    console.warn('[TecNMTokenManager] Advertencia en actualización de catálogo de docentes:', err.message);
                });
            } catch (errHook) {
                console.warn('[TecNMTokenManager] No se pudo invocar la sincronización del catálogo:', errHook.message);
            }

            return tokenRecibido;
        } catch (error) {
            clearTimeout(timeoutId);
            throw error;
        }
    }

    /**
     * Obtiene un token válido.
     * Si el token en token.json es válido y le quedan más de 5 minutos de vida, lo retorna.
     * Si ya expiró o está por expirar, solicita uno nuevo, lo persiste y lo retorna.
     * 
     * @param {boolean} forzarRenovacion - Si es true, omite la validación de tiempo y solicita uno nuevo (usado en 401).
     * @returns {Promise<string>} Token de acceso Bearer listo para usar.
     */
    static async obtenerToken(forzarRenovacion = false) {
        const datosActuales = this.leerDatosToken();

        // Si no se fuerza la renovación y el token aún es válido, usarlo directamente
        if (!forzarRenovacion && this.esTokenValido(datosActuales)) {
            return datosActuales.access_token || datosActuales.token;
        }

        // Si expiró, está a punto de expirar o se forzó por 401:
        try {
            const nuevoToken = await this.solicitarNuevoToken();
            return nuevoToken;
        } catch (error) {
            console.error('[TecNMTokenManager] No se pudo renovar el token:', error.message);
            // Si la renovación falla (ej. sin internet o 429), retornar el token viejo como último intento
            if (datosActuales && (datosActuales.access_token || datosActuales.token)) {
                console.warn('[TecNMTokenManager] Usando token existente como contingencia.');
                return datosActuales.access_token || datosActuales.token;
            }
            throw error;
        }
    }
}

module.exports = TecNMTokenManager;
