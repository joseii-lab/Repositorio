// ==========================================
// LÓGICA DE VISTA INVITADO (ACTIVIDAD 31)
// ==========================================

document.addEventListener('DOMContentLoaded', async () => {
    const tbody = document.getElementById('tablaInvitado');
    if (!tbody) return;

    try {
        // 1. Hacemos la petición al backend (esta ruta NO necesita token)
        const respuesta = await fetch('http://localhost:3000/api/invitado/proyectos-publicos');
        
        const datos = await respuesta.json();
        if (!respuesta.ok) throw new Error(datos.mensaje);

        tbody.innerHTML = '';

        // Si no hay proyectos públicos, mostramos un mensaje
        if (datos.proyectosPublicos.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;">No hay proyectos públicos disponibles aún.</td></tr>';
            return;
        }

        // 2. Recorremos los proyectos y creamos las filas
        datos.proyectosPublicos.forEach(proyecto => {
            const fecha = new Date(proyecto.fechaCreacion).toLocaleDateString('es-MX');
            
            const tr = document.createElement('tr');
            
            // Llenamos los data-* para que el panel de la derecha funcione
            tr.setAttribute('data-titulo', proyecto.titulo);
            tr.setAttribute('data-tipo', proyecto.tipoTitulacion);
            tr.setAttribute('data-autor', proyecto.autores || 'N/A');
            tr.setAttribute('data-matricula', 'N/A'); // La vista no trae matrícula
            tr.setAttribute('data-area', proyecto.carreras || 'N/A');
            tr.setAttribute('data-fecha', fecha);
            tr.setAttribute('data-depto', 'Sistemas y Computación'); 
            tr.setAttribute('data-asesor', proyecto.asesor || 'N/A');
            tr.setAttribute('data-descripcion', proyecto.resumen || 'Sin descripción.');
            
            // Pintamos las celdas de la fila
            tr.innerHTML = `
                <td>${proyecto.titulo}</td>
                <td>${proyecto.tipoTitulacion}</td>
                <td>${proyecto.autores || 'N/A'}</td>
                <td>${proyecto.carreras || 'N/A'}</td>
                <td class="text-center">${fecha}</td>
                <td class="text-center">${proyecto.numeroPaginas || '-'}</td>
                <td class="text-center">
                    <div class="actions-group">
                        <button class="action-btn btn-view" title="Ver detalles">
                            <span class="material-symbols-outlined">visibility</span>
                        </button>
                    </div>
                </td>
            `;

            tbody.appendChild(tr);
        });

        // 3. Activar el panel de detalles al hacer clic en las filas
        const filas = document.querySelectorAll('#tablaInvitado tr');
        filas.forEach(fila => {
            fila.addEventListener('click', () => {
                const panel = document.getElementById('detailSidebar');
                if (!panel) return;

                // Llenar los datos del panel
                document.getElementById('detailTitulo').textContent = fila.dataset.titulo || '---';
                document.getElementById('detailAutor').textContent = fila.dataset.autor || '---';
                document.getElementById('detailTipo').textContent = fila.dataset.tipo || '---';
                document.getElementById('detailArea').textContent = fila.dataset.area || '---';
                document.getElementById('detailFecha').textContent = fila.dataset.fecha || '---';
                document.getElementById('detailAsesor').textContent = fila.dataset.asesor || '---';
                document.getElementById('detailDescripcion').textContent = fila.dataset.descripcion || '---';

                // Abrir el panel
                panel.classList.add('open');
            });
        });

        // 4. Cerrar el panel
        const btnCerrar = document.getElementById('closeDetailBtn');
        if (btnCerrar) {
            btnCerrar.addEventListener('click', () => {
                document.getElementById('detailSidebar').classList.remove('open');
            });
        }

    } catch (error) {
        console.error("Error al cargar proyectos:", error);
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:red;">Error: ${error.message}</td></tr>`;
    }
});