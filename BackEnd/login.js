// Polyfill de Promise.withResolvers para compatibilidad con versiones previas de Node.js
if (!Promise.withResolvers) {
    Promise.withResolvers = function () {
        let resolve, reject;
        const promise = new Promise((res, rej) => {
            resolve = res;
            reject = rej;
        });
        return { promise, resolve, reject };
    };
}

require('dotenv').config();
const express = require('express');
const sql = require('mssql');
const crypto = require('crypto'); // Módulo nativo para SHA-256
const jwt = require('jsonwebtoken');
const rutasAdmin = require('./admin');
const busquedaRouter = require('./busqueda');
const usuariosRouter = require('./usuarios');
const TecNMAuthService = require('./TecNMAuthService');

const app = express();
app.use(express.json());

// Middleware nativo de CORS para permitir peticiones desde el FrontEnd sin paquetes externos
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

// Servir la carpeta 'uploads' para permitir leer y descargar los PDFs de titulación
const path = require('path');
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Configuración de la base de datos protegida mediante variables de entorno (.env)
const dbPassword = process.env.DB_PASSWORD;

// Configuración de conexión a SQL Server
const dbConfig = {
    server: process.env.DB_SERVER || '127.0.0.1',
    port: parseInt(process.env.DB_PORT, 10) || 1433,
    database: process.env.DB_NAME || 'Repositorio',
    user: process.env.DB_USER || 'sa',
    password: dbPassword,
    options: {
        encrypt: false,
        trustServerCertificate: true
    }
};

// Clave secreta para firmar el token JWT
const JWT_SECRET = process.env.JWT_SECRET || 'clave_secreta_repositorio_tec_2026';

// Ruta de prueba básica
app.get('/', (req, res) => {
    res.send('¡El servidor del Repositorio Institucional está funcionando!');
});

// =========================================================================
// MIDDLEWARES DE AUTENTICACIÓN Y AUTORIZACIÓN POR ROL (ACTIVIDAD 14)
// =========================================================================

// 1. Verificar autenticación mediante JWT
const verificarToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Formato: "Bearer TOKEN"

    if (!token) {
        return res.status(401).json({ mensaje: 'Acceso denegado. No se proporcionó un token de autenticación.' });
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.usuario = decoded; // Adjunta idUsuario, correo, rol y nombreRol al request
        next();
    } catch (error) {
        return res.status(403).json({ mensaje: 'Token inválido o expirado.' });
    }
};

// 2. Control de acceso según código de rol (ACT-01 a ACT-06)
const permitirRoles = (...rolesPermitidos) => {
    return (req, res, next) => {
        if (!req.usuario || !rolesPermitidos.includes(req.usuario.rol)) {
            return res.status(403).json({
                mensaje: `Acceso denegado. Tu rol ('${req.usuario ? req.usuario.rol : 'Desconocido'}') no tiene permisos para realizar esta acción.`
            });
        }
        next();
    };
};

// ==========================================
// ENDPOINT DE LOGIN (/api/auth/login)
// ==========================================
app.post('/api/auth/login', async (req, res) => {
    // Recibir identificador (correo, matrícula o RFC), contraseña y rol opcional
    const { correo, contraseña, rol } = req.body;

    if (!correo || !contraseña) {
        return res.status(400).json({ mensaje: 'Faltan el identificador institucional y la contraseña' });
    }

    // Normalizar el rol solicitado: 'alumno' (default), 'docente' o 'admin'
    const rolSolicitado = String(rol || 'alumno').trim().toLowerCase();
    // API externa del TecNM deshabilitada por completo.
    // Los bloques de la API se conservan como legado oculto, pero nunca se ejecutan.
    const usarApiAuth = false;

    // Diagnóstico: guarda lo que responda la API del TecNM para devolverlo en la respuesta
    let diagnosticoApi = null;
    // Indica si la API del TecNM falló por error de servidor/red (para diferenciarlo de credenciales inválidas)
    let apiNoDisponible = false;

    // -------------------------------------------------------------------------
    // 1. ROL ALUMNO: AUTENTICACIÓN CON API TECNM Y FALLBACK A BD LOCAL
    // -------------------------------------------------------------------------
    if (rolSolicitado === 'alumno' && usarApiAuth) {
        try {
            // Normalizar el identificador institucional. El frontend suele enviar
            // "matricula@chetumal.tecnm.mx"; el SII acepta la matrícula (número de
            // control) o el correo institucional completo.
            const entrada = String(correo).trim();
            const [localPart = '', dominio = ''] = entrada.split('@');
            // El correo institucional del TecNM suele llevar prefijo 'l' antes de la
            // matrícula (ej. l20390693@chetumal.tecnm.mx); el SII espera solo los dígitos.
            const localSinPrefijo = localPart.replace(/^l(?=\d)/i, '');
            const esMatriculaNumerica = /^\d+$/.test(localSinPrefijo);

            // Matrícula limpia para la BD local (tabla estudiantes.noControl)
            const matricula = esMatriculaNumerica ? localSinPrefijo : localPart;

            // Identificador a enviar al SII: número de control si es numérico;
            // correo completo si es un correo institucional no numérico.
            const identificadorApi = esMatriculaNumerica
                ? localSinPrefijo
                : (dominio ? entrada : localPart);

            const nip = String(contraseña).trim();

            // Intentar validación de credenciales contra la API del TecNM
            const resultadoApi = await TecNMAuthService.login(identificadorApi, nip);

            // Si la API devuelve Status 200 y el resultado es exitoso
            if (resultadoApi.success && resultadoApi.status === 200) {
                const apiData = resultadoApi.data || {};
                const tipoAlumno = String(apiData.tipo || '').trim().toLowerCase();
                const tiposAlumno = ['', 'alumno', 'alumnos', 'alumna', 'estudiante', 'student'];
                const tiposDocente = ['docente', 'profesor', 'maestro', 'teacher', 'asesor'];

                // Aceptar 'alumno' y variantes; si la API no envía 'tipo', se asume el rol solicitado.
                if (tiposAlumno.includes(tipoAlumno)) {
                    const infoAlumno = apiData.data || {};
                    const correoInstitucional = infoAlumno.correo_institucional || `${matricula}@chetumal.tecnm.mx`;
                    const nombreCompleto = infoAlumno.nombre_completo || infoAlumno.nombre || matricula;

                    // Mapeo de propiedades de la API
                    const carreraApi = (infoAlumno.carrera !== undefined && infoAlumno.carrera !== null && String(infoAlumno.carrera).trim() !== '')
                        ? String(infoAlumno.carrera).trim()
                        : (infoAlumno.nombre_carrera ? String(infoAlumno.nombre_carrera).trim() : 'N/A');

                    const fechaNacimientoApiRaw = (infoAlumno.fecha_nacimiento !== undefined && infoAlumno.fecha_nacimiento !== null && String(infoAlumno.fecha_nacimiento).trim() !== '')
                        ? String(infoAlumno.fecha_nacimiento).trim()
                        : (infoAlumno.fechaNacimiento ? String(infoAlumno.fechaNacimiento).trim() : 'N/A');

                    let pool = await sql.connect(dbConfig);

                    // Buscar si el usuario ya existe en la base de datos local
                    let consultaUsuario = await pool.request()
                        .input('correo', sql.VarChar, correoInstitucional)
                        .query(`
                            SELECT u.idUsuario, u.correoInstitucional, u.estado, r.codigo as codigoRol, r.nombre as nombreRol
                            FROM usuarios u
                            INNER JOIN roles r ON u.idRol = r.idRol
                            WHERE u.correoInstitucional = @correo
                        `);

                    let usuarioLocal = consultaUsuario.recordset[0];

                    // Si no existe localmente, registrarlo automáticamente con rol Estudiante (ACT-01)
                    if (!usuarioLocal) {
                        const hashContrasena = crypto.createHash('sha256').update(nip).digest('hex');
                        const insertUsuario = await pool.request()
                            .input('correo', sql.NVarChar(150), correoInstitucional)
                            .input('hash', sql.NVarChar(255), hashContrasena)
                            .query(`
                                INSERT INTO usuarios (correoInstitucional, contrasenaHash, idRol, estado, fechaCreacion)
                                VALUES (@correo, @hash, 1, N'Activo', GETDATE());
                                SELECT CONVERT(INT, SCOPE_IDENTITY()) AS idUsuario;
                            `);

                        const nuevoIdUsuario = insertUsuario.recordset[0].idUsuario;

                        usuarioLocal = {
                            idUsuario: nuevoIdUsuario,
                            correoInstitucional: correoInstitucional,
                            codigoRol: 'ACT-01',
                            nombreRol: 'Estudiante',
                            estado: 'Activo'
                        };
                    }

                    // Sincronizar datos del estudiante en la base de datos local
                    try {
                        let idCarreraMapeado = null;
                        if (carreraApi && carreraApi !== 'N/A') {
                            const busquedaCarrera = await pool.request()
                                .input('carreraNombre', sql.NVarChar(150), `%${carreraApi}%`)
                                .query(`
                                    SELECT TOP 1 idCarrera 
                                    FROM carreras 
                                    WHERE nombreLargo LIKE @carreraNombre OR nombreCorto LIKE @carreraNombre
                                `);
                            if (busquedaCarrera.recordset.length > 0) {
                                idCarreraMapeado = busquedaCarrera.recordset[0].idCarrera;
                            }
                        }

                        const partesNombre = nombreCompleto.split(' ');
                        const nombrePila = partesNombre[0] || 'Estudiante';
                        const primerAp = partesNombre[1] || 'TecNM';
                        const fechaParaBd = (fechaNacimientoApiRaw && fechaNacimientoApiRaw !== 'N/A' && !isNaN(Date.parse(fechaNacimientoApiRaw)))
                            ? fechaNacimientoApiRaw.split('T')[0]
                            : null;

                        await pool.request()
                            .input('noControl', sql.NVarChar(20), matricula)
                            .input('idUsuario', sql.Int, usuarioLocal.idUsuario)
                            .input('nombre', sql.NVarChar(80), nombrePila)
                            .input('primerApellido', sql.NVarChar(80), primerAp)
                            .input('correo', sql.NVarChar(150), correoInstitucional)
                            .input('fechaNacimiento', sql.VarChar(20), fechaParaBd)
                            .input('idCarrera', sql.Int, idCarreraMapeado || 1)
                            .query(`
                                IF NOT EXISTS (SELECT 1 FROM estudiantes WHERE noControl = @noControl)
                                BEGIN
                                    INSERT INTO estudiantes (noControl, idUsuario, nombre, primerApellido, correoInstitucional, idCarrera, fechaNacimiento)
                                    VALUES (@noControl, @idUsuario, @nombre, @primerApellido, @correo, @idCarrera, TRY_CONVERT(DATE, @fechaNacimiento));
                                END
                                ELSE
                                BEGIN
                                    UPDATE estudiantes 
                                    SET idUsuario = @idUsuario,
                                        correoInstitucional = @correo,
                                        fechaNacimiento = CASE WHEN @fechaNacimiento IS NOT NULL THEN TRY_CONVERT(DATE, @fechaNacimiento) ELSE fechaNacimiento END,
                                        idCarrera = CASE WHEN @idCarrera IS NOT NULL THEN @idCarrera ELSE idCarrera END
                                    WHERE noControl = @noControl;
                                END
                            `);
                    } catch (errPerfil) {
                        console.warn('[API Auth] No se pudo sincronizar el registro en estudiantes:', errPerfil.message);
                    }

                    // Generar Token JWT del sistema Repositorio
                    const token = jwt.sign(
                        { 
                            idUsuario: usuarioLocal.idUsuario, 
                            correo: usuarioLocal.correoInstitucional, 
                            rol: usuarioLocal.codigoRol || 'ACT-01',
                            nombreRol: usuarioLocal.nombreRol || 'Estudiante',
                            origen: 'API_TECNM',
                            carrera: carreraApi,
                            fechaNacimiento: fechaNacimientoApiRaw
                        }, 
                        JWT_SECRET, 
                        { expiresIn: '2h' }
                    );

                    // Registrar evento en la bitácora del sistema
                    try {
                        await pool.request()
                            .input('idUsuario', sql.Int, usuarioLocal.idUsuario)
                            .input('accion', sql.VarChar, 'LOGIN_API_TECNM')
                            .input('tablaAfectada', sql.VarChar, 'sesiones')
                            .input('detalle', sql.VarChar, `Inicio de sesión exitoso vía API TecNM para alumno ${matricula}`)
                            .query(`
                                INSERT INTO logsSistema (idUsuario, accion, tablaAfectada, detalle, fechaEvento) 
                                VALUES (@idUsuario, @accion, @tablaAfectada, @detalle, GETDATE())
                            `);
                    } catch (_) { }

                    return res.status(200).json({
                        mensaje: 'Login exitoso vía API TecNM',
                        token: token,
                        origen: 'API_TECNM',
                        usuario: {
                            idUsuario: usuarioLocal.idUsuario,
                            correo: usuarioLocal.correoInstitucional,
                            nombre: nombreCompleto,
                            matricula: matricula,
                            carrera: carreraApi,
                            fechaNacimiento: fechaNacimientoApiRaw,
                            rolCodigo: usuarioLocal.codigoRol || 'ACT-01',
                            rolNombre: usuarioLocal.nombreRol || 'Estudiante'
                        }
                    });
                }

                // La API autenticó (200) pero no es un alumno: NO caer a la BD local (evita doble verificación)
                diagnosticoApi = {
                    etapa: 'API TecNM (alumno)',
                    status: 200,
                    error: `Tipo de usuario devuelto por la API: '${apiData.tipo || 'vacío'}'`,
                    respuesta: JSON.stringify(resultadoApi.data).slice(0, 1000)
                };
                if (tiposDocente.includes(tipoAlumno)) {
                    return res.status(403).json({
                        mensaje: 'Las credenciales son válidas pero corresponden a un docente, no a un alumno.',
                        diagnosticoApi
                    });
                }
                return res.status(502).json({
                    mensaje: `La API del TecNM autenticó correctamente pero devolvió un tipo de usuario no reconocido ('${apiData.tipo || 'vacío'}').`,
                    diagnosticoApi
                });
            } else {
                diagnosticoApi = {
                    etapa: 'API TecNM (alumno)',
                    status: resultadoApi.status ?? null,
                    error: resultadoApi.error || null,
                    respuesta: resultadoApi.respuesta || null
                };
                apiNoDisponible = Boolean(resultadoApi.esErrorServidor) || Number(resultadoApi.status) >= 500;
                console.log(`[Autenticación Alumnos] Respuesta no satisfactoria de la API (${resultadoApi.status}). Fallo en API, usando BD local. Detalle:`, resultadoApi.error || resultadoApi.respuesta);
            }
        } catch (errorApi) {
            diagnosticoApi = { etapa: 'API TecNM (alumno) - excepción', error: errorApi.message };
            apiNoDisponible = true;
            console.log("Fallo en API de alumnos, usando BD local:", errorApi.message);
        }
    }

    // -------------------------------------------------------------------------
    // 2. ROL DOCENTE: AUTENTICACIÓN CON API TECNM Y FALLBACK A BD LOCAL
    // -------------------------------------------------------------------------
    if (rolSolicitado === 'docente' && usarApiAuth) {
        try {
            // El docente puede identificarse por RFC o por correo institucional.
            const entradaDocente = String(correo).trim();
            const rfcDocente = entradaDocente.split('@')[0].trim();
            const passwordDocente = String(contraseña).trim();

            console.log(`[Autenticación Docentes] Intentando login en API TecNM para: ${entradaDocente}`);

            // Llamada al método loginDocente en TecNMAuthService (envía el correo completo si lo usan)
            const resultadoDocenteApi = await TecNMAuthService.loginDocente(entradaDocente, passwordDocente);

            // Si la API responde con éxito (200) y el tipo devuelto es 'docente'
            if (resultadoDocenteApi.success && resultadoDocenteApi.status === 200) {
                const apiData = resultadoDocenteApi.data || {};
                const tipoUsuario = String(apiData.tipo || '').trim().toLowerCase();
                const tiposDocente = ['', 'docente', 'profesor', 'maestro', 'teacher', 'asesor'];
                const tiposAlumno = ['alumno', 'alumnos', 'alumna', 'estudiante', 'student'];

                // Aceptar 'docente' y variantes; si la API no envía 'tipo', se asume el rol solicitado.
                if (tiposDocente.includes(tipoUsuario)) {
                    const infoDocente = apiData.data || {};
                    const correoDocente = infoDocente.correo_institucional || 
                                          infoDocente.correo_electronico || 
                                          `${rfcDocente.toLowerCase()}@chetumal.tecnm.mx`;
                    const nombreCompleto = infoDocente.nombre_completo || 
                                           infoDocente.nombre || 
                                           `${infoDocente.nombre_empleado || ''} ${infoDocente.apellidos_empleado || ''}`.trim() || 
                                           rfcDocente;

                    let pool = await sql.connect(dbConfig);

                    // Buscar o crear la cuenta en la tabla local usuarios con rol Docente (ACT-02)
                    let consultaUsuario = await pool.request()
                        .input('correo', sql.VarChar, correoDocente)
                        .query(`
                            SELECT u.idUsuario, u.correoInstitucional, u.estado, r.codigo as codigoRol, r.nombre as nombreRol
                            FROM usuarios u
                            INNER JOIN roles r ON u.idRol = r.idRol
                            WHERE u.correoInstitucional = @correo
                        `);

                    let usuarioLocal = consultaUsuario.recordset[0];

                    if (!usuarioLocal) {
                        const hashContrasena = crypto.createHash('sha256').update(passwordDocente).digest('hex');
                        const insertUsuario = await pool.request()
                            .input('correo', sql.NVarChar(150), correoDocente)
                            .input('hash', sql.NVarChar(255), hashContrasena)
                            .query(`
                                INSERT INTO usuarios (correoInstitucional, contrasenaHash, idRol, estado, fechaCreacion)
                                VALUES (@correo, @hash, 2, N'Activo', GETDATE());
                                SELECT CONVERT(INT, SCOPE_IDENTITY()) AS idUsuario;
                            `);

                        const nuevoIdUsuario = insertUsuario.recordset[0].idUsuario;

                        usuarioLocal = {
                            idUsuario: nuevoIdUsuario,
                            correoInstitucional: correoDocente,
                            codigoRol: 'ACT-02',
                            nombreRol: 'Docente / Asesor',
                            estado: 'Activo'
                        };
                    }

                    // Sincronizar registro en la tabla 'asesores'
                    try {
                        const partes = nombreCompleto.split(' ');
                        const nombrePila = partes[0] || 'Docente';
                        const primerAp = partes[1] || 'TecNM';

                        await pool.request()
                            .input('idUsuario', sql.Int, usuarioLocal.idUsuario)
                            .input('nombre', sql.NVarChar(80), nombrePila)
                            .input('primerApellido', sql.NVarChar(80), primerAp)
                            .input('correo', sql.NVarChar(150), correoDocente)
                            .query(`
                                IF NOT EXISTS (SELECT 1 FROM asesores WHERE correoInstitucional = @correo OR idUsuario = @idUsuario)
                                BEGIN
                                    INSERT INTO asesores (idUsuario, nombre, primerApellido, correoInstitucional, idDepartamento, idEspecialidad, idNivel)
                                    VALUES (@idUsuario, @nombre, @primerApellido, @correo, 1, 1, 1);
                                END
                                ELSE
                                BEGIN
                                    UPDATE asesores 
                                    SET idUsuario = @idUsuario 
                                    WHERE correoInstitucional = @correo;
                                END
                            `);
                    } catch (errAsesor) {
                        console.warn('[API Auth Docentes] Advertencia al sincronizar tabla asesores:', errAsesor.message);
                    }

                    // Generar Token JWT para el docente
                    const token = jwt.sign(
                        {
                            idUsuario: usuarioLocal.idUsuario,
                            correo: usuarioLocal.correoInstitucional,
                            rol: usuarioLocal.codigoRol || 'ACT-02',
                            nombreRol: usuarioLocal.nombreRol || 'Docente / Asesor',
                            origen: 'API_TECNM_DOCENTE',
                            rfc: rfcDocente
                        },
                        JWT_SECRET,
                        { expiresIn: '2h' }
                    );

                    // Registrar evento en bitácora
                    try {
                        await pool.request()
                            .input('idUsuario', sql.Int, usuarioLocal.idUsuario)
                            .input('accion', sql.VarChar, 'LOGIN_API_DOCENTE')
                            .input('tablaAfectada', sql.VarChar, 'sesiones')
                            .input('detalle', sql.VarChar, `Inicio de sesión exitoso vía API TecNM para docente ${rfcDocente}`)
                            .query(`
                                INSERT INTO logsSistema (idUsuario, accion, tablaAfectada, detalle, fechaEvento) 
                                VALUES (@idUsuario, @accion, @tablaAfectada, @detalle, GETDATE())
                            `);
                    } catch (_) { }

                    return res.status(200).json({
                        mensaje: 'Login de docente exitoso vía API TecNM',
                        token: token,
                        origen: 'API_TECNM_DOCENTE',
                        usuario: {
                            idUsuario: usuarioLocal.idUsuario,
                            correo: usuarioLocal.correoInstitucional,
                            nombre: nombreCompleto,
                            rfc: rfcDocente,
                            rolCodigo: usuarioLocal.codigoRol || 'ACT-02',
                            rolNombre: usuarioLocal.nombreRol || 'Docente / Asesor'
                        }
                    });
                }

                // La API autenticó (200) pero no es docente: NO caer a la BD local (evita doble verificación)
                diagnosticoApi = {
                    etapa: 'API TecNM (docente)',
                    status: 200,
                    error: `Tipo de usuario devuelto por la API: '${apiData.tipo || 'vacío'}'`,
                    respuesta: JSON.stringify(resultadoDocenteApi.data).slice(0, 1000)
                };
                if (tiposAlumno.includes(tipoUsuario)) {
                    return res.status(403).json({
                        mensaje: 'Las credenciales son válidas pero corresponden a un alumno, no a un docente.',
                        diagnosticoApi
                    });
                }
                return res.status(502).json({
                    mensaje: `La API del TecNM autenticó correctamente pero devolvió un tipo de usuario no reconocido ('${apiData.tipo || 'vacío'}').`,
                    diagnosticoApi
                });
            } else {
                // Requerimiento: Si la API responde con error, mostrar log y continuar a BD local
                diagnosticoApi = {
                    etapa: 'API TecNM (docente)',
                    status: resultadoDocenteApi.status ?? null,
                    error: resultadoDocenteApi.error || null,
                    respuesta: resultadoDocenteApi.respuesta || null
                };
                apiNoDisponible = Boolean(resultadoDocenteApi.esErrorServidor) || Number(resultadoDocenteApi.status) >= 500;
                console.log("Fallo en API de docentes, usando BD local. Detalle:", resultadoDocenteApi.error || resultadoDocenteApi.respuesta);
            }
        } catch (errorDocenteApi) {
            // Requerimiento: Si la llamada a la API falla por timeout o error de red, NO lanzar error fatal
            diagnosticoApi = { etapa: 'API TecNM (docente) - excepción', error: errorDocenteApi.message };
            apiNoDisponible = true;
            console.log("Fallo en API de docentes, usando BD local:", errorDocenteApi.message);
        }
    }

    // -------------------------------------------------------------------------
    // 3. VALIDACIÓN LOCAL CON BASE DE DATOS (RESPALDO / FALLBACK / ADMIN)
    // -------------------------------------------------------------------------
    try {
        let pool = await sql.connect(dbConfig);

        // Limpiar identificador ingresado para consultar la base de datos local
        let correoBusqueda = String(correo).trim();
        const parteLocal = correoBusqueda.split('@')[0].trim();
        const matriculaBusqueda = parteLocal.replace(/^l(?=\d)/i, '');
        const pareceMatricula = /^\d+$/.test(matriculaBusqueda);

        // 1) Búsqueda directa por correo institucional
        let consultaUsuarioLocal = await pool.request()
            .input('correoExacto', sql.NVarChar(150), correoBusqueda)
            .input('correoPrefijo', sql.NVarChar(150), `${correoBusqueda}%`)
            .query(`
                SELECT u.idUsuario, u.correoInstitucional, u.contrasenaHash, u.estado, r.codigo as codigoRol, r.nombre as nombreRol
                FROM usuarios u
                INNER JOIN roles r ON u.idRol = r.idRol
                WHERE u.correoInstitucional = @correoExacto 
                   OR u.correoInstitucional LIKE @correoPrefijo
            `);

        // 2) Alumno: buscar por matrícula aunque el correo local tenga el prefijo "l"
        if (consultaUsuarioLocal.recordset.length === 0 && rolSolicitado === 'alumno' && pareceMatricula) {
            consultaUsuarioLocal = await pool.request()
                .input('matricula', sql.NVarChar(20), matriculaBusqueda)
                .query(`
                    SELECT u.idUsuario, u.correoInstitucional, u.contrasenaHash, u.estado, r.codigo as codigoRol, r.nombre as nombreRol
                    FROM estudiantes e
                    INNER JOIN usuarios u ON e.idUsuario = u.idUsuario
                    INNER JOIN roles r ON u.idRol = r.idRol
                    WHERE e.noControl = @matricula
                       OR e.correoInstitucional = @matricula
                       OR e.correoInstitucional LIKE 'l' + @matricula + '@%'
                       OR e.correoInstitucional = @matricula + '@chetumal.tecnm.mx'
                `);
        }

        // 3) Docente: buscar por RFC (columna rfc) o por correo institucional
        if (consultaUsuarioLocal.recordset.length === 0 && rolSolicitado === 'docente') {
            let tieneRfc = false;
            try {
                const columnaRfc = await pool.request().query("SELECT COL_LENGTH('asesores','rfc') AS longitud");
                tieneRfc = Boolean(columnaRfc.recordset[0] && columnaRfc.recordset[0].longitud);
            } catch (_) { }

            const requestDocente = pool.request().input('rfcDoc', sql.NVarChar(100), correoBusqueda);
            const condicionRfc = tieneRfc ? ' OR UPPER(a.rfc) = UPPER(@rfcDoc)' : '';
            consultaUsuarioLocal = await requestDocente.query(`
                SELECT u.idUsuario, u.correoInstitucional, u.contrasenaHash, u.estado, r.codigo as codigoRol, r.nombre as nombreRol
                FROM asesores a
                INNER JOIN usuarios u ON a.idUsuario = u.idUsuario
                INNER JOIN roles r ON u.idRol = r.idRol
                WHERE a.correoInstitucional LIKE '%' + @rfcDoc + '%'${condicionRfc}
            `);
        }

        if (consultaUsuarioLocal.recordset.length === 0) {
            if (apiNoDisponible) {
                return res.status(503).json({
                    mensaje: 'El servicio de autenticación del TecNM no está disponible en este momento (error del SII). No existe una cuenta local de respaldo para este usuario; intenta de nuevo más tarde.',
                    diagnosticoApi
                });
            }
            return res.status(401).json({
                mensaje: 'Credenciales inválidas (usuario no encontrado)',
                diagnosticoApi
            });
        }

        const usuario = consultaUsuarioLocal.recordset[0];

        // Validar correspondencia estricta entre el rol seleccionado y el rol real de la cuenta
        const rolEsperado = { alumno: 'ACT-01', docente: 'ACT-02', admin: 'ACT-03' }[rolSolicitado];
        if (rolEsperado && usuario.codigoRol !== rolEsperado) {
            return res.status(401).json({
                mensaje: `El usuario existe, pero no corresponde al rol seleccionado ('${rolSolicitado}').`
            });
        }

        if (usuario.estado !== 'Activo') {
            return res.status(401).json({ mensaje: `Acceso denegado. El estado de la cuenta es: ${usuario.estado}` });
        }

        // Cifrar la contraseña ingresada con SHA-256 para compararla.
        // En docentes se acepta el RFC sin distinguir mayúsculas/minúsculas.
        const contraseñaHashIngresada = crypto.createHash('sha256').update(contraseña).digest('hex');
        const contraseñaHashMayusculas = rolSolicitado === 'docente'
            ? crypto.createHash('sha256').update(String(contraseña).toUpperCase()).digest('hex')
            : null;

        if (contraseñaHashIngresada !== usuario.contrasenaHash &&
            contraseñaHashMayusculas !== usuario.contrasenaHash) {
            return res.status(401).json({
                mensaje: 'Credenciales inválidas (contraseña incorrecta)'
            });
        }

        // Generar Token JWT con el código de rol asignado
        const token = jwt.sign(
            { 
                idUsuario: usuario.idUsuario, 
                correo: usuario.correoInstitucional, 
                rol: usuario.codigoRol,
                nombreRol: usuario.nombreRol
            }, 
            JWT_SECRET, 
            { expiresIn: '2h' }
        );

        // Registro de log en BD
        try {
            await pool.request()
                .input('idUsuario', sql.Int, usuario.idUsuario)
                .input('accion', sql.VarChar, 'LOGIN_LOCAL')
                .input('tablaAfectada', sql.VarChar, 'sesiones')
                .input('detalle', sql.VarChar, `Inicio de sesión exitoso en BD local (rol: ${rolSolicitado})`)
                .query(`
                    INSERT INTO logsSistema (idUsuario, accion, tablaAfectada, detalle, fechaEvento) 
                    VALUES (@idUsuario, @accion, @tablaAfectada, @detalle, GETDATE())
                `);
        } catch (_) { }

        res.status(200).json({
            mensaje: 'Login exitoso',
            token: token,
            usuario: {
                idUsuario: usuario.idUsuario,
                correo: usuario.correoInstitucional,
                rolCodigo: usuario.codigoRol,
                rolNombre: usuario.nombreRol
            }
        });

    } catch (error) {
        console.error('Error en el servidor durante login local:', error);
        res.status(500).json({
            mensaje: 'Error interno del servidor (login local / fallback BD)',
            error: error.message,
            codigo: error.code || error.number || null,
            linea: error.lineNumber || null,
            detalle: error.stack || String(error),
            diagnosticoApi
        });
    }
});

// =========================================================================
// ACTIVIDAD 15: INTEGRACIÓN CON API DEL SISTEMA DEL TEC (MOCK)
// =========================================================================
app.post('/api/sistema-tec/validar-credenciales', async (req, res) => {
    const { correo, contraseña } = req.body;

    if (!correo || !contraseña) {
        return res.status(400).json({
            valido: false,
            mensaje: 'Parámetros incompletos para la validación institucional.'
        });
    }

    // [Marifer - Sprint 3] Validación estricta del correo institucional.
    // Antes se usaba endsWith, que aceptaba correos como "x@evil.com@chetumal.tecnm.mx".
    // Ahora debe ser: texto sin arrobas + una sola @ + el dominio exacto @chetumal.tecnm.mx.
    const correoInstitucionalValido = /^[A-Za-z0-9._%+-]+@chetumal\.tecnm\.mx$/i.test(String(correo).trim());
    if (correoInstitucionalValido) {
        return res.status(200).json({
            valido: true,
            sistemaOrigen: 'Sistema Integral de Información (SII TecNM)',
            correoInstitucional: correo,
            estatusCuenta: 'Activa',
            mensaje: 'Credenciales validadas correctamente con el servidor del TecNM'
        });
    } else {
        return res.status(401).json({
            valido: false,
            mensaje: 'El correo especificado no pertenece a la comunidad institucional del TecNM Chetumal'
        });
    }
});

// =========================================================================
// ACTIVIDAD 14: ENDPOINTS CON PERMISOS POR ROL
// =========================================================================

// 1. ESTUDIANTE (ACT-01): Ver únicamente sus propios proyectos asignados
app.get('/api/estudiante/mis-proyectos', verificarToken, permitirRoles('ACT-01'), async (req, res) => {
    try {
        let pool = await sql.connect(dbConfig);
        let result = await pool.request()
            .input('idUsuario', sql.Int, req.usuario.idUsuario)
            .query('SELECT * FROM proyectos WHERE idUsuarioEspecial = @idUsuario OR idUsuario = @idUsuario');

        res.status(200).json({
            mensaje: 'Proyectos asociados al estudiante',
            usuario: req.usuario.correo,
            proyectos: result.recordset
        });
    } catch (error) {
        res.status(500).json({ mensaje: 'Error al consultar proyectos del estudiante', error: error.message });
    }
});

// Actividad 23: Módulo de carga de proyectos de titulación (Estudiante)
const trabajosRouter = require('./trabajos');
app.use('/api/estudiante', trabajosRouter);

// Endpoint global / alias para búsqueda de alumno con Caché y Fallback en vivo
app.get('/api/buscar-alumno/:matricula', verificarToken, async (req, res) => {
    const matricula = req.params.matricula;
    req.params.noControl = matricula;
    // Delegar al handler de buscar-estudiante
    return trabajosRouter.handle(req, res);
});

// =========================================================================
// ACTIVIDAD 25: MÓDULO DE REVISIÓN Y DICTAMEN DEL DOCENTE (ACT-02)
// =========================================================================
const docenteRouter = require('./docente');
app.use('/api/docente', docenteRouter);

// =========================================================================
// ACTIVIDAD 26: MÓDULO DE GESTIÓN DE TRABAJOS (ADMIN - ACT-03)
// =========================================================================
// [Marifer - Sprint 3] Se protegió el módulo de administración (Act. 26).
// Antes, cualquier persona podía consultar, publicar o eliminar trabajos sin iniciar sesión.
// Ahora verificarToken exige un token JWT válido y permitirRoles('ACT-03') solo deja pasar al Administrador.
app.use('/api/admin', verificarToken, permitirRoles('ACT-03'), rutasAdmin); // <--- AGREGA ESTA LÍNEA AQUÍ

// =========================================================================
// ACTIVIDAD 27: MÓDULO DE Busqueda por tags(ADMIN - ACT-03)
// =========================================================================
app.use('/api/busqueda', busquedaRouter);

// =========================================================================
// MÓDULO DE DOCENTES Y DEPARTAMENTOS AGRUPADOS (SQL SERVER)
// =========================================================================
app.get('/api/docentes/agrupados', async (req, res) => {
    try {
        const pool = await sql.connect(dbConfig);
        const resultado = await pool.request().query(`
            SELECT
                a.idAsesor AS id,
                LTRIM(RTRIM(CONCAT(a.nombre, ' ', a.primerApellido, ' ', ISNULL(a.segundoApellido, '')))) AS nombre,
                d.nombreDepartamento AS departamento
            FROM asesores a
            INNER JOIN departamentos d ON d.idDepartamento = a.idDepartamento
            ORDER BY d.nombreDepartamento ASC, a.nombre ASC, a.primerApellido ASC
        `);

        const departamentos = [...new Set(resultado.recordset.map(d => d.departamento))]
            .sort((a, b) => a.localeCompare(b, 'es'));
        return res.status(200).json({ departamentos, docentes: resultado.recordset });
    } catch (error) {
        console.error('Error al obtener docentes agrupados:', error);
        res.status(500).json({
            mensaje: 'Error al obtener docentes y departamentos agrupados',
            error: error.message
        });
    }
});

// Módulo de Asesores por Departamento
const asesoresRouter = require('./asesores');
app.use('/api/asesores', asesoresRouter);

// Módulo del CRUD de usuarios
app.use('/api/admin/usuarios', usuariosRouter);

// Módulo de Perfil de Usuario
const perfilRouter = require('./perfil');
app.use('/api/perfil', perfilRouter);

// 3. ADMINISTRADOR (ACT-03): consultar la bitácora real del sistema.
app.get('/api/admin/logs', verificarToken, permitirRoles('ACT-03'), async (req, res) => {
    try {
        const pool = await sql.connect(dbConfig);
        const result = await pool.request().query(`
            SELECT TOP 500
                l.idLog,
                l.fechaEvento,
                l.accion,
                l.tablaAfectada,
                l.idRegistroAfectado,
                l.detalle,
                u.correoInstitucional,
                r.nombre AS rolNombre,
                COALESCE(
                    NULLIF(LTRIM(RTRIM(CONCAT(e.nombre, ' ', e.primerApellido, ' ', ISNULL(e.segundoApellido, '')))), ''),
                    NULLIF(LTRIM(RTRIM(CONCAT(a.nombre, ' ', a.primerApellido, ' ', ISNULL(a.segundoApellido, '')))), ''),
                    LEFT(u.correoInstitucional, CHARINDEX('@', u.correoInstitucional + '@') - 1),
                    N'Sistema'
                ) AS nombreUsuario
            FROM logsSistema l
            LEFT JOIN usuarios u ON u.idUsuario = l.idUsuario
            LEFT JOIN roles r ON r.idRol = u.idRol
            LEFT JOIN estudiantes e ON e.idUsuario = u.idUsuario
            LEFT JOIN asesores a ON a.idUsuario = u.idUsuario
            ORDER BY l.fechaEvento DESC, l.idLog DESC
        `);
        res.status(200).json({ total: result.recordset.length, logs: result.recordset });
    } catch (error) {
        console.error('Error al consultar logs del sistema:', error);
        res.status(500).json({ mensaje: 'Error al consultar logs del sistema.', error: error.message });
    }
});

// 4. TÉCNICO (ACT-04): Monitoreo del estado de conexiones y servidor
app.get('/api/tecnico/estado-sistema', verificarToken, permitirRoles('ACT-04', 'ACT-03'), async (req, res) => {
    res.status(200).json({
        estado: 'Operativo',
        servidorBD: 'SQL Server - Repositorio',
        tiempoUso: process.uptime(),
        memoriaUsada: process.memoryUsage()
    });
});

// 5. INVITADO (ACT-05) Y PÚBLICO EN GENERAL: Consultar catálogo público de acceso abierto
app.get('/api/invitado/proyectos-publicos', async (req, res) => {
    try {
        let pool = await sql.connect(dbConfig);
        let result = await pool.request().query(`
            SELECT 
                v.*,
                d.nombreDepartamento AS departamento,
                arch.rutaArchivo AS archivoRuta,
                arch.nombreArchivo AS archivoNombre,
                (
                    SELECT STRING_AGG(tg.nombre, ', ')
                    FROM trabajoTags tt
                    JOIN tags tg ON tt.idTag = tg.idTag
                    WHERE tt.idTrabajo = v.idTrabajo
                ) AS tags
            FROM vwProyectosAccesoAbierto v
            LEFT JOIN trabajosTitulacion t ON v.idTrabajo = t.idTrabajo
            LEFT JOIN asesores a ON t.idAsesor = a.idAsesor
            LEFT JOIN departamentos d ON a.idDepartamento = d.idDepartamento
            OUTER APPLY (
                SELECT TOP 1 rutaArchivo, nombreArchivo
                FROM archivosDocumentales ad
                WHERE ad.idTrabajo = v.idTrabajo
                ORDER BY idArchivo DESC
            ) arch
            ORDER BY v.fechaCreacion DESC
        `);
        res.status(200).json({
            total: result.recordset.length,
            proyectosPublicos: result.recordset
        });
    } catch (error) {
        res.status(500).json({ mensaje: 'Error al consultar catálogo público', error: error.message });
    }
});

// 6. API / SISTEMA EXTERNO (ACT-06): Consumo automatizado e interconexión de servicios
app.get('/api/external/sincronizar-datos', verificarToken, permitirRoles('ACT-06', 'ACT-03'), (req, res) => {
    res.status(200).json({
        mensaje: 'Interconexión API externa autorizada. Datos listos para sincronización institucional.'
    });
});

// Manejador global de errores: devuelve el detalle exacto de cualquier error no controlado
app.use((err, req, res, next) => {
    console.error('Error no controlado:', err);
    res.status(500).json({
        mensaje: 'Error interno del servidor (no controlado)',
        ruta: `${req.method} ${req.originalUrl}`,
        error: err.message,
        codigo: err.code || err.number || null,
        linea: err.lineNumber || null,
        detalle: err.stack || String(err)
    });
});

// Iniciar el servidor en el puerto 3000
const PORT = 3000;
app.listen(PORT, () => {
    console.log(`Servidor corriendo en http://localhost:${PORT}`);
});