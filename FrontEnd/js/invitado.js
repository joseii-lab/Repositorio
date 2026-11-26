// Consulta del catálogo público de trabajos y filtros de búsqueda.
document.addEventListener('DOMContentLoaded', async () => {
    const tbody = document.getElementById('tablaInvitado');
    if (!tbody) return;

    const buscar = document.querySelector('.search-input');
    const filtros = Array.from(document.querySelectorAll('.filters-row select'));
    const panel = document.getElementById('detailSidebar');
    let proyectos = [];
    panel?.classList.remove('open');

    const fechaTexto = valor => {
        const fecha = new Date(valor);
        return Number.isNaN(fecha.getTime()) ? 'No disponible' : fecha.toLocaleDateString('es-MX');
    };

    function mostrarDetalle(proyecto) {
        const valores = {
            detailTitulo: proyecto.titulo,
            detailAutor: proyecto.autores || 'N/A',
            detailMatricula: 'No disponible en el catálogo público',
            detailTipo: proyecto.tipoTitulacion,
            detailArea: proyecto.carreras || 'N/A',
            detailFecha: fechaTexto(proyecto.fechaCreacion),
            detailDepto: proyecto.carreras || 'N/A',
            detailAsesor: proyecto.asesor || 'N/A',
            detailDescripcion: proyecto.resumen || 'Sin descripción.'
        };
        Object.entries(valores).forEach(([id, valor]) => {
            const elemento = document.getElementById(id);
            if (elemento) elemento.textContent = valor || 'No disponible';
        });
        // Renderizar tags / palabras clave dinámicas
        const containerTags = document.getElementById('detailTagsContainer');
        if (containerTags) {
            containerTags.innerHTML = '';
            const tagsStr = proyecto.tags || '';
            const listaTags = tagsStr.split(',').map(tag => tag.trim()).filter(Boolean);
            if (listaTags.length === 0) {
                containerTags.innerHTML = '<span class="tag-pill" style="opacity: 0.7;">Sin tags</span>';
            } else {
                listaTags.forEach(tag => {
                    const span = document.createElement('span');
                    span.className = 'tag-pill';
                    span.textContent = tag;
                    containerTags.appendChild(span);
                });
            }
        }

        // Configurar botones para leer y descargar el archivo del trabajo publicado
        const btnLeer = document.getElementById('btnLeerDocumentoBusqueda');
        const btnDescargar = document.getElementById('btnDescargarDocumentoBusqueda');
        const contenedorAcciones = document.getElementById('accionesTrabajoBusqueda');
        const urlArchivo = proyecto.archivoRuta ? `http://localhost:3000${proyecto.archivoRuta}` : null;

        // Validamos que tenga archivo para activar los botones
        if (urlArchivo) {
            if (contenedorAcciones) contenedorAcciones.style.display = 'flex';
            if (btnLeer) {
                btnLeer.onclick = () => window.open(urlArchivo, '_blank');
            }
            if (btnDescargar) {
                btnDescargar.onclick = () => {
                    if (typeof window.descargarArchivoPDF === 'function') {
                        window.descargarArchivoPDF(urlArchivo, proyecto.archivoNombre || 'trabajo.pdf');
                    } else {
                        window.open(urlArchivo, '_blank');
                    }
                };
            }
        } else {
            // Si el trabajo no cuenta con archivo digital cargado
            if (contenedorAcciones) contenedorAcciones.style.display = 'none';
        }

        panel?.classList.add('open');
    }

    function aplicarFiltros() {
        const texto = (buscar?.value || '').trim().toLowerCase();
        const [filtroTipo, filtroFecha, filtroArea] = filtros;
        const lista = proyectos.filter(p => {
            const coincideTexto = [p.titulo, p.resumen, p.tipoTitulacion, p.autores, p.carreras, p.asesor]
                .filter(Boolean).join(' ').toLowerCase().includes(texto);
            const tipo = (p.tipoTitulacion || '').toLowerCase();
            const valorTipo = filtroTipo?.value || 'todos';
            const coincideTipo = valorTipo === 'todos' || tipo.includes(valorTipo);
            const fecha = new Date(p.fechaCreacion);
            const dias = (Date.now() - fecha.getTime()) / 86400000;
            const valorFecha = filtroFecha?.value || 'todos';
            const coincideFecha = valorFecha === 'todos' || (valorFecha === 'recientes' ? dias <= 30 : dias > 30);
            const area = (p.carreras || '').toLowerCase();
            const valorArea = filtroArea?.value || 'todos';
            const mapaArea = { sistemas: 'isc', gestion: 'ladm', civil: 'iciv' };
            const coincideArea = valorArea === 'todos' || area.includes(mapaArea[valorArea] || valorArea);
            return coincideTexto && coincideTipo && coincideFecha && coincideArea;
        });

        tbody.innerHTML = '';
        if (!lista.length) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;">No se encontraron trabajos publicados.</td></tr>';
            return;
        }
        lista.forEach(proyecto => {
            const fila = document.createElement('tr');
            [proyecto.titulo, proyecto.tipoTitulacion, proyecto.autores || 'N/A', proyecto.carreras || 'N/A',
                fechaTexto(proyecto.fechaCreacion), proyecto.numeroPaginas || '-'].forEach((valor, i) => {
                    const td = document.createElement('td');
                    td.textContent = valor;
                    if (i >= 4) td.className = 'text-center';
                    fila.appendChild(td);
                });
            const tdAcciones = document.createElement('td');
            tdAcciones.className = 'text-center';
            const boton = document.createElement('button');
            boton.type = 'button';
            boton.className = 'action-btn btn-view';
            boton.title = 'Ver detalles';
            boton.innerHTML = '<span class="material-symbols-outlined">visibility</span>';
            boton.addEventListener('click', () => mostrarDetalle(proyecto));
            tdAcciones.appendChild(boton);
            fila.appendChild(tdAcciones);
            fila.addEventListener('click', event => { if (!event.target.closest('button')) mostrarDetalle(proyecto); });
            tbody.appendChild(fila);
        });
    }

    try {
        const respuesta = await fetch('http://localhost:3000/api/invitado/proyectos-publicos');
        const datos = await respuesta.json();
        if (!respuesta.ok) throw new Error(datos.mensaje || 'No fue posible consultar los trabajos públicos.');
        proyectos = Array.isArray(datos.proyectosPublicos) ? datos.proyectosPublicos : [];
        aplicarFiltros();
    } catch (error) {
        console.error('Error al cargar proyectos:', error);
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:red;">${error.message}</td></tr>`;
    }

    buscar?.addEventListener('input', aplicarFiltros);
    filtros.forEach(filtro => filtro.addEventListener('change', aplicarFiltros));
    document.querySelector('.search-top-row')?.addEventListener('submit', event => {
        event.preventDefault();
        aplicarFiltros();
    });
    document.getElementById('closeDetailBtn')?.addEventListener('click', () => panel?.classList.remove('open'));
});
