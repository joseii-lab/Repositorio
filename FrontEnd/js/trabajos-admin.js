document.addEventListener('DOMContentLoaded', () => {
    const tbody = document.getElementById('tablaTrabajosAdmin');
    if (!tbody) return;

    const token = localStorage.getItem('tecnm_token') || localStorage.getItem('token');
    const buscar = document.querySelector('.search-input');
    const filtros = Array.from(document.querySelectorAll('.filters-row select'));
    let trabajos = [];
    let trabajoSeleccionado = null;

    const textoFecha = valor => {
        const fecha = new Date(valor);
        return Number.isNaN(fecha.getTime()) ? 'No disponible' : fecha.toLocaleDateString('es-MX');
    };

    function mostrarDetalle(trabajo) {
        trabajoSeleccionado = trabajo;
        const valores = {
            detailTitulo: trabajo.titulo,
            detailAutor: trabajo.autores,
            detailMatricula: trabajo.matriculas,
            detailTipo: trabajo.tipoTitulacion,
            detailFecha: textoFecha(trabajo.fechaCreacion),
            detailDepto: trabajo.departamento,
            detailAsesor: trabajo.asesor,
            detailDescripcion: trabajo.resumen || 'Sin descripción registrada.'
        };
        Object.entries(valores).forEach(([id, valor]) => {
            const elemento = document.getElementById(id);
            if (elemento) elemento.textContent = valor || 'No disponible';
        });
        const panel = document.getElementById('detailSidebar');
        if (panel) panel.classList.add('open');
    }

    function aplicarFiltros() {
        const texto = (buscar?.value || '').trim().toLowerCase();
        const [filtroTipo, filtroFecha, filtroArea] = filtros;
        const lista = trabajos.filter(t => {
            const coincideTexto = [t.titulo, t.tipoTitulacion, t.autores, t.departamento, t.asesor, t.matriculas]
                .filter(Boolean).join(' ').toLowerCase().includes(texto);
            const tipo = (t.tipoTitulacion || '').toLowerCase();
            const valorTipo = filtroTipo?.value || 'todos';
            const coincideTipo = valorTipo === 'todos' || tipo.includes(valorTipo);
            const fecha = new Date(t.fechaCreacion);
            const dias = (Date.now() - fecha.getTime()) / 86400000;
            const valorFecha = filtroFecha?.value || 'todos';
            const coincideFecha = valorFecha === 'todos' || (valorFecha === 'recientes' ? dias <= 30 : dias > 30);
            const area = (t.departamento || '').toLowerCase();
            const valorArea = filtroArea?.value || 'todos';
            const mapaArea = { sistemas: 'sistemas', gestion: 'economico', civil: 'tierra' };
            const coincideArea = valorArea === 'todos' || area.includes(mapaArea[valorArea] || valorArea);
            return coincideTexto && coincideTipo && coincideFecha && coincideArea;
        });

        tbody.innerHTML = '';
        if (!lista.length) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;">No se encontraron trabajos registrados.</td></tr>';
            return;
        }

        lista.forEach(trabajo => {
            const fila = document.createElement('tr');
            const columnas = [trabajo.titulo, trabajo.tipoTitulacion, trabajo.autores, trabajo.departamento,
                textoFecha(trabajo.fechaCreacion), `${trabajo.numeroPaginas || 0} páginas`];
            columnas.forEach((valor, i) => {
                const td = document.createElement('td');
                td.textContent = valor || 'No disponible';
                if (i >= 4) td.className = 'text-center';
                fila.appendChild(td);
            });
            const tdAcciones = document.createElement('td');
            tdAcciones.className = 'text-center';
            const grupo = document.createElement('div');
            grupo.className = 'actions-group';
            const ver = document.createElement('button');
            ver.className = 'action-btn btn-view';
            ver.type = 'button';
            ver.title = 'Ver detalles';
            ver.innerHTML = '<span class="material-symbols-outlined">visibility</span>';
            ver.addEventListener('click', () => mostrarDetalle(trabajo));
            grupo.appendChild(ver);
            if (trabajo.rutaArchivo) {
                const descargar = document.createElement('button');
                descargar.type = 'button';
                descargar.className = 'action-btn';
                descargar.title = 'Descargar documento';
                descargar.innerHTML = '<span class="material-symbols-outlined">download</span>';
                descargar.addEventListener('click', async () => {
                    try {
                        const respuestaArchivo = await fetch(`http://localhost:3000/api/admin/trabajos/${trabajo.idTrabajo}/archivo`, {
                            headers: { Authorization: `Bearer ${token}` }
                        });
                        if (!respuestaArchivo.ok) {
                            const error = await respuestaArchivo.json();
                            throw new Error(error.mensaje || 'No fue posible descargar el archivo.');
                        }
                        const blob = await respuestaArchivo.blob();
                        const url = URL.createObjectURL(blob);
                        const enlace = document.createElement('a');
                        enlace.href = url;
                        enlace.download = trabajo.nombreArchivo || `trabajo-${trabajo.idTrabajo}.pdf`;
                        enlace.click();
                        URL.revokeObjectURL(url);
                    } catch (error) {
                        alert(error.message);
                    }
                });
                grupo.appendChild(descargar);
            }
            tdAcciones.appendChild(grupo);
            fila.appendChild(tdAcciones);
            fila.addEventListener('click', event => {
                if (!event.target.closest('button, a')) mostrarDetalle(trabajo);
            });
            tbody.appendChild(fila);
        });
    }

    async function cargarTrabajos() {
        if (!token) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:red;">Inicia sesión como administrador para consultar los trabajos.</td></tr>';
            return;
        }
        try {
            const respuesta = await fetch('http://localhost:3000/api/admin/trabajos', {
                headers: { Authorization: `Bearer ${token}` }
            });
            const datos = await respuesta.json();
            if (!respuesta.ok) throw new Error(datos.mensaje || 'No fue posible consultar los trabajos.');
            trabajos = Array.isArray(datos) ? datos : [];
            aplicarFiltros();
        } catch (error) {
            console.error('Error al cargar trabajos:', error);
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:red;">${error.message}</td></tr>`;
        }
    }

    buscar?.addEventListener('input', aplicarFiltros);
    filtros.forEach(filtro => filtro.addEventListener('change', aplicarFiltros));
    document.querySelector('.search-top-row')?.addEventListener('submit', event => {
        event.preventDefault();
        aplicarFiltros();
    });
    document.getElementById('closeDetailBtn')?.addEventListener('click', () => {
        document.getElementById('detailSidebar')?.classList.remove('open');
    });
    document.getElementById('btnCancelDetail')?.addEventListener('click', () => {
        document.getElementById('detailSidebar')?.classList.remove('open');
    });
    document.getElementById('btnEditDetail')?.addEventListener('click', async () => {
        if (!trabajoSeleccionado) return;
        const nuevoTitulo = prompt('Nuevo título del trabajo:', trabajoSeleccionado.titulo || '');
        if (nuevoTitulo === null) return;
        const nuevoResumen = prompt('Nuevo resumen o descripción:', trabajoSeleccionado.resumen || '');
        if (nuevoResumen === null) return;
        if (!nuevoTitulo.trim()) {
            alert('El título no puede quedar vacío.');
            return;
        }
        try {
            const respuesta = await fetch(`http://localhost:3000/api/admin/trabajos/${trabajoSeleccionado.idTrabajo}/metadatos`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({ nuevoTitulo: nuevoTitulo.trim(), nuevoResumen })
            });
            const datos = await respuesta.json();
            if (!respuesta.ok) throw new Error(datos.mensaje || 'No fue posible actualizar el trabajo.');
            alert(datos.mensaje || 'Trabajo actualizado correctamente.');
            document.getElementById('detailSidebar')?.classList.remove('open');
            await cargarTrabajos();
        } catch (error) {
            alert(error.message);
        }
    });
    cargarTrabajos();
});
