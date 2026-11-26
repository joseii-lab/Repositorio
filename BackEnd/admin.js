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
const { sql, poolPromise } = require('./db'); // <-- ESTO ES LO ÚNICO QUE VA AQUÍ ARRIBA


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

// ==========================================
// 1. LEER: Obtener todos los trabajos (Para el Admin)
// ==========================================
// Ruta: GET /api/admin/trabajos
router.get('/trabajos', async (req, res) => {
    try {
        const pool = await poolPromise;
        const resultado = await pool.request().query(`
            SELECT
                t.idTrabajo,
                t.titulo,
                t.resumen,
                t.estadoPublicacion,
                t.fechaCreacion,
                t.numeroPaginas,
                tt.nombreTipo AS tipoTitulacion,
                ISNULL((
                    SELECT STRING_AGG(LTRIM(RTRIM(CONCAT(e.nombre, ' ', e.primerApellido, ' ', ISNULL(e.segundoApellido, '')))), ', ')
                    FROM trabajoAlumnos ta
                    INNER JOIN estudiantes e ON e.noControl = ta.noControl
                    WHERE ta.idTrabajo = t.idTrabajo
                ), N'Sin autor asignado') AS autores,
                ISNULL((
                    SELECT STRING_AGG(ta.noControl, ', ')
                    FROM trabajoAlumnos ta
                    WHERE ta.idTrabajo = t.idTrabajo
                ), N'N/A') AS matriculas,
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
        res.json(resultado.recordset);
    } catch (error) {
        console.error('Error al obtener trabajos:', error);
        res.status(500).json({ mensaje: 'Error interno del servidor al obtener trabajos.', error: error.message });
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
// Devuelve los trabajos con estado 'En Revision' o 'Aprobado'
router.get('/trabajos-por-publicar', async (req, res) => {
    try {
        const pool = await poolPromise;
        const resultado = await pool.request().query(`
            SELECT 
                t.idTrabajo,
                t.titulo,
                t.estadoPublicacion,
                t.visibilidad,
                t.fechaCreacion,
                ISNULL(
                    (
                        SELECT STRING_AGG(LTRIM(RTRIM(CONCAT(e.nombre, ' ', e.primerApellido, ' ', ISNULL(e.segundoApellido, '')))), ', ')
                        FROM trabajoAlumnos ta
                        INNER JOIN estudiantes e ON ta.noControl = e.noControl
                        WHERE ta.idTrabajo = t.idTrabajo
                    ),
                    'Sin autor asignado'
                ) AS autor
            FROM trabajosTitulacion t
            WHERE t.estadoPublicacion IN ('En Revision', 'En Revisión', 'Aprobado')
            ORDER BY t.fechaCreacion DESC
        `);

        res.json(resultado.recordset);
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

// Exportamos el router para usarlo en tu archivo principal (index.js o login.js)
module.exports = router;