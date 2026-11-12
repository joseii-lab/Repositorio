# Repositorio de Proyectos - ITCH / TecNM

Sistema web institucional desarrollado estrictamente con **tecnologías puras: HTML5, CSS3 y JavaScript Vanilla**, sin la utilización de ningún framework o biblioteca externa.

---

## 🏛️ Arquitectura Modular del Proyecto

El código está estructurado separando rigurosamente estructura (`.html`), estilos (`.css`) y comportamientos (`.js`):

```text
c:\Users\alexa\Documents\repositorio-itch\
│
├── index.html                           # Pantalla principal de inicio de sesión institucional
├── styles.css                           # Estilos de la pantalla de inicio de sesión
├── invitado.html                        # Panel de inicio para visitantes/invitados
├── invitado.css                         # Estilos del panel de invitado
├── BuscarTrabajoInvitado.html           # Búsqueda y consulta de proyectos (Modo Invitado)
├── BuscarTrabajoInvitado.css            # Estilos de búsqueda de invitado
│
├── js/                                  # Módulos de lógica en JavaScript Vanilla
│   ├── auth.js                          # Control del formulario de acceso, validaciones y redirecciones
│   ├── session-manager.js               # Menú desplegable institucional y cierre de sesión seguro
│   ├── table-detail.js                  # Selección interactiva de tablas y panel lateral de detalles
│   ├── upload-project.js                # Arrastre de archivos PDF (Drag & Drop), coautores y envío
│   └── profile.js                       # Acciones del perfil (edición y eliminación de cuenta)
│
├── Administrador/                       # Vistas exclusivas del rol Administrador
│   ├── administrador.html               # Panel principal del administrador
│   ├── administrador.css                # Estilos del dashboard de administrador
│   ├── TrabajosAdmin.html               # Gestión integral de proyectos de titulación
│   ├── TrabajosAdmin.css                # Estilos del módulo de trabajos
│   ├── UsuariosAdmin.html               # Gestión de usuarios del sistema
│   ├── UsuariosAdmin.css                # Estilos del módulo de usuarios
│   ├── RegistrosAdmin.html              # Bitácora y registros de auditoría del sistema
│   ├── RegistrosAdmin.css               # Estilos de registros del sistema
│   ├── PerfilAdmin.html                 # Perfil institucional del administrador
│   └── PerfilAdmin.css                  # Estilos del perfil de administrador
│
└── Estudiante/                          # Vistas del rol Estudiante / Egresado
    ├── estudiante.html                  # Panel principal del estudiante
    ├── estudiante.css                   # Estilos del dashboard de estudiante
    ├── BuscarTrabajoEstudiante.html      # Catálogo y búsqueda de trabajos con filtros
    ├── BuscarTrabajoEstudiante.css       # Estilos de búsqueda de estudiante
    ├── MisProyectos.html                # Consulta de proyectos propios y estado de revisión
    ├── MisProyectos.css                 # Estilos de mis proyectos
    ├── SubirProyectoEstudiante.html     # Carga y entrega de proyecto de titulación
    ├── SubirProyectoEstudiante.css       # Estilos de carga de proyecto
    ├── PerfilEstudiante.html            # Perfil institucional del estudiante
    └── PerfilEstudiante.css             # Estilos del perfil de estudiante
```

---

## 🛠️ Refactorizaciones Realizadas

1. **Eliminación del Registro de Usuarios:**
   - Se eliminaron por completo las vistas `registro.html` y `registro.css`.
   - Se retiró de forma limpia el enlace de *Registrarse* en [`index.html`](./index.html), reequilibrando el espaciado del formulario en [`styles.css`](./styles.css).

2. **Modularización de JavaScript (Extracción de Scripts Inline):**
   - Se extrajeron más de 400 líneas de scripts embebidos duplicados hacia controladores reutilizables en [`js/`](./js/).
   - **`session-manager.js`:** Controla el menú de usuario (`#userMenuBtn`, `#userDropdown`) y garantiza que la redirección a `index.html` calcule correctamente la ruta relativa (`../index.html` o `index.html`).
   - **`auth.js`:** Gestiona el inicio de sesión. Si el usuario contiene `ADMIN`, lo dirige al panel de administración; en caso contrario, al panel de estudiante.
   - **`table-detail.js`:** Automatiza dinámicamente la carga de metadatos en el panel lateral desplegable para todas las tablas del sistema.
   - **`upload-project.js`:** Controla la zona de arrastre (Drag & Drop) y soluciona el enlace hacia `MisProyectos.html`.
   - **`profile.js`:** Controla las confirmaciones y acciones de edición en los perfiles.

3. **Corrección de Errores y Calidad de Código:**
   - Se corrigieron los enlaces relativos de cierre de sesión que provocaban errores 404 desde subcarpetas.
   - Se corrigió el botón *Cancelar* en `SubirProyectoEstudiante.html` que apuntaba a un archivo inexistente.
   - Código 100% comentado con JSDoc y variables descriptivas en español.
