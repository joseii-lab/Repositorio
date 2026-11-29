/**
 * ============================================================================
 * table-detail.js - Módulo de Selección de Tablas y Panel Lateral de Detalles
 * ============================================================================
 * Proyecto: Repositorio de Proyectos - ITCH / TecNM
 * Descripción: Administra la selección interactiva de filas en las tablas de datos
 *              y la apertura/cierre sincronizado del panel lateral de detalles
 *              (Trabajos, Usuarios, Registros del Sistema y Mis Proyectos).
 * Tecnologías: JavaScript Vanilla (ES6+, sin dependencias externas).
 * ============================================================================
 */

(function () {
  'use strict';

  // Hacemos la función global para poder llamarla desde mis-proyectos.js
  window.configurarPanelDetalles = function () {
    const filasTabla = document.querySelectorAll('#tablaProyectos tr'); // Solo las filas de esta tabla
    const panelLateral = document.getElementById('detailSidebar');
    const botonCerrarPanel = document.getElementById('closeDetailBtn');

    if (!panelLateral || !botonCerrarPanel) return;

    // 1. Lógica para abrir el panel y llenar los datos
    filasTabla.forEach((fila) => {
      fila.addEventListener('click', () => {
        // Quitar selección previa
        filasTabla.forEach(f => f.classList.remove('selected'));
        fila.classList.add('selected');

        // Llenar los campos del panel (usando los data-* que pusimos en mis-proyectos.js)
        const datos = fila.dataset;
        
        if(document.getElementById('detailTitulo')) document.getElementById('detailTitulo').textContent = datos.titulo || '---';
        if(document.getElementById('detailFecha')) document.getElementById('detailFecha').textContent = datos.fecha || '---';
        if(document.getElementById('detailTipo')) document.getElementById('detailTipo').textContent = datos.tipo || '---';
        if(document.getElementById('detailPaginas')) document.getElementById('detailPaginas').textContent = datos.paginas ? `${datos.paginas} páginas` : '---';
        if(document.getElementById('detailArchivo')) document.getElementById('detailArchivo').textContent = datos.archivo || '---';
        
        // El estado (la píldora de color)
        const pill = document.getElementById('detailEstadoPill');
        if (pill && datos.estado && datos.estadoClase) {
          pill.innerHTML = `<span class="status-pill ${datos.estadoClase}">${datos.estado}</span>`;
        }

        // Abrir el panel (la clase 'open' hace la animación según el CSS de Alexander)
        panelLateral.classList.add('open');
      });
    });

    // 2. Lógica para cerrar el panel
    botonCerrarPanel.addEventListener('click', () => {
      panelLateral.classList.remove('open');
      filasTabla.forEach((f) => f.classList.remove('selected'));
    });
  };
})();