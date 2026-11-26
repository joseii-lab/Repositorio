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

        // Configurar estado y botón de Publicar
        const elEstado = document.getElementById('detailEstado');
        const btnPublicar = document.getElementById('btnPublicarTrabajo');
        const estadoActual = (trabajo.estadoPublicacion || '').trim();

        if (elEstado) {
            elEstado.textContent = estadoActual || 'Sin estado';
            if (estadoActual === 'Publicado') {
                elEstado.style.color = '#0c63ce'; // Azul publicado
            } else if (estadoActual === 'Aprobado') {
                elEstado.style.color = '#15803d'; // Verde aprobado
            } else if (estadoActual === 'Rechazado') {
                elEstado.style.color = '#dc2626'; // Rojo rechazado
            } else {
                elEstado.style.color = '#d97706'; // Naranja en revisión / pendiente
            }
        }

        if (btnPublicar) {
            if (estadoActual === 'Aprobado') {
                // Solo se puede publicar si ya fue aprobado por los docentes
                btnPublicar.style.display = 'inline-flex';
                btnPublicar.disabled = false;
                btnPublicar.title = 'Publicar este trabajo en el repositorio institucional';
                btnPublicar.innerHTML = '<span class="material-symbols-outlined" style="font-size: 18px;">publish</span><span>Publicar</span>';
            } else if (estadoActual === 'Publicado') {
                btnPublicar.style.display = 'inline-flex';
                btnPublicar.disabled = true;
                btnPublicar.title = 'Este trabajo ya se encuentra publicado';
                btnPublicar.innerHTML = '<span class="material-symbols-outlined" style="font-size: 18px;">check</span><span>Ya Publicado</span>';
            } else {
                // Si aún no está aprobado (está en revisión, borrador o rechazado), no se puede publicar
                btnPublicar.style.display = 'inline-flex';
                btnPublicar.disabled = true;
                btnPublicar.title = 'Solo se pueden publicar trabajos con estado Aprobado por el docente';
                btnPublicar.innerHTML = '<span class="material-symbols-outlined" style="font-size: 18px;">lock</span><span>Requiere Aprobación</span>';
            }
        }

        // Renderizar dinámicamente los tags / palabras clave asociadas al trabajo
        const containerTags = document.getElementById('detailTagsContainer');
        if (containerTags) {
            containerTags.innerHTML = '';
            const tagsStr = trabajo.tags || '';
            const listaTags = tagsStr.split(',').map(t => t.trim()).filter(Boolean);

            if (listaTags.length === 0) {
                const tagSpan = document.createElement('span');
                tagSpan.className = 'tag-pill';
                tagSpan.textContent = 'Sin tags';
                tagSpan.style.opacity = '0.7';
                containerTags.appendChild(tagSpan);
            } else {
                listaTags.forEach(tag => {
                    const tagSpan = document.createElement('span');
                    tagSpan.className = 'tag-pill';
                    tagSpan.textContent = tag;
                    containerTags.appendChild(tagSpan);
                });
            }
        }

        // Configurar botones de lectura y descarga en el panel de administrador
        const btnLeerDoc = document.getElementById('btnLeerDocumentoAdmin');
        const btnDescargarDoc = document.getElementById('btnDescargarDocumentoAdmin');
        const tieneArchivo = Boolean(trabajo.rutaArchivo);

        if (btnLeerDoc) {
            btnLeerDoc.style.opacity = tieneArchivo ? '1' : '0.5';
            btnLeerDoc.style.cursor = tieneArchivo ? 'pointer' : 'not-allowed';
            btnLeerDoc.title = tieneArchivo ? 'Leer documento PDF en una nueva pestaña' : 'Sin archivo PDF adjunto';
        }

        if (btnDescargarDoc) {
            btnDescargarDoc.style.opacity = tieneArchivo ? '1' : '0.5';
            btnDescargarDoc.style.cursor = tieneArchivo ? 'pointer' : 'not-allowed';
            btnDescargarDoc.title = tieneArchivo ? 'Descargar archivo PDF' : 'Sin archivo PDF adjunto';
        }

        const panel = document.getElementById('detailSidebar');
        if (panel) panel.classList.add('open');
    }

    // Función para publicar trabajo institucionalmente
    async function publicarTrabajo(idTrabajo, titulo) {
        if (!confirm(`¿Deseas publicar el trabajo "${titulo}" en el repositorio institucional?`)) {
            return;
        }

        try {
            const respuesta = await fetch(`http://localhost:3000/api/admin/publicar-trabajo/${idTrabajo}`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            const datos = await respuesta.json();
            if (!respuesta.ok) {
                throw new Error(datos.mensaje || 'Error al publicar trabajo.');
            }

            alert(datos.mensaje || 'Trabajo publicado exitosamente.');
            document.getElementById('detailSidebar')?.classList.remove('open');
            await cargarTrabajos();
        } catch (err) {
            alert(err.message);
        }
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

            // Botón de Publicación rápida si está Aprobado por el docente
            const estadoActual = (trabajo.estadoPublicacion || '').trim();
            if (estadoActual === 'Aprobado') {
                const publicar = document.createElement('button');
                publicar.type = 'button';
                publicar.className = 'action-btn';
                publicar.title = 'Publicar trabajo (Aprobado por docente)';
                publicar.style.color = '#0c63ce';
                publicar.innerHTML = '<span class="material-symbols-outlined">publish</span>';
                publicar.addEventListener('click', (e) => {
                    e.stopPropagation();
                    publicarTrabajo(trabajo.idTrabajo, trabajo.titulo);
                });
                grupo.appendChild(publicar);
            }

            if (trabajo.rutaArchivo) {
                const descargar = document.createElement('button');
                descargar.type = 'button';
                descargar.className = 'action-btn';
                descargar.title = 'Descargar documento';
                descargar.innerHTML = '<span class="material-symbols-outlined">download</span>';
                descargar.addEventListener('click', async (e) => {
                    e.stopPropagation();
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
    document.getElementById('btnPublicarTrabajo')?.addEventListener('click', async () => {
        if (!trabajoSeleccionado) return;
        const estadoActual = (trabajoSeleccionado.estadoPublicacion || '').trim();
        if (estadoActual !== 'Aprobado') {
            alert('Solo se pueden publicar trabajos que hayan sido aprobados previamente por los docentes/asesores.');
            return;
        }
        await publicarTrabajo(trabajoSeleccionado.idTrabajo, trabajoSeleccionado.titulo);
    });

    // Botones para leer documento y descargar documento en el panel de administrador
    document.getElementById('btnLeerDocumentoAdmin')?.addEventListener('click', () => {
        if (!trabajoSeleccionado || !trabajoSeleccionado.rutaArchivo) {
            alert('Este trabajo no cuenta con un documento PDF adjunto.');
            return;
        }
        const urlCompleta = trabajoSeleccionado.rutaArchivo.startsWith('http')
            ? trabajoSeleccionado.rutaArchivo
            : `http://localhost:3000${trabajoSeleccionado.rutaArchivo}`;
        window.open(urlCompleta, '_blank');
    });

    document.getElementById('btnDescargarDocumentoAdmin')?.addEventListener('click', async () => {
        if (!trabajoSeleccionado || !trabajoSeleccionado.rutaArchivo) {
            alert('Este trabajo no cuenta con un documento PDF adjunto.');
            return;
        }
        if (typeof window.descargarArchivoPDF === 'function') {
            await window.descargarArchivoPDF(
                trabajoSeleccionado.rutaArchivo,
                trabajoSeleccionado.nombreArchivo || `trabajo-${trabajoSeleccionado.idTrabajo}.pdf`
            );
        } else {
            const urlCompleta = trabajoSeleccionado.rutaArchivo.startsWith('http')
                ? trabajoSeleccionado.rutaArchivo
                : `http://localhost:3000${trabajoSeleccionado.rutaArchivo}`;
            const enlace = document.createElement('a');
            enlace.href = urlCompleta;
            enlace.download = trabajoSeleccionado.nombreArchivo || `trabajo-${trabajoSeleccionado.idTrabajo}.pdf`;
            document.body.appendChild(enlace);
            enlace.click();
            document.body.removeChild(enlace);
        }
    });

    // Botón para dar de baja un trabajo en la tabla de TrabajosAdmin
    document.getElementById('btnDarBajaTrabajoAdmin')?.addEventListener('click', async () => {
        if (!trabajoSeleccionado) return;
        if (!confirm(`¿Estás seguro de que deseas dar de baja el trabajo "${trabajoSeleccionado.titulo}" del repositorio institucional?`)) {
            return;
        }
        try {
            const respuesta = await fetch(`http://localhost:3000/api/admin/dar-baja-trabajo/${trabajoSeleccionado.idTrabajo}`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            const datos = await respuesta.json();
            if (!respuesta.ok) {
                throw new Error(datos.mensaje || 'Error al dar de baja el trabajo.');
            }
            alert(datos.mensaje || 'El trabajo fue dado de baja correctamente.');
            document.getElementById('detailSidebar')?.classList.remove('open');
            await cargarTrabajos();
        } catch (error) {
            alert(error.message);
        }
    });

    cargarTrabajos();
});
