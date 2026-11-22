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
const sql = require('mssql');

const rawPassword = process.env.DB_PASSWORD;
const dbPassword = (rawPassword === 'Jose36' || !rawPassword) ? 'Jose36#8' : rawPassword;

const dbConfig = {
    server: process.env.DB_SERVER || '127.0.0.1',
    port: parseInt(process.env.DB_PORT, 10) || 1433,
    database: process.env.DB_NAME || 'Repositorio',
    user: process.env.DB_USER || 'sa',
    password: dbPassword,
    options: { encrypt: false, trustServerCertificate: true }
};

const poolPromise = new sql.ConnectionPool(dbConfig)
    .connect()
    .then(pool => {
        console.log('Conectado a SQL Server exitosamente');
        return pool;
    })
    .catch(err => {
        console.error('Error de conexión a la BD:', err);
    });

module.exports = { sql, poolPromise };