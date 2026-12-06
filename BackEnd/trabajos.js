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

/**
 * ============================================================================
 * trabajos.js - Módulo de Carga y Validación de Trabajos de Titulación
 * ============================================================================
 * Sprint 2 - Actividades 23 y 24
 * 
 * Descripción:
 * Este módulo contiene las rutas para que un estudiante registre y suba un trabajo
 * de titulación en formato PDF a la base de datos 'Repositorio'.
 * 
 * Validaciones implementadas (Actividad 24):
 *  1. Validación estricta de tipo MIME (exclusivamente 'application/pdf').
 *  2. Validación de firma mágica binaria (%PDF) para evitar archivos renombrados.
 *  3. Validación de tamaño máximo (límite lógico institucional: 20 MB).
 *  4. Validación de contenido no escaneado mediante 'pdf-parse' (verifica que
 *     el documento contenga texto digital legible y seleccionable).
 *  5. Detección automática del número de páginas del PDF para guardarlo en la BD.
 * ============================================================================
 */

const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const jwt = require('jsonwebtoken');
const pdfParse = require('pdf-parse'); // Librería para inspección y extracción de texto en PDFs
const TecNMAuthService = require('./TecNMAuthService');

/**
 * Función auxiliar para extraer el texto y número de páginas de un buffer de PDF.
 * Compatible tanto con la versión de función (v1) como con la clase PDFParse (v2) de pdf-parse.
 * @param {Buffer} buffer - Contenido binario del archivo PDF
 * @returns {Promise<{texto: string, paginas: number}>}
 */
async function extraerTextoDePDF(buffer) {
    if (typeof pdfParse === 'function') {
        const datos = await pdfParse(buffer);
        return { texto: datos.text || '', paginas: datos.numpages || 1 };
    } else if (pdfParse.PDFParse) {
        const parser = new pdfParse.PDFParse({ data: buffer });
        await parser.load();
        const resultadoTexto = await parser.getText();
        const total = resultadoTexto.total || (resultadoTexto.pages ? resultadoTexto.pages.length : 1);
        await parser.destroy();
        return { texto: resultadoTexto.text || '', paginas: total };
    }
    throw new Error('No se pudo inicializar el procesador de PDF.');
}

// Clave secreta para verificar tokens JWT (misma que en login.js)
const JWT_SECRET = process.env.JWT_SECRET || 'clave_secreta_repositorio_tec_2026';

// Configuración de conexión a la base de datos SQL Server en Docker
const { sql, poolPromise } = require('./db');

// ============================================================================
// CONFIGURACIÓN DE ALMACENAMIENTO Y LÍMITES CON MULTER
// ============================================================================

// Límite lógico de tamaño de archivo:
// Para tesis y reportes de titulación académica con diagramas, 20 MB es el estándar
// institucional adecuado (evita desbordamientos y permite documentos extensos).
const LIMITE_TAMANO_BYTES = 20 * 1024 * 1024; // 20 Megabytes

// Definir y asegurar la existencia de la carpeta 'uploads'
const carpetaSubidas = path.join(__dirname, 'uploads');
if (!fs.existsSync(carpetaSubidas)) {
    fs.mkdirSync(carpetaSubidas, { recursive: true });
}

// Configuración de almacenamiento en disco
const almacenamiento = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, carpetaSubidas);
    },
    filename: function (req, file, cb) {
        // Formato: timestamp-nombreOriginal.pdf
        const nombreOriginalSeguro = path.basename(file.originalname || 'documento.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
        const nombreLimpio = Date.now() + '-' + nombreOriginalSeguro;
        cb(null, nombreLimpio);
    }
});

/**
 * Filtro de validación inicial: Verifica estrictamente el tipo MIME.
 * Rechaza cualquier archivo que no sea 'application/pdf'.
 */
const filtroMimePDF = (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
        cb(null, true);
    } else {
        cb(new Error('El archivo no tiene un formato válido. Debe ser estrictamente un documento PDF (application/pdf).'), false);
    }
};

// Instancia interna de Multer
const uploadMulter = multer({
    storage: almacenamiento,
    fileFilter: filtroMimePDF,
    limits: { fileSize: LIMITE_TAMANO_BYTES }
});

/**
 * Middleware que envuelve Multer para capturar errores de tamaño o formato
 * y devolver respuestas JSON limpias y amigables en vez de errores 500 no controlados.
 */
const middlewareSubidaPDF = (req, res, next) => {
    uploadMulter.any()(req, res, (error) => {
        if (error instanceof multer.MulterError) {
            if (error.code === 'LIMIT_FILE_SIZE') {
                return res.status(400).json({
                    mensaje: `El archivo excede el tamaño máximo permitido de ${LIMITE_TAMANO_BYTES / (1024 * 1024)} MB. Por favor, comprime el PDF e inténtalo de nuevo.`
                });
            }
            return res.status(400).json({ mensaje: `Error de subida de archivo: ${error.message}` });
        } else if (error) {
            return res.status(400).json({ mensaje: error.message });
        }
        next();
    });
};

// ============================================================================
// MIDDLEWARE DE AUTENTICACIÓN
// ============================================================================

/**
 * Verifica el token JWT del estudiante si viene en la cabecera Authorization.
 */
const autenticarEstudiante = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ mensaje: 'Debes iniciar sesión para consultar o registrar tus proyectos.' });
    }

    try {
        const usuarioDecodificado = jwt.verify(token, JWT_SECRET);
        if (usuarioDecodificado.rol !== 'ACT-01') {
            return res.status(403).json({ mensaje: 'Esta operación solo está disponible para cuentas de estudiante.' });
        }
        req.usuario = usuarioDecodificado;
        next();
    } catch (error) {
        return res.status(403).json({ mensaje: 'Token de sesión inválido o expirado.' });
    }
};

// ============================================================================
// ENDPOINT: GET /api/estudiante/buscar-estudiante/:noControl
// ============================================================================
/**
 * Busca a un estudiante por su número de control para validarlo como coautor/integrante.
 * Lógica con Fallback en vivo:
 *  1. Busca en el archivo 'alumnos_cache.json' (Caché local rápido sin saturar la red).
 *  2. Si no lo encuentra, consulta la API del TecNM en vivo (para alumnos de nuevo ingreso).
 *  3. Si la API falla o no lo encuentra, consulta la Base de Datos local.
 *  4. Devuelve el alumno con el campo 'origen' ('Caché', 'API en vivo' o 'BD Local').
 */
router.get('/buscar-estudiante/:noControl', autenticarEstudiante, async (req, res) => {
    try {
        const { noControl } = req.params;

        if (!noControl || noControl.trim() === '') {
            return res.status(400).json({ mensaje: 'Debes proporcionar un número de control.' });
        }

        const matriculaBuscada = noControl.trim();
        let alumnoResultado = null;

        // ---------------------------------------------------------------------
        // PASO A: Buscar primero en el caché local (alumnos_cache.json)
        // ---------------------------------------------------------------------
        const alumnoEnCache = TecNMAuthService.buscarEnCache(matriculaBuscada);
        if (alumnoEnCache) {
            alumnoResultado = alumnoEnCache;
            console.log(`[Búsqueda Alumno] Encontrado en Caché local: ${matriculaBuscada}`);
        }

        // ---------------------------------------------------------------------
        // PASO B: Si NO está en el caché, consultar en vivo a la API del TecNM
        // ---------------------------------------------------------------------
        if (!alumnoResultado) {
            console.log(`[Búsqueda Alumno] No encontrado en caché. Consultando API del TecNM en vivo para: ${matriculaBuscada}`);
            const alumnoEnVivo = await TecNMAuthService.buscarEnApiEnVivo(matriculaBuscada);
            if (alumnoEnVivo) {
                alumnoResultado = alumnoEnVivo;
                console.log(`[Búsqueda Alumno] Encontrado en API en vivo: ${matriculaBuscada}`);
            }
        }

        // ---------------------------------------------------------------------
        // PASO C: Si la API falló o no lo encontró, consultar en la Base de Datos Local
        // ---------------------------------------------------------------------
        if (!alumnoResultado) {
            console.log(`[Búsqueda Alumno] Consultando en Base de Datos local para: ${matriculaBuscada}`);
            const pool = await poolPromise;
            const consulta = await pool.request()
                .input('noControl', sql.NVarChar(20), matriculaBuscada)
                .query(`
                    SELECT e.noControl, e.nombre, e.primerApellido, e.segundoApellido, e.idUsuario, e.correoInstitucional, c.nombreLargo AS carrera
                    FROM estudiantes e
                    LEFT JOIN carreras c ON e.idCarrera = c.idCarrera
                    WHERE e.noControl = @noControl
                `);

            if (consulta.recordset.length > 0) {
                const estBd = consulta.recordset[0];
                const apellidos = [estBd.primerApellido, estBd.segundoApellido].filter(Boolean).join(' ');
                const nombreComp = [estBd.nombre, apellidos].filter(Boolean).join(' ') || estBd.nombre;

                alumnoResultado = {
                    noControl: estBd.noControl,
                    nombreCompleto: nombreComp,
                    carrera: estBd.carrera || 'Carrera no especificada',
                    idUsuario: estBd.idUsuario,
                    correoInstitucional: estBd.correoInstitucional,
                    origen: 'BD Local'
                };
                console.log(`[Búsqueda Alumno] Encontrado en BD Local: ${matriculaBuscada}`);
            }
        }

        // Si después de los 3 niveles no se encuentra el alumno
        if (!alumnoResultado) {
            return res.status(404).json({ mensaje: 'No se encontró ningún estudiante con esa matrícula.' });
        }

        // Verificar si el alumno encontrado corresponde al usuario que tiene la sesión iniciada
        const esElMismoUsuario = (alumnoResultado.idUsuario && req.usuario && alumnoResultado.idUsuario === req.usuario.idUsuario) ||
                                 (alumnoResultado.correoInstitucional && req.usuario && alumnoResultado.correoInstitucional.toLowerCase() === String(req.usuario.correo || '').toLowerCase()) ||
                                 (alumnoResultado.noControl && req.usuario && req.usuario.correo && req.usuario.correo.toLowerCase().startsWith(alumnoResultado.noControl.toLowerCase()));

        // ---------------------------------------------------------------------
        // PASO D: Retornar resultado al frontend con el campo 'origen'
        // ---------------------------------------------------------------------
        res.status(200).json({
            noControl: alumnoResultado.noControl,
            nombreCompleto: alumnoResultado.nombreCompleto,
            carrera: alumnoResultado.carrera || 'Carrera no especificada',
            origen: alumnoResultado.origen, // 'Caché', 'API en vivo' o 'BD Local'
            esElMismoUsuario: Boolean(esElMismoUsuario)
        });

    } catch (error) {
        console.error('Error al buscar estudiante:', error);
        res.status(500).json({ mensaje: 'Error interno al buscar estudiante.', error: error.message });
    }
});

// ============================================================================
// ENDPOINT: POST /api/estudiante/subir-trabajo (ACTIVIDADES 23 Y 24)
// ============================================================================
/**
 * Endpoint para subir y validar un trabajo de titulación.
 * 
 * Recibe (multipart/form-data):
 *  - titulo: (string) Título del trabajo (Obligatorio)
 *  - resumen: (string) Resumen o descripción (Obligatorio)
 *  - tipoTitulacion: (number o string) ID o nombre del tipo de titulación
 *  - idioma: (string) 'Español' o 'Inglés' (Opcional, por defecto 'Español')
 *  - periodo: (string) Periodo escolar, ej: '2026-1'
 *  - asesor: (number o string) ID o nombre del asesor asignado
 *  - tags: (string) Etiquetas separadas por comas (ej: "Web, Robótica, IA")
 *  - coautor / coautorNoControl: (string) Matrícula del segundo alumno (Opcional)
 *  - archivoPDF / archivo: (file) Documento PDF del proyecto
 */
router.post('/subir-trabajo', autenticarEstudiante, middlewareSubidaPDF, async (req, res) => {
    // 1. Extraer los datos enviados en el formulario (incluyendo lista de autores y coautores)
    const { titulo, resumen, tipoTitulacion, idioma, periodo, asesor, tags, coautor, autores } = req.body;

    // Obtener el archivo cargado
    const archivo = (req.files && req.files.length > 0) ? req.files[0] : req.file;

    // 2. Validaciones básicas de campos de texto indispensables
    if (!titulo || titulo.trim() === '') {
        if (archivo && fs.existsSync(archivo.path)) fs.unlinkSync(archivo.path);
        return res.status(400).json({ mensaje: 'El título del proyecto es obligatorio.' });
    }

    if (!resumen || resumen.trim() === '') {
        if (archivo && fs.existsSync(archivo.path)) fs.unlinkSync(archivo.path);
        return res.status(400).json({ mensaje: 'El resumen o descripción del proyecto es obligatorio.' });
    }

    if (!archivo) {
        return res.status(400).json({ mensaje: 'Debes adjuntar el archivo del proyecto en formato PDF.' });
    }

    // ========================================================================
    // VALIDACIONES AVANZADAS DEL ARCHIVO PDF (ACTIVIDAD 24)
    // ========================================================================

    const rutaArchivoFisico = archivo.path;

    // A. Validación de firma binaria mágica (%PDF)
    // Evita ataques de suplantación donde un ejecutable o imagen se renombra a .pdf
    try {
        const bufferInicial = Buffer.alloc(4);
        const fd = fs.openSync(rutaArchivoFisico, 'r');
        fs.readSync(fd, bufferInicial, 0, 4, 0);
        fs.closeSync(fd);

        if (bufferInicial.toString() !== '%PDF') {
            fs.unlinkSync(rutaArchivoFisico); // Limpiar archivo fraudulento
            return res.status(400).json({
                mensaje: 'El archivo subido no es un documento PDF legítimo (cabecera no válida).'
            });
        }
    } catch (errorLecturaCabecera) {
        if (fs.existsSync(rutaArchivoFisico)) fs.unlinkSync(rutaArchivoFisico);
        return res.status(400).json({ mensaje: 'Error al verificar la integridad del archivo PDF.' });
    }

    // B. Validación de texto extraíble mediante 'pdf-parse'
    // Comprueba que el archivo no sea una imagen escaneada sin texto seleccionable
    let totalPaginas = null;
    try {
        const bufferCompleto = fs.readFileSync(rutaArchivoFisico);
        const { texto, paginas } = await extraerTextoDePDF(bufferCompleto);

        totalPaginas = paginas;

        // Limpiamos espacios y tabuladores para calcular el texto real
        const textoExtraido = texto ? texto.replace(/\s+/g, ' ').trim() : '';

        // Un trabajo de titulación auténtico debe contener texto seleccionable digital.
        // Si el texto extraído es inferior a 50 caracteres, se clasifica como documento
        // escaneado (solo imágenes) o documento vacío.
        const MINIMO_CARACTERES_TEXTO = 50;

        if (textoExtraido.length < MINIMO_CARACTERES_TEXTO) {
            fs.unlinkSync(rutaArchivoFisico); // Limpiar archivo de la carpeta de subidas
            return res.status(400).json({
                mensaje: 'El documento PDF no contiene texto seleccionable (parece ser una imagen escaneada o un archivo en blanco). Por normas institucionales y revisión de plagio, el trabajo debe contener texto digital legible.'
            });
        }

    } catch (errorParse) {
        // Si pdf-parse no puede abrirlo (PDF corrupto, contraseña, etc.)
        if (fs.existsSync(rutaArchivoFisico)) {
            fs.unlinkSync(rutaArchivoFisico);
        }
        return res.status(400).json({
            mensaje: 'No fue posible leer el archivo PDF. Asegúrate de que el documento no esté protegido con contraseña ni dañado.',
            error: errorParse.message
        });
    }

    // ========================================================================
    // REGISTRO EN LA BASE DE DATOS SQL SERVER
    // ========================================================================

    try {
        const pool = await poolPromise;

        // 3. Obtener el número de control del estudiante
        let noControl = null;

        const consultaAlumno = await pool.request()
            .input('idUsuario', sql.Int, req.usuario.idUsuario)
            .input('correo', sql.NVarChar(150), req.usuario.correo)
            .query('SELECT TOP 1 noControl FROM estudiantes WHERE idUsuario = @idUsuario OR correoInstitucional = @correo');

        if (consultaAlumno.recordset.length > 0) {
            noControl = consultaAlumno.recordset[0].noControl;
        }

        // Si no está registrado en la BD local pero viene en req.body o correo institucional
        if (!noControl && req.body.noControl && String(req.body.noControl).trim() !== '') {
            noControl = String(req.body.noControl).trim();
        }
        if (!noControl && req.usuario && req.usuario.correo) {
            const posibleMatricula = String(req.usuario.correo).split('@')[0].trim();
            if (/^\d+$/.test(posibleMatricula)) {
                noControl = posibleMatricula;
            }
        }

        if (!noControl) {
            if (fs.existsSync(rutaArchivoFisico)) fs.unlinkSync(rutaArchivoFisico);
            return res.status(404).json({ mensaje: 'No se encontró un perfil de estudiante asociado a tu cuenta.' });
        }

        // 4. Determinar el ID del Tipo de Titulación (1: CENEVAL, 2: Tesis, 3: Residencia, 4: Integrador)
        let idTipoFinal = null;
        if (tipoTitulacion && !isNaN(tipoTitulacion)) {
            idTipoFinal = parseInt(tipoTitulacion, 10);
        } else if (tipoTitulacion) {
            const consultaTipo = await pool.request()
                .input('nombreTipo', sql.NVarChar(80), String(tipoTitulacion).trim())
                .query('SELECT TOP 1 idTipoTitulacion FROM tipoTitulacion WHERE nombreTipo = @nombreTipo');
            if (consultaTipo.recordset.length > 0) {
                idTipoFinal = consultaTipo.recordset[0].idTipoTitulacion;
            }
        }
        if (!idTipoFinal) {
            if (fs.existsSync(rutaArchivoFisico)) fs.unlinkSync(rutaArchivoFisico);
            return res.status(400).json({ mensaje: 'Selecciona un tipo de titulación válido.' });
        }
        const consultaTipoValido = await pool.request()
            .input('idTipoTitulacion', sql.Int, idTipoFinal)
            .query('SELECT idTipoTitulacion FROM tipoTitulacion WHERE idTipoTitulacion = @idTipoTitulacion');
        if (!consultaTipoValido.recordset.length) {
            if (fs.existsSync(rutaArchivoFisico)) fs.unlinkSync(rutaArchivoFisico);
            return res.status(400).json({ mensaje: 'El tipo de titulación seleccionado no existe.' });
        }

        // 5. Determinar y validar el ID del Asesor
        const idAsesorRecibido = req.body.idAsesor || req.body.asesor;
        let idAsesorFinal = null;

        if (!idAsesorRecibido || String(idAsesorRecibido).trim() === '') {
            if (fs.existsSync(rutaArchivoFisico)) fs.unlinkSync(rutaArchivoFisico);
            return res.status(400).json({ mensaje: 'Debes seleccionar un asesor para el proyecto.' });
        }

        const idAsesorString = String(idAsesorRecibido).trim();

        // Si es un número entero directo
        if (!isNaN(parseInt(idAsesorString, 10)) && /^\d+$/.test(idAsesorString)) {
            const consultaAsesorNum = await pool.request()
                .input('idAsesor', sql.Int, parseInt(idAsesorString, 10))
                .query('SELECT TOP 1 idAsesor FROM asesores WHERE idAsesor = @idAsesor');
            if (consultaAsesorNum.recordset.length > 0) {
                idAsesorFinal = consultaAsesorNum.recordset[0].idAsesor;
            }
        }

        // Si no se encontró por ID numérico (ej. es un RFC o código de docente de la API TecNM)
        if (!idAsesorFinal) {
            // Intentar buscar en la tabla asesores por correo, o en el caché de docentes para sincronizarlo
            let docenteApi = null;
            try {
                if (fs.existsSync(TecNMAuthService.RUTA_CACHE_DOCENTES)) {
                    const cacheDocentes = JSON.parse(fs.readFileSync(TecNMAuthService.RUTA_CACHE_DOCENTES, 'utf-8'));
                    docenteApi = cacheDocentes.find(d => 
                        String(d.rfc || '').trim().toLowerCase() === idAsesorString.toLowerCase() ||
                        String(d.no_tarjeta || '').trim() === idAsesorString
                    );
                }
            } catch (_) { }

            if (docenteApi) {
                const nombreDoc = String(docenteApi.nombre_empleado || 'Docente').trim();
                const apellidosDoc = String(docenteApi.apellidos_empleado || 'TecNM').trim();
                const correoDoc = String(docenteApi.correo_electronico || `${idAsesorString.toLowerCase()}@chetumal.tecnm.mx`).trim();
                const deptoNombre = String(docenteApi.descripcion_area || 'Sistemas y Computacion').replace(/^DEPARTAMENTO\s+DE\s+/i, '').trim();

                // Buscar o registrar asesor en la BD local para satisfacer la FK
                const insertOrGet = await pool.request()
                    .input('nombre', sql.NVarChar(80), nombreDoc.substring(0, 80))
                    .input('primerApellido', sql.NVarChar(80), apellidosDoc.substring(0, 80))
                    .input('correo', sql.NVarChar(150), correoDoc.substring(0, 150))
                    .input('deptoNombre', sql.NVarChar(120), `%${deptoNombre}%`)
                    .query(`
                        DECLARE @idDepto INT;
                        SELECT TOP 1 @idDepto = idDepartamento FROM departamentos WHERE nombreDepartamento LIKE @deptoNombre;
                        IF @idDepto IS NULL SET @idDepto = 1;

                        DECLARE @existenteId INT;
                        SELECT TOP 1 @existenteId = idAsesor FROM asesores WHERE correoInstitucional = @correo;

                        IF @existenteId IS NULL
                        BEGIN
                            INSERT INTO asesores (nombre, primerApellido, correoInstitucional, idDepartamento, idNivel)
                            VALUES (@nombre, @primerApellido, @correo, @idDepto, 1);
                            SELECT CONVERT(INT, SCOPE_IDENTITY()) AS idAsesor;
                        END
                        ELSE
                        BEGIN
                            SELECT @existenteId AS idAsesor;
                        END
                    `);
                if (insertOrGet.recordset.length > 0) {
                    idAsesorFinal = insertOrGet.recordset[0].idAsesor;
                }
            } else {
                // Fallback: tomar el primer asesor disponible de la base de datos local
                const fallbackAsesor = await pool.request().query('SELECT TOP 1 idAsesor FROM asesores');
                if (fallbackAsesor.recordset.length > 0) {
                    idAsesorFinal = fallbackAsesor.recordset[0].idAsesor;
                }
            }
        }

        if (!idAsesorFinal) {
            if (fs.existsSync(rutaArchivoFisico)) fs.unlinkSync(rutaArchivoFisico);
            return res.status(400).json({ mensaje: 'El asesor seleccionado no es válido.' });
        }

        const idiomaFinal = idioma ? idioma.trim() : 'Español';
        const periodoFinal = periodo ? periodo.trim() : '2026-1';

        // 6. Guardar el trabajo, sus relaciones, archivo, etiquetas y bitácora
        // dentro de una sola transacción para evitar registros incompletos.
        const transaction = new sql.Transaction(pool);
        await transaction.begin();
        try {
            const insertTrabajo = await new sql.Request(transaction)
                .input('titulo', sql.NVarChar(255), titulo.trim())
                .input('resumen', sql.NVarChar(sql.MAX), resumen.trim())
                .input('numeroPaginas', sql.Int, totalPaginas)
                .input('idTipoTitulacion', sql.Int, idTipoFinal)
                .input('idioma', sql.NVarChar(40), idiomaFinal)
                .input('periodoEntrega', sql.NVarChar(20), periodoFinal)
                .input('idAsesor', sql.Int, idAsesorFinal)
                .input('estadoPublicacion', sql.NVarChar(20), 'En Revision')
                .query(`
                    INSERT INTO trabajosTitulacion (
                        titulo, resumen, numeroPaginas, idTipoTitulacion, idioma, periodoEntrega,
                        idAsesor, estadoPublicacion, fechaCreacion
                    )
                    VALUES (
                        @titulo, @resumen, @numeroPaginas, @idTipoTitulacion, @idioma, @periodoEntrega,
                        @idAsesor, @estadoPublicacion, GETDATE()
                    );
                    SELECT CONVERT(INT, SCOPE_IDENTITY()) AS idTrabajo;
                `);

            const idTrabajoGenerado = insertTrabajo.recordset[0].idTrabajo;

            // =================================================================
            // ASOCIACIÓN DE AUTORES: AUTOR PRINCIPAL Y COAUTORES EN trabajoAlumnos
            // =================================================================
            // Función auxiliar para desempaquetar y limpiar números de control de cualquier fuente
            function extraerMatriculasLimpias(fuente) {
                const resultado = new Set();
                const procesar = (val) => {
                    if (val === null || val === undefined) return;
                    if (Array.isArray(val)) {
                        val.forEach(procesar);
                        return;
                    }
                    if (typeof val === 'string') {
                        const str = val.trim();
                        if (!str) return;

                        // Si es un JSON stringificado (ej. '["24390184", "24390171"]')
                        if (str.startsWith('[') && str.endsWith(']')) {
                            try {
                                const parsed = JSON.parse(str);
                                if (Array.isArray(parsed)) {
                                    parsed.forEach(procesar);
                                    return;
                                }
                            } catch (_) {
                                // Fallback a regex/limpieza si JSON.parse falla
                            }
                        }

                        // Si contiene comas (ej. "24390184, 24390171")
                        if (str.includes(',')) {
                            str.split(',').forEach(procesar);
                            return;
                        }

                        // Limpiar corchetes, comillas y barras invertidas que pudieran quedar
                        const limpia = str.replace(/[\[\]"'\\]/g, '').trim();
                        if (limpia && !limpia.startsWith('[') && !limpia.includes('"') && limpia.length <= 20) {
                            resultado.add(limpia);
                        }
                    }
                };

                procesar(fuente);
                return Array.from(resultado);
            }

            // 1. Recopilar y unificar los números de control de TODOS los autores de forma totalmente plana
            const listaFinalAutores = extraerMatriculasLimpias([
                noControl,
                autores,
                req.body ? req.body.autores : null,
                req.body ? req.body['autores[]'] : null,
                coautor,
                req.body ? req.body.coautores : null
            ]);

            console.log("Lista final de autores unificada para el trabajo:", listaFinalAutores);

            // 2. Iterar sobre TODOS los autores e insertar cada uno en la tabla 'trabajoAlumnos'
            for (const matriculaAutor of listaFinalAutores) {
                // Asegurar que la matrícula sea siempre un string limpio de un solo alumno (máx 20 caracteres)
                const matriculaLimpia = String(matriculaAutor || '').replace(/[\[\]"'\\]/g, '').trim();
                if (!matriculaLimpia || matriculaLimpia.startsWith('[')) continue;

                console.log("Insertando autor:", matriculaLimpia);

                // 1. Verificar si el alumno ya existe en la tabla local 'estudiantes'
                const consultaEst = await new sql.Request(transaction)
                    .input('noControlAutor', sql.NVarChar(50), matriculaLimpia)
                    .query('SELECT noControl FROM estudiantes WHERE noControl = @noControlAutor');

                // Si el alumno viene de la API del TecNM o del caché y aún no está en la BD local,
                // creamos su registro en 'estudiantes' para cumplir la llave foránea fkTrabajoAlumnosEstudiante
                if (consultaEst.recordset.length === 0) {
                    const infoEst = TecNMAuthService.buscarEnCache(matriculaLimpia) || 
                                    await TecNMAuthService.buscarEnApiEnVivo(matriculaLimpia);

                    const nombreEst = (infoEst && infoEst.nombre && String(infoEst.nombre).trim() !== '') 
                        ? String(infoEst.nombre).trim() 
                        : (infoEst && infoEst.nombreCompleto ? String(infoEst.nombreCompleto).split(' ')[0] : 'Estudiante');
                    const primerApEst = (infoEst && infoEst.primerApellido && String(infoEst.primerApellido).trim() !== '') 
                        ? String(infoEst.primerApellido).trim() 
                        : (infoEst && infoEst.nombreCompleto && String(infoEst.nombreCompleto).split(' ')[1] ? String(infoEst.nombreCompleto).split(' ')[1] : 'TecNM');
                    const segundoApEst = (infoEst && infoEst.segundoApellido && String(infoEst.segundoApellido).trim() !== '') 
                        ? String(infoEst.segundoApellido).trim() 
                        : null;
                    const correoEst = (infoEst && infoEst.correoInstitucional && String(infoEst.correoInstitucional).trim() !== '') 
                        ? String(infoEst.correoInstitucional).trim() 
                        : `${matriculaLimpia}@chetumal.tecnm.mx`;

                    // Intentar mapear idCarrera según el catálogo local de carreras
                    let idCarreraMapeado = 1;
                    if (infoEst && infoEst.carrera && String(infoEst.carrera).trim() !== '') {
                        const carreraLimpia = String(infoEst.carrera).trim();
                        const consultaCarrera = await new sql.Request(transaction)
                            .input('carreraNombre', sql.NVarChar(150), `%${carreraLimpia}%`)
                            .query('SELECT TOP 1 idCarrera FROM carreras WHERE nombreLargo LIKE @carreraNombre OR nombreCorto LIKE @carreraNombre');
                        if (consultaCarrera.recordset.length > 0) {
                            idCarreraMapeado = consultaCarrera.recordset[0].idCarrera;
                        }
                    }

                    await new sql.Request(transaction)
                        .input('noControl', sql.NVarChar(50), matriculaLimpia)
                        .input('nombre', sql.NVarChar(100), nombreEst.substring(0, 100))
                        .input('primerApellido', sql.NVarChar(100), primerApEst.substring(0, 100))
                        .input('segundoApellido', sql.NVarChar(100), segundoApEst ? segundoApEst.substring(0, 100) : null)
                        .input('correo', sql.NVarChar(150), correoEst.substring(0, 150))
                        .input('idCarrera', sql.Int, idCarreraMapeado)
                        .query(`
                            IF NOT EXISTS (SELECT 1 FROM estudiantes WHERE noControl = @noControl)
                            BEGIN
                                INSERT INTO estudiantes (noControl, nombre, primerApellido, segundoApellido, correoInstitucional, idCarrera)
                                VALUES (@noControl, @nombre, @primerApellido, @segundoApellido, @correo, @idCarrera);
                            END
                        `);
                }

                // 2. Asociar idTrabajo con noControl en la tabla trabajoAlumnos
                await new sql.Request(transaction)
                    .input('idTrabajo', sql.Int, idTrabajoGenerado)
                    .input('noControl', sql.NVarChar(50), matriculaLimpia)
                    .query(`
                        IF NOT EXISTS (SELECT 1 FROM trabajoAlumnos WHERE idTrabajo = @idTrabajo AND noControl = @noControl)
                        BEGIN
                            INSERT INTO trabajoAlumnos (idTrabajo, noControl) VALUES (@idTrabajo, @noControl);
                        END
                    `);
            }

            const rutaRelativa = '/uploads/' + archivo.filename;
            await new sql.Request(transaction)
                .input('idTrabajo', sql.Int, idTrabajoGenerado)
                .input('nombreArchivo', sql.NVarChar(255), archivo.originalname)
                .input('rutaArchivo', sql.NVarChar(500), rutaRelativa)
                .input('tamanoBytes', sql.BigInt, archivo.size)
                .query(`
                    INSERT INTO archivosDocumentales (idTrabajo, nombreArchivo, rutaArchivo, tipoArchivo, tamanoBytes, fechaCarga)
                    VALUES (@idTrabajo, @nombreArchivo, @rutaArchivo, 'PDF', @tamanoBytes, GETDATE())
                `);

            if (tags && typeof tags === 'string' && tags.trim() !== '') {
                const listaTags = [...new Set(tags.split(',').map(t => t.trim()).filter(Boolean))];
                for (const nombreTag of listaTags) {
                    const resultadoTag = await new sql.Request(transaction)
                        .input('nombreTag', sql.NVarChar(60), nombreTag)
                        .query(`
                            IF NOT EXISTS (SELECT 1 FROM tags WHERE LOWER(nombre) = LOWER(@nombreTag))
                                INSERT INTO tags (nombre) VALUES (@nombreTag);
                            SELECT idTag FROM tags WHERE LOWER(nombre) = LOWER(@nombreTag);
                        `);
                    if (resultadoTag.recordset.length > 0) {
                        await new sql.Request(transaction)
                            .input('idTrabajo', sql.Int, idTrabajoGenerado)
                            .input('idTag', sql.Int, resultadoTag.recordset[0].idTag)
                            .query('INSERT INTO trabajoTags (idTrabajo, idTag) VALUES (@idTrabajo, @idTag)');
                    }
                }
            }

            await new sql.Request(transaction)
                .input('idUsuario', sql.Int, req.usuario.idUsuario)
                .input('idTrabajo', sql.NVarChar(50), String(idTrabajoGenerado))
                .input('titulo', sql.NVarChar(255), titulo.trim())
                .query(`
                    INSERT INTO logsSistema (idUsuario, accion, tablaAfectada, idRegistroAfectado, detalle, fechaEvento)
                    VALUES (@idUsuario, N'REGISTRO_TRABAJO', N'trabajosTitulacion', @idTrabajo, CONCAT(N'Se registró el trabajo: ', @titulo), GETDATE())
                `);

            await transaction.commit();
            return res.status(201).json({
                mensaje: 'Proyecto de titulación subido, validado y registrado exitosamente.',
                trabajo: {
                    idTrabajo: idTrabajoGenerado,
                    titulo: titulo,
                    estado: 'En Revision',
                    paginasDetectadas: totalPaginas,
                    tamanoBytes: archivo.size,
                    archivo: archivo.originalname,
                    estudiante: noControl
                }
            });
        } catch (errorTransaccion) {
            try { await transaction.rollback(); } catch (_) { }
            throw errorTransaccion;
        }

    } catch (error) {
        if (archivo && archivo.path && fs.existsSync(archivo.path)) {
            try { fs.unlinkSync(archivo.path); } catch (_) { }
        }
        console.error('Error al registrar el trabajo:', error);
        return res.status(500).json({
            mensaje: 'Error interno del servidor al intentar registrar el trabajo.',
            error: error.message
        });
    }
});


// ============================================================================
// ENDPOINT: GET /api/estudiante/mis-trabajos (ACTIVIDAD 29)
// ============================================================================
// Devuelve la lista de trabajos subidos por el estudiante logueado.
router.get('/mis-trabajos', autenticarEstudiante, async (req, res) => {
    try {
        const pool = await poolPromise;
        
        // 1. Buscar el número de control del estudiante usando el ID del token
        let noControl = null;
        const consultaAlumno = await pool.request()
            .input('idUsuario', sql.Int, req.usuario.idUsuario)
            .input('correo', sql.NVarChar(150), req.usuario.correo)
            .query('SELECT TOP 1 noControl FROM estudiantes WHERE idUsuario = @idUsuario OR correoInstitucional = @correo');

        if (consultaAlumno.recordset.length > 0) {
            noControl = consultaAlumno.recordset[0].noControl;
        }
        if (!noControl) {
            return res.status(404).json({ mensaje: 'No se encontró un perfil de estudiante asociado a tu cuenta.' });
        }

        // 2. Hacer la consulta para traer los trabajos de ese estudiante incluyendo la última revisión del docente
        const resultado = await pool.request()
            .input('noControl', sql.NVarChar(20), noControl)
            .query(`
                SELECT 
                    t.idTrabajo, 
                    t.titulo, 
                    t.resumen AS descripcion,
                    t.estadoPublicacion, 
                    t.fechaCreacion,
                    t.fechaModificacion,
                    tt.nombreTipo AS tipoTitulacion,
                    (SELECT TOP 1 rutaArchivo FROM archivosDocumentales ad WHERE ad.idTrabajo = t.idTrabajo ORDER BY idArchivo DESC) AS archivoRuta,
                    -- Traemos las páginas reales del trabajo
                    ISNULL(t.numeroPaginas, 0) AS numeroPaginas,
                    -- Nombre del asesor y departamento asociado
                    CONCAT(a.nombre, ' ', a.primerApellido) AS asesor,
                    d.nombreDepartamento AS departamento,
                    -- Información de la última revisión realizada por el docente (permite mostrar el rechazo y sus observaciones al estudiante)
                    r.idRevision,
                    ISNULL(r.estadoRevision, t.estadoPublicacion) AS estadoRevision,
                    r.observaciones AS ultimasObservaciones,
                    r.fechaRevision,
                    -- Tags / Palabras clave del proyecto
                    (
                        SELECT STRING_AGG(tg.nombre, ', ')
                        FROM trabajoTags tt
                        JOIN tags tg ON tt.idTag = tg.idTag
                        WHERE tt.idTrabajo = t.idTrabajo
                    ) AS tags
                FROM trabajosTitulacion t
                INNER JOIN trabajoAlumnos ta ON t.idTrabajo = ta.idTrabajo
                INNER JOIN tipoTitulacion tt ON t.idTipoTitulacion = tt.idTipoTitulacion
                LEFT JOIN asesores a ON t.idAsesor = a.idAsesor
                LEFT JOIN departamentos d ON a.idDepartamento = d.idDepartamento
                OUTER APPLY (
                    -- Obtenemos la revisión más reciente del docente para este trabajo
                    SELECT TOP 1 rev.idRevision, rev.estadoRevision, rev.observaciones, rev.fechaRevision
                    FROM revisiones rev
                    WHERE rev.idTrabajo = t.idTrabajo
                    ORDER BY rev.fechaRevision DESC, rev.idRevision DESC
                ) r
                WHERE ta.noControl = @noControl
                ORDER BY t.fechaCreacion DESC
            `);

        res.status(200).json({
            mensaje: 'Trabajos consultados exitosamente',
            total: resultado.recordset.length,
            trabajos: resultado.recordset
        });

    } catch (error) {
        console.error('Error al consultar mis trabajos:', error);
        res.status(500).json({ mensaje: 'Error interno al consultar tus trabajos', error: error.message });
    }
});


module.exports = router;
