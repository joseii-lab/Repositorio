const express = require('express');
const router = express.Router();
const { sql, poolPromise } = require('./db');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'clave_secreta_repositorio_tec_2026';

// Middleware para verificar que sea Administrador (ACT-03).
const verificarAdmin = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return res.status(401).json({ mensaje: 'Token requerido.' });

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        if (decoded.rol !== 'ACT-03') {
            return res.status(403).json({ mensaje: 'Acceso denegado. Se requiere rol de Administrador.' });
        }
        req.usuario = decoded;
        next();
    } catch (error) {
        return res.status(403).json({ mensaje: 'Token inválido o expirado.' });
    }
};

async function registrarLog(pool, idUsuario, accion, tabla, idRegistro, detalle) {
    await pool.request()
        .input('idUsuario', sql.Int, idUsuario || null)
        .input('accion', sql.NVarChar(100), accion)
        .input('tabla', sql.NVarChar(80), tabla)
        .input('idRegistro', sql.NVarChar(50), idRegistro == null ? null : String(idRegistro))
        .input('detalle', sql.NVarChar(sql.MAX), detalle || null)
        .query(`
            INSERT INTO logsSistema (idUsuario, accion, tablaAfectada, idRegistroAfectado, detalle, fechaEvento)
            VALUES (@idUsuario, @accion, @tabla, @idRegistro, @detalle, GETDATE())
        `);
}

// LEER: consultar usuarios y sus datos de perfil.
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
            INNER JOIN roles r ON r.idRol = u.idRol
            LEFT JOIN estudiantes e ON e.idUsuario = u.idUsuario
            LEFT JOIN asesores a ON a.idUsuario = u.idUsuario
            LEFT JOIN departamentos d ON d.idDepartamento = a.idDepartamento
            ORDER BY u.fechaCreacion DESC, u.idUsuario DESC
        `);
        res.json(result.recordset);
    } catch (error) {
        console.error('Error al obtener usuarios:', error);
        res.status(500).json({ mensaje: 'Error al obtener usuarios.', error: error.message });
    }
});

// CREAR: registra la cuenta y su perfil relacionado en una sola transacción.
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

    const correo = String(correoInstitucional || '').trim().toLowerCase();
    const rol = Number(idRol);
    const contrasena = String(password || '');

    if (!correo || !/^[^\s@]+@chetumal\.tecnm\.mx$/i.test(correo) || contrasena.length < 6 || (!Number.isInteger(rol) || rol <= 0)) {
        return res.status(400).json({ mensaje: 'Ingresa un correo institucional válido, una contraseña de al menos 6 caracteres y un rol válido.' });
    }
    if ([1, 2].includes(rol) && (!String(nombre || '').trim() || !String(primerApellido || '').trim())) {
        return res.status(400).json({ mensaje: 'El nombre y primer apellido son obligatorios para estudiantes y docentes.' });
    }
    if (rol === 1 && (!String(noControl || '').trim() || !idCarrera || !Number.isInteger(Number(idCarrera)) || Number(idCarrera) <= 0)) {
        return res.status(400).json({ mensaje: 'Para estudiantes se requiere matrícula y carrera.' });
    }
    if (rol === 2 && (!Number.isInteger(Number(idDepartamento)) || Number(idDepartamento) <= 0)) {
        return res.status(400).json({ mensaje: 'Para docentes se requiere un departamento válido.' });
    }
    if (rol === 2 && idNivel && (!Number.isInteger(Number(idNivel)) || Number(idNivel) <= 0)) {
        return res.status(400).json({ mensaje: 'El nivel académico no es válido.' });
    }
    if (rol === 2 && numeroEmpleado && (!/^\d+$/.test(String(numeroEmpleado)) || !Number.isSafeInteger(Number(numeroEmpleado)) || Number(numeroEmpleado) <= 0)) {
        return res.status(400).json({ mensaje: 'El número de empleado debe contener únicamente números.' });
    }

HEAD
    // Si el segundo apellido viene vacío o solo con espacios, se guarda como null
    const segundoApellidoFinal = (segundoApellido && segundoApellido.trim() !== '') 
        ? segundoApellido.trim() 
        : null;


    let transaction;

    try {
        const pool = await poolPromise;
        // Iniciar transacción para garantizar consistencia atómica
        transaction = new sql.Transaction(pool);
        await transaction.begin();

        const request = new sql.Request(transaction);
        const hash = crypto.createHash('sha256').update(contrasena).digest('hex');
        
        // 1. Insertar el usuario principal
        const insertUser = await request
            .input('correo', sql.NVarChar(150), correo)
            .input('hash', sql.NVarChar(255), hash)
            .input('idRol', sql.Int, rol)
            .query(`
                INSERT INTO usuarios (correoInstitucional, contrasenaHash, idRol, estado)
                VALUES (@correo, @hash, @idRol, N'Activo');
                SELECT CONVERT(INT, SCOPE_IDENTITY()) AS idUsuario;
            `);

        const idUsuarioGenerado = insertUser.recordset[0].idUsuario;

        // 2. Si es Estudiante (Rol 1), insertar en la tabla estudiantes usando la misma transacción
        if (parseInt(idRol) === 1) {
            if (!noControl || !nombre || !primerApellido || !idCarrera) {
 HEAD
                return res.status(400).json({ mensaje: 'Para estudiantes, faltan datos (matrícula, nombre, primer apellido o carrera)' });

                await transaction.rollback();
                return res.status(400).json({ mensaje: 'Para estudiantes, faltan datos (matrícula, nombre, apellidos o carrera)' });

            }

            await new sql.Request(transaction)
                .input('noControl', sql.NVarChar(20), noControl)
                .input('idUsuario', sql.Int, idUsuarioGenerado)
                .input('nombre', sql.NVarChar(80), nombre)
                .input('primerApellido', sql.NVarChar(80), primerApellido)
 HEAD
                .input('segundoApellido', sql.NVarChar(80), segundoApellidoFinal)

                .input('segundoApellido', sql.NVarChar(80), segundoApellido || null)

                .input('correo', sql.NVarChar(150), correoInstitucional)
                .input('idCarrera', sql.Int, idCarrera)
                .query(`
                    INSERT INTO estudiantes (noControl, idUsuario, nombre, primerApellido, segundoApellido, correoInstitucional, idCarrera)
                    VALUES (@noControl, @idUsuario, @nombre, @primerApellido, @segundoApellido, @correo, @idCarrera)
                `);
        }

        // 3. Si es Docente (Rol 2), insertar en la tabla asesores usando la misma transacción
        if (parseInt(idRol) === 2) {
            if (!nombre || !primerApellido || !idDepartamento) {
 HEAD
                return res.status(400).json({ mensaje: 'Para docentes, faltan datos (nombre, primer apellido o departamento)' });

                await transaction.rollback();
                return res.status(400).json({ mensaje: 'Para docentes, faltan datos (nombre, apellidos o departamento)' });
 
            }

            const idNivelParsed = idNivel ? parseInt(idNivel, 10) : null;
            const numeroEmpleadoParsed = numeroEmpleado ? parseInt(numeroEmpleado, 10) : null;

            if (numeroEmpleadoParsed && !isNaN(numeroEmpleadoParsed)) {
                await new sql.Request(transaction)
                    .input('idAsesor', sql.Int, numeroEmpleadoParsed)
                    .input('idUsuario', sql.Int, idUsuarioGenerado)
                    .input('nombre', sql.NVarChar(80), nombre)
                    .input('primerApellido', sql.NVarChar(80), primerApellido)
 HEAD
                    .input('segundoApellido', sql.NVarChar(80), segundoApellidoFinal)

                    .input('segundoApellido', sql.NVarChar(80), segundoApellido || null)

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
                await new sql.Request(transaction)
                    .input('idUsuario', sql.Int, idUsuarioGenerado)
                    .input('nombre', sql.NVarChar(80), nombre)
                    .input('primerApellido', sql.NVarChar(80), primerApellido)
 HEAD
                    .input('segundoApellido', sql.NVarChar(80), segundoApellidoFinal)

                    .input('segundoApellido', sql.NVarChar(80), segundoApellido || null)
 
                    .input('correo', sql.NVarChar(150), correoInstitucional)
                    .input('idDepartamento', sql.Int, idDepartamento)
                    .input('idNivel', sql.Int, idNivelParsed)
                    .query(`
                        INSERT INTO asesores (idUsuario, nombre, primerApellido, segundoApellido, correoInstitucional, idDepartamento, idNivel)
                        VALUES (@idUsuario, @nombre, @primerApellido, @segundoApellido, @correo, @idDepartamento, @idNivel)
                    `);
            }
        }

        // 4. Registrar en la bitácora del sistema (logsSistema)
        // El idUsuario es el usuario autenticado que realiza la acción (administrador),
        // y idRegistroAfectado es el ID de la nueva cuenta creada.
        await new sql.Request(transaction)
            .input('idUsuario', sql.Int, req.usuario.idUsuario)
            .input('accion', sql.NVarChar(100), 'REGISTRO_USUARIO')
            .input('tabla', sql.NVarChar(80), 'usuarios')
            .input('idRegistro', sql.NVarChar(50), String(idUsuarioGenerado))
            .input('detalle', sql.NVarChar(sql.MAX), `Se registró la cuenta ${correo}.`)
            .query(`INSERT INTO logsSistema (idUsuario, accion, tablaAfectada, idRegistroAfectado, detalle, fechaEvento)
                    VALUES (@idUsuario, @accion, @tabla, @idRegistro, @detalle, GETDATE())`);

        // Confirmar la transacción
        await transaction.commit();
        res.status(201).json({ mensaje: 'Usuario creado exitosamente.', idUsuario: idUsuarioGenerado });
    } catch (error) {
        if (transaction && transaction._aborted !== true) {
            try { await transaction.rollback(); } catch (_) { }
        }
        console.error('Error al crear usuario:', error);
        if (error.number === 2627 || error.number === 2601) {
            return res.status(400).json({ mensaje: 'El correo, matrícula o número de empleado ya están registrados.' });
        }
        if (error.number === 547) {
            return res.status(400).json({ mensaje: 'La carrera, departamento o nivel seleccionado no existe en la base de datos.' });
        }
        res.status(500).json({ mensaje: 'Error al crear usuario. No se guardaron cambios parciales.', error: error.message });
    }
});

// ==========================================
// 3. ACTUALIZAR: Editar estado o rol
// ==========================================
router.put('/:id', verificarAdmin, async (req, res) => {
    const idUsuario = Number(req.params.id);
    const { estado, password } = req.body;
    if (!Number.isInteger(idUsuario) || idUsuario <= 0) return res.status(400).json({ mensaje: 'ID de usuario inválido.' });
    const estadosValidos = ['Activo', 'Inactivo', 'Suspendido'];
    if (estado !== undefined && !estadosValidos.includes(estado)) {
        return res.status(400).json({ mensaje: 'El estado debe ser Activo, Inactivo o Suspendido.' });
    }
    if (password !== undefined && password !== '' && String(password).length < 6) {
        return res.status(400).json({ mensaje: 'La nueva contraseña debe tener al menos 6 caracteres.' });
    }
    if (estado === undefined && !password) return res.status(400).json({ mensaje: 'No se recibieron cambios para actualizar.' });

    try {
        const pool = await poolPromise;
        const request = pool.request().input('id', sql.Int, idUsuario);
        const campos = [];
        if (estado !== undefined) {
            campos.push('estado = @estado');
            request.input('estado', sql.NVarChar(20), estado);
        }
        if (password) {
            campos.push('contrasenaHash = @hash');
            request.input('hash', sql.NVarChar(255), crypto.createHash('sha256').update(String(password)).digest('hex'));
        }
        const result = await request.query(`UPDATE usuarios SET ${campos.join(', ')}, fechaModificacion = GETDATE() WHERE idUsuario = @id`);
        if (!result.rowsAffected[0]) return res.status(404).json({ mensaje: 'Usuario no encontrado.' });
        await registrarLog(pool, req.usuario.idUsuario, 'ACTUALIZACION_USUARIO', 'usuarios', idUsuario, `Se actualizaron datos de la cuenta con ID ${idUsuario}.`);
        res.json({ mensaje: 'Usuario actualizado correctamente.' });
    } catch (error) {
        console.error('Error al actualizar usuario:', error);
        res.status(500).json({ mensaje: 'Error al actualizar usuario.', error: error.message });
    }
});

// ELIMINAR: elimina el usuario y sus dependencias de forma transaccional.
router.delete('/:id', verificarAdmin, async (req, res) => {
    const idUsuario = Number(req.params.id);
    if (!Number.isInteger(idUsuario) || idUsuario <= 0) return res.status(400).json({ mensaje: 'ID de usuario inválido.' });

    let transaction;
    try {
        const pool = await poolPromise;
        const consulta = await pool.request()
            .input('id', sql.Int, idUsuario)
            .query('SELECT correoInstitucional FROM usuarios WHERE idUsuario = @id');
        if (!consulta.recordset.length) return res.status(404).json({ mensaje: 'Usuario no encontrado.' });
        const correo = consulta.recordset[0].correoInstitucional;
        if (idUsuario === Number(req.usuario.idUsuario)) {
            return res.status(400).json({ mensaje: 'No puedes eliminar la cuenta con la que tienes iniciada la sesión.' });
        }
        if (correo.toLowerCase() === 'admin.repo@chetumal.tecnm.mx') {
            return res.status(400).json({ mensaje: 'No se puede eliminar la cuenta principal de Administrador.' });
        }

        transaction = new sql.Transaction(pool);
        await transaction.begin();
        const reqTx = () => new sql.Request(transaction);
        await reqTx().input('id', sql.Int, idUsuario).query(`
            DELETE FROM trabajoAlumnos WHERE noControl IN (SELECT noControl FROM estudiantes WHERE idUsuario = @id);
            DELETE FROM telefonos WHERE noControl IN (SELECT noControl FROM estudiantes WHERE idUsuario = @id);
            DELETE FROM estudiantes WHERE idUsuario = @id;
            UPDATE carreras SET idCoordinador = NULL WHERE idCoordinador IN (SELECT idAsesor FROM asesores WHERE idUsuario = @id);
            DELETE FROM revisiones WHERE idAsesor IN (SELECT idAsesor FROM asesores WHERE idUsuario = @id);
            UPDATE trabajosTitulacion SET idAsesor = NULL WHERE idAsesor IN (SELECT idAsesor FROM asesores WHERE idUsuario = @id);
            DELETE FROM telefonos WHERE idAsesor IN (SELECT idAsesor FROM asesores WHERE idUsuario = @id);
            DELETE FROM asesores WHERE idUsuario = @id;
            DELETE FROM sesiones WHERE idUsuario = @id;
            DELETE FROM logsSistema WHERE idUsuario = @id;
            DELETE FROM usuarios WHERE idUsuario = @id;
        `);
        await new sql.Request(transaction)
            .input('actor', sql.Int, req.usuario.idUsuario)
            .input('correo', sql.NVarChar(150), correo)
            .query(`INSERT INTO logsSistema (idUsuario, accion, tablaAfectada, idRegistroAfectado, detalle, fechaEvento)
                    VALUES (@actor, N'ELIMINACION_USUARIO', N'usuarios', @correo, CONCAT(N'Se eliminó la cuenta ', @correo), GETDATE())`);
        await transaction.commit();
        res.json({ mensaje: 'Usuario y registros asociados eliminados correctamente.' });
    } catch (error) {
        if (transaction && transaction._aborted !== true) {
            try { await transaction.rollback(); } catch (_) { }
        }
        console.error('Error al eliminar usuario:', error);
        res.status(500).json({ mensaje: 'Error al eliminar usuario.', error: error.message });
    }
});

module.exports = router;
