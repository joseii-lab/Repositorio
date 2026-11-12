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
 * asesores.js - Módulo de Consulta de Asesores por Departamento
 * ============================================================================
 * Descripción:
 * Proporciona endpoints para consultar los asesores registrados según su
 * departamento asignado, facilitando el filtrado dinámico en el Frontend.
 * ============================================================================
 */

const express = require('express');
const router = express.Router();
const { sql, poolPromise } = require('./db');

/**
 * GET /api/asesores/:idDepartamento
 * Devuelve la lista de asesores pertenecientes al departamento especificado.
 * Retorna: idAsesor y nombreCompleto
 */
router.get('/:idDepartamento', async (req, res) => {
    const { idDepartamento } = req.params;

    try {
        const pool = await poolPromise;

        let idDeptoFinal = parseInt(idDepartamento, 10);

        // Si se envió un texto (slug) como 'sistemas', 'tierra', etc., lo buscamos en la BD
        if (isNaN(idDeptoFinal)) {
            const consultaDepto = await pool.request()
                .input('nombre', sql.NVarChar, `%${idDepartamento.trim()}%`)
                .query(`
                    SELECT TOP 1 idDepartamento 
                    FROM departamentos 
                    WHERE LOWER(nombreDepartamento) LIKE LOWER(@nombre)
                `);

            if (consultaDepto.recordset.length > 0) {
                idDeptoFinal = consultaDepto.recordset[0].idDepartamento;
            } else {
                return res.status(200).json([]);
            }
        }

        // Consultar los asesores del departamento especificado
        const resultado = await pool.request()
            .input('idDepartamento', sql.Int, idDeptoFinal)
            .query(`
                SELECT 
                    idAsesor,
                    LTRIM(RTRIM(CONCAT(nombre, ' ', primerApellido, ' ', ISNULL(segundoApellido, '')))) AS nombreCompleto
                FROM asesores
                WHERE idDepartamento = @idDepartamento
                ORDER BY nombre ASC, primerApellido ASC
            `);

        res.status(200).json(resultado.recordset);

    } catch (error) {
        console.error('Error al consultar asesores por departamento:', error);
        res.status(500).json({
            mensaje: 'Error interno del servidor al consultar asesores.',
            error: error.message
        });
    }
});

module.exports = router;
