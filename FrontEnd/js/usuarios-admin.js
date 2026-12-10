// ==========================================
// CRUD DE USUARIOS (ADMINISTRADOR)
// Búsqueda bajo demanda: solo carga locales al inicio,
// busca en API cuando el admin escribe en el buscador.
// ==========================================

document.addEventListener('DOMContentLoaded', async () => {
    const tbody = document.getElementById('tablaUsuarios');
    const token = localStorage.getItem('tecnm_token') || localStorage.getItem('token');
    let todosLosUsuarios = [];
    let usuarioSeleccionado = null;

    if (!tbody) return;

    // 1. CARGAR USUARIOS (READ) - Ahora con búsqueda bajo demanda
    async function cargarUsuarios() {
        try {
            if (!token) throw new Error('No hay una sesión activa. Inicia sesión nuevamente.');
            cerrarPanelUsuario();

            // Obtener valores actuales de filtros para consultar al backend
            const inputBuscar = document.querySelector('.search-input');
            const texto = inputBuscar ? inputBuscar.value.trim() : '';
            const filtroRol = document.getElementById('filterRol')?.value || 'todos';
            const filtroEstado = document.getElementById('filterEstado')?.value || 'todos';

            const params = new URLSearchParams();
            // Solo enviar búsqueda si tiene al menos 2 caracteres
            if (texto.length >= 2) params.append('buscar', texto);
            if (filtroRol && filtroRol !== 'todos') params.append('rol', filtroRol);
            if (filtroEstado && filtroEstado !== 'todos') params.append('estado', filtroEstado);

            const queryString = params.toString() ? `?${params.toString()}` : '';

            // Mostrar indicador de carga
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#6b7280;"><span class="material-symbols-outlined" style="animation:spin 1s linear infinite;vertical-align:middle;">progress_activity</span> Cargando...</td></tr>';

            const res = await fetch(`http://localhost:3000/api/admin/usuarios${queryString}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const datos = await res.json();
            if (!res.ok) throw new Error(datos.mensaje || 'No fue posible consultar los usuarios.');

            // El backend ahora envía un objeto con metadatos
            const respuesta = datos.usuarios ? datos : { usuarios: (Array.isArray(datos) ? datos : []), totalMostrados: 0, totalApi: 0, hayMasResultados: false, busquedaActiva: false };
            todosLosUsuarios = respuesta.usuarios;
            renderizarTabla(todosLosUsuarios, respuesta);
        } catch (error) {
            console.error('Error al cargar usuarios:', error);
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:red;">${error.message || 'Error al cargar los datos.'}</td></tr>`;
        }
    }

    // FUNCIÓN DE RENDERIZADO EN TABLA
    function renderizarTabla(lista, metadatos) {
        const filtroFecha = document.getElementById('filterFecha')?.value || 'todos';

        // Filtro de fecha en cliente (no depende de la API)
        let filtrados = lista;
        if (filtroFecha !== 'todos') {
            filtrados = lista.filter(u => {
                const fecha = u.fechaCreacionOrden ? new Date(u.fechaCreacionOrden) : null;
                if (!fecha) return true;
                if (filtroFecha === 'recientes') return (Date.now() - fecha.getTime()) <= 30 * 24 * 60 * 60 * 1000;
                if (filtroFecha === 'antiguos') return (Date.now() - fecha.getTime()) > 30 * 24 * 60 * 60 * 1000;
                return true;
            });
        }

        tbody.innerHTML = '';

        if (filtrados.length === 0) {
            const inputBuscar = document.querySelector('.search-input');
            const texto = inputBuscar ? inputBuscar.value.trim() : '';
            const msgVacio = texto.length >= 2
                ? 'No se encontraron usuarios con esa búsqueda.'
                : 'No hay usuarios registrados localmente. Usa el buscador para encontrar alumnos o docentes de la API.';
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;">${msgVacio}</td></tr>`;
            actualizarInfoResultados(metadatos);
            return;
        }

        // Limitar a 50 filas máximo en el DOM
        const aRenderizar = filtrados.slice(0, 50);

        aRenderizar.forEach(u => {
            const tr = document.createElement('tr');
            const esApi = u.origen === 'API';

            // Badge de origen para distinguir visualmente usuarios de la API vs locales
            const origenBadge = esApi 
                ? `<span style="display:inline-block; margin-left:6px; background:#e0e7ff; color:#3730a3; padding:2px 7px; border-radius:10px; font-size:0.72rem; font-weight:700;">API</span>`
                : `<span style="display:inline-block; margin-left:6px; background:#f1f5f9; color:#475569; padding:2px 7px; border-radius:10px; font-size:0.72rem; font-weight:700;">Local</span>`;

            // Columna de acciones: si es de la API, deshabilitar y mostrar candado (solo lectura)
            const botonesAccion = esApi
                ? `
                    <span title="Usuario de la API del TecNM (Solo lectura)" style="display:inline-flex; align-items:center; gap:0.25rem; color:#94a3b8; font-size:0.8rem; font-weight:600; cursor:not-allowed; padding:3px 8px; background:#f8fafc; border-radius:6px; border:1px solid #e2e8f0;">
                        <span class="material-symbols-outlined" style="font-size:16px;">lock</span> Solo lectura
                    </span>
                  `
                : `
                    <button class="action-btn btn-edit" data-id="${u.idUsuario}" data-correo="${u.correoInstitucional}" title="Editar usuario local">
                        <span class="material-symbols-outlined">edit</span>
                    </button>
                    <button class="action-btn btn-delete" data-id="${u.idUsuario}" data-correo="${u.correoInstitucional}" title="Eliminar usuario local">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                  `;

            tr.innerHTML = `
                <td><strong>${u.nombreCompleto || u.correoInstitucional.split('@')[0]}</strong>${origenBadge}</td>
                <td>${u.correoInstitucional}</td>
                <td>${u.noControl || u.numeroEmpleado || 'N/A'}</td>
                <td>${u.rolNombre}</td>
                <td><span class="status-pill ${u.estado === 'Activo' ? 'status-approved' : 'status-rejected'}">${u.estado}</span></td>
                <td>${u.fechaCreacion || 'No disponible'}</td>
                <td class="text-center">${botonesAccion}</td>
            `;

            // Configurar datos para el panel lateral de detalles al hacer clic en la fila
            tr.addEventListener('click', (e) => {
                // Si hizo clic en un botón de acción, no abrir el panel
                if (e.target.closest('button')) return;

                usuarioSeleccionado = u;
                tbody.querySelectorAll('tr.selected').forEach(fila => fila.classList.remove('selected'));
                tr.classList.add('selected');

                const detailNombre = document.getElementById('detailNombre');
                const detailMatricula = document.getElementById('detailMatricula');
                const detailCorreo = document.getElementById('detailCorreo');
                const detailRol = document.getElementById('detailRol');
                const detailDepto = document.getElementById('detailDepto');
                const detailEstado = document.getElementById('detailEstado');
                const detailFechaAlta = document.getElementById('detailFechaAlta');
                const panel = document.getElementById('detailSidebar');

                if (detailNombre) detailNombre.textContent = `${u.nombreCompleto || '---'} (${u.origen || 'Local'})`;
                if (detailMatricula) detailMatricula.textContent = u.noControl || u.numeroEmpleado || '---';
                if (detailCorreo) detailCorreo.textContent = u.correoInstitucional || '---';
                if (detailRol) detailRol.textContent = u.rolNombre || '---';
                if (detailDepto) detailDepto.textContent = u.departamento || u.carrera || '---';
                if (detailEstado) detailEstado.textContent = u.estado || 'Activo';
                if (detailFechaAlta) detailFechaAlta.textContent = u.fechaCreacion || '---';

                if (panel) panel.classList.add('open');
            });

            tbody.appendChild(tr);
        });

        configurarBotonesAccion(); // Configurar botones de editar/borrar locales
        actualizarInfoResultados(metadatos);
    }

    // Mostrar indicador de cuántos resultados se muestran y si hay más
    function actualizarInfoResultados(metadatos) {
        let infoEl = document.getElementById('infoResultados');
        if (!infoEl) {
            // Crear el elemento si no existe (se inserta después de la tabla)
            const tabla = tbody.closest('table');
            if (tabla) {
                infoEl = document.createElement('div');
                infoEl.id = 'infoResultados';
                infoEl.style.cssText = 'padding:8px 12px; font-size:0.82rem; color:#6b7280; text-align:right; border-top:1px solid #e5e7eb;';
                tabla.parentNode.insertBefore(infoEl, tabla.nextSibling);
            }
        }
        if (infoEl && metadatos) {
            const partes = [];
            partes.push(`${metadatos.totalMostrados || todosLosUsuarios.length} usuario(s) mostrados`);
            if (metadatos.totalLocales !== undefined) partes.push(`${metadatos.totalLocales} locales`);
            if (metadatos.totalApi > 0) partes.push(`${metadatos.totalApi} de la API`);
            if (metadatos.hayMasResultados) partes.push('<strong style="color:#d97706;">⚠ Hay más resultados, refina tu búsqueda</strong>');
            if (!metadatos.busquedaActiva && metadatos.totalApi === 0) {
                partes.push('<em>Escribe al menos 2 caracteres para buscar en la API</em>');
            }
            infoEl.innerHTML = partes.join(' · ');
        }
    }

    // 2. CREAR USUARIO (MODAL DIALOG)
    const modalUsuario = document.getElementById('modalNuevoUsuario');
    const formNuevoUsuario = document.getElementById('formNuevoUsuario');
    const btnNuevoUsuario = document.getElementById('btnNuevoUsuario');
    const btnCancelarModal = document.getElementById('btnCancelarModal');
    const btnCerrarModalX = document.getElementById('btnCerrarModalX');
    const selectModalRol = document.getElementById('modalRol');
    const camposEstudiante = document.getElementById('camposEstudiante');
    const camposDocente = document.getElementById('camposDocente');

    // Función auxiliar para alternar visibilidad de campos por rol
    function actualizarCamposPorRol(rolSeleccionado) {
        if (!camposEstudiante || !camposDocente) return;
        if (rolSeleccionado === '1') {
            camposEstudiante.style.display = 'flex';
            camposDocente.style.display = 'none';
        } else if (rolSeleccionado === '2') {
            camposDocente.style.display = 'flex';
            camposEstudiante.style.display = 'none';
        } else {
            camposEstudiante.style.display = 'none';
            camposDocente.style.display = 'none';
        }
    }

    // Escuchador para cambio de rol
    if (selectModalRol) {
        selectModalRol.addEventListener('change', () => {
            actualizarCamposPorRol(selectModalRol.value);
        });
    }

    // Función auxiliar para cerrar y limpiar el modal
    function cerrarModalUsuario() {
        if (!modalUsuario) return;
        if (typeof modalUsuario.close === 'function') {
            modalUsuario.close();
        } else {
            modalUsuario.removeAttribute('open');
        }
        if (formNuevoUsuario) formNuevoUsuario.reset();
        actualizarCamposPorRol('');
    }

    // Abrir modal al hacer clic en "Nuevo Usuario"
    if (btnNuevoUsuario && modalUsuario) {
        btnNuevoUsuario.addEventListener('click', () => {
            actualizarCamposPorRol(selectModalRol ? selectModalRol.value : '');
            if (typeof modalUsuario.showModal === 'function') {
                modalUsuario.showModal();
            } else {
                modalUsuario.setAttribute('open', '');
            }
        });
    }

    // Botones para cancelar y cerrar el modal
    if (btnCancelarModal) btnCancelarModal.addEventListener('click', cerrarModalUsuario);
    if (btnCerrarModalX) btnCerrarModalX.addEventListener('click', cerrarModalUsuario);

    // Cerrar si se hace clic en el backdrop fuera de la caja
    if (modalUsuario) {
        modalUsuario.addEventListener('click', (e) => {
            const rect = modalUsuario.getBoundingClientRect();
            const isInDialog = (
                rect.top <= e.clientY && e.clientY <= rect.top + rect.height &&
                rect.left <= e.clientX && e.clientX <= rect.left + rect.width
            );
            if (!isInDialog) {
                cerrarModalUsuario();
            }
        });
    }

    // Evento submit del formulario del modal
    if (formNuevoUsuario) {
        formNuevoUsuario.addEventListener('submit', async (e) => {
            e.preventDefault();

            const correo = document.getElementById('modalCorreo').value.trim();
            const password = document.getElementById('modalPassword').value;
            const rolValor = document.getElementById('modalRol').value;
            const idRol = parseInt(rolValor, 10);

            if (!correo || !password || isNaN(idRol)) {
                alert('Por favor completa todos los campos del formulario.');
                return;
            }

            // Construir el cuerpo de la petición con datos base
            const datosUsuario = {
                correoInstitucional: correo,
                password: password,
                idRol: idRol
            };

            // Si es Estudiante (idRol = 1), agregar datos de estudiante
            if (idRol === 1) {
                const noControl = document.getElementById('noControl') ? document.getElementById('noControl').value.trim() : '';
                const nombre = document.getElementById('nombreEst') ? document.getElementById('nombreEst').value.trim() : '';
                const primerApellido = document.getElementById('apellidoEst') ? document.getElementById('apellidoEst').value.trim() : '';
                const segundoApellido = document.getElementById('segundoApellidoEst') ? document.getElementById('segundoApellidoEst').value.trim() : '';
                const idCarreraValor = document.getElementById('idCarrera') ? document.getElementById('idCarrera').value : '';

                if (!noControl || !nombre || !primerApellido || !idCarreraValor) {
                    alert('Por favor completa los campos del estudiante (matrícula, nombre, primer apellido y carrera).');
                    return;
                }

                datosUsuario.noControl = noControl;
                datosUsuario.nombre = nombre;
                datosUsuario.primerApellido = primerApellido;
                datosUsuario.segundoApellido = segundoApellido || null;
                datosUsuario.idCarrera = parseInt(idCarreraValor, 10);
            }

            // Si es Docente (idRol = 2), agregar datos de docente
            if (idRol === 2) {
                const nombre = document.getElementById('nombreDoc') ? document.getElementById('nombreDoc').value.trim() : '';
                const primerApellido = document.getElementById('apellidoDoc') ? document.getElementById('apellidoDoc').value.trim() : '';
                const segundoApellido = document.getElementById('segundoApellidoDoc') ? document.getElementById('segundoApellidoDoc').value.trim() : '';
                const idDeptoValor = document.getElementById('idDepartamento') ? document.getElementById('idDepartamento').value : '';
                const numeroEmpleado = document.getElementById('numeroEmpleadoDocente') ? document.getElementById('numeroEmpleadoDocente').value.trim() : '';
                const idNivelValor = document.getElementById('idNivel') ? document.getElementById('idNivel').value : '';

                if (!nombre || !primerApellido || !idDeptoValor) {
                    alert('Por favor completa los campos del docente (nombre, primer apellido y departamento).');
                    return;
                }

                datosUsuario.nombre = nombre;
                datosUsuario.primerApellido = primerApellido;
                datosUsuario.segundoApellido = segundoApellido || null;
                datosUsuario.idDepartamento = parseInt(idDeptoValor, 10);
                if (numeroEmpleado) {
                    datosUsuario.numeroEmpleado = numeroEmpleado;
                }
                if (idNivelValor) {
                    datosUsuario.idNivel = parseInt(idNivelValor, 10);
                }
            }

            const btnSubmit = document.getElementById('btnGuardarUsuario');
            const textoOriginal = btnSubmit ? btnSubmit.innerHTML : 'Guardar Usuario';
            if (btnSubmit) {
                btnSubmit.disabled = true;
                btnSubmit.innerHTML = '<span>Guardando...</span>';
            }

            try {
                const res = await fetch('http://localhost:3000/api/admin/usuarios', {
                    method: 'POST',
                    headers: { 
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}` 
                    },
                    body: JSON.stringify(datosUsuario)
                });
                const data = await res.json();
                
                if (res.ok) {
                    alert('¡Usuario creado exitosamente!');
                    cerrarModalUsuario();
                    cargarUsuarios();
                } else {
                    alert(`Error: ${data.mensaje}`);
                }
            } catch (error) {
                console.error('Error al crear usuario:', error);
                alert('Error de conexión al crear usuario. Verifica que el servidor esté encendido.');
            } finally {
                if (btnSubmit) {
                    btnSubmit.disabled = false;
                    btnSubmit.innerHTML = textoOriginal;
                }
            }
        });
    }

    function cerrarPanelUsuario() {
        document.getElementById('detailSidebar')?.classList.remove('open');
        document.querySelectorAll('#tablaUsuarios tr.selected').forEach(fila => fila.classList.remove('selected'));
        usuarioSeleccionado = null;
    }

    async function editarUsuario(usuario) {
        if (!usuario) {
            alert('Selecciona un usuario de la tabla primero.');
            return;
        }
        if (usuario.origen === 'API' || String(usuario.idUsuario || '').startsWith('api_')) {
            alert('Los usuarios de la API son de solo lectura.');
            return;
        }

        const id = usuario.idUsuario;
        const correo = usuario.correoInstitucional || 'este usuario';
        const nuevoEstado = prompt(`Editar estado para ${correo} (Activo/Inactivo/Suspendido):`, usuario.estado || 'Activo');
        if (nuevoEstado === null) return;

        const estado = nuevoEstado.trim();
        if (!['Activo', 'Inactivo', 'Suspendido'].includes(estado)) {
            alert('El estado debe ser Activo, Inactivo o Suspendido.');
            return;
        }

        const nuevaPass = prompt('Nueva contraseña (déjalo vacío para no cambiarla):', '');
        if (nuevaPass === null) return;

        const password = nuevaPass.trim();
        if (password && password.length < 6) {
            alert('La nueva contraseña debe tener al menos 6 caracteres.');
            return;
        }

        const body = { estado };
        if (password) body.password = password;

        try {
            const res = await fetch(`http://localhost:3000/api/admin/usuarios/${id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(body)
            });

            if (res.ok) {
                alert('Usuario actualizado');
                cerrarPanelUsuario();
                cargarUsuarios();
            } else {
                const data = await res.json();
                alert(`Error: ${data.mensaje}`);
            }
        } catch (error) {
            alert('Error al actualizar');
        }
    }

    async function eliminarUsuario(usuario) {
        if (!usuario) {
            alert('Selecciona un usuario de la tabla primero.');
            return;
        }
        if (usuario.origen === 'API' || String(usuario.idUsuario || '').startsWith('api_')) {
            alert('Los usuarios de la API son de solo lectura.');
            return;
        }
        if (!confirm('¿Estás seguro de eliminar este usuario? Esta acción no se puede deshacer.')) return;

        try {
            const res = await fetch(`http://localhost:3000/api/admin/usuarios/${usuario.idUsuario}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (res.ok) {
                alert('Usuario eliminado');
                cerrarPanelUsuario();
                cargarUsuarios();
            } else {
                const data = await res.json().catch(() => null);
                alert(data?.mensaje || 'No se pudo eliminar el usuario');
            }
        } catch (error) {
            alert('Error al eliminar');
        }
    }

    // 3. CONFIGURAR BOTONES DE EDITAR Y ELIMINAR
    function configurarBotonesAccion() {
        document.querySelectorAll('.btn-edit').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = e.currentTarget.getAttribute('data-id');
                const correo = e.currentTarget.getAttribute('data-correo');
                const usuario = todosLosUsuarios.find(u => String(u.idUsuario) === String(id)) || {
                    idUsuario: id,
                    correoInstitucional: correo
                };
                editarUsuario(usuario);
            });
        });

        document.querySelectorAll('.btn-delete').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = e.currentTarget.getAttribute('data-id');
                const correo = e.currentTarget.getAttribute('data-correo');
                const usuario = todosLosUsuarios.find(u => String(u.idUsuario) === String(id)) || {
                    idUsuario: id,
                    correoInstitucional: correo
                };
                eliminarUsuario(usuario);
            });
        });
    }

    document.getElementById('closeDetailBtn')?.addEventListener('click', cerrarPanelUsuario);
    document.getElementById('btnEditUser')?.addEventListener('click', () => editarUsuario(usuarioSeleccionado));
    document.getElementById('btnDeleteUser')?.addEventListener('click', () => eliminarUsuario(usuarioSeleccionado));

    // EVENTOS PARA LOS FILTROS
    // Debounce de 500ms - solo busca en API si hay 2+ caracteres
    let debounceTimer;
    const inputBuscarEl = document.querySelector('.search-input');
    if (inputBuscarEl) {
        inputBuscarEl.addEventListener('input', () => {
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => {
                cargarUsuarios();
            }, 500);
        });
    }

    const formBuscar = document.querySelector('.search-top-row');
    if (formBuscar) {
        formBuscar.addEventListener('submit', (e) => {
            e.preventDefault();
            clearTimeout(debounceTimer);
            cargarUsuarios();
        });
    }

    const selectRol = document.getElementById('filterRol');
    if (selectRol) selectRol.addEventListener('change', () => cargarUsuarios());

    const selectEstado = document.getElementById('filterEstado');
    if (selectEstado) selectEstado.addEventListener('change', () => cargarUsuarios());

    const selectFecha = document.getElementById('filterFecha');
    if (selectFecha) selectFecha.addEventListener('change', () => renderizarTabla(todosLosUsuarios, {}));

    // Iniciar la carga al abrir la página (solo usuarios locales, rápido)
    cargarUsuarios();
});