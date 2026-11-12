// ==========================================
// MÓDULO DE ADMINISTRACIÓN - ACTIVIDAD 26
// ==========================================
const express = require('express');
const router = express.Router();

// Asumimos que ya tienes configurada la conexión a la BD. 
// Si la configuraste en un archivo aparte (ej. db.js), impórtala aquí.
// Si la tienes en login.js, puedes exportarla o volver a crearla aquí.
// Por ahora, usaré la sintaxis estándar de mssql:
const { sql, poolPromise } = require('./db'); // <-- ESTO ES LO ÚNICO QUE VA AQUÍ ARRIBA

// ==========================================
// 1. LEER: Obtener todos los trabajos (Para el Admin)
// ==========================================
// Ruta: GET /api/admin/trabajos
router.get('/trabajos', async (req, res) => {
    try {
        const pool = await poolPromise;
        // Consulta SQL para traer todos los trabajos. 
        // Nota: Ajusta los nombres de las columnas según tu tabla exacta en baseDeDatos.sql
        const resultado = await pool.request().query(`
            SELECT idTrabajo, titulo, estadoPublicacion, idEstudiante 
            FROM trabajosTitulacion 
            ORDER BY idTrabajo DESC
        `);
        
        res.json(resultado.recordset); // recordset contiene los datos de la tabla
    } catch (error) {
        console.error("Error al obtener trabajos:", error);
        res.status(500).json({ mensaje: "Error interno del servidor al obtener trabajos" });
    }
});

// ==========================================
// 2. ACTUALIZAR: Cambiar estado de publicación
// ==========================================
// Ruta: PUT /api/admin/trabajos/:id/estado
router.put('/trabajos/:id/estado', async (req, res) => {
    const idTrabajo = req.params.id;
    const { nuevoEstado } = req.body; // Ej: "Publicado" o "Oculto"

    try {
        const pool = await poolPromise;
        await pool.request()
            .input('id', sql.Int, idTrabajo)
            .input('estado', sql.VarChar, nuevoEstado)
            .query(`
                UPDATE trabajosTitulacion 
                SET estadoPublicacion = @estado 
                WHERE idTrabajo = @id
            `);
            
        res.json({ mensaje: `Estado del trabajo ${idTrabajo} actualizado a ${nuevoEstado}` });
    } catch (error) {
        console.error("Error al actualizar estado:", error);
        res.status(500).json({ mensaje: "Error al actualizar el estado" });
    }
});

// ==========================================
// 3. ELIMINAR: Borrar un trabajo
// ==========================================
// Ruta: DELETE /api/admin/trabajos/:id
router.delete('/trabajos/:id', async (req, res) => {
    const idTrabajo = req.params.id;

    try {
        const pool = await poolPromise;
        // Ojo: Si tienes restricciones de llave foránea (FK), quizás debas borrar primero 
        // los registros relacionados (como archivos o revisiones).
        await pool.request()
            .input('id', sql.Int, idTrabajo)
            .query('DELETE FROM trabajosTitulacion WHERE idTrabajo = @id');
            
        res.json({ mensaje: `Trabajo ${idTrabajo} eliminado correctamente` });
    } catch (error) {
        console.error("Error al eliminar trabajo:", error);
        res.status(500).json({ mensaje: "Error al eliminar. Puede que tenga datos relacionados." });
    }
});

// ==========================================
// 4. ACTUALIZAR: Editar metadatos del trabajo (Título y Resumen)
// ==========================================
// Ruta: PUT /api/admin/trabajos/:id/metadatos
router.put('/trabajos/:id/metadatos', async (req, res) => {
    const idTrabajo = req.params.id;
    const { nuevoTitulo, nuevoResumen } = req.body;

    try {
        const pool = await poolPromise;
        await pool.request()
            .input('id', sql.Int, idTrabajo)
            .input('titulo', sql.VarChar, nuevoTitulo)
            .input('resumen', sql.Text, nuevoResumen) // 'Text' o 'VarChar' depende de tu BD
            .query(`
                UPDATE trabajosTitulacion 
                SET titulo = @titulo, resumen = @resumen 
                WHERE idTrabajo = @id
            `);
            
        res.json({ mensaje: `Metadatos del trabajo ${idTrabajo} actualizados correctamente` });
    } catch (error) {
        console.error("Error al editar metadatos:", error);
        res.status(500).json({ mensaje: "Error interno al actualizar los datos" });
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
        const resultado = await pool.request()
            .input('id', sql.Int, idTrabajo)
            .query(`
                UPDATE trabajosTitulacion
                SET estadoPublicacion = N'Publicado',
                    visibilidad = N'Publico',
                    fechaModificacion = GETDATE()
                WHERE idTrabajo = @id
            `);

        if (resultado.rowsAffected[0] === 0) {
            return res.status(404).json({ mensaje: `No se encontró el trabajo con ID ${idTrabajo}` });
        }

        res.json({ mensaje: `Trabajo ${idTrabajo} publicado exitosamente en el repositorio institucional` });
    } catch (error) {
        console.error("Error al publicar trabajo:", error);
        res.status(500).json({ mensaje: "Error al publicar el trabajo", error: error.message });
    }
});

// Exportamos el router para usarlo en tu archivo principal (index.js o login.js)
module.exports = router;