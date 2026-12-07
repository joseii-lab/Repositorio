/**
 * ============================================================================
 * publicar-trabajos.js - Módulo de Publicación de Trabajos (Administrador)
 * ============================================================================
 * Permite consultar los proyectos en estado 'En Revision' o 'Aprobado' y
 * autorizar su publicación pública en el repositorio institucional.
 * ============================================================================
 */

(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', () => {
    const tbody = document.getElementById('tablaTrabajosPorPublicar');
    const token = localStorage.getItem('tecnm_token') || localStorage.getItem('token');

    if (!tbody) return;

    /**
     * Formatea una fecha ISO o string a formato legible en español
     */
    function formatearFecha(fechaStr) {
      if (!fechaStr) return 'Reciente';
      const d = new Date(fechaStr);
      if (isNaN(d.getTime())) return 'Reciente';
      return d.toLocaleDateString('es-MX', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      });
    }

    /**
     * 1. Cargar trabajos por publicar (GET /api/admin/trabajos-por-publicar)
     */
    async function cargarTrabajosPorPublicar() {
      try {
        const respuesta = await fetch('http://localhost:3000/api/admin/trabajos-por-publicar', {
          headers: {
            'Authorization': token ? `Bearer ${token}` : ''
          }
        });

        if (!respuesta.ok) {
          throw new Error('No se pudo obtener la lista de trabajos por publicar');
        }

        const trabajos = await respuesta.json();
        tbody.innerHTML = '';

        if (!trabajos || trabajos.length === 0) {
          tbody.innerHTML = `
            <tr>
              <td colspan="4" style="text-align: center; padding: 2.5rem; color: #6b7280;">
                <span class="material-symbols-outlined" style="font-size: 2.5rem; display: block; margin-bottom: 0.5rem; color: #9ca3af;">check_circle</span>
                No hay trabajos pendientes de publicación en este momento.
              </td>
            </tr>
          `;
          return;
        }

        trabajos.forEach((trabajo) => {
          const tr = document.createElement('tr');
          const fechaTexto = formatearFecha(trabajo.fechaCreacion);

          tr.innerHTML = `
            <td>
              <div style="font-weight: 600; color: #17365d;">${trabajo.titulo}</div>
              <span class="status-pill status-approved" style="font-size: 0.75rem; padding: 2px 8px; margin-top: 4px; display: inline-block;">
                ${trabajo.estadoPublicacion}
              </span>
            </td>
            <td>${trabajo.autor || 'Sin autor'}</td>
            <td class="text-center">${fechaTexto}</td>
            <td class="text-center">
              <button 
                type="button" 
                class="btn-publicar" 
                data-id="${trabajo.idTrabajo}" 
                data-titulo="${trabajo.titulo.replace(/"/g, '&quot;')}"
                style="
                  background-color: #003366; 
                  color: #ffffff; 
                  border: none; 
                  padding: 8px 16px; 
                  border-radius: 8px; 
                  font-weight: 600; 
                  font-size: 0.88rem; 
                  cursor: pointer; 
                  display: inline-flex; 
                  align-items: center; 
                  gap: 6px;
                  transition: background-color 0.15s ease, transform 0.15s ease;
                "
              >
                <span class="material-symbols-outlined" style="font-size: 1.1rem;">publish</span>
                <span>Publicar</span>
              </button>
            </td>
          `;

          tbody.appendChild(tr);
        });

        configurarBotonesPublicar();

      } catch (error) {
        console.error('Error al cargar trabajos por publicar:', error);
        tbody.innerHTML = `
          <tr>
            <td colspan="4" style="text-align: center; color: #dc2626; padding: 2rem;">
              Error al consultar los trabajos pendientes de publicación. Verifica la conexión con el servidor.
            </td>
          </tr>
        `;
      }
    }

    /**
     * 2. Configura los eventos clic para publicar un trabajo (PUT /api/admin/publicar-trabajo/:id)
     */
    function configurarBotonesPublicar() {
      const botones = document.querySelectorAll('.btn-publicar');

      botones.forEach((btn) => {
        btn.addEventListener('mouseenter', () => {
          btn.style.backgroundColor = '#234b7d';
          btn.style.transform = 'translateY(-1px)';
        });
        btn.addEventListener('mouseleave', () => {
          btn.style.backgroundColor = '#003366';
          btn.style.transform = 'none';
        });

        btn.addEventListener('click', async (e) => {
          const boton = e.currentTarget;
          const idTrabajo = boton.getAttribute('data-id');
          const titulo = boton.getAttribute('data-titulo');

          const confirmar = window.confirm(`¿Deseas publicar el trabajo en el repositorio institucional?\n\nTítulo: "${titulo}"`);
          if (!confirmar) return;

          const textoOriginal = boton.innerHTML;
          boton.disabled = true;
          boton.innerHTML = '<span>Publicando...</span>';

          try {
            const respuesta = await fetch(`http://localhost:3000/api/admin/publicar-trabajo/${idTrabajo}`, {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': token ? `Bearer ${token}` : ''
              }
            });

            const datos = await respuesta.json();

            if (respuesta.ok) {
              window.alert('¡Trabajo publicado con éxito!');
              cargarTrabajosPorPublicar();
            } else {
              window.alert(`Error: ${datos.mensaje || 'No se pudo publicar el trabajo'}`);
              boton.disabled = false;
              boton.innerHTML = textoOriginal;
            }
          } catch (error) {
            console.error('Error al realizar PUT de publicación:', error);
            window.alert('Error de conexión al intentar publicar el trabajo.');
            boton.disabled = false;
            boton.innerHTML = textoOriginal;
          }
        });
      });
    }

    // Iniciar carga inicial
    cargarTrabajosPorPublicar();

  });
})();
