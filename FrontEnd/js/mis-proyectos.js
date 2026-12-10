// ==========================================
// CARGA DE DATOS REALES EN "MIS PROYECTOS"
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
    const tbody = document.getElementById('tablaProyectos');
    if (!tbody) return;

    // Se busca el token en ambas claves de almacenamiento para garantizar compatibilidad
    const token = localStorage.getItem('tecnm_token') || localStorage.getItem('token');

    try {
        // Hacemos la petición al backend para consultar los proyectos del estudiante logueado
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

            // Determinar el estado visible: si el docente ya emitió una revisión (Aprobado/Rechazado), se prioriza
            const estadoMostrar = trabajo.estadoRevision || trabajo.estadoPublicacion || 'En Revision';
            
            // Asignación de clases de estilo según el estado para reflejar rechazo en rojo o aprobación en verde
            let claseEstado = 'status-revision';
            if (estadoMostrar === 'Borrador') claseEstado = 'status-draft';
            if (estadoMostrar === 'Aprobado' || estadoMostrar === 'Publicado') claseEstado = 'status-approved';
            if (estadoMostrar === 'Rechazado') claseEstado = 'status-rejected';

            // Formatear la fecha de última actualización del dictamen o modificación del trabajo
            const fechaActualizacion = (trabajo.fechaRevision || trabajo.fechaModificacion)
                ? new Date(trabajo.fechaRevision || trabajo.fechaModificacion).toLocaleDateString('es-MX')
                : fecha;

            const tr = document.createElement('tr');
            
            // Llenamos los data-* para que el panel lateral derecho muestre todos los detalles, observaciones y motivos de rechazo
            tr.setAttribute('data-titulo', trabajo.titulo);
            tr.setAttribute('data-fecha', fecha);
            tr.setAttribute('data-tipo', trabajo.tipoTitulacion);
            tr.setAttribute('data-paginas', trabajo.numeroPaginas || '0');
            tr.setAttribute('data-estado', estadoMostrar);
            tr.setAttribute('data-estado-clase', claseEstado);
            tr.setAttribute('data-archivo', trabajo.archivoRuta ? trabajo.archivoRuta.split('/').pop() : 'Sin archivo');
            tr.setAttribute('data-archivo-ruta', trabajo.archivoRuta || '');
            tr.setAttribute('data-depto', trabajo.departamento || 'N/A');
            tr.setAttribute('data-palabras', trabajo.tags || 'Sin palabras clave');
            tr.setAttribute('data-descripcion', trabajo.descripcion || 'Sin descripción.');
            tr.setAttribute('data-actualizacion', fechaActualizacion);
            tr.setAttribute('data-observaciones', trabajo.ultimasObservaciones || 'Sin observaciones registradas por el docente.');

            // Creamos el HTML de la fila con la píldora de estado actualizada
            tr.innerHTML = `
                <td>${trabajo.titulo}</td>
                <td>${trabajo.tipoTitulacion}</td>
                <td class="text-center">${fecha}</td>
                <td class="text-center">${trabajo.numeroPaginas || '-'}</td>
                <td class="text-center">
                    <span class="status-pill ${claseEstado}">${estadoMostrar}</span>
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