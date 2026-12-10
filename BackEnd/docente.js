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
 * docente.js - Módulo de Revisión y Dictamen de Trabajos de Titulación
 * ============================================================================
 * Sprint 2 - Actividad 25
 * 
 * Descripción:
 * Proporciona los endpoints para que los docentes (rol ACT-02) puedan:
 *  1. Consultar todos los trabajos de titulación que tienen asignados como asesores.
 *  2. Evaluar y cambiar el estado de un trabajo ('Pendiente', 'Aprobado',
 *     'Requiere Cambios', 'Rechazado'), registrando las observaciones correspondientes
 *     en la tabla 'revisiones' y actualizando la tabla 'trabajosTitulacion'.
 * ============================================================================
 */

const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');

// Clave secreta institucional para validar tokens JWT
const JWT_SECRET = process.env.JWT_SECRET || 'clave_secreta_repositorio_tec_2026';

// Configuración de conexión a la base de datos SQL Server en Docker
const { sql, poolPromise } = require('./db');

// ============================================================================
// MIDDLEWARES DE AUTENTICACIÓN Y AUTORIZACIÓN PARA DOCENTES
// ============================================================================

/**
 * Middleware que verifica el token JWT y valida que el usuario pertenezca al rol ACT-02 (Docente).
 * @param {object} req - Objeto de solicitud de Express
 * @param {object} res - Objeto de respuesta de Express
 * @param {function} next - Siguiente función middleware
 */
const verificarDocente = (req, res, next) => {
    const encabezadoAutorizacion = req.headers['authorization'];
    const token = encabezadoAutorizacion && encabezadoAutorizacion.split(' ')[1];

    if (!token) {
        return res.status(401).json({
            mensaje: 'Acceso no autorizado. Se requiere un token de sesión activo.'
        });
    }

    try {
        const datosUsuario = jwt.verify(token, JWT_SECRET);

        // Validamos que el rol sea ACT-02 (Docente/Personal Académico) o Administrador (ACT-03)
        if (datosUsuario.rol !== 'ACT-02' && datosUsuario.rol !== 'ACT-03') {
            return res.status(403).json({
                mensaje: `Acceso restringido. Esta acción solo puede ser realizada por un Docente (ACT-02). Tu rol es: ${datosUsuario.rol}`
            });
        }

        req.usuario = datosUsuario;
        next();
    } catch (error) {
        return res.status(403).json({
            mensaje: 'Token de sesión inválido o expirado.',
            error: error.message
        });
    }
};

// ============================================================================
// ENDPOINT 1: GET /api/docente/mis-trabajos
// ============================================================================
/**
 * Consulta la lista de trabajos de titulación asignados al docente autenticado.
 * 
 * Qué hace:
 *  1. Identifica al asesor en la tabla 'asesores' a partir de su idUsuario o correo.
 *  2. Obtiene los trabajos vinculados junto con sus autores, archivo PDF y el último dictamen registrado.
 * 
 * Qué devuelve:
 *  - Lista de trabajos con título, tipo, autores, archivo y estado actual de revisión.
 */
router.get('/mis-trabajos', verificarDocente, async (req, res) => {
    try {
        const pool = await poolPromise;

        // 1. Obtener el idAsesor correspondiente al docente logueado
        const consultaAsesor = await pool.request()
            .input('idUsuario', sql.Int, req.usuario.idUsuario)
            .input('correoInstitucional', sql.NVarChar, req.usuario.correo)
            .query(`
                SELECT idAsesor, nombre, primerApellido 
                FROM asesores 
                WHERE idUsuario = @idUsuario OR correoInstitucional = @correoInstitucional
            `);

        if (consultaAsesor.recordset.length === 0) {
            return res.status(404).json({
                mensaje: 'No se encontró un perfil de asesor docente asociado a tu cuenta de usuario.'
            });
        }

        const idAsesorDocente = consultaAsesor.recordset[0].idAsesor;
        const nombreDocente = `${consultaAsesor.recordset[0].nombre} ${consultaAsesor.recordset[0].primerApellido}`;

        // 2. Consultar los trabajos asignados al docente con su última revisión registrada
        const consultaTrabajos = await pool.request()
            .input('idAsesor', sql.Int, idAsesorDocente)
            .query(`
                SELECT 
                    t.idTrabajo,
                    t.titulo,
                    t.resumen,
                    t.numeroPaginas,
                    t.periodoEntrega,
                    t.idioma,
                    t.estadoPublicacion,
                    t.fechaCreacion,
                    tt.nombreTipo AS tipoTitulacion,
                    (
                        SELECT STRING_AGG(CONCAT(e.nombre, ' ', e.primerApellido), ', ')
                        FROM trabajoAlumnos ta
                        JOIN estudiantes e ON e.noControl = ta.noControl
                        WHERE ta.idTrabajo = t.idTrabajo
                    ) AS autores,
                    (
                        SELECT STRING_AGG(ta.noControl, ', ')
                        FROM trabajoAlumnos ta
                        WHERE ta.idTrabajo = t.idTrabajo
                    ) AS matriculas,
                    (
                        SELECT TOP 1 nombreArchivo FROM archivosDocumentales ad 
                        WHERE ad.idTrabajo = t.idTrabajo ORDER BY idArchivo DESC
                    ) AS archivoNombre,
                    (
                        SELECT TOP 1 rutaArchivo FROM archivosDocumentales ad 
                        WHERE ad.idTrabajo = t.idTrabajo ORDER BY idArchivo DESC
                    ) AS archivoRuta,
                    r.idRevision,
                    ISNULL(r.estadoRevision, 'Pendiente') AS estadoRevision,
                    r.observaciones AS ultimasObservaciones,
                    r.fechaRevision,
                    d.nombreDepartamento AS departamento,
                    -- Tags asociados al proyecto
                    (
                        SELECT STRING_AGG(tg.nombre, ', ')
                        FROM trabajoTags tt
                        JOIN tags tg ON tt.idTag = tg.idTag
                        WHERE tt.idTrabajo = t.idTrabajo
                    ) AS tags
                FROM trabajosTitulacion t
                JOIN tipoTitulacion tt ON tt.idTipoTitulacion = t.idTipoTitulacion
                JOIN asesores a ON a.idAsesor = t.idAsesor
                JOIN departamentos d ON d.idDepartamento = a.idDepartamento
                OUTER APPLY (
                    SELECT TOP 1 idRevision, estadoRevision, observaciones, fechaRevision
                    FROM revisiones rev
                    WHERE rev.idTrabajo = t.idTrabajo
                    ORDER BY rev.fechaRevision DESC, rev.idRevision DESC
                ) r
                WHERE t.idAsesor = @idAsesor
                ORDER BY t.fechaCreacion DESC;
            `);

        return res.status(200).json({
            mensaje: 'Trabajos asignados consultados exitosamente.',
            asesor: nombreDocente,
            total: consultaTrabajos.recordset.length,
            trabajos: consultaTrabajos.recordset
        });

    } catch (error) {
        console.error('Error al consultar trabajos del docente:', error);
        return res.status(500).json({
            mensaje: 'Error interno del servidor al consultar los trabajos asignados.',
            error: error.message
        });
    }
});

// Alias amigable para mantener compatibilidad con /api/docente/revisiones
router.get('/revisiones', verificarDocente, async (req, res) => {
    // Redirige internamente a la lógica principal de mis-trabajos
    res.redirect(307, '/api/docente/mis-trabajos');
});

// ============================================================================
// ENDPOINT 2: POST /api/docente/evaluar-trabajo
// ============================================================================
/**
 * Registra una revisión, cambiando el estado del trabajo y añadiendo observaciones.
 * 
 * Qué recibe en el cuerpo (JSON):
 *  - idTrabajo: (number) ID del trabajo de titulación a evaluar (Obligatorio).
 *  - estadoRevision: (string) 'Pendiente', 'Aprobado', 'Requiere Cambios' o 'Rechazado' (Obligatorio).
 *  - observaciones: (string) Comentarios detallados del dictamen (Obligatorio).
 * 
 * Qué hace:
 *  1. Valida que el estado coincida con los 4 estados permitidos por la BD.
 *  2. Valida que las observaciones no vengan vacías.
 *  3. Inserta el nuevo dictamen en la tabla 'revisiones'.
 *  4. Sincroniza el estado en la tabla 'trabajosTitulacion'.
 *  5. Registra el evento en la bitácora 'logsSistema'.
 */
router.post('/evaluar-trabajo', verificarDocente, async (req, res) => {
    const { idTrabajo, estadoRevision, observaciones } = req.body;

    // 1. Validar presencia de parámetros
    if (!idTrabajo) {
        return res.status(400).json({
            mensaje: 'El identificador del trabajo (idTrabajo) es obligatorio.'
        });
    }

    if (!estadoRevision || typeof estadoRevision !== 'string') {
        return res.status(400).json({
            mensaje: 'Debes especificar el estado de la revisión.'
        });
    }

    if (!observaciones || observaciones.trim() === '') {
        return res.status(400).json({
            mensaje: 'Las observaciones son obligatorias al evaluar o dictaminar un trabajo.'
        });
    }

    // 2. Mapeo y normalización de estados permitidos por la BD (ckRevisionEstado)
    const mapaEstadosPermitidos = {
        'pendiente': 'Pendiente',
        'aprobado': 'Aprobado',
        'requiere cambios': 'Requiere Cambios',
        'rechazado': 'Rechazado',
        // Normalización para la opción 'En revision' enviada desde el select de RevisionesDocente.html
        'en revision': 'Pendiente',
        'en revisión': 'Pendiente'
    };

    const estadoNormalizado = mapaEstadosPermitidos[estadoRevision.trim().toLowerCase()];

    if (!estadoNormalizado) {
        return res.status(400).json({
            mensaje: `Estado de revisión no válido ('${estadoRevision}'). Los estados permitidos son: 'Pendiente', 'Aprobado', 'Requiere Cambios' o 'Rechazado'.`
        });
    }

    try {
        const pool = await poolPromise;

        // 3. Obtener el idAsesor del docente autenticado
        const consultaAsesor = await pool.request()
            .input('idUsuario', sql.Int, req.usuario.idUsuario)
            .input('correoInstitucional', sql.NVarChar, req.usuario.correo)
            .query(`
                SELECT idAsesor, nombre, primerApellido 
                FROM asesores 
                WHERE idUsuario = @idUsuario OR correoInstitucional = @correoInstitucional
            `);

        if (consultaAsesor.recordset.length === 0) {
            return res.status(404).json({
                mensaje: 'No se encontró un perfil de asesor docente asociado a tu cuenta de usuario.'
            });
        }

        const idAsesorDocente = consultaAsesor.recordset[0].idAsesor;
        const nombreDocente = `${consultaAsesor.recordset[0].nombre} ${consultaAsesor.recordset[0].primerApellido}`;

        // 4. Verificar que el trabajo exista en la base de datos
        const consultaTrabajo = await pool.request()
            .input('idTrabajo', sql.Int, idTrabajo)
            .query('SELECT idTrabajo, titulo, idAsesor FROM trabajosTitulacion WHERE idTrabajo = @idTrabajo');

        if (consultaTrabajo.recordset.length === 0) {
            return res.status(404).json({
                mensaje: `No se encontró ningún trabajo de titulación con ID ${idTrabajo}.`
            });
        }

        const trabajoExistente = consultaTrabajo.recordset[0];

        // 5. Insertar la nueva revisión en la tabla 'revisiones'
        const resultadoRevision = await pool.request()
            .input('idTrabajo', sql.Int, idTrabajo)
            .input('idAsesor', sql.Int, idAsesorDocente)
            .input('observaciones', sql.NVarChar(sql.MAX), observaciones.trim())
            .input('estadoRevision', sql.NVarChar(30), estadoNormalizado)
            .query(`
                INSERT INTO revisiones (idTrabajo, idAsesor, observaciones, estadoRevision, fechaRevision)
                VALUES (@idTrabajo, @idAsesor, @observaciones, @estadoRevision, GETDATE());
                SELECT SCOPE_IDENTITY() AS idRevision;
            `);

        const idRevisionGenerada = resultadoRevision.recordset[0].idRevision;

        // 6. Sincronizar el estado en la tabla 'trabajosTitulacion'
        // NOTA: Se usa 'En Revision' sin acento para cumplir con la restricción ckTrabajoEstado de la base de datos
        // Si el docente aprueba o rechaza, se actualiza el estado para que el alumno lo visualice de inmediato
        let nuevoEstadoPublicacion = 'En Revision';
        if (estadoNormalizado === 'Aprobado') {
            nuevoEstadoPublicacion = 'Aprobado';
        } else if (estadoNormalizado === 'Rechazado') {
            nuevoEstadoPublicacion = 'Rechazado';
        }

        await pool.request()
            .input('idTrabajo', sql.Int, idTrabajo)
            .input('estadoPublicacion', sql.NVarChar(20), nuevoEstadoPublicacion)
            .query(`
                UPDATE trabajosTitulacion
                SET estadoPublicacion = @estadoPublicacion,
                    fechaModificacion = GETDATE()
                WHERE idTrabajo = @idTrabajo;
            `);

        // 7. Registrar evento de auditoría en la tabla 'logsSistema'
        await pool.request()
            .input('idUsuario', sql.Int, req.usuario.idUsuario)
            .input('accion', sql.VarChar(50), 'DICTAMEN_DOCENTE')
            .input('tablaAfectada', sql.VarChar(50), 'revisiones')
            .input('detalle', sql.VarChar(255), `Trabajo '${trabajoExistente.titulo.slice(0, 50)}' dictaminado como '${estadoNormalizado}' por ${nombreDocente}`)
            .query(`
                INSERT INTO logsSistema (idUsuario, accion, tablaAfectada, detalle, fechaEvento)
                VALUES (@idUsuario, @accion, @tablaAfectada, @detalle, GETDATE());
            `);

        // 8. Responder exitosamente al cliente
        return res.status(201).json({
            mensaje: 'Revisión y dictamen guardados exitosamente.',
            revision: {
                idRevision: idRevisionGenerada,
                idTrabajo: idTrabajo,
                tituloTrabajo: trabajoExistente.titulo,
                estadoRevision: estadoNormalizado,
                estadoPublicacion: nuevoEstadoPublicacion,
                observaciones: observaciones.trim(),
                asesor: nombreDocente,
                fechaRevision: new Date().toISOString()
            }
        });

    } catch (error) {
        console.error('Error al guardar la revisión del docente:', error);
        return res.status(500).json({
            mensaje: 'Error interno del servidor al guardar la revisión.',
            error: error.message
        });
    }
});

// Alias tipo PUT: PUT /api/docente/trabajos/:idTrabajo/revision
router.put('/trabajos/:idTrabajo/revision', verificarDocente, async (req, res) => {
    req.body.idTrabajo = req.params.idTrabajo;
    // Llamar directamente al manejador
    return router.handle(req, res);
});

module.exports = router;
