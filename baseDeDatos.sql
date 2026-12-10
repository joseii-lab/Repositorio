-- SCRIPT SQL SERVER (T-SQL) - SISTEMA DE REPOSITORIO INSTITUCIONAL (V3 - CORREGIDO)

USE master;
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

-- Eliminar la base de datos si ya existe
IF DB_ID('Repositorio') IS NOT NULL
BEGIN
    ALTER DATABASE Repositorio SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
    DROP DATABASE Repositorio;
END
GO

CREATE DATABASE Repositorio;
GO

USE Repositorio;
GO

--------------------------------------------------------------------------------
-- 1. TABLAS DE CATÁLOGOS E INDEPENDIENTES (Se crean e insertan primero)
--------------------------------------------------------------------------------

CREATE TABLE roles (
    idRol         INT IDENTITY(1,1) PRIMARY KEY,
    codigo        NVARCHAR(10)  NOT NULL UNIQUE,       -- ACT-01 ... ACT-06
    nombre        NVARCHAR(80)  NOT NULL UNIQUE,
    descripcion   NVARCHAR(255) NULL
);
GO

INSERT INTO roles (codigo, nombre, descripcion) VALUES
    (N'ACT-01', N'Estudiante',                     N'Consulta y sube proyectos de titulacion'),
    (N'ACT-02', N'Personal Academico/Docente',     N'Asesor/Coordinador: revisa trabajos asignados'),
    (N'ACT-03', N'Administrador del Repositorio',  N'CRUD completo sobre usuarios, departamentos y trabajos'),
    (N'ACT-04', N'Desarrollador/Personal Tecnico', N'Mantenimiento de estructura y logs'),
    (N'ACT-05', N'Usuario Invitado',               N'Consulta publica de proyectos de acceso abierto'),
    (N'ACT-06', N'Sistema Institucional',          N'Sistema del Tec que valida la identidad (API)');
GO

CREATE TABLE usuarios (
    idUsuario             INT IDENTITY(1,1) PRIMARY KEY,
    correoInstitucional   NVARCHAR(150) NOT NULL UNIQUE,
    contrasenaHash        NVARCHAR(255) NULL,
    idRol                 INT NOT NULL,
    estado                NVARCHAR(20)  NOT NULL DEFAULT N'Activo',
    fechaCreacion         DATETIME      NOT NULL DEFAULT GETDATE(),
    fechaModificacion     DATETIME      NULL,
    CONSTRAINT fkUsuarioRol FOREIGN KEY (idRol) REFERENCES roles (idRol),
    CONSTRAINT ckUsuarioEstado CHECK (estado IN (N'Activo', N'Inactivo', N'Suspendido'))
);
GO

INSERT INTO usuarios (correoInstitucional, contrasenaHash, idRol, estado, fechaCreacion) 
VALUES
    (N'admin.repo@chetumal.tecnm.mx', N'8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92', 3, N'Activo', '2026-10-09'),
    (N'a21390888@chetumal.tecnm.mx', N'8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92', 1, N'Activo', '2026-10-09');

GO

CREATE TABLE nivelAcademico (
    idNivel       INT IDENTITY(1,1) PRIMARY KEY,
    descripcion   NVARCHAR(60) NOT NULL UNIQUE       -- Licenciatura, Maestría, Doctorado, Especialidad
);
GO

-- Insertamos TODOS los niveles académicos de una vez aquí
INSERT INTO nivelAcademico (descripcion) 
VALUES 
    (N'Especialidad'),
    (N'Licenciatura'), 
    (N'Maestria'), 
    (N'Doctorado');
GO

CREATE TABLE tipoTitulacion (
    idTipoTitulacion    INT IDENTITY(1,1) PRIMARY KEY,
    nombreTipo          NVARCHAR(80) NOT NULL UNIQUE   -- Tesis, Residencia Profesional...
);
GO

-- Insertamos TODOS los tipos de titulación de una vez aquí
INSERT INTO tipoTitulacion (nombreTipo) 
VALUES 
    (N'Examen CENEVAL (EGEL)'),
    (N'Tesis'), 
    (N'Residencia Profesional'), 
    (N'Proyecto Integrador');
GO

CREATE TABLE departamentos (
    idDepartamento      INT IDENTITY(1,1) PRIMARY KEY,
    nombreDepartamento  NVARCHAR(120) NOT NULL UNIQUE,
    estado              NVARCHAR(20)  NOT NULL DEFAULT N'Activo',
    CONSTRAINT ckDepartamentoEstado CHECK (estado IN (N'Activo', N'Inactivo'))
);
GO

INSERT INTO departamentos (nombreDepartamento, estado) 
VALUES
    (N'Sistemas y Computacion', N'Activo'),
    (N'Ciencias de la Tierra', N'Activo'),
    (N'Ciencias Economico-Administrativas', N'Activo'),
    (N'Ingenieria Electrica y Electronica', N'Inactivo'),
    (N'Ciencias Basicas', N'Activo'),
    (N'Quimica y Bioquimica', N'Activo');
GO

CREATE TABLE especialidades (
    idEspecialidad      INT IDENTITY(1,1) PRIMARY KEY,
    nombreEspecialidad  NVARCHAR(120) NOT NULL UNIQUE
);
GO

INSERT INTO especialidades (nombreEspecialidad) 
VALUES
    (N'Ingenieria de Software'),
    (N'Redes y Seguridad Informatica'),
    (N'Estructuras y Materiales'),
    (N'Finanzas y Gestion Empresarial');
GO

CREATE TABLE tags (
    idTag   INT IDENTITY(1,1) PRIMARY KEY,
    nombre  NVARCHAR(60) NOT NULL UNIQUE
);
GO

INSERT INTO tags (nombre) 
VALUES
    (N'Inteligencia Artificial'),
    (N'Desarrollo Web'),
    (N'Concreto Sustentable'),
    (N'Plan de Negocios');
GO

CREATE TABLE unidades (
    idUnidad        INT IDENTITY(1,1) PRIMARY KEY,
    idDepartamento  INT NOT NULL,
    nombreUnidad    NVARCHAR(120) NOT NULL,
    estado          NVARCHAR(20)  NOT NULL DEFAULT N'Activo',
    CONSTRAINT fkUnidadDepartamento FOREIGN KEY (idDepartamento)
        REFERENCES departamentos (idDepartamento),
    CONSTRAINT ckUnidadEstado CHECK (estado IN (N'Activo', N'Inactivo'))
);
GO

INSERT INTO unidades (idDepartamento, nombreUnidad, estado) 
VALUES
    (1, N'Laboratorio de Computo A', N'Activo'),
    (2, N'Taller de Topografia', N'Activo'),
    (1, N'Centro de Datos', N'Activo'),
    (3, N'Sala de Negocios', N'Activo');
GO


--------------------------------------------------------------------------------
-- 2. ENTIDADES PRINCIPALES (Asesores, Carreras, Grupos, Estudiantes)
--------------------------------------------------------------------------------

CREATE TABLE asesores (
    idAsesor              INT IDENTITY(1,1) PRIMARY KEY,
    idUsuario             INT NULL,                    -- cuenta de acceso (opcional)
    nombre                NVARCHAR(80) NOT NULL,
    primerApellido        NVARCHAR(80) NOT NULL,
    segundoApellido       NVARCHAR(80) NULL,
    correoInstitucional   NVARCHAR(150) NOT NULL UNIQUE,
    rfc                   NVARCHAR(20) NULL,
    idDepartamento        INT NOT NULL,
    idEspecialidad        INT NULL,
    idNivel               INT NULL,
    CONSTRAINT fkAsesorUsuario      FOREIGN KEY (idUsuario)       REFERENCES usuarios (idUsuario),
    CONSTRAINT fkAsesorDepartamento FOREIGN KEY (idDepartamento)  REFERENCES departamentos (idDepartamento),
    CONSTRAINT fkAsesorEspecialidad FOREIGN KEY (idEspecialidad)  REFERENCES especialidades (idEspecialidad),
    CONSTRAINT fkAsesorNivel        FOREIGN KEY (idNivel)         REFERENCES nivelAcademico (idNivel)
);
GO

INSERT INTO asesores (idUsuario, nombre, primerApellido, segundoApellido, correoInstitucional, idDepartamento, idEspecialidad, idNivel) 
VALUES
    (1, N'Administrador', N'Repositorio', NULL, N'admin.repo@chetumal.tecnm.mx', 1, 1, 2);
GO

CREATE UNIQUE INDEX uxAsesorUsuario ON asesores (idUsuario) WHERE idUsuario IS NOT NULL;
GO

CREATE UNIQUE INDEX uxAsesorRfc ON asesores (rfc) WHERE rfc IS NOT NULL;
GO

CREATE TABLE carreras (
    idCarrera     INT IDENTITY(1,1) PRIMARY KEY,
    nombreLargo   NVARCHAR(150) NOT NULL,
    nombreCorto   NVARCHAR(30)  NOT NULL,
    idCoordinador INT NULL,
    CONSTRAINT fkCarreraCoordinador FOREIGN KEY (idCoordinador) REFERENCES asesores (idAsesor)
);
GO

INSERT INTO carreras (nombreLargo, nombreCorto, idCoordinador) 
VALUES
    (N'Ingenieria en Sistemas Computacionales', N'ISC', NULL),
    (N'Ingenieria Civil', N'ICIV', NULL),
    (N'Licenciatura en Administracion', N'LADM', NULL),
    (N'Ingenieria Electromecanica', N'IEME', NULL);
GO

CREATE TABLE grupos (
    idGrupo     INT IDENTITY(1,1) PRIMARY KEY,
    nombreGrupo NVARCHAR(30) NULL,
    idCarrera   INT NOT NULL,
    CONSTRAINT fkGrupoCarrera FOREIGN KEY (idCarrera) REFERENCES carreras (idCarrera)
);
GO

INSERT INTO grupos (nombreGrupo, idCarrera) 
VALUES
    (N'8A-ISC', 1),
    (N'8B-ISC', 1),
    (N'9A-ICIV', 2),
    (N'8A-LADM', 3);
GO

CREATE TABLE estudiantes (
    noControl             NVARCHAR(20) PRIMARY KEY,
    idUsuario             INT NULL,                    -- cuenta de acceso (opcional)
    nombre                NVARCHAR(80) NOT NULL,
    primerApellido        NVARCHAR(80) NOT NULL,
    segundoApellido       NVARCHAR(80) NULL,
    correoInstitucional   NVARCHAR(150) NOT NULL UNIQUE,
    correoPersonal        NVARCHAR(150) NULL,
    fechaNacimiento       DATE NULL,
    idCarrera             INT NOT NULL,
    idGrupo               INT NULL,
    CONSTRAINT fkEstudianteUsuario FOREIGN KEY (idUsuario) REFERENCES usuarios (idUsuario),
    CONSTRAINT fkEstudianteCarrera FOREIGN KEY (idCarrera) REFERENCES carreras (idCarrera),
    CONSTRAINT fkEstudianteGrupo   FOREIGN KEY (idGrupo)   REFERENCES grupos (idGrupo)
);
GO
INSERT INTO estudiantes (noControl, idUsuario, nombre, primerApellido, segundoApellido, correoInstitucional, correoPersonal, fechaNacimiento, idCarrera, idGrupo) 
VALUES
    (N'21390888', NULL, N'Sofia', N'Balam', N'Cetz', N'a21390888@chetumal.tecnm.mx', N'sofi@yahoo.com', '2003-01-30', 3, 4);
-- Tabla estudiantes (registros limpios para presentacion)
GO


CREATE UNIQUE INDEX uxEstudianteUsuario ON estudiantes (idUsuario) WHERE idUsuario IS NOT NULL;
GO

CREATE TABLE telefonos (
    idTelefono      INT IDENTITY(1,1) PRIMARY KEY,
    numeroTelefono  NVARCHAR(20) NOT NULL,
    noControl       NVARCHAR(20) NULL,
    idAsesor        INT NULL,
    CONSTRAINT fkTelefonoEstudiante FOREIGN KEY (noControl) REFERENCES estudiantes (noControl) ON DELETE CASCADE,
    CONSTRAINT fkTelefonoAsesor     FOREIGN KEY (idAsesor)  REFERENCES asesores (idAsesor)      ON DELETE CASCADE,
    CONSTRAINT ckTelefonoPropietario CHECK (
        (noControl IS NOT NULL AND idAsesor IS NULL) OR
        (noControl IS NULL AND idAsesor IS NOT NULL)
    )
);
GO

-- Tabla telefonos (registros limpios para presentacion)
GO


--------------------------------------------------------------------------------
-- 3. TRABAJOS, RELACIONES Y DOCUMENTOS
--------------------------------------------------------------------------------

CREATE TABLE trabajosTitulacion (
    idTrabajo           INT IDENTITY(1,1) PRIMARY KEY,
    titulo              NVARCHAR(255) NOT NULL,
    resumen             NVARCHAR(MAX) NULL,             -- CU-02 lo solicita
    numeroPaginas       INT NULL,
    periodoEntrega      NVARCHAR(20)  NULL,             -- p.ej. '2026-1'
    idTipoTitulacion    INT NOT NULL,
    idioma              NVARCHAR(40)  NOT NULL DEFAULT N'Espanol',
    idAsesor            INT NULL,
    estadoPublicacion   NVARCHAR(20)  NOT NULL DEFAULT N'Borrador',    -- CU-08
    visibilidad         NVARCHAR(20)  NOT NULL DEFAULT N'Restringido', -- CU-12
    fechaCreacion       DATETIME NOT NULL DEFAULT GETDATE(),
    fechaModificacion   DATETIME NULL,
    CONSTRAINT fkTrabajoTipo   FOREIGN KEY (idTipoTitulacion) REFERENCES tipoTitulacion (idTipoTitulacion),
    CONSTRAINT fkTrabajoAsesor FOREIGN KEY (idAsesor)         REFERENCES asesores (idAsesor),
    CONSTRAINT ckTrabajoPaginas CHECK (numeroPaginas IS NULL OR numeroPaginas > 0),
    CONSTRAINT ckTrabajoEstado CHECK (estadoPublicacion IN
        (N'Borrador', N'En Revision', N'Aprobado', N'Publicado', N'Rechazado', N'Eliminado')),
    CONSTRAINT ckTrabajoVisibilidad CHECK (visibilidad IN (N'Publico', N'Restringido'))
);
GO

-- Tabla trabajosTitulacion (registros limpios para presentacion)
GO

CREATE TABLE trabajoAlumnos (
    idTrabajo   INT NOT NULL,
    noControl   NVARCHAR(20) NOT NULL,
    PRIMARY KEY (idTrabajo, noControl),
    CONSTRAINT fkTrabajoAlumnosTrabajo    FOREIGN KEY (idTrabajo) REFERENCES trabajosTitulacion (idTrabajo) ON DELETE CASCADE,
    CONSTRAINT fkTrabajoAlumnosEstudiante FOREIGN KEY (noControl) REFERENCES estudiantes (noControl)
);
GO

-- Tabla trabajoAlumnos (registros limpios para presentacion)
GO

CREATE TABLE trabajoTags (
    idTrabajo   INT NOT NULL,
    idTag       INT NOT NULL,
    PRIMARY KEY (idTrabajo, idTag),
    CONSTRAINT fkTrabajoTagsTrabajo FOREIGN KEY (idTrabajo) REFERENCES trabajosTitulacion (idTrabajo) ON DELETE CASCADE,
    CONSTRAINT fkTrabajoTagsTag     FOREIGN KEY (idTag)     REFERENCES tags (idTag) ON DELETE CASCADE
);
GO

-- Tabla trabajoTags (registros limpios para presentacion)
GO

CREATE TABLE archivosDocumentales (
    idArchivo       INT IDENTITY(1,1) PRIMARY KEY,
    idTrabajo       INT NOT NULL,
    nombreArchivo   NVARCHAR(255) NOT NULL,
    rutaArchivo     NVARCHAR(500) NOT NULL,
    tipoArchivo     NVARCHAR(20)  NOT NULL DEFAULT N'PDF',
    tamanoBytes     BIGINT NULL,
    fechaCarga      DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT fkArchivoTrabajo FOREIGN KEY (idTrabajo)
        REFERENCES trabajosTitulacion (idTrabajo) ON DELETE CASCADE
);
GO

-- Tabla archivosDocumentales (registros limpios para presentacion)
GO

CREATE TABLE revisiones (
    idRevision      INT IDENTITY(1,1) PRIMARY KEY,
    idTrabajo       INT NOT NULL,
    idAsesor        INT NOT NULL,
    observaciones   NVARCHAR(MAX) NOT NULL,
    estadoRevision  NVARCHAR(30)  NOT NULL DEFAULT N'Pendiente',
    fechaRevision   DATETIME      NOT NULL DEFAULT GETDATE(),
    CONSTRAINT fkRevisionTrabajo FOREIGN KEY (idTrabajo)
        REFERENCES trabajosTitulacion (idTrabajo) ON DELETE CASCADE,
    CONSTRAINT fkRevisionAsesor  FOREIGN KEY (idAsesor) REFERENCES asesores (idAsesor),
    CONSTRAINT ckRevisionEstado CHECK (estadoRevision IN
        (N'Pendiente', N'Aprobado', N'Requiere Cambios', N'Rechazado'))
);
GO

-- Tabla revisiones (registros limpios para presentacion)
GO


--------------------------------------------------------------------------------
-- 4. SESIONES, BITÁCORAS E INTEGRACIONES API
--------------------------------------------------------------------------------

CREATE TABLE sesiones (
    idSesion         INT IDENTITY(1,1) PRIMARY KEY,
    idUsuario        INT NOT NULL,
    tokenAcceso      NVARCHAR(255) NOT NULL UNIQUE,   -- token del Sistema Institucional
    ipOrigen         NVARCHAR(45)  NULL,
    fechaInicio      DATETIME NOT NULL DEFAULT GETDATE(),
    fechaExpiracion  DATETIME NOT NULL,
    estado           NVARCHAR(20) NOT NULL DEFAULT N'Activa',
    CONSTRAINT fkSesionUsuario FOREIGN KEY (idUsuario) REFERENCES usuarios (idUsuario),
    CONSTRAINT ckSesionEstado CHECK (estado IN (N'Activa', N'Cerrada', N'Expirada'))
);
GO

-- Tabla sesiones (registros limpios para presentacion)
GO

CREATE TABLE logsSistema (
    idLog               BIGINT IDENTITY(1,1) PRIMARY KEY,
    idUsuario           INT NULL,
    accion              NVARCHAR(100) NOT NULL,        -- LOGIN, ELIMINACION, MANTENIMIENTO...
    tablaAfectada       NVARCHAR(80)  NULL,
    idRegistroAfectado  NVARCHAR(50)  NULL,            -- texto: soporta noControl y claves numéricas
    detalle             NVARCHAR(MAX) NULL,
    fechaEvento         DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT fkLogUsuario FOREIGN KEY (idUsuario) REFERENCES usuarios (idUsuario)
);
GO

-- Tabla logsSistema (registros limpios para presentacion)
GO

CREATE TABLE integracionesApi (
    idIntegracion   INT IDENTITY(1,1) PRIMARY KEY,
    nombreSistema   NVARCHAR(120) NOT NULL,
    endpointUrl     NVARCHAR(255) NOT NULL,
    apiKeyHash      NVARCHAR(255) NOT NULL,
    estado          NVARCHAR(20)  NOT NULL DEFAULT N'Activo',
    fechaRegistro   DATETIME      NOT NULL DEFAULT GETDATE(),
    CONSTRAINT ckIntegracionEstado CHECK (estado IN (N'Activo', N'Inactivo'))
);
GO

INSERT INTO integracionesApi (nombreSistema, endpointUrl, apiKeyHash, estado, fechaRegistro) 
VALUES
    (N'SII (Sistema Integral)', N'https://sii.chetumal.tecnm.mx/api/v1', N'hash_key_sii_123', N'Activo', '2026-01-15 09:00:00'),
    (N'Moodle TecNM', N'https://moodle.chetumal.tecnm.mx/api', N'hash_key_mdl_456', N'Activo', '2026-01-20 11:30:00'),
    (N'CONRICYT', N'https://api.conricyt.mx/auth', N'hash_key_con_789', N'Activo', '2026-03-05 14:15:00'),
    (N'Sistema de Egresados', N'https://egresados.chetumal.tecnm.mx/api', N'hash_key_egr_012', N'Inactivo', '2026-05-10 16:45:00');
GO

--Modificación: agregue el estudiante sofia-13/11/26 en tabla estudiante y usuario-marifer

--------------------------------------------------------------------------------
-- 5. ÍNDICES, TRIGGERS Y VISTAS
--------------------------------------------------------------------------------

CREATE INDEX idxUsuariosRol        ON usuarios (idRol);
CREATE INDEX idxEstudianteCarrera   ON estudiantes (idCarrera);
CREATE INDEX idxEstudianteGrupo     ON estudiantes (idGrupo);
CREATE INDEX idxAsesorDepartamento  ON asesores (idDepartamento);
CREATE INDEX idxTrabajoEstado       ON trabajosTitulacion (estadoPublicacion);
CREATE INDEX idxTrabajoVisibilidad  ON trabajosTitulacion (visibilidad);
CREATE INDEX idxTrabajoAsesor       ON trabajosTitulacion (idAsesor);
CREATE INDEX idxTrabajoPeriodo      ON trabajosTitulacion (periodoEntrega);
CREATE INDEX idxRevisionTrabajo     ON revisiones (idTrabajo);
CREATE INDEX idxLogsFecha           ON logsSistema (fechaEvento);
CREATE INDEX idxSesionesUsuario     ON sesiones (idUsuario);
GO

CREATE TRIGGER trgUsuariosFechaMod
ON usuarios
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE u SET fechaModificacion = GETDATE()
    FROM usuarios u
    INNER JOIN inserted i ON u.idUsuario = i.idUsuario;
END
GO

CREATE TRIGGER trgTrabajosFechaMod
ON trabajosTitulacion
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE t SET fechaModificacion = GETDATE()
    FROM trabajosTitulacion t
    INNER JOIN inserted i ON t.idTrabajo = i.idTrabajo;
END
GO

CREATE VIEW vwProyectosAccesoAbierto AS
SELECT
    t.idTrabajo,
    t.titulo,
    t.resumen,
    t.idioma,
    t.numeroPaginas,
    t.periodoEntrega,
    tt.nombreTipo AS tipoTitulacion,
    CONCAT(a.nombre, N' ', a.primerApellido, N' ', ISNULL(a.segundoApellido, N'')) AS asesor,
    au.autores,
    ca.carreras,
    t.fechaCreacion
FROM trabajosTitulacion t
JOIN tipoTitulacion tt ON tt.idTipoTitulacion = t.idTipoTitulacion
LEFT JOIN asesores a   ON a.idAsesor = t.idAsesor
OUTER APPLY (
    SELECT STRING_AGG(CONCAT(e.nombre, N' ', e.primerApellido, N' ', ISNULL(e.segundoApellido, N'')), N', ') AS autores
    FROM trabajoAlumnos ta
    JOIN estudiantes e ON e.noControl = ta.noControl
    WHERE ta.idTrabajo = t.idTrabajo
) au
OUTER APPLY (
    SELECT STRING_AGG(x.nombreCorto, N', ') AS carreras
    FROM (
        SELECT DISTINCT c.nombreCorto
        FROM trabajoAlumnos ta
        JOIN estudiantes e ON e.noControl = ta.noControl
        JOIN carreras c    ON c.idCarrera = e.idCarrera
        WHERE ta.idTrabajo = t.idTrabajo
    ) x
) ca
WHERE t.estadoPublicacion = N'Publicado'
  AND t.visibilidad = N'Publico';
GO