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
        
        if (document.getElementById('detailTitulo')) document.getElementById('detailTitulo').textContent = datos.titulo || '---';
        if (document.getElementById('detailFecha')) document.getElementById('detailFecha').textContent = datos.fecha || '---';
        if (document.getElementById('detailTipo')) document.getElementById('detailTipo').textContent = datos.tipo || '---';
        if (document.getElementById('detailDepto')) document.getElementById('detailDepto').textContent = datos.depto || '---';
        if (document.getElementById('detailPalabras')) document.getElementById('detailPalabras').textContent = datos.palabras || '---';
        if (document.getElementById('detailPaginas')) document.getElementById('detailPaginas').textContent = datos.paginas ? `${datos.paginas} páginas` : '---';
        if (document.getElementById('detailDescripcion')) document.getElementById('detailDescripcion').textContent = datos.descripcion || '---';
        if (document.getElementById('detailArchivo')) document.getElementById('detailArchivo').textContent = datos.archivo || '---';
        
        // El estado (la píldora de color institucional)
        const pill = document.getElementById('detailEstadoPill');
        if (pill && datos.estado && datos.estadoClase) {
          pill.innerHTML = `<span class="status-pill ${datos.estadoClase}">${datos.estado}</span>`;
        }

        // Datos de la revisión del docente (última fecha y observaciones registradas)
        if (document.getElementById('detailActualizacion')) {
          document.getElementById('detailActualizacion').textContent = datos.actualizacion || '---';
        }

        const elemObservaciones = document.getElementById('detailObservaciones');
        if (elemObservaciones) {
          elemObservaciones.textContent = datos.observaciones || 'Sin observaciones registradas.';
          
          // Si el trabajo fue rechazado por el docente, destacamos el texto para que el alumno note el motivo claramente
          if (datos.estado === 'Rechazado') {
            elemObservaciones.style.color = '#b91c1c'; // Tono rojo advertencia institucional
            elemObservaciones.style.fontWeight = '600';
          } else {
            elemObservaciones.style.color = '';
            elemObservaciones.style.fontWeight = '';
          }
        }

        // Configurar botón de descarga de archivo adjunto en el panel
        const botonDescargaArchivo = document.querySelector('.file-download-btn');
        if (botonDescargaArchivo) {
          botonDescargaArchivo.onclick = (e) => {
            e.preventDefault();
            if (!datos.archivoRuta) {
              alert('Este trabajo no tiene un archivo PDF adjunto.');
              return;
            }
            if (typeof window.descargarArchivoPDF === 'function') {
              window.descargarArchivoPDF(datos.archivoRuta, datos.archivo || 'proyecto.pdf');
            } else {
              const enlace = document.createElement('a');
              enlace.href = datos.archivoRuta.startsWith('http') ? datos.archivoRuta : `http://localhost:3000${datos.archivoRuta}`;
              enlace.download = datos.archivo || 'proyecto.pdf';
              document.body.appendChild(enlace);
              enlace.click();
              document.body.removeChild(enlace);
            }
          };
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