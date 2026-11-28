// ==========================================
// CRUD DE USUARIOS (ADMINISTRADOR)
// ==========================================

document.addEventListener('DOMContentLoaded', async () => {
    const tbody = document.getElementById('tablaUsuarios');
    const token = localStorage.getItem('tecnm_token') || localStorage.getItem('token');
    let todosLosUsuarios = [];

    if (!tbody) return;

    // 1. CARGAR USUARIOS (READ)
    async function cargarUsuarios() {
        try {
            if (!token) throw new Error('No hay una sesión activa. Inicia sesión nuevamente.');
            const res = await fetch('http://localhost:3000/api/admin/usuarios', {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const datos = await res.json();
            if (!res.ok) throw new Error(datos.mensaje || 'No fue posible consultar los usuarios.');
            todosLosUsuarios = Array.isArray(datos) ? datos : [];
            aplicarFiltros();
        } catch (error) {
            console.error('Error al cargar usuarios:', error);
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:red;">${error.message || 'Error al cargar los datos.'}</td></tr>`;
        }
    }

    // NUEVA FUNCIÓN: FILTRAR Y PINTAR LA TABLA
    function aplicarFiltros() {
        const inputBuscar = document.querySelector('.search-input');
        const texto = inputBuscar ? inputBuscar.value.toLowerCase() : '';
        
        const filtroRol = document.getElementById('filterRol').value.toLowerCase();
        const filtroEstado = document.getElementById('filterEstado').value.toLowerCase();
        const filtroFecha = document.getElementById('filterFecha')?.value || 'todos';

        const filtrados = todosLosUsuarios.filter(u => {
            const coincideTexto = (u.correoInstitucional || '').toLowerCase().includes(texto) ||
                                  (u.nombreCompleto || '').toLowerCase().includes(texto) ||
                                  (u.noControl || '').toLowerCase().includes(texto) ||
                                  (u.rolNombre && u.rolNombre.toLowerCase().includes(texto));
            const coincideRol = (filtroRol === 'todos') || (u.rolNombre && u.rolNombre.toLowerCase().includes(filtroRol));
            const coincideEstado = (filtroEstado === 'todos') || (u.estado && u.estado.toLowerCase() === filtroEstado);
            const fecha = u.fechaCreacionOrden ? new Date(u.fechaCreacionOrden) : null;
            let coincideFecha = true;
            if (fecha && filtroFecha === 'recientes') coincideFecha = (Date.now() - fecha.getTime()) <= 30 * 24 * 60 * 60 * 1000;
            if (fecha && filtroFecha === 'antiguos') coincideFecha = (Date.now() - fecha.getTime()) > 30 * 24 * 60 * 60 * 1000;
            return coincideTexto && coincideRol && coincideEstado && coincideFecha;
        });

        tbody.innerHTML = '';
        if (filtrados.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;">No se encontraron usuarios con esos filtros.</td></tr>';
            return;
        }

        filtrados.forEach(u => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${u.nombreCompleto || u.correoInstitucional.split('@')[0]}</td>
                <td>${u.correoInstitucional}</td>
                <td>${u.noControl || u.numeroEmpleado || 'N/A'}</td>
                <td>${u.rolNombre}</td>
                <td><span class="status-pill ${u.estado === 'Activo' ? 'status-approved' : 'status-rejected'}">${u.estado}</span></td>
                <td>${u.fechaCreacion || 'No disponible'}</td>
                <td class="text-center">
                    <button class="action-btn btn-edit" data-id="${u.idUsuario}" data-correo="${u.correoInstitucional}">
                        <span class="material-symbols-outlined">edit</span>
                    </button>
                    <button class="action-btn btn-delete" data-id="${u.idUsuario}">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                </td>
            `;
            tbody.appendChild(tr);
        });

        configurarBotonesAccion(); // Vuelve a activar los botones de editar/borrar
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

    // 3. CONFIGURAR BOTONES DE EDITAR Y ELIMINAR
    function configurarBotonesAccion() {
        // Editar (UPDATE)
        document.querySelectorAll('.btn-edit').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                const correo = e.currentTarget.getAttribute('data-correo');
                
                const nuevoEstado = prompt(`Editar estado para ${correo} (Activo/Inactivo/Suspendido):`, "Activo");
                if (!nuevoEstado) return;
                
                const nuevaPass = prompt("Nueva contraseña (déjalo vacío para no cambiarla):", "");
                
                try {
                    const res = await fetch(`http://localhost:3000/api/admin/usuarios/${id}`, {
                        method: 'PUT',
                        headers: { 
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${token}` 
                        },
                        body: JSON.stringify({ 
                            estado: nuevoEstado,
                            password: nuevaPass 
                        })
                    });
                    
                    if (res.ok) {
                        alert('Usuario actualizado');
                        cargarUsuarios();
                    } else {
                        const data = await res.json();
                        alert(`Error: ${data.mensaje}`);
                    }
                } catch (error) {
                    alert('Error al actualizar');
                }
            });
        });

        // Eliminar (DELETE)
        document.querySelectorAll('.btn-delete').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                if (!confirm('¿Estás seguro de eliminar este usuario? Esta acción no se puede deshacer.')) return;

                try {
                    const res = await fetch(`http://localhost:3000/api/admin/usuarios/${id}`, {
                        method: 'DELETE',
                        headers: { 'Authorization': `Bearer ${token}` }
                    });
                    
                    if (res.ok) {
                        alert('Usuario eliminado');
                        cargarUsuarios();
                    } else {
                        alert('No se pudo eliminar el usuario');
                    }
                } catch (error) {
                    alert('Error al eliminar');
                }
            });
        });
    }

    // EVENTOS PARA LOS FILTROS
    document.querySelector('.search-input').addEventListener('input', aplicarFiltros);
    document.getElementById('filterRol').addEventListener('change', aplicarFiltros);
    document.getElementById('filterEstado').addEventListener('change', aplicarFiltros);
    document.getElementById('filterFecha')?.addEventListener('change', aplicarFiltros);
    // Iniciar la carga al abrir la página
    cargarUsuarios();
});