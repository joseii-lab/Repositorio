// ==========================================
// MÓDULO DE BÚSQUEDA Y TAGS - ACTIVIDAD 27
// ==========================================
const express = require('express');
const router = express.Router();
const { sql, poolPromise } = require('./db');

// ==========================================
// 1. OBTENER TODOS LOS TAGS
// ==========================================
// Ruta: GET /api/busqueda/tags
// Devuelve una lista con todas las etiquetas registradas en el sistema.
router.get('/tags', async (req, res) => {
    try {
        const pool = await poolPromise;
        const resultado = await pool.request().query('SELECT idTag, nombre FROM tags ORDER BY nombre ASC');
        
        res.json(resultado.recordset);
    } catch (error) {
        console.error("Error al obtener tags:", error);
        res.status(500).json({ mensaje: "Error interno al obtener las etiquetas" });
    }
});

// ==========================================
// 2. BÚSQUEDA AVANZADA DE TRABAJOS
// ==========================================
// Ruta: GET /api/busqueda/trabajos?texto=xxx&idTag=1
// Permite buscar por texto en el título o filtrar por un tag específico.
router.get('/trabajos', async (req, res) => {
    const { texto, idTag } = req.query; // Capturamos lo que venga en la URL

    try {
        const pool = await poolPromise;
        let consulta = `
            SELECT DISTINCT t.idTrabajo, t.titulo, t.resumen, t.fechaCreacion 
            FROM trabajosTitulacion t
        `;
        const request = pool.request();

        // Si se está buscando por un Tag, unimos la tabla de relación
        if (idTag) {
            consulta += ` INNER JOIN trabajoTags tt ON t.idTrabajo = tt.idTrabajo `;
        }
        // [Marifer - Sprint 3] La búsqueda solo incluye trabajos Publicados y de visibilidad Pública.
        // Antes devolvía todos los trabajos, incluidos los pendientes, rechazados y privados.
        // Los filtros opcionales de abajo (texto y tag) se agregan con AND.
        consulta += ` WHERE t.estadoPublicacion = N'Publicado' AND t.visibilidad = N'Publico' `;
        
        
        // Si el usuario escribió texto en el buscador
        if (texto) {
            consulta += ` AND (t.titulo LIKE @texto OR t.resumen LIKE @texto) `;
            request.input('texto', sql.NVarChar, `%${texto}%`); // Los % son para búsqueda parcial
        }

        // Si el usuario seleccionó un tag
        if (idTag) {
            consulta += ` AND tt.idTag = @idTag `;
            request.input('idTag', sql.Int, idTag);
        }

        consulta += ` ORDER BY t.fechaCreacion DESC`;

        const resultado = await request.query(consulta);
        res.json(resultado.recordset);

    } catch (error) {
        console.error("Error en la búsqueda:", error);
        res.status(500).json({ mensaje: "Error interno al realizar la búsqueda" });
    }
});

module.exports = router;