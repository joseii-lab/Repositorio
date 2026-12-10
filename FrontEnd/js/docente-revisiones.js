/**
 * ============================================================================
 * docente-revisiones.js - Módulo de Revisión y Dictamen de Proyectos (Docente)
 * ============================================================================
 * Proyecto: Repositorio de Proyectos - ITCH / TecNM
 * Descripción: Administra la carga reactiva del dictamen (estado y observaciones),
 *              la sincronización de datos con la tabla de proyectos y la actualización
 *              en tiempo real del estado de revisión sin frameworks externos.
 * Tecnologías: JavaScript Vanilla (ES6+).
 * ============================================================================
 */

// ==========================================
// LÓGICA DE REVISIONES DOCENTE (ACTIVIDAD 30)
// ==========================================


document.addEventListener('DOMContentLoaded', async () => {
    const tbody = document.getElementById('tablaRevisiones');
    if (!tbody) return;

    // 1. Cargar los trabajos que tiene asignados el docente
    const token = localStorage.getItem('tecnm_token');
    try {
        const respuesta = await fetch('http://localhost:3000/api/docente/mis-trabajos', {
            headers: { 'Authorization': token ? `Bearer ${token}` : '' }
        });
        
        const datos = await respuesta.json();
        if (!respuesta.ok) throw new Error(datos.mensaje);

        tbody.innerHTML = '';

        if (datos.trabajos.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;">No tienes trabajos asignados para revisar.</td></tr>';
            return;
        }

        // 2. Crear las filas
        datos.trabajos.forEach(trabajo => {
            const fecha = new Date(trabajo.fechaCreacion).getFullYear(); // Solo el año
            let claseEstado = 'status-review'; // Clase por defecto (En revisión)
            
            if (trabajo.estadoRevision === 'Aprobado') claseEstado = 'status-approved';
            if (trabajo.estadoRevision === 'Rechazado') claseEstado = 'status-rejected';

            const tr = document.createElement('tr');
            
            const departamentoReal = trabajo.departamento || '';
            const deptoTexto = departamentoReal || 'N/A';
            const matriculaReal = trabajo.matriculas ? trabajo.matriculas : 'N/A';
            const asesorReal = datos.asesor ? datos.asesor : (trabajo.asesor || 'N/A');

            // Llenamos los data-* para el panel derecho
            tr.setAttribute('data-id', trabajo.idTrabajo); // ¡Importante para guardar la revisión!
            tr.setAttribute('data-titulo', trabajo.titulo);
            tr.setAttribute('data-autor', trabajo.autores || 'Sin autor');
            tr.setAttribute('data-matricula', matriculaReal);
            tr.setAttribute('data-depto', deptoTexto);
            tr.setAttribute('data-anio', fecha);
            tr.setAttribute('data-asesor', asesorReal);
            tr.setAttribute('data-descripcion', trabajo.resumen || 'Sin descripción.');
            tr.setAttribute('data-archivo', trabajo.archivoNombre || 'Sin archivo');
            tr.setAttribute('data-archivo-ruta', trabajo.archivoRuta || '');
            tr.setAttribute('data-archivo-size', 'N/A');
            tr.setAttribute('data-estado', trabajo.estadoRevision);
            tr.setAttribute('data-estado-clase', claseEstado);
            tr.setAttribute('data-observaciones', trabajo.ultimasObservaciones || '');

            tr.innerHTML = `
                <td class="td-titulo">${trabajo.titulo}</td>
                <td>${trabajo.autores || 'N/A'}</td>
                <td>${deptoTexto}</td>
                <td>${fecha}</td>
                <td><span class="status-pill ${claseEstado}">${trabajo.estadoRevision}</span></td>
            `;

            tbody.appendChild(tr);
        });

        // 3. Activar la lógica de clics (para el panel)
        configurarPanelRevisiones();
        configurarFiltrosRevisiones();

    } catch (error) {
        console.error("Error al cargar revisiones:", error);
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:red;">Error: ${error.message}</td></tr>`;
    }
});

// Función para abrir el panel, llenar los datos y guardar
function configurarPanelRevisiones() {
    const filas = document.querySelectorAll('#tablaRevisiones tr');
    const panel = document.getElementById('detailSidebar');
    const formRevision = document.getElementById('formRevisionDocente');
    
    // Botón de cerrar panel
    document.getElementById('closeDetailBtn')?.addEventListener('click', () => {
        panel.classList.remove('open');
    });

    // Botones de previsualización (ojo) y descarga del documento para el docente
    const btnVerDoc = document.getElementById('btnVerArchivoDocente');
    const btnDescargarDoc = document.getElementById('btnDescargarArchivoDocente');

    let archivoRutaSeleccionado = '';
    let archivoNombreSeleccionado = '';

    if (btnVerDoc) {
        btnVerDoc.addEventListener('click', () => {
            if (!archivoRutaSeleccionado) {
                alert('Este trabajo no cuenta con un archivo PDF registrado.');
                return;
            }
            // Abre el documento en una nueva pestaña sin descargarlo
            const urlCompleta = archivoRutaSeleccionado.startsWith('http')
                ? archivoRutaSeleccionado
                : `http://localhost:3000${archivoRutaSeleccionado}`;
            window.open(urlCompleta, '_blank');
        });
    }

    if (btnDescargarDoc) {
        btnDescargarDoc.addEventListener('click', () => {
            if (!archivoRutaSeleccionado) {
                alert('Este trabajo no cuenta con un archivo PDF registrado.');
                return;
            }
            if (typeof window.descargarArchivoPDF === 'function') {
                window.descargarArchivoPDF(archivoRutaSeleccionado, archivoNombreSeleccionado || 'trabajo.pdf');
            } else {
                const urlCompleta = archivoRutaSeleccionado.startsWith('http')
                    ? archivoRutaSeleccionado
                    : `http://localhost:3000${archivoRutaSeleccionado}`;
                const enlace = document.createElement('a');
                enlace.href = urlCompleta;
                enlace.download = archivoNombreSeleccionado || 'trabajo.pdf';
                document.body.appendChild(enlace);
                enlace.click();
                document.body.removeChild(enlace);
            }
        });
    }

    filas.forEach(fila => {
        // Al dar clic en una fila, abrimos el panel
        fila.addEventListener('click', () => {
            filas.forEach(f => f.classList.remove('selected'));
            fila.classList.add('selected');

            const datos = fila.dataset;
            
            // Llenar los campos del panel con los datos de la fila
            document.getElementById('detailTitulo').textContent = datos.titulo;
            document.getElementById('detailAutor').textContent = datos.autor;
            document.getElementById('detailMatricula').textContent = datos.matricula;
            document.getElementById('detailDepto').textContent = datos.depto;
            document.getElementById('detailAnio').textContent = datos.anio;
            document.getElementById('detailAsesor').textContent = datos.asesor;
            document.getElementById('detailDescripcion').textContent = datos.descripcion;
            document.getElementById('detailArchivo').textContent = datos.archivo;
            
            // Actualizar archivo activo para ver/descargar
            archivoRutaSeleccionado = datos.archivoRuta || '';
            archivoNombreSeleccionado = datos.archivo || 'documento.pdf';

            // Seleccionar el estado en el <select>
            const estadosPermitidos = {
                'aprobado': 'Aprobado',
                'rechazado': 'Rechazado',
                'requiere cambios': 'Requiere Cambios',
                'pendiente': 'En revision',
                'en revision': 'En revision'
            };
            document.getElementById('selectEstadoRevision').value = estadosPermitidos[normalizarTexto(datos.estado)] || 'En revision';
            
            // Poner las observaciones previas (si hay)
            document.getElementById('observacionesRevision').value = datos.observaciones;

            // Guardamos el ID en el formulario para saber qué trabajo evaluar
            formRevision.setAttribute('data-idTrabajo', datos.id);

            panel.classList.add('open');
        });
    });

    // 4. GUARDAR LA REVISIÓN (El fetch al backend)
    formRevision.addEventListener('submit', async (e) => {
        e.preventDefault(); // Evitamos que se recargue la página

        const idTrabajo = formRevision.getAttribute('data-idTrabajo');
        const nuevoEstado = document.getElementById('selectEstadoRevision').value;
        const observaciones = document.getElementById('observacionesRevision').value;
        const btnGuardar = document.getElementById('btnSaveRevision');

        if (!idTrabajo) {
            alert("Por favor, selecciona un trabajo de la tabla primero.");
            return;
        }

        // Validación rápida
        if (!observaciones.trim()) {
            alert("Debes escribir observaciones antes de guardar.");
            return;
        }

        btnGuardar.textContent = 'Guardando...';
        btnGuardar.disabled = true;

        try {
            const token = localStorage.getItem('tecnm_token');
            const respuesta = await fetch('http://localhost:3000/api/docente/evaluar-trabajo', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': token ? `Bearer ${token}` : ''
                },
                body: JSON.stringify({
                    idTrabajo: parseInt(idTrabajo),
                    estadoRevision: nuevoEstado,
                    observaciones: observaciones
                })
            });

            const datos = await respuesta.json();

            if (respuesta.ok) {
                alert('¡Revisión guardada con éxito!');
                window.location.reload(); // Recargamos para ver la tabla actualizada
            } else {
                alert(`Error: ${datos.mensaje}`);
            }
        } catch (error) {
            console.error(error);
            alert("Error de conexión al guardar la revisión.");
        } finally {
            btnGuardar.textContent = 'Guardar revision';
            btnGuardar.disabled = false;
        }
    });
}

function normalizarTexto(valor) {
    return String(valor ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function configurarFiltrosRevisiones() {
    const formulario = document.querySelector('.search-filter-form');
    const inputBusqueda = document.querySelector('.search-input');
    const filtroDepto = document.getElementById('filtroDepto');
    const filtroEstado = document.getElementById('filtroEstado');
    const filtroAnio = document.getElementById('filtroAnio');

    if (!formulario || !inputBusqueda || !filtroDepto || !filtroEstado || !filtroAnio) return;

    const gruposDepto = {
        sistemas: ['sistema', 'computacion', 'computo'],
        electronica: ['electr', 'electron'],
        mecanica: ['mecan', 'mecatron'],
        gestion: ['gestion', 'administr', 'econom']
    };

    const coincideDepartamento = (departamento, filtro) => {
        if (filtro === 'todos') return true;
        const claves = gruposDepto[filtro] || [filtro];
        return claves.some(clave => departamento.includes(clave));
    };

    const coincideEstado = (estado, filtro) => {
        if (filtro === 'todos') return true;
        if (filtro === 'aprobado') return estado.includes('aprobado');
        if (filtro === 'rechazado') return estado.includes('rechaz');
        if (filtro === 'revision') {
            return estado.includes('revision') || estado.includes('pendiente') || estado.includes('requiere');
        }
        return estado.includes(filtro);
    };

    const aplicarFiltros = () => {
        const texto = normalizarTexto(inputBusqueda.value);
        const deptoSeleccionado = filtroDepto.value;
        const estadoSeleccionado = normalizarTexto(filtroEstado.value);
        const anioSeleccionado = filtroAnio.value;
        const filas = Array.from(document.querySelectorAll('#tablaRevisiones tr[data-id]'));
        const tbody = document.getElementById('tablaRevisiones');
        let visibles = 0;

        filas.forEach(fila => {
            const busqueda = normalizarTexto([
                fila.dataset.titulo,
                fila.dataset.autor,
                fila.dataset.matricula,
                fila.dataset.depto,
                fila.dataset.asesor,
                fila.dataset.estado
            ].filter(Boolean).join(' '));
            const coincideTexto = !texto || busqueda.includes(texto);
            const coincideDepto = coincideDepartamento(normalizarTexto(fila.dataset.depto), deptoSeleccionado);
            const coincideEstadoFila = coincideEstado(normalizarTexto(fila.dataset.estado), estadoSeleccionado);
            const coincideAnio = anioSeleccionado === 'todos' || String(fila.dataset.anio) === anioSeleccionado;
            const mostrar = coincideTexto && coincideDepto && coincideEstadoFila && coincideAnio;

            fila.hidden = !mostrar;
            if (mostrar) visibles += 1;
        });

        let filaVacia = document.getElementById('filaSinResultadosRevisiones');
        if (!visibles) {
            if (!filaVacia) {
                filaVacia = document.createElement('tr');
                filaVacia.id = 'filaSinResultadosRevisiones';
                filaVacia.innerHTML = '<td colspan="5" style="text-align:center;">No se encontraron revisiones que coincidan con los filtros.</td>';
                tbody.appendChild(filaVacia);
            }
            filaVacia.hidden = false;
        } else if (filaVacia) {
            filaVacia.remove();
        }
    };

    inputBusqueda.addEventListener('input', aplicarFiltros);
    [filtroDepto, filtroEstado, filtroAnio].forEach(select => select.addEventListener('change', aplicarFiltros));
    formulario.addEventListener('submit', event => {
        event.preventDefault();
        aplicarFiltros();
    });
    aplicarFiltros();
}