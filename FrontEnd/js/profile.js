/**
 * ============================================================================
 * profile.js - Módulo de Perfil de Usuario (Estudiante y Administrador)
 * ============================================================================
 * Proyecto: Repositorio de Proyectos - ITCH / TecNM
 * Descripción: Gestiona las acciones interactivas de la vista de perfil de usuario:
 *              edición de datos personales, confirmación de eliminación de cuenta
 *              y sincronización de estado.
 * Tecnologías: JavaScript Vanilla (ES6+, sin dependencias externas).
 * ============================================================================
 */

(function () {
  'use strict';

  /**
   * Inicializa los eventos de la vista de perfil al cargar el DOM.
   */
  document.addEventListener('DOMContentLoaded', () => {
    inicializarAccionesPerfil();
  });

  /**
   * Configura los botones de edición de perfil y eliminación de cuenta.
   */
  function inicializarAccionesPerfil() {
    const botonEditarPerfil = document.getElementById('btnEditProfile');
    const botonEliminarCuenta = document.getElementById('btnDeleteAccount');

    if (botonEditarPerfil) {
      botonEditarPerfil.addEventListener('click', () => {
        window.alert('Modo de edición activado. Ya puedes actualizar la información de tu perfil institucional.');
      });
    }

    if (botonEliminarCuenta) {
      botonEliminarCuenta.addEventListener('click', () => {
        const confirmacion = window.confirm(
          '¿Estás completamente seguro de que deseas eliminar tu cuenta permanentemente? Esta acción es irreversible.'
        );

        if (confirmacion) {
          // Desactivar sesión y redirigir al login
          localStorage.setItem('logout_event', Date.now().toString());
          localStorage.removeItem('session_active');
          sessionStorage.clear();

          const rutaLogin = window.location.pathname.includes('/Administrador/') ||
                            window.location.pathname.includes('/Estudiante/') ||
                            window.location.pathname.includes('/Docente/')
                            ? '../index.html'
                            : 'index.html';

          window.location.replace(rutaLogin);
        }
      });
    }
  }

})();
