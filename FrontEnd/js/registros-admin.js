/**
 * Consulta y filtra la bitácora real de auditoría del sistema.
 * Los registros de auditoría son de solo lectura para conservar su integridad.
 */
document.addEventListener('DOMContentLoaded', () => {
    const tbody = document.getElementById('tablaRegistros');
    if (!tbody) return;

    const token = localStorage.getItem('tecnm_token') || localStorage.getItem('token');
    const inputBuscar = document.querySelector('.search-input');
    const filtroFecha = document.getElementById('filterFecha');
    const filtroModulo = document.getElementById('filterModulo');
    const panel = document.getElementById('detailSidebar');
    const botonCerrar = document.getElementById('closeDetailBtn');
    const accionesDetalle = document.querySelector('.admin-detail-actions');
    let registros = [];

    // La bitácora no debe modificarse ni borrarse desde la interfaz.
    if (accionesDetalle) accionesDetalle.style.display = 'none';
    if (botonCerrar && panel) {
        botonCerrar.addEventListener('click', () => panel.classList.remove('open'));
    }

    function obtenerModulo(tabla) {
        const valor = String(tabla || '').toLowerCase();
        if (valor.includes('trabajo') || valor.includes('archivo')) return 'trabajos';
        if (valor.includes('usuario') || valor.includes('estudiante') || valor.includes('asesor')) return 'usuarios';
        if (valor.includes('revision')) return 'revisiones';
        return 'sistema';
    }

    function fechaValida(valor) {
        const fecha = new Date(valor);
        return Number.isNaN(fecha.getTime()) ? null : fecha;
    }

    function cumpleFiltroFecha(valor) {
        if (!filtroFecha || filtroFecha.value === 'todos') return true;
        const fecha = fechaValida(valor);
        if (!fecha) return false;
        const hoy = new Date();
        const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
        if (filtroFecha.value === 'hoy') return fecha >= inicioHoy;
        if (filtroFecha.value === 'semana') {
            const inicioSemana = new Date(inicioHoy);
            inicioSemana.setDate(inicioSemana.getDate() - ((inicioSemana.getDay() + 6) % 7));
            return fecha >= inicioSemana;
        }
        if (filtroFecha.value === 'mes') return fecha.getFullYear() === hoy.getFullYear() && fecha.getMonth() === hoy.getMonth();
        return true;
    }

    function mostrarDetalle(registro) {
        const fecha = fechaValida(registro.fechaEvento);
        const textoFecha = fecha ? fecha.toLocaleString('es-MX') : 'No disponible';
        document.getElementById('detailFecha').textContent = textoFecha;
        document.getElementById('detailUsuario').textContent = registro.nombreUsuario || registro.correoInstitucional || 'Sistema';
        document.getElementById('detailAccion').textContent = registro.accion || 'Sin acción';
        document.getElementById('detailModulo').textContent = registro.tablaAfectada || 'Sistema';
        document.getElementById('detailDescripcion').textContent = registro.detalle || 'Sin descripción adicional.';
        panel.classList.add('open');
    }

    function aplicarFiltros() {
        const texto = (inputBuscar?.value || '').trim().toLowerCase();
        const modulo = filtroModulo?.value || 'todos';
        const filtrados = registros.filter(registro => {
            const moduloRegistro = obtenerModulo(registro.tablaAfectada);
            const textoRegistro = [registro.nombreUsuario, registro.correoInstitucional, registro.accion,
                registro.tablaAfectada, registro.detalle, registro.rolNombre, registro.idRegistroAfectado]
                .filter(Boolean).join(' ').toLowerCase();
            return textoRegistro.includes(texto) && (modulo === 'todos' || moduloRegistro === modulo) && cumpleFiltroFecha(registro.fechaEvento);
        });

        tbody.innerHTML = '';
        if (!filtrados.length) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;">No se encontraron registros con esos filtros.</td></tr>';
            return;
        }

        filtrados.forEach(registro => {
            const tr = document.createElement('tr');
            const fecha = fechaValida(registro.fechaEvento);
            const celdas = [
                fecha ? fecha.toLocaleString('es-MX') : 'No disponible',
                registro.nombreUsuario || registro.correoInstitucional || 'Sistema',
                registro.accion || 'Sin acción',
                registro.tablaAfectada || 'Sistema',
                registro.rolNombre || 'Sistema'
            ];
            celdas.forEach((valor, indice) => {
                const td = document.createElement('td');
                td.textContent = valor;
                if (indice === 4) td.className = 'text-center';
                tr.appendChild(td);
            });
            tr.addEventListener('click', () => {
                document.querySelectorAll('#tablaRegistros tr.selected').forEach(fila => fila.classList.remove('selected'));
                tr.classList.add('selected');
                mostrarDetalle(registro);
            });
            tbody.appendChild(tr);
        });
    }

    async function cargarRegistros() {
        if (!token) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:red;">No hay una sesión activa. Inicia sesión nuevamente.</td></tr>';
            return;
        }
        try {
            const respuesta = await fetch('http://localhost:3000/api/admin/logs', {
                headers: { Authorization: `Bearer ${token}` }
            });
            const datos = await respuesta.json();
            if (!respuesta.ok) throw new Error(datos.mensaje || 'No fue posible consultar la bitácora.');
            registros = Array.isArray(datos.logs) ? datos.logs : [];
            aplicarFiltros();
        } catch (error) {
            console.error('Error al cargar registros:', error);
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:red;">${error.message}</td></tr>`;
        }
    }

    inputBuscar?.addEventListener('input', aplicarFiltros);
    filtroFecha?.addEventListener('change', aplicarFiltros);
    filtroModulo?.addEventListener('change', aplicarFiltros);
    document.querySelector('.search-top-row')?.addEventListener('submit', event => {
        event.preventDefault();
        aplicarFiltros();
    });

    cargarRegistros();
});
