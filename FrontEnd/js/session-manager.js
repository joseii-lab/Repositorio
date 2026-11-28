/**
 * ============================================================================
 * session-manager.js - Módulo de Gestión de Sesión y Menú de Usuario
 * ============================================================================
 * Proyecto: Repositorio de Proyectos - ITCH / TecNM
 * Descripción: Controla de manera centralizada el menú desplegable de usuario
 *              en el encabezado institucional, la sincronización de sesión entre
 *              pestañas y el cierre de sesión seguro con redirección inteligente.
 * Tecnologías: JavaScript Vanilla (ES6+, sin dependencias externas).
 * ============================================================================
 */

(function () {
  'use strict';

  /**
   * Inicializa los controladores de sesión y menú al cargar el documento.
   */
  document.addEventListener('DOMContentLoaded', () => {
    inicializarMenuUsuario();
    inicializarManejoSesion();
  });

  /**
   * Resuelve la ruta relativa correcta hacia index.html dependiendo
   * de si la página actual se encuentra en una subcarpeta (ej. /Estudiante/) o en la raíz.
   * @returns {string} Ruta relativa hacia la pantalla de inicio de sesión.
   */
  function obtenerRutaLogin() {
    const rutaActual = window.location.pathname.replace(/\\/g, '/');
    const estaEnSubcarpeta = rutaActual.includes('/Administrador/') || 
                             rutaActual.includes('/Estudiante/') || 
                             rutaActual.includes('/Docente/');
    return estaEnSubcarpeta ? '../index.html' : 'index.html';
  }

  /**
   * Configura la interactividad del botón de usuario y su menú desplegable.
   */
  function inicializarMenuUsuario() {
    const botonMenuUsuario = document.getElementById('userMenuBtn');
    const menuDesplegable = document.getElementById('userDropdown');
    const iconoFlecha = document.getElementById('caretIcon');

    // Si los elementos no existen en esta vista, salir pacíficamente
    if (!botonMenuUsuario || !menuDesplegable) {
      return;
    }

    /**
     * Alterna la visibilidad del menú desplegable.
     * @param {MouseEvent} evento
     */
    function alternarMenu(evento) {
      evento.stopPropagation();
      const estaAbierto = menuDesplegable.classList.toggle('show');

      botonMenuUsuario.setAttribute('aria-expanded', estaAbierto ? 'true' : 'false');

      if (iconoFlecha) {
        iconoFlecha.style.transform = estaAbierto ? 'rotate(180deg)' : 'rotate(0deg)';
      }
    }

    /**
     * Cierra el menú al hacer clic fuera del componente.
     * @param {MouseEvent} evento
     */
    function cerrarMenuAlHacerClicFuera(evento) {
      if (!menuDesplegable.contains(evento.target) && !botonMenuUsuario.contains(evento.target)) {
        if (menuDesplegable.classList.contains('show')) {
          menuDesplegable.classList.remove('show');
          botonMenuUsuario.setAttribute('aria-expanded', 'false');

          if (iconoFlecha) {
            iconoFlecha.style.transform = 'rotate(0deg)';
          }
        }
      }
    }

    // Escuchadores de eventos
    botonMenuUsuario.addEventListener('click', alternarMenu);
    document.addEventListener('click', cerrarMenuAlHacerClicFuera);
  }

  /**
   * Configura el cierre de sesión, la persistencia y la sincronización entre pestañas.
   */
  function inicializarManejoSesion() {
    const botonCerrarSesion = document.getElementById('logoutBtn');
    const rutaLogin = obtenerRutaLogin();

    // Marcar sesión como activa si no existe previamente
    if (!localStorage.getItem('session_active')) {
      localStorage.setItem('session_active', 'true');
    }

    /**
     * Ejecuta el cierre de sesión institucional global.
     */
    function cerrarSesionGlobal() {
      // 1. Notificar a todas las demás pestañas abiertas del navegador
      localStorage.setItem('logout_event', Date.now().toString());

      // 2. Limpiar registros de sesión del navegador
      localStorage.removeItem('session_active');
      sessionStorage.clear();

      // 3. Redirigir reemplazando el historial para evitar volver con el botón 'Atrás'
      window.location.replace(rutaLogin);
    }

    if (botonCerrarSesion) {
      botonCerrarSesion.addEventListener('click', (evento) => {
        evento.preventDefault();
        cerrarSesionGlobal();
      });
    }

    // Escuchar el evento 'storage' para sincronizar el cierre de sesión entre pestañas
    window.addEventListener('storage', (evento) => {
      if (evento.key === 'logout_event') {
        window.location.replace(rutaLogin);
      }
    });

    // Proteger contra la caché del botón Atrás (BFCache)
    window.addEventListener('pageshow', (evento) => {
      if (evento.persisted && !localStorage.getItem('session_active')) {
        window.location.replace(rutaLogin);
      }
    });
  }

  /**
   * Helper global para forzar la descarga de documentos PDF con ventana de guardado
   * (Evita que el navegador abra el visor PDF en lugar de descargar el archivo).
   * @param {string} url - URL del archivo PDF en el servidor o blob
   * @param {string} nombreArchivo - Nombre sugerido para el archivo descargado
   */
  window.descargarArchivoPDF = async function (url, nombreArchivo = 'documento.pdf') {
    if (!url) {
      alert('No se encontró el documento para descargar.');
      return;
    }

    try {
      const urlCompleta = url.startsWith('http') ? url : `http://localhost:3000${url}`;
      const token = localStorage.getItem('tecnm_token') || localStorage.getItem('token');
      const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

      const respuesta = await fetch(urlCompleta, { headers });
      if (!respuesta.ok) {
        throw new Error('No fue posible obtener el archivo del servidor.');
      }

      // Convertimos el contenido a Blob binario para activar el diálogo nativo de guardar archivo
      const blob = await respuesta.blob();
      const blobUrl = URL.createObjectURL(blob);

      const enlace = document.createElement('a');
      enlace.href = blobUrl;
      enlace.download = nombreArchivo || 'documento.pdf';
      document.body.appendChild(enlace);
      enlace.click();
      document.body.removeChild(enlace);

      // Liberar memoria del blob
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch (error) {
      console.error('Error al descargar archivo:', error);
      alert('Error al descargar el archivo: ' + error.message);
    }
  };

})();

