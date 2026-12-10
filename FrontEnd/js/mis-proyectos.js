// ==========================================
// CARGA DE DATOS REALES EN "MIS PROYECTOS"
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
    const tbody = document.getElementById('tablaProyectos');
    if (!tbody) return;

    const token = localStorage.getItem('token');

    try {
        // Hacemos la petición al backend
        const respuesta = await fetch('http://localhost:3000/api/estudiante/mis-trabajos', {
            headers: { 'Authorization': token ? `Bearer ${token}` : '' }
        });
        
        const datos = await respuesta.json();
        if (!respuesta.ok) throw new Error(datos.mensaje);

        tbody.innerHTML = ''; // Limpiamos la tabla

        if (datos.trabajos.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;">No tienes proyectos subidos aún.</td></tr>';
            return;
        }

        // Recorremos los trabajos y creamos las filas
        datos.trabajos.forEach(trabajo => {
            const fecha = new Date(trabajo.fechaCreacion).toLocaleDateString('es-MX');
            let claseEstado = 'status-revision';
            
            if (trabajo.estadoPublicacion === 'Borrador') claseEstado = 'status-draft';
            if (trabajo.estadoPublicacion === 'Publicado') claseEstado = 'status-approved';
            if (trabajo.estadoPublicacion === 'Rechazado') claseEstado = 'status-rejected';

            const tr = document.createElement('tr');
            
            // Llenamos los data-* para que el panel de la derecha funcione
            tr.setAttribute('data-titulo', trabajo.titulo);
            tr.setAttribute('data-fecha', fecha);
            tr.setAttribute('data-tipo', trabajo.tipoTitulacion);
            tr.setAttribute('data-paginas', trabajo.numeroPaginas || '0');
            tr.setAttribute('data-estado', trabajo.estadoPublicacion);
            tr.setAttribute('data-estado-clase', claseEstado);
            tr.setAttribute('data-archivo', trabajo.archivoRuta ? trabajo.archivoRuta.split('/').pop() : 'Sin archivo');

            // Creamos el HTML de la fila
            tr.innerHTML = `
                <td>${trabajo.titulo}</td>
                <td>${trabajo.tipoTitulacion}</td>
                <td class="text-center">${fecha}</td>
                <td class="text-center">${trabajo.numeroPaginas || '-'}</td>
                <td class="text-center">
                    <span class="status-pill ${claseEstado}">${trabajo.estadoPublicacion}</span>
                </td>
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

        // Activamos el panel de detalles de Alexander
        if (typeof window.configurarPanelDetalles === 'function') {
            window.configurarPanelDetalles();
        }

    } catch (error) {
        console.error("Error al cargar proyectos:", error);
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:red;">Error: ${error.message}</td></tr>`;
    }
});