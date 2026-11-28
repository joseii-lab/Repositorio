 HEAD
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

require('dotenv').config();
const express = require('express');
const sql = require('mssql');
const crypto = require('crypto'); // Módulo nativo para SHA-256
const jwt = require('jsonwebtoken');
const rutasAdmin = require('./admin');
const busquedaRouter = require('./busqueda');
const usuariosRouter = require('./usuarios');

const app = express();
app.use(express.json());

// Middleware nativo de CORS para permitir peticiones desde el FrontEnd sin paquetes externos
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

// Configuración de conexión a SQL Server
const dbConfig = {
    server: process.env.DB_SERVER || '127.0.0.1',
    port: parseInt(process.env.DB_PORT, 10) || 1433,
    database: process.env.DB_NAME || 'Repositorio',
    user: process.env.DB_USER || 'sa',
    password: process.env.DB_PASSWORD,
    options: {
        encrypt: false,
        trustServerCertificate: true
    }
};

// Clave secreta para firmar el token JWT
const JWT_SECRET = process.env.JWT_SECRET || 'clave_secreta_repositorio_tec_2026';

// Ruta de prueba básica
app.get('/', (req, res) => {
    res.send('¡El servidor del Repositorio Institucional está funcionando!');
});

// =========================================================================
// MIDDLEWARES DE AUTENTICACIÓN Y AUTORIZACIÓN POR ROL (ACTIVIDAD 14)
// =========================================================================

// 1. Verificar autenticación mediante JWT
const verificarToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Formato: "Bearer TOKEN"

    if (!token) {
        return res.status(401).json({ mensaje: 'Acceso denegado. No se proporcionó un token de autenticación.' });
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.usuario = decoded; // Adjunta idUsuario, correo, rol y nombreRol al request
        next();
    } catch (error) {
        return res.status(403).json({ mensaje: 'Token inválido o expirado.' });
    }
};

// 2. Control de acceso según código de rol (ACT-01 a ACT-06)
const permitirRoles = (...rolesPermitidos) => {
    return (req, res, next) => {
        if (!req.usuario || !rolesPermitidos.includes(req.usuario.rol)) {
            return res.status(403).json({
                mensaje: `Acceso denegado. Tu rol ('${req.usuario ? req.usuario.rol : 'Desconocido'}') no tiene permisos para realizar esta acción.`
            });
        }
        next();
    };
};

// ==========================================
// ENDPOINT DE LOGIN (/api/auth/login)
// ==========================================
app.post('/api/auth/login', async (req, res) => {
    const { correo, contraseña } = req.body;

    if (!correo || !contraseña) {
        return res.status(400).json({ mensaje: 'Faltan el correo institucional y la contraseña' });
    }

    try {
        let pool = await sql.connect(dbConfig);

        let result = await pool.request()
            .input('correo', sql.VarChar, correo)
            .query(`
                SELECT u.idUsuario, u.correoInstitucional, u.contrasenaHash, u.estado, r.codigo as codigoRol, r.nombre as nombreRol
                FROM usuarios u
                INNER JOIN roles r ON u.idRol = r.idRol
                WHERE u.correoInstitucional = @correo
            `);

        if (result.recordset.length === 0) {
            return res.status(401).json({ mensaje: 'Credenciales inválidas (correo no encontrado)' });
        }

        const usuario = result.recordset[0];

        if (usuario.estado !== 'Activo') {
            return res.status(401).json({ mensaje: `Acceso denegado. El estado de la cuenta es: ${usuario.estado}` });
        }

        // Cifrar la contraseña ingresada con SHA-256 para compararla
        const contraseñaHashIngresada = crypto.createHash('sha256').update(contraseña).digest('hex');

        if (contraseñaHashIngresada !== usuario.contrasenaHash) {
            return res.status(401).json({ mensaje: 'Credenciales inválidas (contraseña incorrecta)' });
        }

        // Generar Token JWT con el código de rol asignado
        const token = jwt.sign(
            { 
                idUsuario: usuario.idUsuario, 
                correo: usuario.correoInstitucional, 
                rol: usuario.codigoRol,
                nombreRol: usuario.nombreRol
            }, 
            JWT_SECRET, 
            { expiresIn: '2h' }
        );

        // Registro de log
        await pool.request()
            .input('idUsuario', sql.Int, usuario.idUsuario)
            .input('accion', sql.VarChar, 'LOGIN')
            .input('tablaAfectada', sql.VarChar, 'sesiones')
            .input('detalle', sql.VarChar, 'Inicio de sesión exitoso desde API REST')
            .query(`
                INSERT INTO logsSistema (idUsuario, accion, tablaAfectada, detalle, fechaEvento) 
                VALUES (@idUsuario, @accion, @tablaAfectada, @detalle, GETDATE())
            `);

        res.status(200).json({
            mensaje: 'Login exitoso',
            token: token,
            usuario: {
                idUsuario: usuario.idUsuario,
                correo: usuario.correoInstitucional,
                rolCodigo: usuario.codigoRol,
                rolNombre: usuario.nombreRol
            }
        });

    } catch (error) {
        console.error('Error en el servidor:', error);
        res.status(500).json({ mensaje: 'Error interno del servidor', error: error.message });
    }
});

// =========================================================================
// ACTIVIDAD 15: INTEGRACIÓN CON API DEL SISTEMA DEL TEC (MOCK)
// =========================================================================
app.post('/api/sistema-tec/validar-credenciales', async (req, res) => {
    const { correo, contraseña } = req.body;

    if (!correo || !contraseña) {
        return res.status(400).json({
            valido: false,
            mensaje: 'Parámetros incompletos para la validación institucional.'
        });
    }

    // [Marifer - Sprint 3] Validación estricta del correo institucional.
    // Antes se usaba endsWith, que aceptaba correos como "x@evil.com@chetumal.tecnm.mx".
    // Ahora debe ser: texto sin arrobas + una sola @ + el dominio exacto @chetumal.tecnm.mx.
    const correoInstitucionalValido = /^[A-Za-z0-9._%+-]+@chetumal\.tecnm\.mx$/i.test(String(correo).trim());
    if (correoInstitucionalValido) {
        return res.status(200).json({
            valido: true,
            sistemaOrigen: 'Sistema Integral de Información (SII TecNM)',
            correoInstitucional: correo,
            estatusCuenta: 'Activa',
            mensaje: 'Credenciales validadas correctamente con el servidor del TecNM'
        });
    } else {
        return res.status(401).json({
            valido: false,
            mensaje: 'El correo especificado no pertenece a la comunidad institucional del TecNM Chetumal'
        });
    }
});

// =========================================================================
// ACTIVIDAD 14: ENDPOINTS CON PERMISOS POR ROL
// =========================================================================

// 1. ESTUDIANTE (ACT-01): Ver únicamente sus propios proyectos asignados
app.get('/api/estudiante/mis-proyectos', verificarToken, permitirRoles('ACT-01'), async (req, res) => {
    try {
        let pool = await sql.connect(dbConfig);
        let result = await pool.request()
            .input('idUsuario', sql.Int, req.usuario.idUsuario)
            .query('SELECT * FROM proyectos WHERE idUsuarioEspecial = @idUsuario OR idUsuario = @idUsuario');

        res.status(200).json({
            mensaje: 'Proyectos asociados al estudiante',
            usuario: req.usuario.correo,
            proyectos: result.recordset
        });
    } catch (error) {
        res.status(500).json({ mensaje: 'Error al consultar proyectos del estudiante', error: error.message });
    }
});

// Actividad 23: Módulo de carga de proyectos de titulación (Estudiante)
const trabajosRouter = require('./trabajos');
app.use('/api/estudiante', trabajosRouter);

// =========================================================================
// ACTIVIDAD 25: MÓDULO DE REVISIÓN Y DICTAMEN DEL DOCENTE (ACT-02)
// =========================================================================
const docenteRouter = require('./docente');
app.use('/api/docente', docenteRouter);

// =========================================================================
// ACTIVIDAD 26: MÓDULO DE GESTIÓN DE TRABAJOS (ADMIN - ACT-03)
// =========================================================================
// [Marifer - Sprint 3] Se protegió el módulo de administración (Act. 26).
// Antes, cualquier persona podía consultar, publicar o eliminar trabajos sin iniciar sesión.
// Ahora verificarToken exige un token JWT válido y permitirRoles('ACT-03') solo deja pasar al Administrador.
app.use('/api/admin', verificarToken, permitirRoles('ACT-03'), rutasAdmin); // <--- AGREGA ESTA LÍNEA AQUÍ

// =========================================================================
// ACTIVIDAD 27: MÓDULO DE Busqueda por tags(ADMIN - ACT-03)
// =========================================================================
app.use('/api/busqueda', busquedaRouter);

// Módulo de Asesores por Departamento
const asesoresRouter = require('./asesores');
app.use('/api/asesores', asesoresRouter);

// Módulo del CRUD de usuarios
app.use('/api/admin/usuarios', usuariosRouter);

// Módulo de Perfil de Usuario
const perfilRouter = require('./perfil');
app.use('/api/perfil', perfilRouter);

// 3. ADMINISTRADOR (ACT-03): Consultar la bitácora de logs y auditoría del sistema
app.get('/api/admin/logs', verificarToken, permitirRoles('ACT-03'), async (req, res) => {
    try {
        let pool = await sql.connect(dbConfig);
        let result = await pool.request().query('SELECT TOP 20 * FROM logsSistema ORDER BY fechaEvento DESC');
        res.status(200).json({ logs: result.recordset });
    } catch (error) {
        res.status(500).json({ mensaje: 'Error al consultar logs del sistema', error: error.message });
    }
});

// 4. TÉCNICO (ACT-04): Monitoreo del estado de conexiones y servidor
app.get('/api/tecnico/estado-sistema', verificarToken, permitirRoles('ACT-04', 'ACT-03'), async (req, res) => {
    res.status(200).json({
        estado: 'Operativo',
        servidorBD: 'SQL Server - Repositorio',
        tiempoUso: process.uptime(),
        memoriaUsada: process.memoryUsage()
    });
});

// 5. INVITADO (ACT-05) Y PÚBLICO EN GENERAL: Consultar catálogo público de acceso abierto
app.get('/api/invitado/proyectos-publicos', async (req, res) => {
    try {
        let pool = await sql.connect(dbConfig);
        let result = await pool.request().query('SELECT * FROM vwProyectosAccesoAbierto');
        res.status(200).json({
            total: result.recordset.length,
            proyectosPublicos: result.recordset
        });
    } catch (error) {
        res.status(500).json({ mensaje: 'Error al consultar catálogo público', error: error.message });
    }
});

// 6. API / SISTEMA EXTERNO (ACT-06): Consumo automatizado e interconexión de servicios
app.get('/api/external/sincronizar-datos', verificarToken, permitirRoles('ACT-06', 'ACT-03'), (req, res) => {
    res.status(200).json({
        mensaje: 'Interconexión API externa autorizada. Datos listos para sincronización institucional.'
    });
});

// Iniciar el servidor en el puerto 3000
const PORT = 3000;
app.listen(PORT, () => {
    console.log(`Servidor corriendo en http://localhost:${PORT}`);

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

require('dotenv').config();
const express = require('express');
const sql = require('mssql');
const crypto = require('crypto'); // Módulo nativo para SHA-256
const jwt = require('jsonwebtoken');
const rutasAdmin = require('./admin');
const busquedaRouter = require('./busqueda');
const usuariosRouter = require('./usuarios');

const app = express();
app.use(express.json());

// Middleware nativo de CORS para permitir peticiones desde el FrontEnd sin paquetes externos
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

// Servir la carpeta 'uploads' para permitir leer y descargar los PDFs de titulación
const path = require('path');
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Configuración de la base de datos protegida mediante variables de entorno (.env)
const dbPassword = process.env.DB_PASSWORD;

// Configuración de conexión a SQL Server
const dbConfig = {
    server: process.env.DB_SERVER || '127.0.0.1',
    port: parseInt(process.env.DB_PORT, 10) || 1433,
    database: process.env.DB_NAME || 'Repositorio',
    user: process.env.DB_USER || 'sa',
    password: dbPassword,
    options: {
        encrypt: false,
        trustServerCertificate: true
    }
};

// Clave secreta para firmar el token JWT
const JWT_SECRET = process.env.JWT_SECRET || 'clave_secreta_repositorio_tec_2026';

// Ruta de prueba básica
app.get('/', (req, res) => {
    res.send('¡El servidor del Repositorio Institucional está funcionando!');
});

// =========================================================================
// MIDDLEWARES DE AUTENTICACIÓN Y AUTORIZACIÓN POR ROL (ACTIVIDAD 14)
// =========================================================================

// 1. Verificar autenticación mediante JWT
const verificarToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Formato: "Bearer TOKEN"

    if (!token) {
        return res.status(401).json({ mensaje: 'Acceso denegado. No se proporcionó un token de autenticación.' });
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.usuario = decoded; // Adjunta idUsuario, correo, rol y nombreRol al request
        next();
    } catch (error) {
        return res.status(403).json({ mensaje: 'Token inválido o expirado.' });
    }
};

// 2. Control de acceso según código de rol (ACT-01 a ACT-06)
const permitirRoles = (...rolesPermitidos) => {
    return (req, res, next) => {
        if (!req.usuario || !rolesPermitidos.includes(req.usuario.rol)) {
            return res.status(403).json({
                mensaje: `Acceso denegado. Tu rol ('${req.usuario ? req.usuario.rol : 'Desconocido'}') no tiene permisos para realizar esta acción.`
            });
        }
        next();
    };
};

// ==========================================
// ENDPOINT DE LOGIN (/api/auth/login)
// ==========================================
app.post('/api/auth/login', async (req, res) => {
    const { correo, contraseña } = req.body;

    if (!correo || !contraseña) {
        return res.status(400).json({ mensaje: 'Faltan el correo institucional y la contraseña' });
    }

    try {
        let pool = await sql.connect(dbConfig);

        let result = await pool.request()
            .input('correo', sql.VarChar, correo)
            .query(`
                SELECT u.idUsuario, u.correoInstitucional, u.contrasenaHash, u.estado, r.codigo as codigoRol, r.nombre as nombreRol
                FROM usuarios u
                INNER JOIN roles r ON u.idRol = r.idRol
                WHERE u.correoInstitucional = @correo
            `);

        if (result.recordset.length === 0) {
            return res.status(401).json({ mensaje: 'Credenciales inválidas (correo no encontrado)' });
        }

        const usuario = result.recordset[0];

        if (usuario.estado !== 'Activo') {
            return res.status(401).json({ mensaje: `Acceso denegado. El estado de la cuenta es: ${usuario.estado}` });
        }

        // Cifrar la contraseña ingresada con SHA-256 para compararla
        const contraseñaHashIngresada = crypto.createHash('sha256').update(contraseña).digest('hex');

        if (contraseñaHashIngresada !== usuario.contrasenaHash) {
            return res.status(401).json({ mensaje: 'Credenciales inválidas (contraseña incorrecta)' });
        }

        // Generar Token JWT con el código de rol asignado
        const token = jwt.sign(
            { 
                idUsuario: usuario.idUsuario, 
                correo: usuario.correoInstitucional, 
                rol: usuario.codigoRol,
                nombreRol: usuario.nombreRol
            }, 
            JWT_SECRET, 
            { expiresIn: '2h' }
        );

        // Registro de log
        await pool.request()
            .input('idUsuario', sql.Int, usuario.idUsuario)
            .input('accion', sql.VarChar, 'LOGIN')
            .input('tablaAfectada', sql.VarChar, 'sesiones')
            .input('detalle', sql.VarChar, 'Inicio de sesión exitoso desde API REST')
            .query(`
                INSERT INTO logsSistema (idUsuario, accion, tablaAfectada, detalle, fechaEvento) 
                VALUES (@idUsuario, @accion, @tablaAfectada, @detalle, GETDATE())
            `);

        res.status(200).json({
            mensaje: 'Login exitoso',
            token: token,
            usuario: {
                idUsuario: usuario.idUsuario,
                correo: usuario.correoInstitucional,
                rolCodigo: usuario.codigoRol,
                rolNombre: usuario.nombreRol
            }
        });

    } catch (error) {
        console.error('Error en el servidor:', error);
        res.status(500).json({ mensaje: 'Error interno del servidor', error: error.message });
    }
});

// =========================================================================
// ACTIVIDAD 15: INTEGRACIÓN CON API DEL SISTEMA DEL TEC (MOCK)
// =========================================================================
app.post('/api/sistema-tec/validar-credenciales', async (req, res) => {
    const { correo, contraseña } = req.body;

    if (!correo || !contraseña) {
        return res.status(400).json({
            valido: false,
            mensaje: 'Parámetros incompletos para la validación institucional.'
        });
    }

    // [Marifer - Sprint 3] Validación estricta del correo institucional.
    // Antes se usaba endsWith, que aceptaba correos como "x@evil.com@chetumal.tecnm.mx".
    // Ahora debe ser: texto sin arrobas + una sola @ + el dominio exacto @chetumal.tecnm.mx.
    const correoInstitucionalValido = /^[A-Za-z0-9._%+-]+@chetumal\.tecnm\.mx$/i.test(String(correo).trim());
    if (correoInstitucionalValido) {
        return res.status(200).json({
            valido: true,
            sistemaOrigen: 'Sistema Integral de Información (SII TecNM)',
            correoInstitucional: correo,
            estatusCuenta: 'Activa',
            mensaje: 'Credenciales validadas correctamente con el servidor del TecNM'
        });
    } else {
        return res.status(401).json({
            valido: false,
            mensaje: 'El correo especificado no pertenece a la comunidad institucional del TecNM Chetumal'
        });
    }
});

// =========================================================================
// ACTIVIDAD 14: ENDPOINTS CON PERMISOS POR ROL
// =========================================================================

// 1. ESTUDIANTE (ACT-01): Ver únicamente sus propios proyectos asignados
app.get('/api/estudiante/mis-proyectos', verificarToken, permitirRoles('ACT-01'), async (req, res) => {
    try {
        let pool = await sql.connect(dbConfig);
        let result = await pool.request()
            .input('idUsuario', sql.Int, req.usuario.idUsuario)
            .query('SELECT * FROM proyectos WHERE idUsuarioEspecial = @idUsuario OR idUsuario = @idUsuario');

        res.status(200).json({
            mensaje: 'Proyectos asociados al estudiante',
            usuario: req.usuario.correo,
            proyectos: result.recordset
        });
    } catch (error) {
        res.status(500).json({ mensaje: 'Error al consultar proyectos del estudiante', error: error.message });
    }
});

// Actividad 23: Módulo de carga de proyectos de titulación (Estudiante)
const trabajosRouter = require('./trabajos');
app.use('/api/estudiante', trabajosRouter);

// =========================================================================
// ACTIVIDAD 25: MÓDULO DE REVISIÓN Y DICTAMEN DEL DOCENTE (ACT-02)
// =========================================================================
const docenteRouter = require('./docente');
app.use('/api/docente', docenteRouter);

// =========================================================================
// ACTIVIDAD 26: MÓDULO DE GESTIÓN DE TRABAJOS (ADMIN - ACT-03)
// =========================================================================
// [Marifer - Sprint 3] Se protegió el módulo de administración (Act. 26).
// Antes, cualquier persona podía consultar, publicar o eliminar trabajos sin iniciar sesión.
// Ahora verificarToken exige un token JWT válido y permitirRoles('ACT-03') solo deja pasar al Administrador.
app.use('/api/admin', verificarToken, permitirRoles('ACT-03'), rutasAdmin); // <--- AGREGA ESTA LÍNEA AQUÍ

// =========================================================================
// ACTIVIDAD 27: MÓDULO DE Busqueda por tags(ADMIN - ACT-03)
// =========================================================================
app.use('/api/busqueda', busquedaRouter);

// Módulo de Asesores por Departamento
const asesoresRouter = require('./asesores');
app.use('/api/asesores', asesoresRouter);

// Módulo del CRUD de usuarios
app.use('/api/admin/usuarios', usuariosRouter);

// Módulo de Perfil de Usuario
const perfilRouter = require('./perfil');
app.use('/api/perfil', perfilRouter);

// 3. ADMINISTRADOR (ACT-03): consultar la bitácora real del sistema.
app.get('/api/admin/logs', verificarToken, permitirRoles('ACT-03'), async (req, res) => {
    try {
        const pool = await sql.connect(dbConfig);
        const result = await pool.request().query(`
            SELECT TOP 500
                l.idLog,
                l.fechaEvento,
                l.accion,
                l.tablaAfectada,
                l.idRegistroAfectado,
                l.detalle,
                u.correoInstitucional,
                r.nombre AS rolNombre,
                COALESCE(
                    NULLIF(LTRIM(RTRIM(CONCAT(e.nombre, ' ', e.primerApellido, ' ', ISNULL(e.segundoApellido, '')))), ''),
                    NULLIF(LTRIM(RTRIM(CONCAT(a.nombre, ' ', a.primerApellido, ' ', ISNULL(a.segundoApellido, '')))), ''),
                    LEFT(u.correoInstitucional, CHARINDEX('@', u.correoInstitucional + '@') - 1),
                    N'Sistema'
                ) AS nombreUsuario
            FROM logsSistema l
            LEFT JOIN usuarios u ON u.idUsuario = l.idUsuario
            LEFT JOIN roles r ON r.idRol = u.idRol
            LEFT JOIN estudiantes e ON e.idUsuario = u.idUsuario
            LEFT JOIN asesores a ON a.idUsuario = u.idUsuario
            ORDER BY l.fechaEvento DESC, l.idLog DESC
        `);
        res.status(200).json({ total: result.recordset.length, logs: result.recordset });
    } catch (error) {
        console.error('Error al consultar logs del sistema:', error);
        res.status(500).json({ mensaje: 'Error al consultar logs del sistema.', error: error.message });
    }
});

// 4. TÉCNICO (ACT-04): Monitoreo del estado de conexiones y servidor
app.get('/api/tecnico/estado-sistema', verificarToken, permitirRoles('ACT-04', 'ACT-03'), async (req, res) => {
    res.status(200).json({
        estado: 'Operativo',
        servidorBD: 'SQL Server - Repositorio',
        tiempoUso: process.uptime(),
        memoriaUsada: process.memoryUsage()
    });
});

// 5. INVITADO (ACT-05) Y PÚBLICO EN GENERAL: Consultar catálogo público de acceso abierto
app.get('/api/invitado/proyectos-publicos', async (req, res) => {
    try {
        let pool = await sql.connect(dbConfig);
        let result = await pool.request().query(`
            SELECT 
                v.*,
                d.nombreDepartamento AS departamento,
                arch.rutaArchivo AS archivoRuta,
                arch.nombreArchivo AS archivoNombre,
                (
                    SELECT STRING_AGG(tg.nombre, ', ')
                    FROM trabajoTags tt
                    JOIN tags tg ON tt.idTag = tg.idTag
                    WHERE tt.idTrabajo = v.idTrabajo
                ) AS tags
            FROM vwProyectosAccesoAbierto v
            LEFT JOIN trabajosTitulacion t ON v.idTrabajo = t.idTrabajo
            LEFT JOIN asesores a ON t.idAsesor = a.idAsesor
            LEFT JOIN departamentos d ON a.idDepartamento = d.idDepartamento
            OUTER APPLY (
                SELECT TOP 1 rutaArchivo, nombreArchivo
                FROM archivosDocumentales ad
                WHERE ad.idTrabajo = v.idTrabajo
                ORDER BY idArchivo DESC
            ) arch
            ORDER BY v.fechaCreacion DESC
        `);
        res.status(200).json({
            total: result.recordset.length,
            proyectosPublicos: result.recordset
        });
    } catch (error) {
        res.status(500).json({ mensaje: 'Error al consultar catálogo público', error: error.message });
    }
});

// 6. API / SISTEMA EXTERNO (ACT-06): Consumo automatizado e interconexión de servicios
app.get('/api/external/sincronizar-datos', verificarToken, permitirRoles('ACT-06', 'ACT-03'), (req, res) => {
    res.status(200).json({
        mensaje: 'Interconexión API externa autorizada. Datos listos para sincronización institucional.'
    });
});

// Iniciar el servidor en el puerto 3000
const PORT = 3000;
app.listen(PORT, () => {
    console.log(`Servidor corriendo en http://localhost:${PORT}`);

});