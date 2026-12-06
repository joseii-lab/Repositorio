// ==========================================
// MÓDULO DE ADMINISTRACIÓN - ACTIVIDAD 26
// ==========================================
const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');

// Asumimos que ya tienes configurada la conexión a la BD. 
// Si la configuraste en un archivo aparte (ej. db.js), impórtala aquí.
// Si la tienes en login.js, puedes exportarla o volver a crearla aquí.
// Por ahora, usaré la sintaxis estándar de mssql:
const { sql, poolPromise } = require('./db');
const TecNMAuthService = require('./TecNMAuthService');

async function registrarLog(pool, idUsuario, accion, idTrabajo, detalle) {
    await pool.request()
        .input('idUsuario', sql.Int, idUsuario)
        .input('accion', sql.NVarChar(100), accion)
        .input('idTrabajo', sql.NVarChar(50), String(idTrabajo))
        .input('detalle', sql.NVarChar(sql.MAX), detalle)
        .query(`
            INSERT INTO logsSistema (idUsuario, accion, tablaAfectada, idRegistroAfectado, detalle, fechaEvento)
            VALUES (@idUsuario, @accion, N'trabajosTitulacion', @idTrabajo, @detalle, GETDATE())
        `);
}

/**
 * ============================================================================
 * LÓGICA DE RESOLUCIÓN DE AUTORES EN 3 PASOS:
 * ============================================================================
 * Resuelve el nombre completo del autor a partir de su número de control:
 * 1. Buscar al autor por su número de control en la tabla local 'estudiantes'.
 * 2. Si NO lo encuentra en la base de datos local, buscar en 'alumnos_cache.json'
 *    usando TecNMAuthService.buscarEnCache().
 * 3. Si tampoco está en el caché, buscar en la API en vivo
 *    usando TecNMAuthService.buscarEnApiEnVivo().
 * Fallback: Si no se encuentra en ninguna fuente, devuelve la matrícula.
 * ============================================================================
 * @param {string} noControl - Número de control del estudiante
 * @param {string|null} nombreLocal - Nombre si ya fue obtenido de la BD local
 * @param {Map<string, string>} [cacheSesion] - Caché en memoria para optimizar la consulta masiva
 * @returns {Promise<string>} Nombre completo resuelto
 */
async function resolverNombreAutor(noControl, nombreLocal = null, cacheSesion = null) {
    const matricula = String(noControl || '').trim();
    if (!matricula || matricula.toUpperCase() === 'N/A') return 'Sin autor asignado';

    // Evitar búsquedas duplicadas para la misma matrícula dentro de la misma petición
    if (cacheSesion && cacheSesion.has(matricula)) {
        return cacheSesion.get(matricula);
    }

    // -------------------------------------------------------------
    // PASO 1: Buscar al autor por número de control en BD local
    // -------------------------------------------------------------
    if (nombreLocal && typeof nombreLocal === 'string' && nombreLocal.trim() !== '' && nombreLocal.trim() !== 'Sin autor asignado') {
        const nombreLimpio = nombreLocal.trim();
        if (cacheSesion) cacheSesion.set(matricula, nombreLimpio);
        return nombreLimpio;
    }

    try {
        const pool = await poolPromise;
        const consultaLocal = await pool.request()
            .input('noControl', sql.NVarChar(50), matricula)
            .query(`
                SELECT LTRIM(RTRIM(CONCAT(nombre, ' ', primerApellido, ' ', ISNULL(segundoApellido, '')))) AS nombreCompleto
                FROM estudiantes
                WHERE noControl = @noControl
            `);

        if (consultaLocal.recordset.length > 0) {
            const nombreDb = (consultaLocal.recordset[0].nombreCompleto || '').trim();
            if (nombreDb !== '') {
                if (cacheSesion) cacheSesion.set(matricula, nombreDb);
                return nombreDb;
            }
        }
    } catch (errBd) {
        console.warn(`[admin.js] Error al consultar estudiante ${matricula} en BD local:`, errBd.message);
    }

    // -------------------------------------------------------------
    // PASO 2: Buscar en el archivo local 'alumnos_cache.json'
    // -------------------------------------------------------------
    try {
        const alumnoCache = TecNMAuthService.buscarEnCache(matricula);
        if (alumnoCache && alumnoCache.nombreCompleto && alumnoCache.nombreCompleto.trim() !== '') {
            const nombreCache = alumnoCache.nombreCompleto.trim();
            if (cacheSesion) cacheSesion.set(matricula, nombreCache);
            return nombreCache;
        }
    } catch (errCache) {
        console.warn(`[admin.js] Error al buscar estudiante ${matricula} en caché:`, errCache.message);
    }

    // -------------------------------------------------------------
    // PASO 3: Buscar en la API externa en vivo del TecNM
    // -------------------------------------------------------------
    try {
        const alumnoApi = await TecNMAuthService.buscarEnApiEnVivo(matricula);
        if (alumnoApi && alumnoApi.nombreCompleto && alumnoApi.nombreCompleto.trim() !== '') {
            const nombreApi = alumnoApi.nombreCompleto.trim();
            if (cacheSesion) cacheSesion.set(matricula, nombreApi);
            return nombreApi;
        }
    } catch (errApi) {
        console.warn(`[admin.js] Error al buscar estudiante ${matricula} en API en vivo:`, errApi.message);
    }

    // -------------------------------------------------------------
    // FALLBACK: Si no se encuentra en ninguna fuente, devolver matrícula
    // -------------------------------------------------------------
    const fallback = matricula;
    if (cacheSesion) cacheSesion.set(matricula, fallback);
    return fallback;
}

// ==========================================
// 1. LEER: Obtener todos los trabajos (Para el Admin)
// ==========================================
// Ruta: GET /api/admin/trabajos
router.get('/trabajos', async (req, res) => {
    try {
        const pool = await poolPromise;

        // Consulta de los trabajos de titulación con sus metadatos principales
        const resultado = await pool.request().query(`
            SELECT
                t.idTrabajo,
                t.titulo,
                t.resumen,
                t.estadoPublicacion,
                t.fechaCreacion,
                t.numeroPaginas,
                tt.nombreTipo AS tipoTitulacion,
                d.nombreDepartamento AS departamento,
                LTRIM(RTRIM(CONCAT(a.nombre, ' ', a.primerApellido, ' ', ISNULL(a.segundoApellido, '')))) AS asesor,
                archivo.nombreArchivo,
                archivo.rutaArchivo,
                -- Tags asociados al trabajo de titulación
                (
                    SELECT STRING_AGG(tg.nombre, ', ')
                    FROM trabajoTags tt
                    JOIN tags tg ON tt.idTag = tg.idTag
                    WHERE tt.idTrabajo = t.idTrabajo
                ) AS tags
            FROM trabajosTitulacion t
            INNER JOIN tipoTitulacion tt ON tt.idTipoTitulacion = t.idTipoTitulacion
            LEFT JOIN asesores a ON a.idAsesor = t.idAsesor
            LEFT JOIN departamentos d ON d.idDepartamento = a.idDepartamento
            OUTER APPLY (
                SELECT TOP 1 nombreArchivo, rutaArchivo
                FROM archivosDocumentales ad
                WHERE ad.idTrabajo = t.idTrabajo
                ORDER BY ad.fechaCarga DESC, ad.idArchivo DESC
            ) archivo
            ORDER BY t.fechaCreacion DESC, t.idTrabajo DESC
        `);

        // Obtener los autores vinculados en 'trabajoAlumnos' (con LEFT JOIN a estudiantes)
        const resultadoAlumnos = await pool.request().query(`
            SELECT 
                ta.idTrabajo,
                ta.noControl,
                LTRIM(RTRIM(CONCAT(e.nombre, ' ', e.primerApellido, ' ', ISNULL(e.segundoApellido, '')))) AS nombreLocal
            FROM trabajoAlumnos ta
            LEFT JOIN estudiantes e ON e.noControl = ta.noControl
        `);

        // Agrupar los alumnos por idTrabajo
        const mapaTrabajoAlumnos = new Map();
        for (const fila of resultadoAlumnos.recordset) {
            if (!mapaTrabajoAlumnos.has(fila.idTrabajo)) {
                mapaTrabajoAlumnos.set(fila.idTrabajo, []);
            }
            mapaTrabajoAlumnos.get(fila.idTrabajo).push(fila);
        }

        const cacheSesion = new Map();
        const trabajos = resultado.recordset;

        // Resolver los nombres de los autores para cada trabajo aplicando la lógica de 3 pasos
        for (const trabajo of trabajos) {
            const listaAlumnos = mapaTrabajoAlumnos.get(trabajo.idTrabajo) || [];

            if (listaAlumnos.length > 0) {
                const nombresResueltos = [];
                const matriculas = [];

                for (const alumno of listaAlumnos) {
                    matriculas.push(alumno.noControl);
                    const nombre = await resolverNombreAutor(alumno.noControl, alumno.nombreLocal, cacheSesion);
                    nombresResueltos.push(nombre);
                }

                const autoresTexto = nombresResueltos.join(', ') || 'Sin autor asignado';
                trabajo.autores = autoresTexto;
                trabajo.autor = autoresTexto; // Soporte para ambos nombres de campo
                trabajo.matriculas = matriculas.join(', ') || 'N/A';
            } else {
                trabajo.autores = 'Sin autor asignado';
                trabajo.autor = 'Sin autor asignado';
                trabajo.matriculas = 'N/A';
            }
        }

        res.json(trabajos);
    } catch (error) {
        console.error('Error al obtener trabajos:', error);
        res.status(500).json({ mensaje: 'Error interno del servidor al obtener trabajos.', error: error.message });
    }
});

// ==========================================
// 1.1 LEER: Obtener detalle de un trabajo específico
// ==========================================
// Ruta: GET /api/admin/trabajos/:id
router.get('/trabajos/:id', async (req, res) => {
    const idTrabajo = Number(req.params.id);
    if (!Number.isInteger(idTrabajo) || idTrabajo <= 0) {
        return res.status(400).json({ mensaje: 'ID de trabajo inválido.' });
    }

    try {
        const pool = await poolPromise;
        const resultado = await pool.request()
            .input('idTrabajo', sql.Int, idTrabajo)
            .query(`
                SELECT
                    t.idTrabajo,
                    t.titulo,
                    t.resumen,
                    t.estadoPublicacion,
                    t.fechaCreacion,
                    t.numeroPaginas,
                    tt.nombreTipo AS tipoTitulacion,
                    d.nombreDepartamento AS departamento,
                    LTRIM(RTRIM(CONCAT(a.nombre, ' ', a.primerApellido, ' ', ISNULL(a.segundoApellido, '')))) AS asesor,
                    archivo.nombreArchivo,
                    archivo.rutaArchivo,
                    (
                        SELECT STRING_AGG(tg.nombre, ', ')
                        FROM trabajoTags tt
                        JOIN tags tg ON tt.idTag = tg.idTag
                        WHERE tt.idTrabajo = t.idTrabajo
                    ) AS tags
                FROM trabajosTitulacion t
                INNER JOIN tipoTitulacion tt ON tt.idTipoTitulacion = t.idTipoTitulacion
                LEFT JOIN asesores a ON a.idAsesor = t.idAsesor
                LEFT JOIN departamentos d ON d.idDepartamento = a.idDepartamento
                OUTER APPLY (
                    SELECT TOP 1 nombreArchivo, rutaArchivo
                    FROM archivosDocumentales ad
                    WHERE ad.idTrabajo = t.idTrabajo
                    ORDER BY ad.fechaCarga DESC, ad.idArchivo DESC
                ) archivo
                WHERE t.idTrabajo = @idTrabajo
            `);

        if (resultado.recordset.length === 0) {
            return res.status(404).json({ mensaje: 'Trabajo no encontrado.' });
        }

        const trabajo = resultado.recordset[0];

        // Obtener los autores vinculados a este trabajo
        const resultadoAlumnos = await pool.request()
            .input('idTrabajo', sql.Int, idTrabajo)
            .query(`
                SELECT 
                    ta.noControl,
                    LTRIM(RTRIM(CONCAT(e.nombre, ' ', e.primerApellido, ' ', ISNULL(e.segundoApellido, '')))) AS nombreLocal
                FROM trabajoAlumnos ta
                LEFT JOIN estudiantes e ON e.noControl = ta.noControl
                WHERE ta.idTrabajo = @idTrabajo
            `);

        const nombres = [];
        const matriculas = [];
        for (const alumno of resultadoAlumnos.recordset) {
            matriculas.push(alumno.noControl);
            const nombre = await resolverNombreAutor(alumno.noControl, alumno.nombreLocal);
            nombres.push(nombre);
        }

        const autoresTexto = nombres.join(', ') || 'Sin autor asignado';
        trabajo.autores = autoresTexto;
        trabajo.autor = autoresTexto;
        trabajo.matriculas = matriculas.join(', ') || 'N/A';

        res.json(trabajo);
    } catch (error) {
        console.error('Error al obtener detalle de trabajo:', error);
        res.status(500).json({ mensaje: 'Error interno al obtener detalle del trabajo.', error: error.message });
    }
});


// Descargar el PDF asociado a un trabajo. Esta ruta queda protegida por el middleware de administrador.
router.get('/trabajos/:id/archivo', async (req, res) => {
    const idTrabajo = Number(req.params.id);
    if (!Number.isInteger(idTrabajo) || idTrabajo <= 0) {
        return res.status(400).json({ mensaje: 'ID de trabajo inválido.' });
    }
    try {
        const pool = await poolPromise;
        const resultado = await pool.request()
            .input('idTrabajo', sql.Int, idTrabajo)
            .query(`SELECT TOP 1 nombreArchivo, rutaArchivo FROM archivosDocumentales WHERE idTrabajo = @idTrabajo ORDER BY fechaCarga DESC, idArchivo DESC`);
        if (!resultado.recordset.length) return res.status(404).json({ mensaje: 'El trabajo no tiene un documento registrado.' });
        const nombreArchivo = resultado.recordset[0].nombreArchivo;
        const nombreSeguro = path.basename(resultado.recordset[0].rutaArchivo || '');
        const rutaCompleta = path.join(__dirname, 'uploads', nombreSeguro);
        if (!nombreSeguro || !fs.existsSync(rutaCompleta)) {
            return res.status(404).json({ mensaje: 'El archivo PDF no se encuentra en el servidor.' });
        }
        return res.download(rutaCompleta, nombreArchivo);
    } catch (error) {
        console.error('Error al descargar archivo:', error);
        return res.status(500).json({ mensaje: 'No fue posible descargar el documento.', error: error.message });
    }
});

// ==========================================
// 2. ACTUALIZAR: Cambiar estado de publicación
// ==========================================
// Ruta: PUT /api/admin/trabajos/:id/estado
router.put('/trabajos/:id/estado', async (req, res) => {
    const idTrabajo = Number(req.params.id);
    const { nuevoEstado } = req.body;
    const estadosValidos = ['Borrador', 'En Revision', 'Aprobado', 'Publicado', 'Rechazado', 'Eliminado'];
    if (!Number.isInteger(idTrabajo) || idTrabajo <= 0 || !estadosValidos.includes(nuevoEstado)) {
        return res.status(400).json({ mensaje: 'El ID o estado del trabajo no es válido.' });
    }
    try {
        const pool = await poolPromise;
        const resultado = await pool.request()
            .input('id', sql.Int, idTrabajo)
            .input('estado', sql.NVarChar(20), nuevoEstado)
            .query(`UPDATE trabajosTitulacion SET estadoPublicacion = @estado, fechaModificacion = GETDATE() WHERE idTrabajo = @id`);
        if (!resultado.rowsAffected[0]) return res.status(404).json({ mensaje: 'Trabajo no encontrado.' });
        await registrarLog(pool, req.usuario.idUsuario, 'CAMBIO_ESTADO_TRABAJO', idTrabajo, `El estado del trabajo ${idTrabajo} cambió a ${nuevoEstado}.`);
        res.json({ mensaje: `Estado del trabajo ${idTrabajo} actualizado a ${nuevoEstado}.` });
    } catch (error) {
        console.error('Error al actualizar estado:', error);
        res.status(500).json({ mensaje: 'Error al actualizar el estado.', error: error.message });
    }
});

// ==========================================
// 3. ELIMINAR: Borrar un trabajo
// ==========================================
// Ruta: DELETE /api/admin/trabajos/:id
router.delete('/trabajos/:id', async (req, res) => {
    const idTrabajo = Number(req.params.id);
    if (!Number.isInteger(idTrabajo) || idTrabajo <= 0) return res.status(400).json({ mensaje: 'ID de trabajo inválido.' });
    try {
        const pool = await poolPromise;
        const resultado = await pool.request().input('id', sql.Int, idTrabajo)
            .query('DELETE FROM trabajosTitulacion WHERE idTrabajo = @id');
        if (!resultado.rowsAffected[0]) return res.status(404).json({ mensaje: 'Trabajo no encontrado.' });
        await registrarLog(pool, req.usuario.idUsuario, 'ELIMINACION_TRABAJO', idTrabajo, `Se eliminó el trabajo con ID ${idTrabajo}.`);
        res.json({ mensaje: `Trabajo ${idTrabajo} eliminado correctamente.` });
    } catch (error) {
        console.error('Error al eliminar trabajo:', error);
        res.status(500).json({ mensaje: 'Error al eliminar el trabajo.', error: error.message });
    }
});

// ==========================================
// 4. ACTUALIZAR: Editar metadatos del trabajo (Título y Resumen)
// ==========================================
// Ruta: PUT /api/admin/trabajos/:id/metadatos
router.put('/trabajos/:id/metadatos', async (req, res) => {
    const idTrabajo = Number(req.params.id);
    const { nuevoTitulo, nuevoResumen } = req.body;
    if (!Number.isInteger(idTrabajo) || idTrabajo <= 0 || !String(nuevoTitulo || '').trim()) {
        return res.status(400).json({ mensaje: 'El ID y el título del trabajo son obligatorios.' });
    }
    try {
        const pool = await poolPromise;
        const resultado = await pool.request()
            .input('id', sql.Int, idTrabajo)
            .input('titulo', sql.NVarChar(255), String(nuevoTitulo).trim())
            .input('resumen', sql.NVarChar(sql.MAX), nuevoResumen || null)
            .query(`UPDATE trabajosTitulacion SET titulo = @titulo, resumen = @resumen, fechaModificacion = GETDATE() WHERE idTrabajo = @id`);
        if (!resultado.rowsAffected[0]) return res.status(404).json({ mensaje: 'Trabajo no encontrado.' });
        await registrarLog(pool, req.usuario.idUsuario, 'ACTUALIZACION_TRABAJO', idTrabajo, `Se actualizaron los metadatos del trabajo ${idTrabajo}.`);
        res.json({ mensaje: `Metadatos del trabajo ${idTrabajo} actualizados correctamente.` });
    } catch (error) {
        console.error('Error al editar metadatos:', error);
        res.status(500).json({ mensaje: 'Error interno al actualizar los datos.', error: error.message });
    }
});


// ==========================================
// 5. PUBLICACIÓN DE TRABAJOS (ADMIN)
// ==========================================

// Ruta: GET /api/admin/trabajos-por-publicar
// Devuelve los trabajos con estado 'En Revision' o 'Aprobado' con autores resueltos
router.get('/trabajos-por-publicar', async (req, res) => {
    try {
        const pool = await poolPromise;
        const resultado = await pool.request().query(`
            SELECT 
                t.idTrabajo,
                t.titulo,
                t.estadoPublicacion,
                t.visibilidad,
                t.fechaCreacion
            FROM trabajosTitulacion t
            WHERE t.estadoPublicacion IN ('En Revision', 'En Revisión', 'Aprobado')
            ORDER BY t.fechaCreacion DESC
        `);

        // Obtener los autores vinculados a los trabajos por publicar (con LEFT JOIN a estudiantes)
        const resultadoAlumnos = await pool.request().query(`
            SELECT 
                ta.idTrabajo,
                ta.noControl,
                LTRIM(RTRIM(CONCAT(e.nombre, ' ', e.primerApellido, ' ', ISNULL(e.segundoApellido, '')))) AS nombreLocal
            FROM trabajoAlumnos ta
            LEFT JOIN estudiantes e ON e.noControl = ta.noControl
        `);

        const mapaTrabajoAlumnos = new Map();
        for (const fila of resultadoAlumnos.recordset) {
            if (!mapaTrabajoAlumnos.has(fila.idTrabajo)) {
                mapaTrabajoAlumnos.set(fila.idTrabajo, []);
            }
            mapaTrabajoAlumnos.get(fila.idTrabajo).push(fila);
        }

        const cacheSesion = new Map();
        const trabajos = resultado.recordset;

        for (const trabajo of trabajos) {
            const listaAlumnos = mapaTrabajoAlumnos.get(trabajo.idTrabajo) || [];
            if (listaAlumnos.length > 0) {
                const nombres = [];
                const matriculas = [];
                for (const al of listaAlumnos) {
                    matriculas.push(al.noControl);
                    const nombreResuelto = await resolverNombreAutor(al.noControl, al.nombreLocal, cacheSesion);
                    nombres.push(nombreResuelto);
                }
                const autoresTexto = nombres.join(', ') || 'Sin autor asignado';
                trabajo.autor = autoresTexto;
                trabajo.autores = autoresTexto;
                trabajo.matriculas = matriculas.join(', ') || 'N/A';
            } else {
                trabajo.autor = 'Sin autor asignado';
                trabajo.autores = 'Sin autor asignado';
                trabajo.matriculas = 'N/A';
            }
        }

        res.json(trabajos);
    } catch (error) {
        console.error("Error al obtener trabajos por publicar:", error);
        res.status(500).json({ mensaje: "Error interno al obtener los trabajos pendientes de publicación", error: error.message });
    }
});

// Ruta: PUT /api/admin/publicar-trabajo/:id
// Actualiza el trabajo a estadoPublicacion = 'Publicado' y visibilidad = 'Publico'
router.put('/publicar-trabajo/:id', async (req, res) => {
    const idTrabajo = req.params.id;

    try {
        const pool = await poolPromise;

        // Validar que el trabajo exista y que haya sido 'Aprobado' por el docente/asesor
        const check = await pool.request()
            .input('id', sql.Int, idTrabajo)
            .query('SELECT idTrabajo, estadoPublicacion, titulo FROM trabajosTitulacion WHERE idTrabajo = @id');

        if (check.recordset.length === 0) {
            return res.status(404).json({ mensaje: `No se encontró el trabajo con ID ${idTrabajo}` });
        }

        const estadoActual = (check.recordset[0].estadoPublicacion || '').trim();
        if (estadoActual !== 'Aprobado') {
            return res.status(400).json({ 
                mensaje: `Solo se pueden publicar trabajos previamente evaluados y con estado 'Aprobado' por los docentes/asesores. (Estado actual: '${estadoActual}')` 
            });
        }

        const resultado = await pool.request()
            .input('id', sql.Int, idTrabajo)
            .query(`
                UPDATE trabajosTitulacion
                SET estadoPublicacion = N'Publicado',
                    visibilidad = N'Publico',
                    fechaModificacion = GETDATE()
                WHERE idTrabajo = @id
            `);

        await registrarLog(pool, req.usuario.idUsuario, 'PUBLICACION_TRABAJO', idTrabajo, `Se publicó el trabajo ${idTrabajo} en el repositorio institucional.`);
        res.json({ mensaje: `Trabajo ${idTrabajo} publicado exitosamente en el repositorio institucional` });
    } catch (error) {
        console.error("Error al publicar trabajo:", error);
        res.status(500).json({ mensaje: "Error al publicar el trabajo", error: error.message });
    }
});

// Ruta: PUT /api/admin/dar-baja-trabajo/:id
// Da de baja un trabajo cambiando su estado a 'Eliminado' y visibilidad a 'Restringido'
router.put('/dar-baja-trabajo/:id', async (req, res) => {
    const idTrabajo = req.params.id;

    try {
        const pool = await poolPromise;

        // Validar que el trabajo exista
        const check = await pool.request()
            .input('id', sql.Int, idTrabajo)
            .query('SELECT idTrabajo, estadoPublicacion, titulo FROM trabajosTitulacion WHERE idTrabajo = @id');

        if (check.recordset.length === 0) {
            return res.status(404).json({ mensaje: `No se encontró el trabajo con ID ${idTrabajo}` });
        }

        const titulo = check.recordset[0].titulo;

        // Actualizamos estado a Eliminado y visibilidad a Restringido
        await pool.request()
            .input('id', sql.Int, idTrabajo)
            .query(`
                UPDATE trabajosTitulacion
                SET estadoPublicacion = N'Eliminado',
                    visibilidad = N'Restringido',
                    fechaModificacion = GETDATE()
                WHERE idTrabajo = @id
            `);

        // Registrar acción en logs del sistema
        await registrarLog(pool, req.usuario.idUsuario, 'BAJA_TRABAJO', idTrabajo, `Se dio de baja el trabajo "${titulo}" (ID: ${idTrabajo}).`);
        res.json({ mensaje: `El trabajo "${titulo}" fue dado de baja exitosamente del repositorio.` });
    } catch (error) {
        console.error("Error al dar de baja el trabajo:", error);
        res.status(500).json({ mensaje: "Error al dar de baja el trabajo", error: error.message });
    }
});

// ==========================================
// 6. USUARIOS: Obtener usuarios locales y de la API (Búsqueda bajo demanda)
// ==========================================
// Ruta: GET /api/admin/usuarios
router.get('/usuarios', async (req, res) => {
    try {
        const pool = await poolPromise;
        const { buscar = '', rol = '' } = req.query;
        let usuariosFinales = [];

        // 1. Buscar en la Base de Datos Local (Estudiantes y Admin/Personal)
        // Nota: Asegúrate de que los nombres de las columnas (nombre, correo, etc.) coincidan con tu tabla real.
        let queryLocal = `
            SELECT 
                noControl AS matricula,
                LTRIM(RTRIM(CONCAT(nombre, ' ', primerApellido, ' ', ISNULL(segundoApellido, '')))) AS nombre,
                correoInstitucional AS correo,
                'Estudiante' AS rol,
                'Activo' AS estado,
                'Local' AS origen
            FROM estudiantes
        `;
        
        // Si hay búsqueda, filtramos en SQL
        if (buscar) {
            queryLocal += ` WHERE noControl LIKE @buscar OR nombre LIKE @buscar OR correoInstitucional LIKE @buscar`;
        }

        const requestLocal = pool.request();
        if (buscar) requestLocal.input('buscar', sql.NVarChar(100), `%${buscar}%`);
        
        const resultadoLocal = await requestLocal.query(queryLocal);
        usuariosFinales = resultadoLocal.recordset;

        // 2. Si hay búsqueda o se piden docentes, buscar en el Caché de la API
        if (buscar || rol === 'Docente') {
            // Leer alumnos del caché
            if (rol === '' || rol === 'Estudiante' || rol === 'Todos') {
                const cachePath = path.join(__dirname, 'alumnos_cache.json');
                if (fs.existsSync(cachePath)) {
                    const alumnosCache = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
                    const alumnosFiltrados = alumnosCache.filter(a => {
                        const nombre = String(a.nombre_completo || a.nombre || '').toLowerCase();
                        const matricula = String(a.no_de_control || a.matricula || '').toLowerCase();
                        const correo = String(a.correo_institucional || '').toLowerCase();
                        const termino = buscar.toLowerCase();
                        return nombre.includes(termino) || matricula.includes(termino) || correo.includes(termino);
                    }).slice(0, 50); // Límite de 50 para no trabar

                    const alumnosMapeados = alumnosFiltrados.map(a => ({
                        matricula: a.no_de_control || a.matricula,
                        nombre: a.nombre_completo || a.nombre,
                        correo: a.correo_institucional || 'N/A',
                        rol: 'Estudiante',
                        estado: 'Activo',
                        origen: 'API'
                    }));
                    usuariosFinales = [...usuariosFinales, ...alumnosMapeados];
                }
            }

            // Leer docentes del caché
            if (rol === '' || rol === 'Docente' || rol === 'Todos') {
                const cacheDocPath = path.join(__dirname, 'docentes_cache.json');
                if (fs.existsSync(cacheDocPath)) {
                    const docentesCache = JSON.parse(fs.readFileSync(cacheDocPath, 'utf8'));
                    const docentesFiltrados = docentesCache.filter(d => {
                        const nombre = String(d.nombre_empleado || d.nombre || '').toLowerCase();
                        const rfc = String(d.rfc || d.no_tarjeta || '').toLowerCase();
                        const termino = buscar.toLowerCase();
                        return nombre.includes(termino) || rfc.includes(termino);
                    }).slice(0, 50);

                    const docentesMapeados = docentesFiltrados.map(d => ({
                        matricula: d.rfc || d.no_tarjeta,
                        nombre: d.nombre_empleado || d.nombre,
                        correo: 'N/A', // Los docentes en la API no suelen traer correo
                        rol: 'Docente',
                        estado: 'Activo',
                        origen: 'API'
                    }));
                    usuariosFinales = [...usuariosFinales, ...docentesMapeados];
                }
            }
        }

        res.json({ data: usuariosFinales });

    } catch (error) {
        console.error('Error al obtener usuarios:', error);
        res.status(500).json({ mensaje: 'Error interno al obtener usuarios', error: error.message });
    }
});

// ==========================================
// 7. BLOQUEAR EDICIÓN/BORRADO DE USUARIOS DE LA API
// ==========================================
// Ruta: PUT /api/admin/usuarios/:id
router.put('/usuarios/:matricula', async (req, res) => {
    const { matricula } = req.params;
    // Aquí deberías validar si la matrícula está en el caché (si es origen API)
    // Si es de la API, retornas un error 403.
    
    // Ejemplo de validación:
    /*
    const esDeApi = verificarSiEstaEnCache(matricula);
    if (esDeApi) {
        return res.status(403).json({ mensaje: 'Los usuarios de la API son de solo lectura y no se pueden editar.' });
    }
    */
    
    // ... tu lógica de actualización local aquí ...
    res.json({ mensaje: 'Usuario local actualizado' });
});

// Exportamos el router para usarlo en tu archivo principal (index.js o login.js)
module.exports = router;