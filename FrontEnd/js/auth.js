/**
 * ============================================================================
 * auth.js - Módulo de Autenticación de Inicio de Sesión
 * ============================================================================
 * Proyecto: Repositorio de Proyectos - ITCH / TecNM
 * Descripción: Procesa el formulario de acceso institucional en index.html,
 *              valida las credenciales ingresadas y redirige automáticamente
 *              al panel correspondiente (Estudiante o Administrador).
 * Tecnologías: JavaScript Vanilla (ES6+, sin dependencias externas).
 * ============================================================================
 */

(function () {
  'use strict';

  /**
   * Inicializa los eventos del formulario de autenticación.
   */
  document.addEventListener('DOMContentLoaded', () => {
    inicializarFormularioLogin();
  });

  /**
   * Configura la validación y el envío del formulario de inicio de sesión.
   */
  function inicializarFormularioLogin() {
    const formularioLogin = document.querySelector('.login-form');
    const campoUsuario = document.getElementById('usuario');
    const campoPassword = document.getElementById('password');
    const labelUsuario = document.getElementById('labelUsuario');
    const iconoIdentificador = document.getElementById('iconoIdentificador');
    const roleTabs = document.querySelectorAll('.role-tab');

    if (!formularioLogin || !campoUsuario || !campoPassword) {
      return;
    }

    // Rol seleccionado por defecto: 'alumno'
    let rolSeleccionado = 'alumno';

    // -------------------------------------------------------------------------
    // SELECTOR VISUAL DE ROL (UX)
    // -------------------------------------------------------------------------
    // Configuración dinámica de textos y placeholders según el rol elegido
    const configuracionRoles = {
      alumno: {
        label: 'Matrícula:',
        placeholder: 'Introducir Matrícula',
        icono: 'school',
        mensajeVacio: 'Por favor, ingresa tu matrícula institucional.'
      },
      docente: {
        label: 'RFC:',
        placeholder: 'Introducir RFC',
        icono: 'badge',
        mensajeVacio: 'Por favor, ingresa tu RFC o clave de docente.'
      },
      admin: {
        label: 'Usuario:',
        placeholder: 'Introducir Usuario',
        icono: 'admin_panel_settings',
        mensajeVacio: 'Por favor, ingresa tu usuario de administrador.'
      }
    };

    roleTabs.forEach(tab => {
      tab.addEventListener('click', () => {
        const nuevoRol = tab.dataset.role;
        if (!nuevoRol || nuevoRol === rolSeleccionado) return;

        // Actualizar estado activo en la interfaz
        roleTabs.forEach(t => {
          t.classList.remove('active');
          t.setAttribute('aria-selected', 'false');
        });
        tab.classList.add('active');
        tab.setAttribute('aria-selected', 'true');

        rolSeleccionado = nuevoRol;
        const config = configuracionRoles[rolSeleccionado];

        // Modificar etiqueta, placeholder e icono dinámicamente
        if (labelUsuario && config) {
          labelUsuario.textContent = config.label;
        }
        if (campoUsuario && config) {
          campoUsuario.placeholder = config.placeholder;
        }
        if (iconoIdentificador && config) {
          iconoIdentificador.textContent = config.icono;
        }

        campoUsuario.focus();
      });
    });

    // Si había una matrícula guardada previamente y el rol es alumno, precargarla
    const ultimaMatricula = localStorage.getItem('tecnm_ultima_matricula');
    if (ultimaMatricula && !campoUsuario.value) {
      campoUsuario.value = ultimaMatricula;
    }

    formularioLogin.addEventListener('submit', async (evento) => {
      evento.preventDefault();

      const usuarioVal = campoUsuario.value.trim();
      const passwordVal = campoPassword.value.trim();
      const configRol = configuracionRoles[rolSeleccionado] || configuracionRoles.alumno;

      // Validación 1: Campos obligatorios
      if (!usuarioVal) {
        mostrarNotificacion(configRol.mensajeVacio, 'error');
        campoUsuario.focus();
        return;
      }

      if (!passwordVal) {
        mostrarNotificacion('Por favor, ingresa tu contraseña de acceso.', 'error');
        campoPassword.focus();
        return;
      }

      // Normalizar identificador para consultar la tabla usuarios en la BD
      let correoPayload = usuarioVal;
      if (!correoPayload.includes('@')) {
        if (rolSeleccionado === 'admin' || correoPayload.toLowerCase() === 'admin') {
          correoPayload = 'admin.repo@chetumal.tecnm.mx';
        } else if (rolSeleccionado === 'docente') {
          // Si el docente ingresa su RFC, se envía tal cual en el payload y se normaliza
          correoPayload = usuarioVal;
        } else {
          // Estudiantes: matrícula institucional
          correoPayload = `${correoPayload}@chetumal.tecnm.mx`;
        }
      }

      try {
        const respuesta = await fetch('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            correo: correoPayload,
            contraseña: passwordVal,
            rol: rolSeleccionado // Enviamos el rol seleccionado ('alumno', 'docente', 'admin')
          })
        });

        const datos = await respuesta.json();

        if (!respuesta.ok) {
          let mensajeError = datos.mensaje || 'Credenciales inválidas.';
          const detalleTecnico = datos.diagnosticoApi || datos.error || datos.detalle;
          if (detalleTecnico) {
            mensajeError += '\n\nDetalle: ' + JSON.stringify({
              statusHttp: respuesta.status,
              diagnosticoApi: datos.diagnosticoApi,
              error: datos.error,
              codigo: datos.codigo,
              linea: datos.linea,
              detalle: datos.detalle
            }, null, 2);
          }
          mostrarNotificacion(mensajeError, 'error');
          return;
        }

        // Guardar sesión activa y token JWT
        localStorage.setItem('session_active', 'true');
        localStorage.setItem('tecnm_token', datos.token);
        if (rolSeleccionado === 'alumno') {
          localStorage.setItem('tecnm_ultima_matricula', usuarioVal);
        }

        sessionStorage.setItem('token', datos.token);
        sessionStorage.setItem('usuario_rol', datos.usuario.rolNombre);
        sessionStorage.setItem('usuario_rol_codigo', datos.usuario.rolCodigo);
        sessionStorage.setItem('usuario_nombre', datos.usuario.nombre || datos.usuario.correo.split('@')[0]);

        // Determinación del panel de destino según el código de rol (ACT-01 a ACT-06)
        if (datos.usuario.rolCodigo === 'ACT-03' || datos.usuario.rolNombre === 'Administrador del Repositorio') {
          window.location.href = 'Administrador/administrador.html';
        } else if (datos.usuario.rolCodigo === 'ACT-02' || (datos.usuario.rolNombre && datos.usuario.rolNombre.includes('Docente'))) {
          window.location.href = 'Docente/docente.html';
        } else if (datos.usuario.rolCodigo === 'ACT-01' || datos.usuario.rolNombre === 'Estudiante') {
          window.location.href = 'Estudiante/estudiante.html';
        } else {
          window.location.href = 'invitado.html';
        }
      } catch (error) {
        console.error('Error de conexión:', error);
        mostrarNotificacion('No se pudo conectar con el servidor. Verifica que el BackEnd esté en ejecución.', 'error');
      }
    });
  }

  /**
   * Muestra un mensaje amigable o alerta simple al usuario.
   * @param {string} mensaje - Texto de la notificación.
   * @param {'error'|'info'|'success'} tipo - Tipo de mensaje.
   */
  function mostrarNotificacion(mensaje, tipo = 'info') {
    // Alerta accesible nativa
    alert(mensaje);
  }

})();
