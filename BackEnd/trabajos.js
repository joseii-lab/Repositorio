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
        const nombreLimpio = Date.now() + '-' + file.originalname.replace(/\s+/g, '_');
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

    if (token) {
        try {
            const usuarioDecodificado = jwt.verify(token, JWT_SECRET);
            req.usuario = usuarioDecodificado;
        } catch (error) {
            return res.status(403).json({ mensaje: 'Token de sesión inválido o expirado.' });
        }
    }
    next();
};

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
 *  - archivoPDF / archivo: (file) Documento PDF del proyecto
 */
router.post('/subir-trabajo', autenticarEstudiante, middlewareSubidaPDF, async (req, res) => {
    // 1. Extraer los datos enviados en el formulario
    const { titulo, resumen, tipoTitulacion, idioma, periodo, asesor, tags } = req.body;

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

        if (req.usuario && req.usuario.idUsuario) {
            const consultaAlumno = await pool.request()
                .input('idUsuario', sql.Int, req.usuario.idUsuario)
                .query('SELECT noControl FROM estudiantes WHERE idUsuario = @idUsuario');

            if (consultaAlumno.recordset.length > 0) {
                noControl = consultaAlumno.recordset[0].noControl;
            }
        }

        if (!noControl && req.body.noControl) {
            noControl = req.body.noControl;
        }

        // Estudiante por defecto para pruebas si no hay sesión JWT
        if (!noControl) {
            noControl = '20390123';
        }

        // 4. Determinar el ID del Tipo de Titulación (1: CENEVAL, 2: Tesis, 3: Residencia, 4: Integrador)
        let idTipoFinal = 2; // Por defecto Tesis
        if (tipoTitulacion) {
            if (!isNaN(tipoTitulacion)) {
                idTipoFinal = parseInt(tipoTitulacion);
            } else {
                const consultaTipo = await pool.request()
                    .input('nombreTipo', sql.NVarChar, `%${tipoTitulacion.trim()}%`)
                    .query('SELECT TOP 1 idTipoTitulacion FROM tipoTitulacion WHERE nombreTipo LIKE @nombreTipo');
                if (consultaTipo.recordset.length > 0) {
                    idTipoFinal = consultaTipo.recordset[0].idTipoTitulacion;
                }
            }
        }

        // 5. Determinar y validar el ID del Asesor
        const idAsesorRecibido = req.body.idAsesor || req.body.asesor;
        const idAsesorFinal = parseInt(idAsesorRecibido, 10);

        if (!idAsesorRecibido || isNaN(idAsesorFinal)) {
            if (fs.existsSync(rutaArchivoFisico)) fs.unlinkSync(rutaArchivoFisico);
            return res.status(400).json({ mensaje: 'El asesor seleccionado no es válido.' });
        }

        const consultaAsesor = await pool.request()
            .input('idAsesor', sql.Int, idAsesorFinal)
            .query('SELECT idAsesor FROM asesores WHERE idAsesor = @idAsesor');

        if (consultaAsesor.recordset.length === 0) {
            if (fs.existsSync(rutaArchivoFisico)) fs.unlinkSync(rutaArchivoFisico);
            return res.status(400).json({ mensaje: 'El asesor seleccionado no es válido.' });
        }

        const idiomaFinal = idioma ? idioma.trim() : 'Español';
        const periodoFinal = periodo ? periodo.trim() : '2026-1';

        // 6. Insertar en la tabla 'trabajosTitulacion' (incluyendo el total de páginas obtenido del PDF)
        const insertTrabajo = await pool.request()
            .input('titulo', sql.NVarChar(255), titulo.trim())
            .input('resumen', sql.NVarChar(sql.MAX), resumen.trim())
            .input('numeroPaginas', sql.Int, totalPaginas)
            .input('idTipoTitulacion', sql.Int, idTipoFinal)
            .input('idioma', sql.NVarChar(40), idiomaFinal)
            .input('periodoEntrega', sql.NVarChar(20), periodoFinal)
            .input('idAsesor', sql.Int, idAsesorFinal)
            .input('estadoPublicacion', sql.NVarChar(20), 'Borrador')
            .query(`
                INSERT INTO trabajosTitulacion (
                    titulo, resumen, numeroPaginas, idTipoTitulacion, idioma, periodoEntrega,
                    idAsesor, estadoPublicacion, fechaCreacion
                )
                VALUES (
                    @titulo, @resumen, @numeroPaginas, @idTipoTitulacion, @idioma, @periodoEntrega,
                    @idAsesor, @estadoPublicacion, GETDATE()
                );
                SELECT SCOPE_IDENTITY() AS idTrabajo;
            `);

        const idTrabajoGenerado = insertTrabajo.recordset[0].idTrabajo;

        // 7. Asociar el trabajo al estudiante en 'trabajoAlumnos'
        await pool.request()
            .input('idTrabajo', sql.Int, idTrabajoGenerado)
            .input('noControl', sql.NVarChar(20), noControl)
            .query(`
                IF NOT EXISTS (SELECT 1 FROM trabajoAlumnos WHERE idTrabajo = @idTrabajo AND noControl = @noControl)
                BEGIN
                    INSERT INTO trabajoAlumnos (idTrabajo, noControl)
                    VALUES (@idTrabajo, @noControl);
                END
            `);

        // 8. Registrar el archivo en 'archivosDocumentales'
        const rutaRelativa = '/uploads/' + archivo.filename;
        await pool.request()
            .input('idTrabajo', sql.Int, idTrabajoGenerado)
            .input('nombreArchivo', sql.NVarChar(255), archivo.originalname)
            .input('rutaArchivo', sql.NVarChar(500), rutaRelativa)
            .input('tamanoBytes', sql.BigInt, archivo.size)
            .query(`
                INSERT INTO archivosDocumentales (
                    idTrabajo, nombreArchivo, rutaArchivo, tipoArchivo, tamanoBytes, fechaCarga
                )
                VALUES (
                    @idTrabajo, @nombreArchivo, @rutaArchivo, 'PDF', @tamanoBytes, GETDATE()
                );
            `);

        // 9. Registrar y asociar los tags en 'tags' y 'trabajoTags'
        if (tags && typeof tags === 'string' && tags.trim() !== '') {
            const listaTags = tags.split(',').map(t => t.trim()).filter(t => t.length > 0);

            for (const nombreTag of listaTags) {
                const resultadoTag = await pool.request()
                    .input('nombreTag', sql.NVarChar(60), nombreTag)
                    .query(`
                        IF NOT EXISTS (SELECT 1 FROM tags WHERE LOWER(nombre) = LOWER(@nombreTag))
                        BEGIN
                            INSERT INTO tags (nombre) VALUES (@nombreTag);
                        END
                        SELECT idTag FROM tags WHERE LOWER(nombre) = LOWER(@nombreTag);
                    `);

                if (resultadoTag.recordset.length > 0) {
                    const idTag = resultadoTag.recordset[0].idTag;

                    await pool.request()
                        .input('idTrabajo', sql.Int, idTrabajoGenerado)
                        .input('idTag', sql.Int, idTag)
                        .query(`
                            IF NOT EXISTS (SELECT 1 FROM trabajoTags WHERE idTrabajo = @idTrabajo AND idTag = @idTag)
                            BEGIN
                                INSERT INTO trabajoTags (idTrabajo, idTag) VALUES (@idTrabajo, @idTag);
                            END
                        `);
                }
            }
        }

        // 10. Respuesta exitosa con metadatos del PDF validado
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

    } catch (error) {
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
        if (req.usuario && req.usuario.idUsuario) {
            const consultaAlumno = await pool.request()
                .input('idUsuario', sql.Int, req.usuario.idUsuario)
                .query('SELECT noControl FROM estudiantes WHERE idUsuario = @idUsuario');
            
            if (consultaAlumno.recordset.length > 0) {
                noControl = consultaAlumno.recordset[0].noControl;
            }
        }

        // Si no hay token (para pruebas), usar el estudiante por defecto
        if (!noControl) {
            noControl = '20390123'; 
        }

        // 2. Hacer la consulta para traer los trabajos de ese estudiante
        const resultado = await pool.request()
            .input('noControl', sql.NVarChar(20), noControl)
            .query(`
                SELECT 
                t.idTrabajo, 
                t.titulo, 
                t.estadoPublicacion, 
                t.fechaCreacion,
                tt.nombreTipo AS tipoTitulacion,
                (SELECT TOP 1 rutaArchivo FROM archivosDocumentales ad WHERE ad.idTrabajo = t.idTrabajo ORDER BY idArchivo DESC) AS archivoRuta,
                -- Aquí traemos las páginas reales que el pdf-parse detectó al subir el archivo
                ISNULL((SELECT TOP 1 numeroPaginas FROM trabajosTitulacion WHERE idTrabajo = t.idTrabajo), 0) AS numeroPaginas
                FROM trabajosTitulacion t
                INNER JOIN trabajoAlumnos ta ON t.idTrabajo = ta.idTrabajo
                INNER JOIN tipoTitulacion tt ON t.idTipoTitulacion = tt.idTipoTitulacion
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
