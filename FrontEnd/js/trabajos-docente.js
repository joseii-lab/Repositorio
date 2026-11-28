document.addEventListener('DOMContentLoaded', async () => {
    const tbody = document.getElementById('tablaTrabajosDocente');
    if (!tbody) return;
    const token = localStorage.getItem('tecnm_token') || localStorage.getItem('token');
    const buscar = document.querySelector('.search-input');
    const filtros = Array.from(document.querySelectorAll('.filters-row select'));
    let trabajos = [];

    const fechaTexto = valor => {
        const fecha = new Date(valor);
        return Number.isNaN(fecha.getTime()) ? 'No disponible' : fecha.toLocaleDateString('es-MX');
    };

    function verDetalle(t) {
        const campos = {
            detailTitulo: t.titulo,
            detailAutor: t.autores,
            detailMatricula: t.matriculas,
            detailTipo: t.tipoTitulacion,
            detailFecha: fechaTexto(t.fechaCreacion),
            detailDepto: t.departamento,
            detailAsesor: t.asesor,
            detailDescripcion: t.resumen || 'Sin descripción registrada.'
        };
        Object.entries(campos).forEach(([id, valor]) => {
            const el = document.getElementById(id);
            if (el) el.textContent = valor || 'No disponible';
        });
        // Renderizar tags dinámicos
        const containerTags = document.getElementById('detailTagsContainer');
        if (containerTags) {
            containerTags.innerHTML = '';
            const tagsStr = t.tags || '';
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

        // Configurar botones para leer y descargar el archivo: solo si está Publicado
        const btnLeer = document.getElementById('btnLeerDocumentoDocente');
        const btnDescargar = document.getElementById('btnDescargarDocumentoDocente');
        const contenedorAcciones = document.getElementById('accionesTrabajoDocente');
        const esPublicado = (t.estadoPublicacion || '').trim().toLowerCase() === 'publicado';
        const urlArchivo = t.archivoRuta ? `http://localhost:3000${t.archivoRuta}` : null;

        if (esPublicado && urlArchivo) {
            if (contenedorAcciones) contenedorAcciones.style.display = 'flex';
            if (btnLeer) {
                btnLeer.onclick = () => window.open(urlArchivo, '_blank');
            }
            if (btnDescargar) {
                btnDescargar.onclick = () => {
                    if (typeof window.descargarArchivoPDF === 'function') {
                        window.descargarArchivoPDF(urlArchivo, t.archivoNombre || 'trabajo.pdf');
                    } else {
                        window.open(urlArchivo, '_blank');
                    }
                };
            }
        } else {
            // Si el trabajo no está publicado o no tiene archivo, se ocultan los botones
            if (contenedorAcciones) contenedorAcciones.style.display = 'none';
        }

        document.getElementById('detailSidebar')?.classList.add('open');
    }

    function pintar() {
        const texto = (buscar?.value || '').trim().toLowerCase();
        const [filtroTipo, filtroFecha, filtroArea] = filtros;
        const lista = trabajos.filter(t => {
            const coincideTexto = [t.titulo, t.tipoTitulacion, t.autores, t.departamento]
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
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;">No se encontraron trabajos publicados que coincidan con la búsqueda.</td></tr>';
            return;
        }
        lista.forEach(t => {
            const fila = document.createElement('tr');
            [t.titulo, t.tipoTitulacion, t.autores, t.departamento, fechaTexto(t.fechaCreacion), `${t.numeroPaginas || 0} páginas`]
                .forEach((valor, i) => {
                    const td = document.createElement('td');
                    td.textContent = valor || 'No disponible';
                    if (i >= 4) td.className = 'text-center';
                    fila.appendChild(td);
                });
            const acciones = document.createElement('td');
            acciones.className = 'text-center';
            const boton = document.createElement('button');
            boton.type = 'button';
            boton.className = 'action-btn btn-view';
            boton.title = 'Ver detalles';
            boton.innerHTML = '<span class="material-symbols-outlined">visibility</span>';
            boton.addEventListener('click', () => verDetalle(t));
            acciones.appendChild(boton);
            fila.appendChild(acciones);
            fila.addEventListener('click', e => { if (!e.target.closest('button')) verDetalle(t); });
            tbody.appendChild(fila);
        });
    }

    try {
        if (!token) throw new Error('Inicia sesión como docente para consultar tus trabajos.');
        const respuesta = await fetch('http://localhost:3000/api/docente/mis-trabajos', {
            headers: { Authorization: `Bearer ${token}` }
        });
        const datos = await respuesta.json();
        if (!respuesta.ok) throw new Error(datos.mensaje || 'No fue posible consultar los trabajos asignados.');
        
        // Al igual que alumnos e invitados, en esta pantalla de búsqueda solo deben mostrarse trabajos ya publicados
        const todosLosTrabajos = Array.isArray(datos.trabajos) ? datos.trabajos : [];
        trabajos = todosLosTrabajos.filter(t => (t.estadoPublicacion || '').trim().toLowerCase() === 'publicado');
        
        pintar();
    } catch (error) {
        console.error('Error al cargar trabajos del docente:', error);
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:red;">${error.message}</td></tr>`;
    }

    buscar?.addEventListener('input', pintar);
    filtros.forEach(filtro => filtro.addEventListener('change', pintar));
    document.querySelector('.search-top-row')?.addEventListener('submit', event => {
        event.preventDefault();
        pintar();
    });
    document.getElementById('closeDetailBtn')?.addEventListener('click', () => {
        document.getElementById('detailSidebar')?.classList.remove('open');
    });
});
