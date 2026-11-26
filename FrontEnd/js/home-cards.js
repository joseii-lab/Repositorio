/**
 * ============================================================================
 * home-cards.js - Carga Dinámica de Trabajos Publicados en Pantalla de Inicio
 * ============================================================================
 * Consulta los proyectos públicos autorizados (/api/invitado/proyectos-publicos),
 * los agrupa por área/departamento y permite abrir el panel lateral para
 * consultar la información detallada y leer/descargar el PDF.
 * ============================================================================
 */

(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', async () => {
    const contenedorPrincipal = document.getElementById('contenedorAreas');
    if (!contenedorPrincipal) return;

    const panelLateral = document.getElementById('detailSidebar');
    const botonCerrarPanel = document.getElementById('closeDetailBtn');

    // Cerrar panel lateral al hacer clic en la X
    if (botonCerrarPanel && panelLateral) {
      botonCerrarPanel.addEventListener('click', () => {
        panelLateral.classList.remove('open');
      });
    }

    /**
     * Formatea fecha a texto legible
     */
    function formatearFecha(fechaStr) {
      if (!fechaStr) return 'Reciente';
      const f = new Date(fechaStr);
      if (isNaN(f.getTime())) return 'Reciente';
      return f.toLocaleDateString('es-MX', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      });
    }

    /**
     * Muestra la información completa de un trabajo en el panel lateral
     */
    function mostrarDetalleTrabajo(trabajo) {
      if (!panelLateral) return;

      const setTexto = (id, valor) => {
        const el = document.getElementById(id);
        if (el) el.textContent = valor || 'No especificado';
      };

      setTexto('detailTitulo', trabajo.titulo);
      setTexto('detailAutor', trabajo.autores || 'Sin autor asignado');
      setTexto('detailTipo', trabajo.tipoTitulacion || 'Proyecto de Titulación');
      setTexto('detailArea', trabajo.departamento || trabajo.carreras || 'Área Académica');
      setTexto('detailFecha', formatearFecha(trabajo.fechaCreacion));
      setTexto('detailDepto', trabajo.departamento || trabajo.carreras || 'N/A');
      setTexto('detailAsesor', trabajo.asesor || 'N/A');
      setTexto('detailDescripcion', trabajo.resumen || 'Sin descripción disponible para este proyecto.');

      const elMatricula = document.getElementById('detailMatricula');
      if (elMatricula) {
        elMatricula.textContent = trabajo.matriculas || 'Acceso Público';
      }

      // Tags / Etiquetas
      const containerTags = document.getElementById('detailTagsContainer');
      if (containerTags) {
        containerTags.innerHTML = '';
        const tagsStr = trabajo.tags || '';
        const listaTags = tagsStr.split(',').map(t => t.trim()).filter(Boolean);
        if (listaTags.length === 0) {
          containerTags.innerHTML = '<span class="tag-pill">Proyecto</span>';
        } else {
          listaTags.forEach(tag => {
            const span = document.createElement('span');
            span.className = 'tag-pill';
            span.textContent = tag;
            containerTags.appendChild(span);
          });
        }
      }

      // Configurar botones para leer y descargar el PDF completo
      const btnLeer = document.getElementById('btnLeerDocumento');
      const btnDescargarPanel = document.getElementById('btnDescargarPanel');
      const urlArchivo = trabajo.archivoRuta ? `http://localhost:3000${trabajo.archivoRuta}` : null;

      if (btnLeer) {
        if (urlArchivo) {
          btnLeer.style.display = 'inline-flex';
          btnLeer.onclick = () => window.open(urlArchivo, '_blank');
        } else {
          btnLeer.style.display = 'none';
        }
      }

      if (btnDescargarPanel) {
        if (urlArchivo) {
          btnDescargarPanel.style.display = 'inline-flex';
          btnDescargarPanel.onclick = () => {
            window.descargarArchivoPDF(urlArchivo, trabajo.archivoNombre || 'trabajo.pdf');
          };
        } else {
          btnDescargarPanel.style.display = 'none';
        }
      }

      // Configurar botón para dar de baja (solo si existe en la vista del Administrador)
      const btnBaja = document.getElementById('btnDarBajaAdmin');
      if (btnBaja) {
        btnBaja.onclick = async () => {
          if (!confirm(`¿Estás seguro de que deseas dar de baja el trabajo "${trabajo.titulo}" del repositorio?`)) {
            return;
          }
          const token = localStorage.getItem('tecnm_token') || localStorage.getItem('token');
          try {
            const resBaja = await fetch(`http://localhost:3000/api/admin/dar-baja-trabajo/${trabajo.idTrabajo}`, {
              method: 'PUT',
              headers: {
                'Authorization': `Bearer ${token}`
              }
            });
            const datosBaja = await resBaja.json();
            if (!resBaja.ok) {
              throw new Error(datosBaja.mensaje || 'Error al dar de baja el trabajo.');
            }
            alert(datosBaja.mensaje || 'El trabajo fue dado de baja correctamente.');
            panelLateral.classList.remove('open');
            // Recargar catálogo de proyectos
            window.location.reload();
          } catch (error) {
            alert(error.message);
          }
        };
      }

      panelLateral.classList.add('open');
    }

    // 1. Petición al backend para obtener los trabajos públicos publicados
    try {
      const respuesta = await fetch('http://localhost:3000/api/invitado/proyectos-publicos');
      const datos = await respuesta.json();

      if (!respuesta.ok) {
        throw new Error(datos.mensaje || 'Error al obtener proyectos');
      }

      const proyectos = datos.proyectosPublicos || [];

      if (proyectos.length === 0) {
        contenedorPrincipal.innerHTML = `
          <div style="text-align: center; padding: 4rem 1rem; color: #64748b;">
            <span class="material-symbols-outlined" style="font-size: 3rem; color: #94a3b8; display: block; margin-bottom: 0.5rem;">folder_open</span>
            <h3 style="font-size: 1.15rem; color: #1e293b; margin-bottom: 0.25rem;">No hay trabajos publicados aún</h3>
            <p style="font-size: 0.9rem;">Los trabajos validados y publicados por el administrador aparecerán aquí en tiempo real.</p>
          </div>
        `;
        return;
      }

      // 2. Agrupar trabajos por área (departamento o carrera)
      const gruposArea = {};
      proyectos.forEach(p => {
        const area = p.departamento || p.carreras || 'General / Multidisciplinario';
        if (!gruposArea[area]) gruposArea[area] = [];
        gruposArea[area].push(p);
      });

      // 3. Renderizar cada grupo con su sección y sus tarjetas
      contenedorPrincipal.innerHTML = '';

      Object.entries(gruposArea).forEach(([nombreArea, listaTrabajos], index) => {
        const seccion = document.createElement('section');
        seccion.className = 'area-group';

        seccion.innerHTML = `
          <div class="area-header">
            <h3 class="area-title">${nombreArea}</h3>
            <span class="see-all-link" style="color: #64748b; font-size: 0.88rem; font-weight: 600;">
              <span>${listaTrabajos.length} ${listaTrabajos.length === 1 ? 'trabajo' : 'trabajos'}</span>
            </span>
          </div>
          <div class="cards-grid"></div>
        `;

        if (index > 0) {
          const separador = document.createElement('hr');
          separador.className = 'section-divider';
          contenedorPrincipal.appendChild(separador);
        }

        const grid = seccion.querySelector('.cards-grid');

        listaTrabajos.forEach(trabajo => {
          const card = document.createElement('article');
          card.className = 'project-item';
          card.style.cursor = 'pointer';

          const fechaFormateada = formatearFecha(trabajo.fechaCreacion);
          const urlArchivo = trabajo.archivoRuta ? `http://localhost:3000${trabajo.archivoRuta}` : null;

          card.innerHTML = `
            <div class="card-visual">
              <div class="card-top-accent">
                <button type="button" class="btn-download" title="Descargar documento">
                  <span class="material-symbols-outlined">download</span>
                </button>
              </div>
              <div class="card-title-box">
                <h4 class="project-title" title="${trabajo.titulo}">${trabajo.titulo}</h4>
              </div>
            </div>
            <div class="card-meta">
              <p><strong class="meta-label">Autor:</strong> <span class="meta-value">${trabajo.autores || 'Sin autor'}</span></p>
              <p><strong class="meta-label">Fech.Publicacion:</strong> <span class="meta-value">${fechaFormateada}</span></p>
            </div>
          `;

          // Botón de descarga rápida en la esquina de la tarjeta
          const btnDescarga = card.querySelector('.btn-download');
          if (btnDescarga) {
            btnDescarga.addEventListener('click', (e) => {
              e.stopPropagation();
              if (urlArchivo) {
                window.descargarArchivoPDF(urlArchivo, trabajo.archivoNombre || 'trabajo.pdf');
              } else {
                alert('Archivo no disponible para descarga.');
              }
            });
          }

          // Clic en la tarjeta abre el panel lateral con la información completa y lectura
          card.addEventListener('click', () => {
            mostrarDetalleTrabajo(trabajo);
          });

          grid.appendChild(card);
        });

        contenedorPrincipal.appendChild(seccion);
      });

    } catch (error) {
      console.error('Error al cargar trabajos de inicio:', error);
      contenedorPrincipal.innerHTML = `
        <div style="text-align: center; padding: 3rem; color: #dc2626;">
          <p>Error al cargar los trabajos de titulación. Asegúrate de que el servidor esté activo.</p>
        </div>
      `;
    }
  });
})();
