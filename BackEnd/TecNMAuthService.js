/**
 * ============================================================================
 * TecNMAuthService.js - Servicio de Conexión y Autenticación con la API del TecNM
 * ============================================================================
 * Descripción:
 * Encapsula la comunicación HTTP con la API externa del TecNM para:
 * 1. Validar las credenciales de los estudiantes (matrícula y NIP).
 * 2. Descargar la lista masiva de alumnos (/api/dinamica/alumnos-ci) y guardarla
 *    en alumnos_cache.json como caché local rápido.
 * 3. Consultar alumnos por matrícula en el caché local, con fallback en vivo a la API.
 * ============================================================================
 */

require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });
const fs = require('fs');
const path = require('path');
const TecNMTokenManager = require('./TecNMTokenManager');

class TecNMAuthService {
    // Ruta del archivo de caché local para los alumnos de la API
    static RUTA_CACHE = path.resolve(__dirname, 'alumnos_cache.json');
    // Ruta del archivo de caché local para los docentes de la API
    static RUTA_CACHE_DOCENTES = path.resolve(__dirname, 'docentes_cache.json');

    /**
     * Obtiene el token de acceso delegando la lógica a TecNMTokenManager.
     * Soporta forzar renovación si se recibe un 401.
     * 
     * @param {boolean} forzarRenovacion - Si es true, solicita un token nuevo a OAuth.
     * @returns {Promise<string|null>} Token Bearer listo o null.
     */
    static async obtenerToken(forzarRenovacion = false) {
        try {
            return await TecNMTokenManager.obtenerToken(forzarRenovacion);
        } catch (error) {
            console.error('[TecNMAuthService] Error obteniendo token desde TecNMTokenManager:', error.message);
            return null;
        }
    }

    /**
     * REQUERIMIENTO DOCENTES: Descarga la lista completa de docentes desde la API del TecNM
     * (/api/dinamica/docentes-ci) y la almacena en el archivo local temporal 'docentes_cache.json'.
     *
     * @param {boolean} esReintento - Bandera interna para reintento único en caso de 401.
     * @returns {Promise<{success: boolean, total?: number, error?: string}>}
     */
    static async descargarYActualizarCacheDocentes(esReintento = false) {
        const apiUrl = process.env.TECNM_API_URL || 'https://apisii.chetumal.tecnm.mx';
        const urlEndpoint = `${apiUrl.replace(/\/+$/, '')}/api/dinamica/docentes-ci`;

        console.log(`[TecNMAuthService] Iniciando sincronización de catálogo de docentes desde: ${urlEndpoint}`);

        try {
            const token = await this.obtenerToken(esReintento);
            const headers = {
                'Accept': 'application/json'
            };
            if (token) {
                headers['Authorization'] = `Bearer ${token}`;
            }

            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 20000);

            const respuesta = await fetch(urlEndpoint, {
                method: 'GET',
                headers: headers,
                signal: controller.signal
            });

            clearTimeout(timeoutId);

            if (respuesta.status === 401 && !esReintento) {
                console.warn('[TecNMAuthService] HTTP 401 al descargar docentes. Forzando renovación de token...');
                return await this.descargarYActualizarCacheDocentes(true);
            }

            if (!respuesta.ok) {
                throw new Error(`API respondió con estado HTTP ${respuesta.status}`);
            }

            const data = await respuesta.json();
            const listaDocentes = Array.isArray(data) ? data : (data.data || data.docentes || []);

            fs.writeFileSync(this.RUTA_CACHE_DOCENTES, JSON.stringify(listaDocentes, null, 2), 'utf-8');
            console.log(`[TecNMAuthService] Caché de docentes actualizado con éxito. Total registros: ${listaDocentes.length}`);

            return {
                success: true,
                total: listaDocentes.length
            };

        } catch (error) {
            console.error('[TecNMAuthService] Error al actualizar caché de docentes:', error.message);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Formatea un texto a Capital Case / Nombre Propio legible (ej. "SISTEMAS Y COMPUTACION" -> "Sistemas y Computación")
     * @param {string} str - Texto a formatear
     * @returns {string} Texto formateado
     */
    static formatearNombrePropio(str) {
        if (!str || typeof str !== 'string') return '';
        return str
            .toLowerCase()
            .split(' ')
            .filter(Boolean)
            .map((palabra, index) => {
                // Dejar en minúsculas conectores cortos excepto si es la primera palabra
                const conectores = ['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'en'];
                if (index > 0 && conectores.includes(palabra)) {
                    return palabra;
                }
                return palabra.charAt(0).toUpperCase() + palabra.slice(1);
            })
            .join(' ');
    }

    /**
     * Obtiene la estructura agrupada de Departamentos y Docentes:
     * Si 'docentes_cache.json' no existe o está vacío, lo descarga primero de la API.
     * Retorna { departamentos: [...], docentes: [...] }
     * 
     * @returns {Promise<{departamentos: string[], docentes: object[]}>}
     */
    static async obtenerDocentesAgrupados() {
        // Verificar si el archivo de caché no existe o está vacío
        let necesitaDescarga = true;
        if (fs.existsSync(this.RUTA_CACHE_DOCENTES)) {
            try {
                const stats = fs.statSync(this.RUTA_CACHE_DOCENTES);
                if (stats.size > 2) {
                    necesitaDescarga = false;
                }
            } catch (_) { }
        }

        if (necesitaDescarga) {
            console.log('[TecNMAuthService] El archivo docentes_cache.json no existe o está vacío. Descargando de la API...');
            const resultado = await this.descargarYActualizarCacheDocentes();
            if (!resultado.success) {
                console.warn('[TecNMAuthService] No se pudo descargar docentes de la API, se continuará con lo disponible.');
            }
        }

        // Leer el archivo de caché
        let listaCruda = [];
        try {
            if (fs.existsSync(this.RUTA_CACHE_DOCENTES)) {
                const contenido = fs.readFileSync(this.RUTA_CACHE_DOCENTES, 'utf-8');
                listaCruda = JSON.parse(contenido);
            }
        } catch (errLectura) {
            console.error('[TecNMAuthService] Error leyendo docentes_cache.json:', errLectura.message);
        }

        const setDepartamentos = new Set();
        const docentesFormateados = [];

        listaCruda.forEach(item => {
            // Extraer el identificador único (RFC preferente o número de tarjeta)
            const idDocente = String(item.rfc || item.id || item.no_tarjeta || '').trim();
            if (!idDocente) return;

            // Extraer y normalizar el departamento
            let deptoCrudo = String(item.descripcion_area || item.departamento || 'Sin Departamento').trim();
            // Limpiar prefijo repetitivo "DEPARTAMENTO DE " si viene en mayúsculas
            deptoCrudo = deptoCrudo.replace(/^DEPARTAMENTO\s+DE\s+/i, '').trim();
            const deptoFinal = this.formatearNombrePropio(deptoCrudo);

            // Extraer y normalizar el nombre del docente
            const apellidos = String(item.apellidos_empleado || item.apellidos || '').trim();
            const nombres = String(item.nombre_empleado || item.nombre || '').trim();
            const nombreCompleto = (apellidos && nombres)
                ? `${apellidos} ${nombres}`
                : (item.nombre || item.nombre_completo || idDocente);

            setDepartamentos.add(deptoFinal);

            docentesFormateados.push({
                id: idDocente,
                nombre: nombreCompleto,
                departamento: deptoFinal,
                noTarjeta: item.no_tarjeta || '',
                correo: item.correo_electronico || ''
            });
        });

        // Ordenar alfabéticamente
        const departamentosOrdenados = Array.from(setDepartamentos).sort((a, b) => a.localeCompare(b, 'es'));
        docentesFormateados.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

        return {
            departamentos: departamentosOrdenados,
            docentes: docentesFormateados
        };
    }

    /**
     * REQUERIMIENTO 1: Descarga la lista completa de alumnos desde la API del TecNM
     * (/api/dinamica/alumnos-ci) y la almacena en el archivo local temporal 'alumnos_cache.json'.
     *
     * @param {boolean} esReintento - Bandera interna para reintento único en caso de 401.
     * @returns {Promise<{success: boolean, total?: number, error?: string}>}
     */
    static async descargarYActualizarCacheAlumnos(esReintento = false) {
        const apiUrl = process.env.TECNM_API_URL || 'https://apisii.chetumal.tecnm.mx';
        const urlEndpoint = `${apiUrl.replace(/\/+$/, '')}/api/dinamica/alumnos-ci`;

        console.log(`[TecNMAuthService] Iniciando sincronización de catálogo de alumnos desde: ${urlEndpoint}`);

        try {
            const token = await this.obtenerToken(esReintento);
            const headers = {
                'Accept': 'application/json'
            };
            if (token) {
                headers['Authorization'] = `Bearer ${token}`;
            }

            // Timeout de 25 segundos ya que son 27,000 registros
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 25000);

            const respuesta = await fetch(urlEndpoint, {
                method: 'GET',
                headers: headers,
                signal: controller.signal
            });

            clearTimeout(timeoutId);

            if (respuesta.status === 401 && !esReintento) {
                console.warn('[TecNMAuthService] HTTP 401 al descargar alumnos. Forzando renovación de token...');
                return await this.descargarYActualizarCacheAlumnos(true);
            }

            if (!respuesta.ok) {
                throw new Error(`API respondió con estado HTTP ${respuesta.status}`);
            }

            const data = await respuesta.json();
            // La API puede devolver un array directo o un objeto con lista/data
            const listaAlumnos = Array.isArray(data) ? data : (data.data || data.alumnos || []);

            // Guardar en el archivo alumnos_cache.json
            fs.writeFileSync(this.RUTA_CACHE, JSON.stringify(listaAlumnos, null, 2), 'utf-8');
            console.log(`[TecNMAuthService] Caché de alumnos actualizado con éxito. Total registros: ${listaAlumnos.length}`);

            return {
                success: true,
                total: listaAlumnos.length
            };

        } catch (error) {
            console.error('[TecNMAuthService] Error al actualizar caché de alumnos:', error.message);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Normaliza un objeto de alumno recibido desde la API o del caché
     * al formato uniforme que espera el sistema.
     * 
     * @param {object} raw - Registro crudo de alumno
     * @param {string} origen - Origen del dato ('Caché', 'API en vivo' o 'BD Local')
     * @returns {object} Alumno formateado
     */
    static normalizarAlumno(raw, origen) {
        if (!raw) return null;

        const noControl = String(raw.no_de_control || raw.noControl || raw.matricula || raw.nc || raw.numero_control || '').trim();
        const nombre = String(raw.nombre_alumno || raw.nombre || raw.nombres || '').trim();
        const primerApellido = String(raw.apellido_paterno || raw.primerApellido || raw.primer_apellido || '').trim();
        const segundoApellido = String(raw.apellido_materno || raw.segundoApellido || raw.segundo_apellido || '').trim();

        const nombreComp = raw.nombreCompleto || raw.nombre_completo ||
            [nombre, primerApellido, segundoApellido].filter(Boolean).join(' ') || noControl;

        const carrera = raw.nombre_carrera || raw.carrera || raw.carreraNombre || 'Carrera no especificada';
        const correoInstitucional = raw.correo_electronico || raw.correoInstitucional || raw.correo_institucional || raw.correo ||
            (noControl ? `${noControl}@chetumal.tecnm.mx` : '');

        return {
            noControl: noControl,
            nombreCompleto: nombreComp,
            nombre: nombre,
            primerApellido: primerApellido,
            segundoApellido: segundoApellido,
            carrera: carrera,
            correoInstitucional: correoInstitucional,
            origen: origen
        };
    }

    static _mapaAlumnosCache = null;
    static _mtimeCacheAlumnos = 0;

    /**
     * Obtiene o refresca el mapa en memoria de alumnos desde el archivo 'alumnos_cache.json'.
     * Evita parsear el archivo JSON de 8MB repetidamente en cada búsqueda.
     * 
     * @returns {Map<string, object>|null}
     */
    static _obtenerMapaAlumnosCache() {
        if (!fs.existsSync(this.RUTA_CACHE)) {
            return null;
        }
        try {
            const stats = fs.statSync(this.RUTA_CACHE);
            if (this._mapaAlumnosCache && this._mtimeCacheAlumnos === stats.mtimeMs) {
                return this._mapaAlumnosCache;
            }

            const contenido = fs.readFileSync(this.RUTA_CACHE, 'utf-8');
            const lista = JSON.parse(contenido);
            if (!Array.isArray(lista)) return null;

            const mapa = new Map();
            for (const item of lista) {
                const nc = String(item.no_de_control || item.noControl || item.matricula || item.nc || item.numero_control || '').trim().toLowerCase();
                if (nc) {
                    mapa.set(nc, item);
                }
            }

            this._mapaAlumnosCache = mapa;
            this._mtimeCacheAlumnos = stats.mtimeMs;
            return mapa;
        } catch (error) {
            console.error('[TecNMAuthService] Error cargando caché de alumnos en memoria:', error.message);
            return null;
        }
    }

    /**
     * Busca un alumno en el archivo local 'alumnos_cache.json'.
     * 
     * @param {string} matricula - Número de control
     * @returns {object|null} Alumno encontrado normalizado o null si no existe
     */
    static buscarEnCache(matricula) {
        try {
            const mapa = this._obtenerMapaAlumnosCache();
            if (!mapa) return null;

            const target = String(matricula).trim().toLowerCase();
            const encontrado = mapa.get(target);

            if (encontrado) {
                return this.normalizarAlumno(encontrado, 'Caché');
            }

            return null;
        } catch (error) {
            console.error('[TecNMAuthService] Error buscando en caché de alumnos:', error.message);
            return null;
        }
    }

    /**
     * Realiza una búsqueda en vivo en la API del TecNM cuando el alumno no se encuentra en el caché.
     * Intenta los endpoints dinámicos de consulta individual.
     * 
     * @param {string} matricula - Número de control
     * @param {boolean} esReintento - Bandera para 401
     * @returns {Promise<object|null>} Alumno encontrado o null
     */
    static async buscarEnApiEnVivo(matricula, esReintento = false) {
        const apiUrl = process.env.TECNM_API_URL || 'https://apisii.chetumal.tecnm.mx';
        const urlEndpoint = `${apiUrl.replace(/\/+$/, '')}/api/dinamica/alumnos-ci/${encodeURIComponent(matricula.trim())}`;

        try {
            const token = await this.obtenerToken(esReintento);
            const headers = { 'Accept': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 6000);

            const respuesta = await fetch(urlEndpoint, {
                method: 'GET',
                headers: headers,
                signal: controller.signal
            });

            clearTimeout(timeoutId);

            if (respuesta.status === 401 && !esReintento) {
                console.warn('[TecNMAuthService] HTTP 401 al consultar alumno en vivo. Renovando token...');
                return await this.buscarEnApiEnVivo(matricula, true);
            }

            if (respuesta.ok) {
                const data = await respuesta.json();
                const alumnoRaw = data.data || data;
                if (alumnoRaw && (alumnoRaw.noControl || alumnoRaw.matricula || alumnoRaw.nombre)) {
                    return this.normalizarAlumno(alumnoRaw, 'API en vivo');
                }
            }

            return null;
        } catch (error) {
            console.warn(`[TecNMAuthService] Fallo consulta en vivo a API para ${matricula}:`, error.message);
            return null;
        }
    }

    /**
     * Realiza la petición de login hacia la API externa del TecNM.
     * Implementa manejo de error 401 con reintento único forzando renovación de token.
     * 
     * @param {string} matricula - Número de control del estudiante
     * @param {string} nip - NIP o contraseña del estudiante
     * @param {boolean} esReintento - Bandera interna para limitar a 1 solo reintento
     * @param {boolean} forzarRenovacionToken - Solo true cuando el 401 fue por token rechazado
     * @returns {Promise<{success: boolean, data?: object, status?: number, error?: string}>}
     */
    static async login(matricula, nip, esReintento = false, forzarRenovacionToken = false) {
        const apiUrl = process.env.TECNM_API_URL || 'https://apisii.chetumal.tecnm.mx';
        const urlEndpoint = `${apiUrl.replace(/\/+$/, '')}/api/auth/login`;

        // 1. Obtener el token validado por TecNMTokenManager
        const token = await this.obtenerToken(forzarRenovacionToken);
        const headers = {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        };

        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const bodyData = {
            usuario: String(matricula).trim(),
            password: String(nip).trim()
        };

        try {
            // Configurar timeout de 8 segundos para evitar bloquear el servidor si la API tarda
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 8000);

            const respuesta = await fetch(urlEndpoint, {
                method: 'POST',
                headers: headers,
                body: JSON.stringify(bodyData),
                signal: controller.signal
            });

            clearTimeout(timeoutId);

            const status = respuesta.status;

            // Leer el cuerpo una sola vez para poder distinguir el tipo de error
            let cuerpoTexto = '';
            try { cuerpoTexto = await respuesta.text(); } catch (_) { }
            let cuerpoJson = null;
            try { cuerpoJson = cuerpoTexto ? JSON.parse(cuerpoTexto) : null; } catch (_) { }
            const textoError = `${(cuerpoJson && (cuerpoJson.error || cuerpoJson.message || cuerpoJson.mensaje)) || ''} ${cuerpoTexto}`;

            // Un 401 puede significar dos cosas muy distintas:
            //   a) El token Bearer fue rechazado/expirado -> SÍ renovar token y reintentar una vez.
            //   b) Las credenciales (matrícula/NIP) son incorrectas -> NO renovar token (evita el 429).
            const esErrorDeToken = status === 401 &&
                /no autorizado|token de autenticaci[oó]n|unauthenticated|token.*(inv[aá]lid|expir)/i.test(textoError);

            if (esErrorDeToken && !esReintento) {
                console.warn('[TecNMAuthService] Token rechazado (401). Forzando renovación de token y reintentando...');
                return await this.login(matricula, nip, true, true);
            }

            // Ante errores 5xx del TecNM (p. ej. "Error interno al autenticar contra el SII"),
            // reintentar una vez por si es un fallo transitorio del SII (SIN renovar token).
            if (status >= 500 && !esReintento) {
                console.warn(`[TecNMAuthService] API TecNM respondió ${status}. Reintentando una vez...`);
                await new Promise((r) => setTimeout(r, 600));
                return await this.login(matricula, nip, true, false);
            }

            if (status === 200 && cuerpoJson) {
                return {
                    success: true,
                    status: 200,
                    data: cuerpoJson
                };
            }

            let mensajeError = `API TecNM respondió con código HTTP ${status}`;
            if (cuerpoJson && (cuerpoJson.mensaje || cuerpoJson.message || cuerpoJson.error)) {
                mensajeError += `: ${cuerpoJson.mensaje || cuerpoJson.message || cuerpoJson.error}`;
            } else if (cuerpoTexto) {
                mensajeError += `: ${cuerpoTexto.slice(0, 500)}`;
            }

            return {
                success: false,
                status: status,
                error: mensajeError,
                respuesta: cuerpoTexto ? cuerpoTexto.slice(0, 1000) : null,
                esErrorCredenciales: status === 401 && !esErrorDeToken,
                esErrorServidor: status >= 500
            };

        } catch (error) {
            // Manejo de errores de red (timeout, ECONNREFUSED, ENOTFOUND, etc.)
            const esTimeout = error.name === 'AbortError';
            const mensaje = esTimeout ? 'Timeout al conectar con la API TecNM' : error.message;

            return {
                success: false,
                status: esTimeout ? 504 : 503,
                error: mensaje
            };
        }
    }

    /**
     * REQUERIMIENTO LOGIN DOCENTES:
     * Realiza la petición de autenticación de docentes hacia la API externa del TecNM.
     * Endpoint: POST https://apisii.chetumal.tecnm.mx/api/auth/login
     * Payload: { "usuario": identificador, "password": password }
     *
     * @param {string} identificador - RFC o correo institucional del docente
     * @param {string} password - Contraseña institucional del docente
     * @param {boolean} esReintento - Bandera interna para limitar a 1 reintento
     * @param {boolean} forzarRenovacionToken - Solo true cuando el 401 fue por token rechazado
     * @returns {Promise<{success: boolean, data?: object, status?: number, error?: string}>}
     */
    static async loginDocente(identificador, password, esReintento = false, forzarRenovacionToken = false) {
        const apiUrl = process.env.TECNM_API_URL || 'https://apisii.chetumal.tecnm.mx';
        const urlEndpoint = `${apiUrl.replace(/\/+$/, '')}/api/auth/login`;

        // 1. Obtener el token validado por TecNMTokenManager
        const token = await this.obtenerToken(forzarRenovacionToken);
        const headers = {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        };

        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const bodyData = {
            usuario: String(identificador).trim(),
            password: String(password).trim()
        };

        try {
            // Configurar timeout de 8 segundos para evitar colgar el servidor
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 8000);

            const respuesta = await fetch(urlEndpoint, {
                method: 'POST',
                headers: headers,
                body: JSON.stringify(bodyData),
                signal: controller.signal
            });

            clearTimeout(timeoutId);

            const status = respuesta.status;

            // Leer el cuerpo una sola vez para poder distinguir el tipo de error
            let cuerpoTexto = '';
            try { cuerpoTexto = await respuesta.text(); } catch (_) { }
            let cuerpoJson = null;
            try { cuerpoJson = cuerpoTexto ? JSON.parse(cuerpoTexto) : null; } catch (_) { }
            const textoError = `${(cuerpoJson && (cuerpoJson.error || cuerpoJson.message || cuerpoJson.mensaje)) || ''} ${cuerpoTexto}`;

            // Solo renovar token si el 401 indica un problema del token, no credenciales inválidas
            const esErrorDeToken = status === 401 &&
                /no autorizado|token de autenticaci[oó]n|unauthenticated|token.*(inv[aá]lid|expir)/i.test(textoError);

            if (esErrorDeToken && !esReintento) {
                console.warn('[TecNMAuthService] Token rechazado al autenticar docente. Forzando renovación y reintentando...');
                return await this.loginDocente(identificador, password, true, true);
            }

            // Reintento único ante errores 5xx (fallos transitorios del SII), SIN renovar token
            if (status >= 500 && !esReintento) {
                console.warn(`[TecNMAuthService] API TecNM respondió ${status} (docente). Reintentando una vez...`);
                await new Promise((r) => setTimeout(r, 600));
                return await this.loginDocente(identificador, password, true, false);
            }

            if (status === 200 && cuerpoJson) {
                return {
                    success: true,
                    status: 200,
                    data: cuerpoJson
                };
            }

            let mensajeError = `API TecNM respondió con código HTTP ${status}`;
            if (cuerpoJson && (cuerpoJson.mensaje || cuerpoJson.message || cuerpoJson.error)) {
                mensajeError += `: ${cuerpoJson.mensaje || cuerpoJson.message || cuerpoJson.error}`;
            } else if (cuerpoTexto) {
                mensajeError += `: ${cuerpoTexto.slice(0, 500)}`;
            }

            return {
                success: false,
                status: status,
                error: mensajeError,
                respuesta: cuerpoTexto ? cuerpoTexto.slice(0, 1000) : null,
                esErrorCredenciales: status === 401 && !esErrorDeToken,
                esErrorServidor: status >= 500
            };

        } catch (error) {
            const esTimeout = error.name === 'AbortError';
            const mensaje = esTimeout ? 'Timeout al conectar con la API TecNM para docentes' : error.message;

            return {
                success: false,
                status: esTimeout ? 504 : 503,
                error: mensaje
            };
        }
    }
}

module.exports = TecNMAuthService;
