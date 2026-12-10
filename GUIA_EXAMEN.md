# GUÍA ULTRA-PRÁCTICA DE EXAMEN — Repositorio ITCH / TecNM

> Objetivo: modificar rápido y en vivo sin romper nada.  
> Regla de oro: casi todo cambio sigue este orden **HTML → JS Front → Endpoint Back → SQL**.  
> Arranque de examen: `cd BackEnd && npm start` levanta `node login.js` en `http://localhost:3000`. El FrontEnd **no** lo sirve Express: sirve `FrontEnd/` con Live Server o `python3 -m http.server 5500 --directory FrontEnd`.

---

## 1. Arquitectura general

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ FrontEnd estático (puerto 5500 / Live Server)                              │
│                                                                            │
│  index.html ── auth.js ── POST /api/auth/login ── guarda JWT ── redirect   │
│       │                    localStorage.tecnm_token                       │
│       │                    sessionStorage.token/usuario_*                 │
│       ▼                                                                    │
│  Estudiante/ | Docente/ | Administrador/ | invitado.html                  │
│       │                                                                    │
│       ├── session-manager.js  → menú usuario, logout, descargar PDF       │
│       ├── table-detail.js     → solo lo invoca mis-proyectos.js           │
│       └── JS por pantalla     → fetch('http://localhost:3000/api/...')    │
└───────────────────────────────┬────────────────────────────────────────────┘
                                │ HTTP + Bearer JWT
                                ▼
┌────────────────────────────────────────────────────────────────────────────┐
│ BackEnd/login.js  (Express, puerto 3000)                                   │
│  - CORS + express.json() + /uploads estático                               │
│  - middlewares: verificarToken + permitirRoles('ACT-01'...)                │
│  - monta routers:                                                          │
│      /api/estudiante  → trabajos.js                                        │
│      /api/docente     → docente.js                                         │
│      /api/admin       → admin.js        (protegido ACT-03 al montar)       │
│      /api/admin/usuarios → usuarios.js  (verificarAdmin interno)           │
│      /api/perfil      → perfil.js                                          │
│      /api/busqueda    → busqueda.js                                        │
│      /api/asesores    → asesores.js                                        │
│  - rutas directas: auth, docentes agrupados, logs, público, técnico        │
└───────────────┬─────────────────────────────────┬────────────────────────┘
                │ poolPromise (db.js)             │ sql.connect(dbConfig)
                │                                 │ (login.js duplica config)
                ▼                                 ▼
┌────────────────────────────────────────────────────────────────────────────┐
│ SQL Server 127.0.0.1:1433 / BD Repositorio                                 │
│  usuarios, estudiantes, asesores, trabajosTitulacion, archivosDocumentales │
│  revisiones, trabajoAlumnos, trabajoTags, telefonos, logsSistema, ...      │
│                                                                            │
│  PDFs físicos: BackEnd/uploads/<timestamp>-<nombre>.pdf                    │
│  Se sirven en http://localhost:3000/uploads/<archivo>                     │
└────────────────────────────────────────────────────────────────────────────┘
```

### Mapa mental rápido

| Necesito cambiar… | Primero mira… |
|---|---|
| Login, roles, token, redirección | `FrontEnd/js/auth.js` + `BackEnd/login.js` `POST /api/auth/login` |
| Subir proyecto / PDF | `FrontEnd/Estudiante/SubirProyectoEstudiante.html` → `upload-project.js` → `trabajos.js` `POST /subir-trabajo` |
| Revisiones docente | `RevisionesDocente.html` → `docente-revisiones.js` → `docente.js` `POST /evaluar-trabajo` |
| Publicar / dar de baja | `TrabajosAdmin.html` → `trabajos-admin.js` → `admin.js` |
| CRUD usuarios | `UsuariosAdmin.html` → `usuarios-admin.js` → `usuarios.js` |
| Perfil / teléfono | `perfil.js` (Front) → `perfil.js` (Back) → tablas `estudiantes/asesores` + `telefonos` |
| Bitácora | `RegistrosAdmin.html` → `registros-admin.js` → `GET /api/admin/logs` en `login.js` |
| Catálogo público | `home-cards.js` / `invitado.js` → `GET /api/invitado/proyectos-publicos` |

### Sesión (muy importante en examen)

No hay cookies. La sesión es JWT en el navegador:

| Clave | Dónde | Qué guarda |
|---|---|---|
| `localStorage.tecnm_token` | `auth.js` | JWT principal. La mayoría de módulos lo leen. |
| `localStorage.session_active` | `auth.js`, `session-manager.js` | Bandera `true` para saber si hay sesión en la pestaña. |
| `localStorage.tecnm_ultima_matricula` | `auth.js` | Matrícula del alumno para precargar login y para autor en subida. |
| `sessionStorage.token` | `auth.js` | Copia del JWT (respaldo). |
| `sessionStorage.usuario_rol` | `auth.js` | Nombre del rol (`Estudiante`, etc.). |
| `sessionStorage.usuario_rol_codigo` | `auth.js` | Código (`ACT-01`, `ACT-02`, `ACT-03`). |
| `sessionStorage.usuario_nombre` | `auth.js` | Nombre o prefijo del correo. |
| `localStorage.logout_event` | `session-manager.js`, `perfil.js` | Marca para cerrar sesión en otras pestañas (`storage` event). |

> Trampa común: varios JS leen `localStorage.tecnm_token || localStorage.token`. El token bueno es `tecnm_token`. Si cambias el login, revisa ambos lados.

---

## 2. Mapa del BackEnd (`BackEnd/`)

### `db.js` — conexión SQL reutilizable

- Lee `.env`: `DB_SERVER`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`.
- Exporta `{ sql, poolPromise }`.
- `poolPromise` ya viene conectado; los routers hacen `const pool = await poolPromise`.
- Ojo: `login.js` **duplica** esta configuración (`dbConfig`) y en varias rutas usa `sql.connect(dbConfig)` en vez de `db.js`.

### `main.js` — archivo vacío de prueba

- Solo contiene `console.log("Hola mundo")`.
- **No arranca nada.** El servidor real es `login.js` (`npm start`).

### `login.js` — entrypoint, auth y rutas directas

Qué hace:

- Polyfill `Promise.withResolvers` para Node viejo.
- `express.json()`, CORS abierto, estáticos `/uploads`.
- `dbConfig` propio + `JWT_SECRET` desde `.env` (fallback hardcodeado si falta).
- Middlewares:
  - `verificarToken`: valida JWT y pone `req.usuario = { idUsuario, correo, rol, nombreRol }`.
  - `permitirRoles(...roles)`: compara `req.usuario.rol` contra códigos `ACT-*`.
- `app.listen(3000)`.

Rutas directas:

| Ruta | Auth | Recibe | SQL / notas |
|---|---|---|---|
| `GET /` | no | — | Texto “servidor funcionando”. **No sirve el FrontEnd.** |
| `POST /api/auth/login` | no | body `{ correo, contraseña, rol }` (`alumno`/`docente`/`admin`) | Hoy `usarApiAuth = false`: los bloques TecNM están conservados pero **no se ejecutan**. Valida local: busca en `usuarios` por correo exacto/prefijo; si es alumno y parece matrícula, busca en `estudiantes`; si es docente, busca en `asesores` por correo/RFC. Compara `SHA256(contraseña)` vs `usuarios.contrasenaHash`, exige rol exacto (`alumno→ACT-01`, `docente→ACT-02`, `admin→ACT-03`) y `estado='Activo'`. Firma JWT 2h e inserta log `LOGIN_LOCAL`. |
| `POST /api/sistema-tec/validar-credenciales` | no | body `{ correo, contraseña }` | Sin SQL. Solo valida regex estricta `^[A-Za-z0-9._%+-]+@chetumal\.tecnm\.mx$`. Mock de validación institucional. |
| `GET /api/estudiante/mis-proyectos` | ACT-01 | JWT | Legacy: `SELECT * FROM proyectos WHERE idUsuarioEspecial=@idUsuario OR idUsuario=@idUsuario`. La tabla `proyectos` **no existe** en el esquema actual. El Front usa `/api/estudiante/mis-trabajos`. |
| `GET /api/buscar-alumno/:matricula` | JWT | `req.params.matricula` | Alias legacy que intenta delegar a `trabajosRouter`. El Front actual usa `/api/estudiante/buscar-estudiante/:noControl`. |
| `GET /api/docentes/agrupados` | no | — | `SELECT idAsesor, nombre, departamento FROM asesores JOIN departamentos`. Devuelve `{ departamentos[], docentes[] }`. Solo aparecen departamentos **con asesores**. Lo usa el selector de subida. |
| `GET /api/admin/logs` | ACT-03 | — | `SELECT TOP 500 ... FROM logsSistema LEFT JOIN usuarios/roles/estudiantes/asesores`. Alimenta Registros. |
| `GET /api/tecnico/estado-sistema` | ACT-04/ACT-03 | — | Sin SQL. Devuelve uptime/memoria del proceso. |
| `GET /api/invitado/proyectos-publicos` | no | — | Lee `vwProyectosAccesoAbierto` + departamento + último archivo + tags. Solo `Publicado/Publico`. |
| `GET /api/external/sincronizar-datos` | ACT-06/ACT-03 | — | Placeholder. Sin SQL. |

Montajes (prefijo → archivo):

```js
app.use('/api/estudiante', trabajosRouter);                    // trabajos.js
app.use('/api/docente', docenteRouter);                        // docente.js
app.use('/api/admin', verificarToken, permitirRoles('ACT-03'), rutasAdmin);
app.use('/api/busqueda', busquedaRouter);                      // busqueda.js
app.use('/api/asesores', asesoresRouter);                      // asesores.js
app.use('/api/admin/usuarios', usuariosRouter);                // usuarios.js
app.use('/api/perfil', perfilRouter);                          // perfil.js
```

### `usuarios.js` — CRUD admin de usuarios (montado en `/api/admin/usuarios`)

Middleware propio `verificarAdmin`: JWT válido + `rol === 'ACT-03'`.

| Ruta | Recibe | SQL / lógica |
|---|---|---|
| `GET /` | query `?buscar=&rol=&estado=` | Siempre lee locales: `usuarios INNER JOIN roles LEFT JOIN estudiantes LEFT JOIN carreras LEFT JOIN asesores LEFT JOIN departamentos`. Filtra en JS por texto/rol/estado. Si `MOSTRAR_REGISTROS_CACHE=true` y hay búsqueda ≥2 o filtro rol, mezcla caché TecNM (`alumnos_cache.json`, `docentes_cache.json`) marcados `origen:'API'` (solo lectura). Devuelve máx. 50. |
| `POST /` | body `{ correoInstitucional, password, idRol, noControl, nombre, primerApellido, segundoApellido, idCarrera, idDepartamento, numeroEmpleado, idNivel }` | Valida correo `@chetumal.tecnm.mx`, password ≥6, `idRol` entero >0; rol 1 exige matrícula+carrera; rol 2 exige nombre/apellido/departamento. Transacción: `INSERT usuarios` (hash SHA256) → si rol 1 `INSERT estudiantes`; si rol 2 `INSERT asesores` (con `SET IDENTITY_INSERT` si hay `numeroEmpleado`) → `INSERT logsSistema REGISTRO_USUARIO`. Errores 2627/2601 = duplicado; 547 = FK inexistente (carrera/departamento/nivel). |
| `PUT /:id` | params `id`; body `{ estado, password }` | Solo edita **estado** y/o **contraseña**. `estado ∈ Activo/Inactivo/Suspendido`; password ≥6 si viene. Bloquea IDs `api_*` y cuentas de caché. `UPDATE usuarios SET ..., fechaModificacion=GETDATE()` + log. |
| `DELETE /:id` | params `id` | Bloquea auto-borrado y cuenta admin principal. Transacción: borra `trabajoAlumnos/telefonos/estudiantes` del alumno; para asesor: limpia `carreras.idCoordinador`, borra `revisiones`, pone `trabajosTitulacion.idAsesor=NULL`, borra `telefonos/asesores`; luego `sesiones/logsSistema/usuarios` y registra `ELIMINACION_USUARIO`. |

### `trabajos.js` — proyectos del estudiante (montado en `/api/estudiante`)

Middleware `autenticarEstudiante`: JWT válido + `rol === 'ACT-01'`.

Subida (`multer`):

- Guarda en `BackEnd/uploads/` con nombre `<timestamp>-<originalSeguro.pdf>`.
- `LIMITE_TAMANO_BYTES = 20 * 1024 * 1024` (línea 75) → si te piden otro límite, cámbialo ahí.
- Filtro MIME: solo `application/pdf`.
- Valida firma mágica `%PDF` y texto extraíble con `pdf-parse`; mínimo `MINIMO_CARACTERES_TEXTO = 50` (línea 307). Detecta páginas.

| Ruta | Recibe | SQL / lógica |
|---|---|---|
| `GET /buscar-estudiante/:noControl` | params `noControl` | `SELECT estudiantes LEFT JOIN carreras WHERE noControl=@noControl`. Normaliza matrícula (quita `l` inicial si aplica) y marca `esElMismoUsuario`. Solo BD local. |
| `POST /subir-trabajo` | multipart: `titulo, resumen, tipoTitulacion, idioma, periodo, idAsesor/asesor, tags, autores, autores[], coautor, coautores, noControl` + archivo `archivoPDF`/cualquiera | Valida título/resumen obligatorios. Resuelve `noControl` del token/correo/body; resuelve `idTipoTitulacion` por ID o nombre en `tipoTitulacion`; resuelve asesor por ID, RFC o correo en `asesores`. Defaults: idioma `Español`, periodo `2026-1`. Transacción: `INSERT trabajosTitulacion` (estado `En Revision`) → valida e inserta cada autor en `trabajoAlumnos` → `INSERT archivosDocumentales` → por cada tag: `INSERT tags` si no existe + `INSERT trabajoTags` → `INSERT logsSistema REGISTRO_TRABAJO`. |
| `GET /mis-trabajos` | JWT | Busca `noControl` del alumno y hace `SELECT trabajos INNER JOIN trabajoAlumnos LEFT JOIN asesores/departamentos` + última revisión (`OUTER APPLY revisiones`) + `STRING_AGG` de tags + último `rutaArchivo`. |

### `docente.js` — revisión y dictamen (montado en `/api/docente`)

Middleware `verificarDocente`: JWT + rol `ACT-02` o `ACT-03`.

| Ruta | Recibe | SQL / lógica |
|---|---|---|
| `GET /mis-trabajos` | JWT | 1) `SELECT idAsesor FROM asesores WHERE idUsuario=@id OR correo=@correo`. 2) `SELECT trabajos WHERE idAsesor=@id` con autores/matrículas (`trabajoAlumnos`), archivo (`archivosDocumentales`), última revisión (`revisiones`), tags y departamento. Si no hay revisión devuelve `estadoRevision='Pendiente'`. |
| `GET /revisiones` | JWT | Alias: `307 redirect` a `/mis-trabajos`. |
| `POST /evaluar-trabajo` | body `{ idTrabajo, estadoRevision, observaciones }` | Valida estado con mapa: `pendiente/en revision → Pendiente`, `aprobado → Aprobado`, `requiere cambios → Requiere Cambios`, `rechazado → Rechazado`. Busca asesor, verifica que el trabajo exista, `INSERT revisiones`, sincroniza `trabajosTitulacion.estadoPublicacion` (`Aprobado`/`Rechazado`/`En Revision`) y `INSERT logsSistema DICTAMEN_DOCENTE`. |
| `PUT /trabajos/:idTrabajo/revision` | params `idTrabajo` | Alias legacy que mete el id en `req.body` y delega al router. El Front usa el POST. |

### `admin.js` — gestión de trabajos (montado en `/api/admin`, protegido ACT-03 en `login.js`)

Helpers: `registrarLog()` y `resolverNombreAutor()` (BD local → caché → fallback matrícula).

| Ruta | Recibe | SQL / lógica |
|---|---|---|
| `GET /trabajos` | — | `SELECT` general de `trabajosTitulacion` + tipo/departamento/asesor/último archivo/tags. Segunda query a `trabajoAlumnos LEFT JOIN estudiantes` para armar `autores` y `matriculas`. |
| `GET /trabajos/:id` | params `id` | Igual que arriba pero `WHERE idTrabajo=@idTrabajo`; agrega autores resueltos. |
| `GET /trabajos/:id/archivo` | params `id` | `SELECT TOP 1 nombreArchivo, rutaArchivo FROM archivosDocumentales ORDER BY fechaCarga DESC`. Hace `res.download(BackEnd/uploads/<basename>)`. |
| `PUT /trabajos/:id/estado` | params `id`; body `{ nuevoEstado }` | Valida `nuevoEstado ∈ Borrador/En Revision/Aprobado/Publicado/Rechazado/Eliminado`. `UPDATE trabajosTitulacion` + log. |
| `DELETE /trabajos/:id` | params `id` | `DELETE FROM trabajosTitulacion`. Por FK cascada se borran `trabajoAlumnos`, `trabajoTags`, `archivosDocumentales`, `revisiones`. **No borra el PDF físico** de `uploads/`. + log. |
| `PUT /trabajos/:id/metadatos` | params `id`; body `{ nuevoTitulo, nuevoResumen }` | Exige título no vacío. `UPDATE titulo/resumen` + log. |
| `GET /trabajos-por-publicar` | — | `SELECT ... WHERE estadoPublicacion IN ('En Revision','En Revisión','Aprobado')` + autores. |
| `PUT /publicar-trabajo/:id` | params `id` | Exige `estadoPublicacion='Aprobado'`. `UPDATE SET estadoPublicacion='Publicado', visibilidad='Publico'` + log. |
| `PUT /dar-baja-trabajo/:id` | params `id` | `UPDATE SET estadoPublicacion='Eliminado', visibilidad='Restringido'` + log. |

### `asesores.js` — asesores por departamento (montado en `/api/asesores`)

| Ruta | Recibe | SQL |
|---|---|---|
| `GET /:idDepartamento` | params número o texto slug (`sistemas`, etc.) | Si no es número: `SELECT TOP 1 idDepartamento FROM departamentos WHERE LOWER(nombreDepartamento) LIKE @nombre`. Luego `SELECT idAsesor, nombreCompleto FROM asesores WHERE idDepartamento=@id ORDER BY nombre`. |

### `busqueda.js` — tags y búsqueda pública por API (montado en `/api/busqueda`)

| Ruta | Recibe | SQL |
|---|---|---|
| `GET /tags` | — | `SELECT idTag, nombre FROM tags ORDER BY nombre`. |
| `GET /trabajos` | query `?texto=&idTag=` | Base: solo `estadoPublicacion='Publicado' AND visibilidad='Publico'`. Si `texto`: `AND (titulo LIKE @texto OR resumen LIKE @texto)`. Si `idTag`: `INNER JOIN trabajoTags ... AND tt.idTag=@idTag`. `ORDER BY fechaCreacion DESC`. |

### `perfil.js` — perfil del usuario logueado (montado en `/api/perfil`)

Middleware `verificarToken` (cualquier rol válido).

| Ruta | Recibe | SQL / lógica |
|---|---|---|
| `GET /mi-informacion` | JWT | Base: `SELECT usuarios INNER JOIN roles`. Si `ACT-01`: busca en `estudiantes` (+carrera/grupo) y teléfono `TOP 1` en `telefonos`. Si `ACT-02/ACT-03`: busca en `asesores` (+departamento/especialidad/nivel) y teléfono. Devuelve el objeto que pinta `perfil.js`. |
| `PUT /actualizar` | body `{ telefono, correoPersonal, fechaNacimiento }` | Alumno: actualiza **solo** `estudiantes.correoPersonal` y hace upsert en `telefonos(noControl)`. **Ignora** `fechaNacimiento` (viene oficial de API). Docente/Admin: busca `asesores` y hace upsert en `telefonos(idAsesor)`. Ojo: el backend **no valida** formato/longitud de teléfono más allá de `NVARCHAR(20)`; la edad mínima se valida en Front. |

---

## 3. Mapa del FrontEnd (`FrontEnd/`)

### Archivos compartidos (casi todas las pantallas autenticadas)

| Archivo | Para qué | Clave de examen |
|---|---|---|
| `js/session-manager.js` | Menú de usuario (`userMenuBtn`), logout, sincronía entre pestañas y `window.descargarArchivoPDF(url, nombre)`. Se carga en casi todas las vistas con sesión. | Si un botón de menú/logout no funciona, revisa este archivo y los IDs `userMenuBtn`, `userDropdown`, `logoutBtn`. |
| `js/table-detail.js` | Expone `window.configurarPanelDetalles()`. **Solo lo usa** `mis-proyectos.js` (tabla `#tablaProyectos`). En otras páginas está cargado pero nadie lo invoca, por eso cada pantalla implementa su propio panel. | No asumas que `table-detail.js` controla todos los paneles. |
| `js/home-cards.js` | Home por rol e invitado: `GET /api/invitado/proyectos-publicos`, agrupa por área y abre panel lateral con leer/descargar. En admin además muestra botón de baja. | Cambios de tarjetas/detalle público → aquí. |
| `js/perfil.js` | Perfil real (las 3 páginas de perfil lo cargan). `GET /mi-informacion` + modal dinámico + `PUT /actualizar`. | El modal de edición se crea por JS (`abrirModalEditarPerfil`), no está en el HTML. |
| `js/profile.js` | Legacy. **Ningún HTML actual lo carga.** No lo toques para el examen salvo que la maestra lo pida explícito. | Evitar confundirlo con `perfil.js`. |
| `css` por página | Cada HTML tiene su CSS en la misma carpeta (ej. `Estudiante/MisProyectos.css`). `index.html` usa `styles.css`. | Colores/maquetación → CSS de esa vista, no JS. |

### Raíz

| HTML | JS principal | Qué hace | Fetch |
|---|---|---|---|
| `index.html` | `auth.js` | Login con tabs por rol (`alumno/docente/admin`, `data-role`). Normaliza identificador, guarda token y redirige por `rolCodigo`. | `POST /api/auth/login` |
| `invitado.html` | `home-cards.js` | Catálogo público en tarjetas (acceso sin sesión). | `GET /api/invitado/proyectos-publicos` |
| `BuscarTrabajoInvitado.html` | `invitado.js` | Tabla pública con buscador + filtros (tipo/fecha/área) y panel de detalle. Filtra en cliente. | `GET /api/invitado/proyectos-publicos` |

### Estudiante (`FrontEnd/Estudiante/`)

| HTML | JS | Elementos clave (`id`) | Backend |
|---|---|---|---|
| `estudiante.html` | `home-cards.js` | `contenedorAreas`, `detailSidebar`, `closeDetailBtn` | Público (mismo catálogo). |
| `BuscarTrabajoEstudiante.html` | `invitado.js` | `tablaInvitado`, `.search-input`, `.filters-row select`, `filterTipo/filterFecha/filterArea` | Público; la vista es de alumno pero el endpoint es el público. |
| `SubirProyectoEstudiante.html` | `upload-project.js` | `uploadForm`, `titulo`, `descripcion`, `tipoProyecto`, `departamento`, `asesor`, `palabraClave`, `coautor`, `btnAddCoauthor`, `listaCoautores`, `fileInput`, `dropzone` | `GET /api/docentes/agrupados`, `GET /api/estudiante/buscar-estudiante/:noControl`, `POST /api/estudiante/subir-trabajo` (FormData). |
| `MisProyectos.html` | `mis-proyectos.js` + `table-detail.js` | `tablaProyectos`; al pintar filas guarda `data-*` y luego llama `configurarPanelDetalles()`. | `GET /api/estudiante/mis-trabajos` |
| `PerfilEstudiante.html` | `perfil.js` | `valNombre`, `valMatricula`, `valCarrera`, `valGrupo`, `valTelefono`, `valCorreoInstitucional`, `valCorreoPersonal`, `valFechaNacimiento`, `btnEditProfile` | `GET/PUT /api/perfil/...` |

### Docente (`FrontEnd/Docente/`)

| HTML | JS | Elementos clave | Backend |
|---|---|---|---|
| `docente.html` | `home-cards.js` | `contenedorAreas`, panel público | Público. |
| `PerfilDocente.html` | `perfil.js` | `valNombre`, `valMatricula`, `valTelefono`, `valDepartamento`, `valEspecialidad`, `valNivel`, `btnEditProfile` | `GET/PUT /api/perfil/...` |
| `RevisionesDocente.html` | `docente-revisiones.js` | `tablaRevisiones`, `.search-input`, `filtroDepto/filtroEstado/filtroAnio`, `selectEstadoRevision`, `observacionesRevision`, `formRevisionDocente`. Filtros en cliente sobre `tr[data-id]`; mapea `Pendiente→En revision`. | `GET /api/docente/mis-trabajos`, `POST /api/docente/evaluar-trabajo` |
| `TrabajosDocente.html` | `trabajos-docente.js` | `tablaTrabajosDocente`; solo pinta `estadoPublicacion='Publicado'`; `verDetalle()` + leer/descargar si está publicado. | `GET /api/docente/mis-trabajos` |

### Administrador (`FrontEnd/Administrador/`)

| HTML | JS | Elementos clave | Backend |
|---|---|---|---|
| `administrador.html` | `home-cards.js` | `contenedorAreas`; en detalle admin aparece `btnDarBajaAdmin`. | Público + `PUT /api/admin/dar-baja-trabajo/:id` |
| `PerfilAdmin.html` | `perfil.js` | `valNombre`, `valMatricula`, `valDepartamento`, `valFechaRegistro`, `btnEditProfile` | `GET/PUT /api/perfil/...` |
| `RegistrosAdmin.html` | `registros-admin.js` | `tablaRegistros`, `filterFecha`, `filterModulo`, buscador. Solo lectura: oculta `.admin-detail-actions`. | `GET /api/admin/logs` + filtros en cliente |
| `TrabajosAdmin.html` | `trabajos-admin.js` | `tablaTrabajosAdmin`, `btnPublicarTrabajo`, `btnEditDetail`, `btnDarBajaTrabajoAdmin`, `btnLeerDocumentoAdmin`, `btnDescargarDocumentoAdmin` | `GET /api/admin/trabajos`, `PUT .../publicar-trabajo/:id`, `PUT .../metadatos`, `GET .../archivo`, `PUT .../dar-baja-trabajo/:id` |
| `UsuariosAdmin.html` | `usuarios-admin.js` | `tablaUsuarios`, `filterRol/filterEstado/filterFecha`, modal `modalNuevoUsuario` (`modalCorreo`, `modalPassword`, `modalRol`, `camposEstudiante`, `camposDocente`), panel `btnEditUser/btnDeleteUser/closeDetailBtn` | `GET/POST/PUT/DELETE /api/admin/usuarios` |

### Patrones de `fetch` (copiar/pegar mental)

```js
const token = localStorage.getItem('tecnm_token') || localStorage.getItem('token');

await fetch('http://localhost:3000/api/...', {
  method: 'GET',
  headers: { 'Authorization': `Bearer ${token}` }
});
```

- POST/PUT JSON: `headers: { 'Content-Type': 'application/json', Authorization: ... }` + `body: JSON.stringify(payload)`.
- Subida: `FormData` **sin** `Content-Type` manual (lo pone el navegador) + `Authorization`.
- Archivos: la URL guardada en BD es relativa (`/uploads/...`); el Front antepone `http://localhost:3000` salvo que ya sea `http...`.
- Errores: casi siempre se muestra `datos.mensaje` del backend con `alert(...)`. Si no ves el mensaje, abre Network y revisa status/body.

---

## 4. Esquema de Base de Datos (SQL Server)

Fuente: `baseDeDatos.sql`. BD `Repositorio`. Regla práctica: **respeta `NOT NULL`, `UNIQUE`, `CHECK` y longitudes** o SQL Server revienta con 2627/2601 (duplicado) o 547 (FK).

### Catálogos

#### `roles` — códigos de rol en todo el sistema

- PK: `idRol INT IDENTITY`.
- `codigo NVARCHAR(10) NOT NULL UNIQUE` (`ACT-01`…`ACT-06`), `nombre NVARCHAR(80) NOT NULL UNIQUE`, `descripcion NVARCHAR(255) NULL`.
- Semilla: `ACT-01 Estudiante`, `ACT-02 Personal Academico/Docente`, `ACT-03 Administrador del Repositorio`, `ACT-04 Tecnico`, `ACT-05 Invitado`, `ACT-06 Sistema Institucional`.
- Si agregas un rol: primero inserta aquí; luego ajusta login/middlewares/Front.

#### `tipoTitulacion` — tipos de trabajo

- PK: `idTipoTitulacion INT IDENTITY`.
- `nombreTipo NVARCHAR(80) NOT NULL UNIQUE` (`Tesis`, `Residencia Profesional`, `Proyecto Integrador`, `Examen CENEVAL (EGEL)`).
- El alta de proyectos busca por ID o por nombre exacto.

#### `nivelAcademico` — nivel del docente/asesor

- PK: `idNivel INT IDENTITY`.
- `descripcion NVARCHAR(60) NOT NULL UNIQUE` (`Especialidad`, `Licenciatura`, `Maestria`, `Doctorado`).

#### `departamentos` — áreas académicas

- PK: `idDepartamento INT IDENTITY`.
- `nombreDepartamento NVARCHAR(120) NOT NULL UNIQUE`, `estado NVARCHAR(20) NOT NULL DEFAULT 'Activo'`.
- `CHECK ckDepartamentoEstado: Activo|Inactivo`.
- Semilla actual: Sistemas y Computación, Ciencias de la Tierra, Económico-Administrativas, Eléctrica y Electrónica (Inactivo), Ciencias Básicas, Química y Bioquímica.

#### `especialidades` — especialidad del asesor

- PK: `idEspecialidad INT IDENTITY`.
- `nombreEspecialidad NVARCHAR(120) NOT NULL UNIQUE`.

#### `tags` — palabras clave reutilizables

- PK: `idTag INT IDENTITY`.
- `nombre NVARCHAR(60) NOT NULL UNIQUE`. Al subir, si el tag no existe se crea sin duplicar (se compara con `LOWER`).

#### `unidades` — espacios físicos por departamento

- PK: `idUnidad INT IDENTITY`.
- `idDepartamento INT NOT NULL` FK→`departamentos`, `nombreUnidad NVARCHAR(120) NOT NULL`, `estado NVARCHAR(20) DEFAULT 'Activo'`.
- `CHECK ckUnidadEstado: Activo|Inactivo`. Poco usado por la app.

### Usuarios y perfiles

#### `usuarios` — cuenta de acceso (login)

- PK: `idUsuario INT IDENTITY`.
- `correoInstitucional NVARCHAR(150) NOT NULL UNIQUE`, `contrasenaHash NVARCHAR(255) NULL` (SHA256 hex = 64 chars), `idRol INT NOT NULL` FK→`roles`, `estado NVARCHAR(20) NOT NULL DEFAULT 'Activo'`, `fechaCreacion DATETIME DEFAULT GETDATE()`, `fechaModificacion DATETIME NULL`.
- `CHECK ckUsuarioEstado: Activo|Inactivo|Suspendido`.
- Trigger `trgUsuariosFechaMod` actualiza `fechaModificacion` en cada `UPDATE`.
- **Ojo:** sin contraseña válida no hay login local; usuarios de API TecNM se sincronizan aquí al entrar (bloques legacy hoy desactivados).

#### `estudiantes` — perfil académico del alumno

- PK: `noControl NVARCHAR(20)` (matrícula, **no** es identity).
- `idUsuario INT NULL` FK→`usuarios` + índice único filtrado `uxEstudianteUsuario` (un usuario = un estudiante).
- `nombre NVARCHAR(80) NOT NULL`, `primerApellido NVARCHAR(80) NOT NULL`, `segundoApellido NVARCHAR(80) NULL`.
- `correoInstitucional NVARCHAR(150) NOT NULL UNIQUE`, `correoPersonal NVARCHAR(150) NULL`, `fechaNacimiento DATE NULL`.
- `idCarrera INT NOT NULL` FK→`carreras`, `idGrupo INT NULL` FK→`grupos`.

#### `asesores` — perfil docente/asesor

- PK: `idAsesor INT IDENTITY` (pero el alta admin puede forzar el número de empleado con `IDENTITY_INSERT`).
- `idUsuario INT NULL` FK→`usuarios` + índice único filtrado `uxAsesorUsuario`.
- `nombre NVARCHAR(80) NOT NULL`, `primerApellido NVARCHAR(80) NOT NULL`, `segundoApellido NVARCHAR(80) NULL`.
- `correoInstitucional NVARCHAR(150) NOT NULL UNIQUE`, `rfc NVARCHAR(20) NULL` + índice único filtrado `uxAsesorRfc`.
- `idDepartamento INT NOT NULL` FK→`departamentos`, `idEspecialidad INT NULL` FK→`especialidades`, `idNivel INT NULL` FK→`nivelAcademico`.

#### `carreras` — programas educativos

- PK: `idCarrera INT IDENTITY`.
- `nombreLargo NVARCHAR(150) NOT NULL`, `nombreCorto NVARCHAR(30) NOT NULL` (`ISC`, `ICIV`, `LADM`, `IEME`), `idCoordinador INT NULL` FK→`asesores(idAsesor)`.

#### `grupos` — grupos por carrera

- PK: `idGrupo INT IDENTITY`.
- `nombreGrupo NVARCHAR(30) NULL`, `idCarrera INT NOT NULL` FK→`carreras`.

#### `telefonos` — teléfonos de alumno o asesor (tabla separada)

- PK: `idTelefono INT IDENTITY`.
- `numeroTelefono NVARCHAR(20) NOT NULL`.
- `noControl NVARCHAR(20) NULL` FK→`estudiantes(noControl) ON DELETE CASCADE`.
- `idAsesor INT NULL` FK→`asesores(idAsesor) ON DELETE CASCADE`.
- `CHECK ckTelefonoPropietario`: exactamente uno de los dos FK debe venir lleno. Si insertas teléfono de alumno, `idAsesor=NULL`; si es de docente, `noControl=NULL`.

### Trabajos (núcleo del repositorio)

#### `trabajosTitulacion` — proyecto/trabajo de titulación

- PK: `idTrabajo INT IDENTITY`.
- `titulo NVARCHAR(255) NOT NULL`, `resumen NVARCHAR(MAX) NULL`, `numeroPaginas INT NULL`, `periodoEntrega NVARCHAR(20) NULL` (ej. `2026-1`), `idioma NVARCHAR(40) NOT NULL DEFAULT 'Espanol'`.
- `idTipoTitulacion INT NOT NULL` FK→`tipoTitulacion`, `idAsesor INT NULL` FK→`asesores`.
- `estadoPublicacion NVARCHAR(20) NOT NULL DEFAULT 'Borrador'`, `visibilidad NVARCHAR(20) NOT NULL DEFAULT 'Restringido'`.
- `fechaCreacion DATETIME DEFAULT GETDATE()`, `fechaModificacion DATETIME NULL` (+ trigger `trgTrabajosFechaMod`).
- Checks:
  - `ckTrabajoPaginas`: `numeroPaginas IS NULL OR numeroPaginas > 0`.
  - `ckTrabajoEstado`: `Borrador|En Revision|Aprobado|Publicado|Rechazado|Eliminado` (¡sin acento en `En Revision`!).
  - `ckTrabajoVisibilidad`: `Publico|Restringido`.
- Flujo real: el alumno sube con `En Revision`; el docente puede pasar a `Aprobado/Rechazado/En Revision`; el admin solo publica si está `Aprobado` → `Publicado + Publico`.

#### `trabajoAlumnos` — autores de un trabajo (muchos a muchos)

- PK compuesta: `(idTrabajo, noControl)`.
- `idTrabajo INT NOT NULL` FK→`trabajosTitulacion ON DELETE CASCADE`.
- `noControl NVARCHAR(20) NOT NULL` FK→`estudiantes(noControl)` (**sin** cascada).
- El alta inserta al autor principal + coautores aquí. Si el `noControl` no existe en `estudiantes`, la transacción aborta.

#### `trabajoTags` — etiquetas de un trabajo

- PK compuesta: `(idTrabajo, idTag)`.
- Ambas FK con `ON DELETE CASCADE` hacia `trabajosTitulacion` y `tags`.

#### `archivosDocumentales` — PDF(s) asociado(s)

- PK: `idArchivo INT IDENTITY`.
- `idTrabajo INT NOT NULL` FK→`trabajosTitulacion ON DELETE CASCADE`.
- `nombreArchivo NVARCHAR(255) NOT NULL` (original), `rutaArchivo NVARCHAR(500) NOT NULL` (relativa `/uploads/...`), `tipoArchivo NVARCHAR(20) DEFAULT 'PDF'`, `tamanoBytes BIGINT NULL`, `fechaCarga DATETIME DEFAULT GETDATE()`.
- La app usa el **último** archivo por trabajo (`ORDER BY fechaCarga DESC, idArchivo DESC`).

#### `revisiones` — dictámenes del docente

- PK: `idRevision INT IDENTITY`.
- `idTrabajo INT NOT NULL` FK→`trabajosTitulacion ON DELETE CASCADE`, `idAsesor INT NOT NULL` FK→`asesores`.
- `observaciones NVARCHAR(MAX) NOT NULL`, `estadoRevision NVARCHAR(30) NOT NULL DEFAULT 'Pendiente'`, `fechaRevision DATETIME DEFAULT GETDATE()`.
- `CHECK ckRevisionEstado`: `Pendiente|Aprobado|Requiere Cambios|Rechazado`.

### Sistema / auditoría

#### `sesiones` — sesiones registradas (poco usada por el código actual)

- PK: `idSesion INT IDENTITY`.
- `idUsuario INT NOT NULL` FK→`usuarios`, `tokenAcceso NVARCHAR(255) NOT NULL UNIQUE`, `ipOrigen NVARCHAR(45) NULL`, `fechaInicio DATETIME DEFAULT GETDATE()`, `fechaExpiracion DATETIME NOT NULL`, `estado NVARCHAR(20) DEFAULT 'Activa'`.
- `CHECK ckSesionEstado`: `Activa|Cerrada|Expirada`.
- Realidad: la app actual usa JWT stateless y **no** inserta sesiones aquí de forma consistente; solo escribe logs de login.

#### `logsSistema` — bitácora de auditoría

- PK: `idLog BIGINT IDENTITY`.
- `idUsuario INT NULL` FK→`usuarios` (actor), `accion NVARCHAR(100) NOT NULL`, `tablaAfectada NVARCHAR(80) NULL`, `idRegistroAfectado NVARCHAR(50) NULL`, `detalle NVARCHAR(MAX) NULL`, `fechaEvento DATETIME DEFAULT GETDATE()`.

#### `integracionesApi` — catálogo de sistemas externos (decorativo)

- PK: `idIntegracion INT IDENTITY`.
- `nombreSistema NVARCHAR(120) NOT NULL`, `endpointUrl NVARCHAR(255) NOT NULL`, `apiKeyHash NVARCHAR(255) NOT NULL`, `estado NVARCHAR(20) DEFAULT 'Activo'`, `fechaRegistro DATETIME DEFAULT GETDATE()`.
- `CHECK ckIntegracionEstado`: `Activo|Inactivo`.

### Vista e índices útiles

- `vwProyectosAccesoAbierto`: trabajos `Publicado + Publico` con tipo, asesor, autores (`STRING_AGG`) y carreras. Base de `GET /api/invitado/proyectos-publicos`.
- Índices frecuentes: `usuarios(idRol)`, `estudiantes(idCarrera/idGrupo)`, `asesores(idDepartamento)`, `trabajosTitulacion(estadoPublicacion/visibilidad/idAsesor/periodoEntrega)`, `revisiones(idTrabajo)`, `logsSistema(fechaEvento)`, `sesiones(idUsuario)`.

> Errores típicos al insertar: correo duplicado (UNIQUE 150), estado con acento (`En Revisión` revienta el CHECK), título >255, matrícula >20, teléfono >20, FK a carrera/departamento inexistente, o poner teléfono sin dueño en `telefonos`.

---

## 5. Chuleta de modificaciones típicas de examen

### A. Agregar un campo nuevo de punta a punta

#### A1. Campo en perfil (ej. “semestre actual” del alumno)

1. **BD:** agrega la columna con tipo/longitud y `NULL` si es opcional:
   ```sql
   ALTER TABLE estudiantes ADD semestreActual NVARCHAR(20) NULL;
   ```
   Si debe ser obligatorio, primero déjalo `NULL`, rellena datos y luego `ALTER ... ALTER COLUMN ... NOT NULL`.
2. **Back `perfil.js`:**
   - `GET /mi-informacion`: incluye la columna en el `SELECT` del rol correspondiente y en el objeto de respuesta.
   - `PUT /actualizar`: desestructura el campo (`const { semestreActual } = req.body`), valida (ej. texto 1–20) y agrégalo a `camposUpdate` con su `.input(..., sql.NVarChar(20), ...)`.
3. **Front `perfil.js`:**
   - Agrega el input en el modal que se genera en `abrirModalEditarPerfil()` (ej. `#inputEditSemestre`).
   - En el `submit` del modal, lee el valor y mételo al `payload` solo si viene (`if (valor) payload.semestreActual = valor`).
   - Al pintar, usa `asignarTexto('valSemestre', datos.semestreActual)` y agrega el `<span id="valSemestre">` en el HTML.
4. Reinicia Back, guarda y verifica en Network que el `PUT` manda el campo y que el `GET` lo regresa.

> Teléfono ya está resuelto así: va a `telefonos`, no a `estudiantes`. Si te piden “agregar teléfono”, **no crees columna nueva**: reutiliza el flujo actual.

#### A2. Campo en proyecto (ej. “semestre” o “modalidad” del trabajo)

1. **BD:** `ALTER TABLE trabajosTitulacion ADD semestre NVARCHAR(20) NULL;`
2. **HTML** `SubirProyectoEstudiante.html`: agrega `<input id="semestre">` dentro de `#uploadForm`.
3. **Front `upload-project.js`**: en `inicializarEnvioFormulario()` agrega `formData.append('semestre', document.getElementById('semestre').value)`.
4. **Back `trabajos.js`**: en `POST /subir-trabajo` desestructura `semestre` de `req.body`, crea `const semestreFinal = semestre ? semestre.trim() : null;`, agrégalo al `INSERT INTO trabajosTitulacion` con `.input('semestre', sql.NVarChar(20), semestreFinal)`.
5. **Listados/detalle:** agrégalo al `SELECT` de `GET /mis-trabajos` (estudiante), `GET /api/docente/mis-trabajos`, `GET /api/admin/trabajos*` y, si debe ser público, a `vwProyectosAccesoAbierto` + `GET /invitado/proyectos-publicos`.
6. **Front que lo muestra:** agrega la celda/columna o el campo `detailX` y el mapeo en la función que pinta (`mostrarDetalle`, `verDetalle`, `configurarPanelRevisiones`, etc.).

#### A3. Campo al crear usuario (admin)

1. HTML: input/select en el modal de `UsuariosAdmin.html` (respeta las secciones `camposEstudiante`/`camposDocente`).
2. Front `usuarios-admin.js`: en el submit del modal, construye el campo dentro de `datosUsuario` antes del `POST`.
3. Back `usuarios.js` `POST /`: desestructura el campo, valida tipo/longitud, pásalo con `.input(...)` al `INSERT` de la tabla que toque (`usuarios`, `estudiantes` o `asesores`).
4. Si debe verse en la tabla, inclúyelo en el `SELECT` de `GET /` y en `renderizarTabla()` + panel de detalle.

### B. Cambiar una validación

#### B1. Tamaño máximo de PDF

- **Back:** `BackEnd/trabajos.js` → `LIMITE_TAMANO_BYTES = 20 * 1024 * 1024` (una sola constante alimenta Multer y el mensaje).
- **Front:** hoy solo muestra el tamaño; si quieres feedback inmediato, valida en `upload-project.js` tras elegir archivo (`archivo.size > limite` → `alert` y aborta).
- Texto mínimo extraíble: `MINIMO_CARACTERES_TEXTO = 50` dentro del `POST /subir-trabajo`.
- Formato: `filtroMimePDF` (MIME) + firma `%PDF` + `pdf-parse`. Si cambias el formato permitido, toca las tres validaciones, no solo una.

#### B2. Contraseña mínima

- **Back:** `usuarios.js` — crear: `contrasena.length < 6` (línea ~309); editar: `password.length < 6` si viene (línea ~467). Cambia **ambas** o quedará inconsistente.
- **Front:** `UsuariosAdmin.html` tiene `minlength="6"` y placeholder “Mínimo 6 caracteres” en `#modalPassword`; `usuarios-admin.js` ya no valida longitud al editar (solo prompt), así que refuerza ahí si te lo piden en vivo.
- **BD:** `usuarios.contrasenaHash NVARCHAR(255)` guarda SHA256 hex (64 chars); no hay CHECK de longitud de password plano.
- Login no exige mínimo: solo compara hashes. Si cambias el mínimo, los usuarios viejos con password corta seguirán entrando hasta que la cambien.

#### B3. Roles permitidos / nuevo rol

Pasos completos (no solo Front):

1. **BD:** inserta el rol en `roles` (`codigo` único `ACT-XX`, `nombre`).
2. **Back login:** mapea `rol` del body → código esperado en `POST /api/auth/login` (`{ alumno:'ACT-01', docente:'ACT-02', admin:'ACT-03' }`). Si es rol nuevo, agrégalo al mapa y a la lógica de búsqueda/sync.
3. **Back guards:** ajusta `permitirRoles(...)` en `login.js` y/o middlewares (`verificarAdmin`, `verificarDocente`, `autenticarEstudiante`) según la ruta.
4. **Front:** opción en el modal de usuarios + tab/etiqueta en `auth.js` + redirect por `rolCodigo` en `auth.js` (`ACT-01→Estudiante/`, `ACT-02→Docente/`, `ACT-03→Administrador/`).
5. **Crear usuarios:** `usuarios.js` hoy solo valida `idRol > 0` y que exista por FK; los perfiles extra solo se crean para rol 1 y 2. Si el rol nuevo lleva perfil, agrega su bloque `INSERT`.

#### B4. Estados permitidos (trampa clásica)

Los estados viven en **tres** lugares. Cambia los tres o la BD rechaza:

| Estado | BD (`CHECK`) | Back | Front |
|---|---|---|---|
| Usuario | `ckUsuarioEstado` | `usuarios.js` `estadosValidos` | prompt en `usuarios-admin.js` |
| Trabajo (publicación) | `ckTrabajoEstado` | `admin.js` `estadosValidos` + flujo en `docente.js` | selects/badges por pantalla |
| Revisión docente | `ckRevisionEstado` | `docente.js` `mapaEstadosPermitidos` | `selectEstadoRevision` en `RevisionesDocente.html` + mapeo en `docente-revisiones.js` |

> Ojo acentos: la BD usa `En Revision` (sin acento) para publicación. `En revision/En revisión` del Front se normaliza en Back a `Pendiente` para revisiones.

### C. Agregar un filtro nuevo o cambiar columnas de una tabla

#### C1. Filtro del lado servidor (recomendado para catálogos)

Ejemplo: filtrar trabajos públicos por idioma.

1. **HTML:** agrega control con id estable (ej. `<select id="filterIdioma">`).
2. **Front:** en la función que carga (`cargar...`/`pintar`/`aplicarFiltros`), construye `URLSearchParams` y haz `fetch('/api/...?' + params)`. Si la pantalla filtra en cliente (invitado/admin/docente), no hagas esto: ve a C2.
3. **Back:** lee `req.query.filterIdioma`, crea `request.input('idioma', sql.NVarChar(40), valor)` y agrega `AND t.idioma = @idioma` a la consulta. Si el campo aún no está en el `SELECT`, agrégalo con alias.
4. **Front render:** pinta el campo en la celda o úsalo solo como filtro.

Endpoints que ya son “server-side” y fáciles de extender:

- `GET /api/busqueda/trabajos?texto=&idTag=` → `busqueda.js` (agrega `AND` + `.input`).
- `GET /api/admin/usuarios?buscar=&rol=&estado=` → `usuarios.js` (hoy filtra locales en JS tras el `SELECT`; para un filtro nuevo de BD, muévelo al `WHERE`).
- `GET /api/invitado/proyectos-publicos` → `login.js` + vista `vwProyectosAccesoAbierto` (si el filtro es por columna no expuesta, primero expónla en la vista o en el `SELECT`).

#### C2. Filtro del lado cliente (patrón actual en varias pantallas)

Pantallas que ya filtran en JS tras descargar todo: `invitado.js`, `trabajos-docente.js`, `trabajos-admin.js`, `registros-admin.js`, `docente-revisiones.js` (buscador/filtros sobre `tr[data-id]`), y fecha en `usuarios-admin.js`.

Pasos:

1. Agrega el control en HTML (input/select) con id único.
2. Captura el valor junto a los demás filtros (busca `filtros`, `.filters-row select` o el `getElementById` del control).
3. En la función de pintado (`pintar`, `aplicarFiltros`, `renderizarTabla`), extiende la condición con el nuevo campo del objeto (ej. `String(x.campoNuevo).toLowerCase().includes(texto)`).
4. Suscribe el evento: `input` para texto, `change` para selects, y `submit` del form de búsqueda si existe.
5. Si filtras por texto libre, incluye el campo en el arreglo de campos buscables.

#### C3. Cambiar columnas visibles en una tabla

1. **Back:** asegura que el endpoint devuelva el campo (`SELECT ... AS aliasColumna`).
2. **Front HTML:** ajusta el `<thead>` (nombres y orden) de esa tabla.
3. **Front JS:** en la creación de la fila (`createElement('tr')` + `innerHTML` o `appendChild(td)`), inserta la celda en el **mismo orden** del `thead`.
4. **Colspan:** filas de “sin resultados” y de error usan `colspan=N`. Actualiza N al nuevo número de columnas o se verá roto.
5. **Panel de detalle:** si el campo también va en el lateral, agrega el `<span id="detailX">` en HTML y la línea de asignación en `mostrarDetalle`/`verDetalle`/click de fila.
6. **Print/export:** no hay exportadores en el proyecto; si te piden “imprimir”, casi siempre basta con mandar a imprimir la tabla actual (el cambio de columnas ya se refleja).

### D. Debug exprés en el examen (2 minutos)

1. ¿No carga? Revisa que `BackEnd` esté en `localhost:3000` y que el Front se sirva por HTTP (no abras el HTML suelto si hay rutas relativas raras).
2. ¿401? Token ausente/expirado: re-login. Revisa `localStorage.tecnm_token`.
3. ¿403? Rol incorrecto: tab de login vs `req.usuario.rol`. El body manda `rol: alumno|docente|admin`.
4. ¿400 con mensaje claro? Es validación: lee `datos.mensaje` (Back ya lo manda en español). Ajusta Front/Back/BD en ese orden.
5. ¿500? Revisa consola del servidor (`npm start`) y el `error.message`. Casi siempre es FK/CHECK/longitud en SQL o endpoint legacy (`proyectos`).
6. ¿No se guardó nada tras “éxito”? Verifica la transacción: si un autor/tag/asesor falla a mitad, todo hace rollback. Busca el primer error en consola del Back.
7. ¿PDF no sube? Tamaño >20MB, no-PDF, escaneado sin texto (<50 caracteres) o corrupto/protegido. Usa un PDF de `pdfs-prueba/` si existe en tu copia.
8. Reinicia siempre el Back tras tocar `BackEnd/`; el Front solo necesita recargar (Ctrl+Shift+R).

### E. Comandos útiles para buscar rápido

```bash
# Dónde vive una ruta
grep -R "evaluar-trabajo" -n BackEnd FrontEnd/js

# Qué lee un endpoint
grep -n "req.body\|req.query\|req.params" BackEnd/trabajos.js | head

# Qué tabla toca una pantalla
grep -n "fetch(" FrontEnd/js/docente-revisiones.js

# Validaciones
grep -n "LIMITE_\|MINIMO_\|< 6\|estadosValidos\|mapaEstados" BackEnd/*.js

# Restricciones SQL
grep -n "CHECK\|UNIQUE\|FOREIGN KEY" baseDeDatos.sql | head -100
```

---

## Anexo: recordatorio de archivos que NO debes confundir

- `BackEnd/main.js` ≠ servidor. El servidor es `BackEnd/login.js`.
- `FrontEnd/js/perfil.js` (activo) ≠ `FrontEnd/js/profile.js` (legacy sin cargar).
- `login.js` define su propio `dbConfig`; `db.js` es el pool compartido de los routers. Si cambias host/BD, toca **ambos** o el login seguirá apuntando a la BD vieja.
- `/api/estudiante/mis-proyectos` (legacy, tabla `proyectos` inexistente) ≠ `/api/estudiante/mis-trabajos` (el que usa Mis Proyectos).
- El Front habla con rutas absolutas `http://localhost:3000/...`; si cambias de puerto, hay que actualizar **todos** los `fetch` (no hay una constante global de base URL).
