const express = require('express');
const router = express.Router();
const { sql, poolPromise } = require('./db');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'clave_secreta_repositorio_tec_2026';

// Middleware para verificar que sea Admin (ACT-03)
const verificarAdmin = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return res.status(401).json({ mensaje: 'Token requerido' });

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        if (decoded.rol !== 'ACT-03') {
            return res.status(403).json({ mensaje: 'Acceso denegado. Se requiere rol de Administrador.' });
        }
        req.usuario = decoded;
        next();
    } catch (error) {
        return res.status(403).json({ mensaje: 'Token inválido.' });
    }
};

// ==========================================
// 1. LEER: Obtener todos los usuarios
// ==========================================
router.get('/', verificarAdmin, async (req, res) => {
    try {
        const pool = await poolPromise;
        const result = await pool.request().query(`
            SELECT 
                u.idUsuario,
                u.correoInstitucional,
                u.estado,
                CONVERT(VARCHAR(10), u.fechaCreacion, 103) AS fechaCreacion,
                r.nombre AS rolNombre
            FROM usuarios u
            INNER JOIN roles r ON u.idRol = r.idRol
        `);
        res.json(result.recordset);
    } catch (error) {
        res.status(500).json({ mensaje: 'Error al obtener usuarios', error: error.message });
    }
});

// ==========================================
// 2. CREAR: Registrar un nuevo usuario (HÍBRIDO)
// ==========================================
router.post('/', verificarAdmin, async (req, res) => {
    const { 
        correoInstitucional, 
        password, 
        idRol, 
        noControl, 
        nombre, 
        primerApellido, 
        segundoApellido,
        idCarrera, 
        idDepartamento, 
        numeroEmpleado, 
        idNivel 
    } = req.body;

    if (!correoInstitucional || !password || !idRol) {
        return res.status(400).json({ mensaje: 'Faltan datos obligatorios (correo, contraseña o rol)' });
    }

    // Si el segundo apellido viene vacío o solo con espacios, se guarda como null
    const segundoApellidoFinal = (segundoApellido && segundoApellido.trim() !== '') 
        ? segundoApellido.trim() 
        : null;

    try {
        const pool = await poolPromise;
        const hash = crypto.createHash('sha256').update(password).digest('hex');

        // 1. Insertar en la tabla usuarios
        const insertUser = await pool.request()
            .input('correo', sql.NVarChar(150), correoInstitucional)
            .input('hash', sql.NVarChar(255), hash)
            .input('idRol', sql.Int, idRol)
            .query(`
                INSERT INTO usuarios (correoInstitucional, contrasenaHash, idRol, estado) 
                VALUES (@correo, @hash, @idRol, 'Activo');
                SELECT SCOPE_IDENTITY() AS idUsuario;
            `);

        const idUsuarioGenerado = insertUser.recordset[0].idUsuario;

        // 2. Si es Estudiante (Rol 1), insertar en la tabla estudiantes
        if (parseInt(idRol) === 1) {
            if (!noControl || !nombre || !primerApellido || !idCarrera) {
                return res.status(400).json({ mensaje: 'Para estudiantes, faltan datos (matrícula, nombre, primer apellido o carrera)' });
            }

            await pool.request()
                .input('noControl', sql.NVarChar(20), noControl)
                .input('idUsuario', sql.Int, idUsuarioGenerado)
                .input('nombre', sql.NVarChar(80), nombre)
                .input('primerApellido', sql.NVarChar(80), primerApellido)
                .input('segundoApellido', sql.NVarChar(80), segundoApellidoFinal)
                .input('correo', sql.NVarChar(150), correoInstitucional)
                .input('idCarrera', sql.Int, idCarrera)
                .query(`
                    INSERT INTO estudiantes (noControl, idUsuario, nombre, primerApellido, segundoApellido, correoInstitucional, idCarrera)
                    VALUES (@noControl, @idUsuario, @nombre, @primerApellido, @segundoApellido, @correo, @idCarrera)
                `);
        }

        // 3. Si es Docente (Rol 2), insertar en la tabla asesores
        if (parseInt(idRol) === 2) {
            if (!nombre || !primerApellido || !idDepartamento) {
                return res.status(400).json({ mensaje: 'Para docentes, faltan datos (nombre, primer apellido o departamento)' });
            }

            const idNivelParsed = idNivel ? parseInt(idNivel, 10) : null;
            const numeroEmpleadoParsed = numeroEmpleado ? parseInt(numeroEmpleado, 10) : null;

            if (numeroEmpleadoParsed && !isNaN(numeroEmpleadoParsed)) {
                await pool.request()
                    .input('idAsesor', sql.Int, numeroEmpleadoParsed)
                    .input('idUsuario', sql.Int, idUsuarioGenerado)
                    .input('nombre', sql.NVarChar(80), nombre)
                    .input('primerApellido', sql.NVarChar(80), primerApellido)
                    .input('segundoApellido', sql.NVarChar(80), segundoApellidoFinal)
                    .input('correo', sql.NVarChar(150), correoInstitucional)
                    .input('idDepartamento', sql.Int, idDepartamento)
                    .input('idNivel', sql.Int, idNivelParsed)
                    .query(`
                        BEGIN TRY
                            SET IDENTITY_INSERT asesores ON;
                            INSERT INTO asesores (idAsesor, idUsuario, nombre, primerApellido, segundoApellido, correoInstitucional, idDepartamento, idNivel)
                            VALUES (@idAsesor, @idUsuario, @nombre, @primerApellido, @segundoApellido, @correo, @idDepartamento, @idNivel);
                            SET IDENTITY_INSERT asesores OFF;
                        END TRY
                        BEGIN CATCH
                            SET IDENTITY_INSERT asesores OFF;
                            THROW;
                        END CATCH
                    `);
            } else {
                await pool.request()
                    .input('idUsuario', sql.Int, idUsuarioGenerado)
                    .input('nombre', sql.NVarChar(80), nombre)
                    .input('primerApellido', sql.NVarChar(80), primerApellido)
                    .input('segundoApellido', sql.NVarChar(80), segundoApellidoFinal)
                    .input('correo', sql.NVarChar(150), correoInstitucional)
                    .input('idDepartamento', sql.Int, idDepartamento)
                    .input('idNivel', sql.Int, idNivelParsed)
                    .query(`
                        INSERT INTO asesores (idUsuario, nombre, primerApellido, segundoApellido, correoInstitucional, idDepartamento, idNivel)
                        VALUES (@idUsuario, @nombre, @primerApellido, @segundoApellido, @correo, @idDepartamento, @idNivel)
                    `);
            }
        }

        res.status(201).json({ mensaje: 'Usuario creado exitosamente' });
    } catch (error) {
        if (error.number === 2627) {
            return res.status(400).json({ mensaje: 'El correo, matrícula o número de empleado ya están registrados.' });
        }
        res.status(500).json({ mensaje: 'Error al crear usuario', error: error.message });
    }
});

// ==========================================
// 3. ACTUALIZAR: Editar estado o rol
// ==========================================
router.put('/:id', verificarAdmin, async (req, res) => {
    const idUsuario = req.params.id;
    const { estado, idRol, password } = req.body;

    try {
        const pool = await poolPromise;
        let query = 'UPDATE usuarios SET ';
        const request = pool.request().input('id', sql.Int, idUsuario);

        if (estado) {
            query += 'estado = @estado, ';
            request.input('estado', sql.NVarChar(20), estado);
        }
        if (idRol) {
            query += 'idRol = @idRol, ';
            request.input('idRol', sql.Int, idRol);
        }
        if (password && password.trim() !== '') {
            const hash = crypto.createHash('sha256').update(password).digest('hex');
            query += 'contrasenaHash = @hash, ';
            request.input('hash', sql.NVarChar(255), hash);
        }

        // Quitar la última coma
        query = query.slice(0, -2);
        query += ' WHERE idUsuario = @id';

        await request.query(query);
        res.json({ mensaje: 'Usuario actualizado correctamente' });
    } catch (error) {
        res.status(500).json({ mensaje: 'Error al actualizar', error: error.message });
    }
});

// ==========================================
// 4. ELIMINAR: Borrar un usuario (y su cuenta)
// ==========================================
router.delete('/:id', verificarAdmin, async (req, res) => {
    const idUsuario = parseInt(req.params.id, 10);

    if (isNaN(idUsuario)) {
        return res.status(400).json({ mensaje: 'ID de usuario inválido.' });
    }

    try {
        const pool = await poolPromise;

        // 1. Obtener datos del usuario a eliminar
        const consultaUsuario = await pool.request()
            .input('id', sql.Int, idUsuario)
            .query('SELECT idUsuario, correoInstitucional FROM usuarios WHERE idUsuario = @id');

        if (consultaUsuario.recordset.length === 0) {
            return res.status(404).json({ mensaje: 'Usuario no encontrado.' });
        }

        const correoUsuario = consultaUsuario.recordset[0].correoInstitucional;

        // Proteger la cuenta principal del Administrador
        if (correoUsuario === 'admin.repo@chetumal.tecnm.mx') {
            return res.status(400).json({ mensaje: 'No se puede eliminar la cuenta principal de Administrador.' });
        }

        // 2. Ejecutar eliminación física completa dentro de una transacción segura
        await pool.request()
            .input('id', sql.Int, idUsuario)
            .input('correo', sql.NVarChar(150), correoUsuario)
            .query(`
                BEGIN TRY
                    BEGIN TRANSACTION;

                    -- A. Si existe perfil en estudiantes, eliminar dependencias y el registro del estudiante
                    DELETE FROM trabajoAlumnos 
                    WHERE noControl IN (
                        SELECT noControl FROM estudiantes 
                        WHERE idUsuario = @id OR correoInstitucional = @correo
                    );

                    DELETE FROM telefonos 
                    WHERE noControl IN (
                        SELECT noControl FROM estudiantes 
                        WHERE idUsuario = @id OR correoInstitucional = @correo
                    );

                    DELETE FROM estudiantes 
                    WHERE idUsuario = @id OR correoInstitucional = @correo;

                    -- B. Si existe perfil en asesores, desvincular o eliminar dependencias y el registro del asesor
                    UPDATE carreras 
                    SET idCoordinador = NULL 
                    WHERE idCoordinador IN (
                        SELECT idAsesor FROM asesores 
                        WHERE idUsuario = @id OR correoInstitucional = @correo
                    );

                    DELETE FROM revisiones 
                    WHERE idAsesor IN (
                        SELECT idAsesor FROM asesores 
                        WHERE idUsuario = @id OR correoInstitucional = @correo
                    );

                    UPDATE trabajosTitulacion 
                    SET idAsesor = NULL 
                    WHERE idAsesor IN (
                        SELECT idAsesor FROM asesores 
                        WHERE idUsuario = @id OR correoInstitucional = @correo
                    );

                    DELETE FROM telefonos 
                    WHERE idAsesor IN (
                        SELECT idAsesor FROM asesores 
                        WHERE idUsuario = @id OR correoInstitucional = @correo
                    );

                    DELETE FROM asesores 
                    WHERE idUsuario = @id OR correoInstitucional = @correo;

                    -- C. Eliminar sesiones activas y logs de auditoría asociados al idUsuario
                    DELETE FROM sesiones WHERE idUsuario = @id;
                    DELETE FROM logsSistema WHERE idUsuario = @id;

                    -- D. Finalmente, eliminar el usuario de la tabla usuarios
                    DELETE FROM usuarios WHERE idUsuario = @id;

                    COMMIT TRANSACTION;
                END TRY
                BEGIN CATCH
                    IF @@TRANCOUNT > 0
                        ROLLBACK TRANSACTION;
                    THROW;
                END CATCH
            `);

        res.json({ mensaje: 'Usuario y todos sus registros asociados eliminados correctamente' });
    } catch (error) {
        console.error('Error al eliminar usuario:', error);
        res.status(500).json({ mensaje: 'Error al eliminar usuario', error: error.message });
    }
});

module.exports = router;