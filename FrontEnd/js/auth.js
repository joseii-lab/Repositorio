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

    if (!formularioLogin || !campoUsuario || !campoPassword) {
      return;
    }

    // Si había una matrícula guardada previamente, precargarla
    const ultimaMatricula = localStorage.getItem('tecnm_ultima_matricula');
    if (ultimaMatricula && !campoUsuario.value) {
      campoUsuario.value = ultimaMatricula;
    }

    formularioLogin.addEventListener('submit', async (evento) => {
      evento.preventDefault();

      const usuarioVal = campoUsuario.value.trim();
      const passwordVal = campoPassword.value.trim();

      // Validación 1: Campos obligatorios
      if (!usuarioVal) {
        mostrarNotificacion('Por favor, ingresa tu matrícula institucional.', 'error');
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
        if (correoPayload.toLowerCase() === 'admin') {
          correoPayload = 'admin.repo@chetumal.tecnm.mx';
        } else if (correoPayload.toLowerCase() === 'docente') {
          correoPayload = 'docente.juan@chetumal.tecnm.mx';
        } else {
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
            contraseña: passwordVal
          })
        });

        const datos = await respuesta.json();

        if (!respuesta.ok) {
          mostrarNotificacion(datos.mensaje || 'Credenciales inválidas.', 'error');
          return;
        }

        // Guardar sesión activa y token JWT
        localStorage.setItem('session_active', 'true');
        localStorage.setItem('tecnm_token', datos.token);
        localStorage.setItem('tecnm_ultima_matricula', usuarioVal);

        sessionStorage.setItem('token', datos.token);
        sessionStorage.setItem('usuario_rol', datos.usuario.rolNombre);
        sessionStorage.setItem('usuario_rol_codigo', datos.usuario.rolCodigo);
        sessionStorage.setItem('usuario_nombre', datos.usuario.correo.split('@')[0]);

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
