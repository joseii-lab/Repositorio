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
 * perfil.js - Módulo de Información del Perfil de Usuario
 * ============================================================================
 * Descripción:
 * Proporciona el endpoint GET /api/perfil/mi-informacion para consultar los
 * datos reales del usuario autenticado (Estudiante, Docente o Administrador)
 * a partir de su token JWT.
 * ============================================================================
 */

const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { sql, poolPromise } = require('./db');

const JWT_SECRET = process.env.JWT_SECRET || 'clave_secreta_repositorio_tec_2026';

// [Marifer - Sprint 3] Validación de edad mínima en la fecha de nacimiento del perfil.
// Si la regla cambia en el futuro, solo hay que modificar este valor.
const EDAD_MINIMA = 15;
// Calcula la edad en años cumplidos a partir de un texto con formato AAAA-MM-DD.
// Devuelve null si el texto no tiene ese formato o si la fecha no existe (ej. 2010-02-31).
// Devuelve un número negativo si la fecha es futura; la validación lo rechaza porque es menor a EDAD_MINIMA.
function calcularEdad(texto, hoy = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(texto));
  if (!m) return null;
  const a = +m[1], mes = +m[2], d = +m[3];
  const f = new Date(a, mes - 1, d);
  // Si JavaScript "corrige" la fecha (ej. 31 de febrero pasa a marzo), la fecha era inexistente
  if (f.getFullYear() !== a || f.getMonth() !== mes - 1 || f.getDate() !== d) return null; // fecha inexistente
  // [Marifer - Sprint 3] Restamos los años y descontamos 1 si todavía no ha pasado su cumpleaños este año
  let edad = hoy.getFullYear() - a;
  if (hoy.getMonth() + 1 < mes || (hoy.getMonth() + 1 === mes && hoy.getDate() < d)) edad--;
  return edad;
}

/**
 * Middleware para validar el token JWT en las rutas de perfil
 */
const verificarToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ mensaje: 'Acceso denegado. Token no proporcionado.' });
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.usuario = decoded;
        next();
    } catch (error) {
        return res.status(403).json({ mensaje: 'Token inválido o expirado.' });
    }
};

/**
 * GET /api/perfil/mi-informacion
 * Devuelve la información personal y de cuenta según el rol del usuario autenticado.
 */
router.get('/mi-informacion', verificarToken, async (req, res) => {
    try {
        const pool = await poolPromise;
        const { idUsuario, rol, correo } = req.usuario;

        // 1. Obtener datos base de la cuenta en la tabla usuarios y roles
        const consultaUsuario = await pool.request()
            .input('idUsuario', sql.Int, idUsuario)
            .query(`
                SELECT u.idUsuario, u.correoInstitucional, u.estado, u.fechaCreacion, r.codigo AS codigoRol, r.nombre AS rolNombre
                FROM usuarios u
                INNER JOIN roles r ON u.idRol = r.idRol
                WHERE u.idUsuario = @idUsuario
            `);

        if (consultaUsuario.recordset.length === 0) {
            return res.status(404).json({ mensaje: 'Usuario no encontrado en la base de datos.' });
        }

        const usuarioCuenta = consultaUsuario.recordset[0];
        const codigoRol = rol || usuarioCuenta.codigoRol;

        // Objeto de respuesta unificado
        let perfilData = {
            idUsuario: usuarioCuenta.idUsuario,
            correoInstitucional: usuarioCuenta.correoInstitucional,
            estado: usuarioCuenta.estado,
            fechaCreacion: usuarioCuenta.fechaCreacion,
            codigoRol: codigoRol,
            rolNombre: usuarioCuenta.rolNombre,
            // Campos comunes y específicos inicializados por defecto
            nombre: '',
            primerApellido: '',
            segundoApellido: '',
            nombreCompleto: '',
            matricula: '',
            numeroEmpleado: '',
            correoPersonal: '',
            telefono: '',
            fechaNacimiento: '',
            carrera: '',
            grupo: '',
            departamento: '',
            especialidad: '',
            nivel: ''
        };

        // 2. Si el usuario es Estudiante (rol ACT-01)
        if (codigoRol === 'ACT-01') {
            const consultaEstudiante = await pool.request()
                .input('idUsuario', sql.Int, idUsuario)
                .input('correo', sql.NVarChar(150), correo || usuarioCuenta.correoInstitucional)
                .query(`
                    SELECT 
                        e.noControl,
                        e.nombre,
                        e.primerApellido,
                        e.segundoApellido,
                        e.correoInstitucional,
                        e.correoPersonal,
                        e.fechaNacimiento,
                        c.nombreLargo AS carrera,
                        g.nombreGrupo AS grupo,
                        (
                            SELECT TOP 1 t.numeroTelefono 
                            FROM telefonos t 
                            WHERE t.noControl = e.noControl
                        ) AS telefono
                    FROM estudiantes e
                    LEFT JOIN carreras c ON e.idCarrera = c.idCarrera
                    LEFT JOIN grupos g ON e.idGrupo = g.idGrupo
                    WHERE e.idUsuario = @idUsuario OR e.correoInstitucional = @correo
                `);

            if (consultaEstudiante.recordset.length > 0) {
                const est = consultaEstudiante.recordset[0];
                const apellidos = [est.primerApellido, est.segundoApellido].filter(Boolean).join(' ');
                const nombreComp = [est.nombre, apellidos].filter(Boolean).join(' ');

                perfilData.matricula = est.noControl || '';
                perfilData.nombre = est.nombre || '';
                perfilData.primerApellido = est.primerApellido || '';
                perfilData.segundoApellido = est.segundoApellido || '';
                perfilData.nombreCompleto = nombreComp || est.nombre || '';
                perfilData.correoPersonal = est.correoPersonal || '';
                perfilData.correoInstitucional = est.correoInstitucional || usuarioCuenta.correoInstitucional;
                perfilData.telefono = est.telefono || '';
                perfilData.fechaNacimiento = est.fechaNacimiento || '';
                perfilData.carrera = est.carrera || '';
                perfilData.grupo = est.grupo || '';

                // Si la sesión proviene de la API del TecNM, priorizar estrictamente los datos mapeados de la API
                if (req.usuario && req.usuario.origen === 'API_TECNM') {
                    // Carrera: si la API la trajo, usarla; si no, enviar string vacío o "N/A", pero nunca dato viejo incorrecto
                    if (req.usuario.carrera && req.usuario.carrera !== 'N/A') {
                        perfilData.carrera = req.usuario.carrera;
                    } else if (!perfilData.carrera) {
                        perfilData.carrera = 'N/A';
                    }

                    // Fecha de nacimiento: si la API la trajo, usarla; si no, enviar string vacío o "N/A"
                    if (req.usuario.fechaNacimiento && req.usuario.fechaNacimiento !== 'N/A') {
                        perfilData.fechaNacimiento = req.usuario.fechaNacimiento;
                    } else if (!perfilData.fechaNacimiento) {
                        perfilData.fechaNacimiento = 'N/A';
                    }
                }
            }
        } 
        // 3. Si el usuario es Docente (ACT-02) o Admin (ACT-03)
        else {
            const consultaAsesor = await pool.request()
                .input('idUsuario', sql.Int, idUsuario)
                .input('correo', sql.NVarChar(150), correo || usuarioCuenta.correoInstitucional)
                .query(`
                    SELECT 
                        a.idAsesor,
                        a.nombre,
                        a.primerApellido,
                        a.segundoApellido,
                        a.correoInstitucional,
                        d.nombreDepartamento AS departamento,
                        esp.nombreEspecialidad AS especialidad,
                        niv.descripcion AS nivel,
                        (
                            SELECT TOP 1 t.numeroTelefono 
                            FROM telefonos t 
                            WHERE t.idAsesor = a.idAsesor
                        ) AS telefono
                    FROM asesores a
                    LEFT JOIN departamentos d ON a.idDepartamento = d.idDepartamento
                    LEFT JOIN especialidades esp ON a.idEspecialidad = esp.idEspecialidad
                    LEFT JOIN nivelAcademico niv ON a.idNivel = niv.idNivel
                    WHERE a.idUsuario = @idUsuario OR a.correoInstitucional = @correo
                `);

            if (consultaAsesor.recordset.length > 0) {
                const asr = consultaAsesor.recordset[0];
                const apellidos = [asr.primerApellido, asr.segundoApellido].filter(Boolean).join(' ');
                const nombreComp = [asr.nombre, apellidos].filter(Boolean).join(' ');

                perfilData.nombre = asr.nombre || '';
                perfilData.primerApellido = asr.primerApellido || '';
                perfilData.segundoApellido = asr.segundoApellido || '';
                perfilData.nombreCompleto = nombreComp || asr.nombre || '';
                perfilData.correoInstitucional = asr.correoInstitucional || usuarioCuenta.correoInstitucional;
                perfilData.departamento = asr.departamento || '';
                perfilData.especialidad = asr.especialidad || '';
                perfilData.nivel = asr.nivel || '';
                perfilData.telefono = asr.telefono || '';
                perfilData.numeroEmpleado = asr.idAsesor ? String(asr.idAsesor) : '';
                perfilData.matricula = perfilData.numeroEmpleado;
            } else {
                // Si aún no tiene registro en asesores (ej. admin creado inicialmente)
                perfilData.nombreCompleto = usuarioCuenta.correoInstitucional.split('@')[0];
            }
        }

        res.status(200).json(perfilData);

    } catch (error) {
        console.error('Error al obtener perfil:', error);
        res.status(500).json({
            mensaje: 'Error interno al consultar el perfil de usuario.',
            error: error.message
        });
    }
});

/**
 * PUT /api/perfil/actualizar
 * Actualiza los datos personales del usuario autenticado:
 * - Estudiante: telefono, correoPersonal, fechaNacimiento
 * - Docente/Asesor: telefono
 */
router.put('/actualizar', verificarToken, async (req, res) => {
    const { telefono, correoPersonal, fechaNacimiento } = req.body;
    const { idUsuario, rol, correo } = req.usuario;

    try {
        const pool = await poolPromise;

        // 1. Obtener datos y rol del usuario
        const consultaUsuario = await pool.request()
            .input('idUsuario', sql.Int, idUsuario)
            .query(`
                SELECT u.idUsuario, u.correoInstitucional, r.codigo AS codigoRol
                FROM usuarios u
                INNER JOIN roles r ON u.idRol = r.idRol
                WHERE u.idUsuario = @idUsuario
            `);

        if (consultaUsuario.recordset.length === 0) {
            return res.status(404).json({ mensaje: 'Usuario no encontrado en la base de datos.' });
        }

        const usuarioCuenta = consultaUsuario.recordset[0];
        const codigoRol = rol || usuarioCuenta.codigoRol;

        // 2. Si es Estudiante (ACT-01)
        if (codigoRol === 'ACT-01') {
            const consultaEst = await pool.request()
                .input('idUsuario', sql.Int, idUsuario)
                .input('correo', sql.NVarChar(150), correo || usuarioCuenta.correoInstitucional)
                .query(`
                    SELECT noControl 
                    FROM estudiantes 
                    WHERE idUsuario = @idUsuario OR correoInstitucional = @correo
                `);

            if (consultaEst.recordset.length === 0) {
                return res.status(404).json({ mensaje: 'Registro de estudiante no encontrado.' });
            }

            const noControl = consultaEst.recordset[0].noControl;

            // Actualizar campos propios en estudiantes (correoPersonal)
            // NOTA DE SEGURIDAD: La fecha de nacimiento oficial proviene de la API del TecNM,
            // por lo que se ignora cualquier intento de modificación por parte del estudiante.
            const requestEst = pool.request().input('noControl', sql.NVarChar(20), noControl);
            let camposUpdate = [];

            if (correoPersonal !== undefined) {
                camposUpdate.push('correoPersonal = @correoPersonal');
                requestEst.input('correoPersonal', sql.NVarChar(150), correoPersonal ? correoPersonal.trim() : null);
            }

            if (camposUpdate.length > 0) {
                await requestEst.query(`
                    UPDATE estudiantes 
                    SET ${camposUpdate.join(', ')} 
                    WHERE noControl = @noControl
                `);
            }

            // Actualizar teléfono en la tabla telefonos
            if (telefono !== undefined && telefono !== null && String(telefono).trim() !== '') {
                await pool.request()
                    .input('noControl', sql.NVarChar(20), noControl)
                    .input('telefono', sql.NVarChar(20), String(telefono).trim())
                    .query(`
                        IF EXISTS (SELECT 1 FROM telefonos WHERE noControl = @noControl)
                            UPDATE telefonos SET numeroTelefono = @telefono WHERE noControl = @noControl;
                        ELSE
                            INSERT INTO telefonos (numeroTelefono, noControl) VALUES (@telefono, @noControl);
                    `);
            }

            return res.status(200).json({
                mensaje: 'Perfil de estudiante actualizado exitosamente.',
                datos: {
                    telefono: telefono ? String(telefono).trim() : undefined,
                    correoPersonal: correoPersonal ? String(correoPersonal).trim() : undefined
                }
            });
        }

        // 3. Si es Docente (ACT-02) o Admin (ACT-03)
        else {
            const consultaAsr = await pool.request()
                .input('idUsuario', sql.Int, idUsuario)
                .input('correo', sql.NVarChar(150), correo || usuarioCuenta.correoInstitucional)
                .query(`
                    SELECT idAsesor 
                    FROM asesores 
                    WHERE idUsuario = @idUsuario OR correoInstitucional = @correo
                `);

            if (consultaAsr.recordset.length === 0) {
                return res.status(404).json({ mensaje: 'Registro de docente/asesor no encontrado.' });
            }

            const idAsesor = consultaAsr.recordset[0].idAsesor;

            // Actualizar teléfono en la tabla telefonos
            if (telefono !== undefined && telefono !== null && String(telefono).trim() !== '') {
                await pool.request()
                    .input('idAsesor', sql.Int, idAsesor)
                    .input('telefono', sql.NVarChar(20), String(telefono).trim())
                    .query(`
                        IF EXISTS (SELECT 1 FROM telefonos WHERE idAsesor = @idAsesor)
                            UPDATE telefonos SET numeroTelefono = @telefono WHERE idAsesor = @idAsesor;
                        ELSE
                            INSERT INTO telefonos (numeroTelefono, idAsesor) VALUES (@telefono, @idAsesor);
                    `);
            }

            return res.status(200).json({
                mensaje: 'Perfil de docente actualizado exitosamente.',
                datos: {
                    telefono: telefono ? String(telefono).trim() : undefined
                }
            });
        }

    } catch (error) {
        console.error('Error al actualizar perfil:', error);
        res.status(500).json({
            mensaje: 'Error interno al actualizar la información del perfil.',
            error: error.message
        });
    }
});

module.exports = router;
