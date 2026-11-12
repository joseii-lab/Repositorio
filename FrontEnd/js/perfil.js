/**
 * ============================================================================
 * perfil.js - Módulo de Carga de Información de Perfil de Usuario
 * ============================================================================
 * Proyecto: Repositorio de Proyectos - ITCH / TecNM
 * Descripción: Consulta el endpoint GET /api/perfil/mi-informacion mediante el
 *              token JWT almacenado en el navegador y asigna los datos reales
 *              del usuario a los campos correspondientes en la interfaz.
 * ============================================================================
 */

(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', () => {
    cargarInformacionPerfil();
    inicializarAccionesPerfil();
  });

  /**
   * Formatea una fecha a formato local legible (ej: 14 de mayo de 2002)
   */
  function formatearFecha(fechaStr) {
    if (!fechaStr) return 'N/A';
    const fecha = new Date(fechaStr);
    if (isNaN(fecha.getTime())) return 'N/A';
    return fecha.toLocaleDateString('es-MX', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  }

  /**
   * Asigna un valor de texto a un elemento del DOM si existe.
   * Si el valor es nulo o vacío, asigna "N/A" o el fallback especificado.
   */
  function asignarTexto(idElemento, valor, fallback = 'N/A') {
    const el = document.getElementById(idElemento);
    if (el) {
      const textoFinal = (valor !== null && valor !== undefined && String(valor).trim() !== '') 
        ? String(valor).trim() 
        : fallback;
      el.textContent = textoFinal;
    }
  }

  /**
   * Carga los datos del perfil desde el backend
   */
  async function cargarInformacionPerfil() {
    const token = localStorage.getItem('tecnm_token') || 
                  localStorage.getItem('token') || 
                  sessionStorage.getItem('token');

    if (!token) {
      console.warn('No se encontró un token de sesión para consultar el perfil.');
      return;
    }

    try {
      const respuesta = await fetch('http://localhost:3000/api/perfil/mi-informacion', {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (!respuesta.ok) {
        throw new Error(`Error ${respuesta.status}: No se pudo obtener la información del perfil.`);
      }

      const datos = await respuesta.json();

      // 1. Nombre principal en la tarjeta izquierda (h2.user-display-name)
      const displayNombre = document.querySelector('.user-display-name');
      if (displayNombre) {
        const nombreMostrar = datos.nombreCompleto || datos.nombre || datos.correoInstitucional.split('@')[0];
        displayNombre.textContent = nombreMostrar;
      }

      // 2. Rol en la tarjeta izquierda (.user-role-text)
      const displayRol = document.querySelector('.user-role-text');
      if (displayRol && datos.rolNombre) {
        displayRol.textContent = datos.rolNombre;
      }

      // 3. Asignación de campos individuales por ID único
      const nombreCompleto = datos.nombreCompleto || 
        [datos.nombre, datos.primerApellido, datos.segundoApellido].filter(Boolean).join(' ') || 
        datos.nombre;

      asignarTexto('valNombre', nombreCompleto);
      asignarTexto('valMatricula', datos.matricula || datos.numeroEmpleado);
      asignarTexto('valNumeroEmpleado', datos.numeroEmpleado || datos.matricula);
      asignarTexto('valCorreoPersonal', datos.correoPersonal);
      asignarTexto('valCorreoInstitucional', datos.correoInstitucional);
      asignarTexto('valCorreo', datos.correoInstitucional); // Para vistas de Docente y Admin
      asignarTexto('valTelefono', datos.telefono);
      asignarTexto('valFechaNacimiento', formatearFecha(datos.fechaNacimiento));
      asignarTexto('valCarrera', datos.carrera);
      asignarTexto('valGrupo', datos.grupo);
      asignarTexto('valDepartamento', datos.departamento);
      asignarTexto('valEspecialidad', datos.especialidad);
      asignarTexto('valNivel', datos.nivel);

      // 4. Información de cuenta
      const estadoBadge = document.querySelector('.status-badge-active');
      if (estadoBadge && datos.estado) {
        estadoBadge.textContent = datos.estado;
      }

      asignarTexto('valFechaRegistro', formatearFecha(datos.fechaCreacion));

    } catch (error) {
      console.error('Error al cargar información del perfil:', error);
    }
  }

  /**
   * Abre el modal de edición de datos personales (teléfono, correo personal, fecha de nacimiento)
   */
  function abrirModalEditarPerfil() {
    let modal = document.getElementById('modalEditarPerfil');

    if (!modal) {
      // Inyectar estilos para el backdrop del modal
      const estiloId = 'estilos-modal-editar-perfil';
      if (!document.getElementById(estiloId)) {
        const style = document.createElement('style');
        style.id = estiloId;
        style.textContent = `
          #modalEditarPerfil::backdrop {
            background-color: rgba(15, 33, 55, 0.65);
            backdrop-filter: blur(2px);
          }
        `;
        document.head.appendChild(style);
      }

      modal = document.createElement('dialog');
      modal.id = 'modalEditarPerfil';
      modal.className = 'modal-perfil-dialog';
      modal.innerHTML = `
        <div style="background: #ffffff; border-radius: 12px; overflow: hidden; max-width: 460px; width: 90vw; box-shadow: 0 10px 30px rgba(0,0,0,0.3); font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;">
          <div style="background-color: #1b396a; color: #ffffff; padding: 1.1rem 1.4rem; display: flex; align-items: center; justify-content: space-between;">
            <h3 style="margin: 0; font-size: 1.1rem; font-weight: 600; display: flex; align-items: center; gap: 0.5rem;">
              <span class="material-symbols-outlined" style="font-size: 1.3rem;">edit</span>
              <span>Editar Información Personal</span>
            </h3>
            <button type="button" id="btnCerrarModalEditPerfil" title="Cerrar modal" style="background: transparent; border: none; color: #ffffff; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 4px; border-radius: 4px;">
              <span class="material-symbols-outlined">close</span>
            </button>
          </div>

          <form id="formEditarPerfilModal" style="padding: 1.4rem; display: flex; flex-direction: column; gap: 1.1rem;">
            <div id="campoModalTelefono" style="display: flex; flex-direction: column; gap: 0.35rem;">
              <label for="inputEditTelefono" style="font-size: 0.88rem; font-weight: 600; color: #1e293b;">Número de Teléfono:</label>
              <input type="tel" id="inputEditTelefono" placeholder="Ej. 9831234567" style="height: 40px; padding: 0 0.8rem; border: 1.5px solid #cbd5e1; border-radius: 6px; font-size: 0.95rem; outline: none;" />
            </div>

            <div id="campoModalCorreoPersonal" style="display: flex; flex-direction: column; gap: 0.35rem;">
              <label for="inputEditCorreoPersonal" style="font-size: 0.88rem; font-weight: 600; color: #1e293b;">Correo Personal:</label>
              <input type="email" id="inputEditCorreoPersonal" placeholder="ejemplo@gmail.com" style="height: 40px; padding: 0 0.8rem; border: 1.5px solid #cbd5e1; border-radius: 6px; font-size: 0.95rem; outline: none;" />
            </div>

            <div id="campoModalFechaNacimiento" style="display: flex; flex-direction: column; gap: 0.35rem;">
              <label for="inputEditFechaNacimiento" style="font-size: 0.88rem; font-weight: 600; color: #1e293b;">Fecha de Nacimiento:</label>
              <input type="date" id="inputEditFechaNacimiento" style="height: 40px; padding: 0 0.8rem; border: 1.5px solid #cbd5e1; border-radius: 6px; font-size: 0.95rem; outline: none;" />
            </div>

            <div style="display: flex; justify-content: flex-end; gap: 0.8rem; margin-top: 0.6rem;">
              <button type="button" id="btnCancelarModalEditPerfil" style="padding: 0.6rem 1.1rem; border: 1px solid #cbd5e1; background: #f8fafc; color: #475569; border-radius: 6px; font-weight: 600; cursor: pointer;">Cancelar</button>
              <button type="submit" id="btnGuardarModalEditPerfil" style="padding: 0.6rem 1.3rem; border: none; background: #1b396a; color: #ffffff; border-radius: 6px; font-weight: 600; cursor: pointer; display: flex; align-items: center; gap: 0.4rem;">
                <span class="material-symbols-outlined" style="font-size: 1.1rem;">save</span>
                <span>Guardar Cambios</span>
              </button>
            </div>
          </form>
        </div>
      `;

      modal.style.border = 'none';
      modal.style.padding = '0';
      modal.style.borderRadius = '12px';
      modal.style.background = 'transparent';
      modal.style.margin = 'auto';

      document.body.appendChild(modal);

      const cerrar = () => {
        if (typeof modal.close === 'function') {
          modal.close();
        } else {
          modal.removeAttribute('open');
          modal.style.display = 'none';
        }
      };

      document.getElementById('btnCerrarModalEditPerfil').addEventListener('click', cerrar);
      document.getElementById('btnCancelarModalEditPerfil').addEventListener('click', cerrar);

      modal.addEventListener('click', (e) => {
        const rect = modal.getBoundingClientRect();
        const isInDialog = (
          rect.top <= e.clientY && e.clientY <= rect.top + rect.height &&
          rect.left <= e.clientX && e.clientX <= rect.left + rect.width
        );
        if (!isInDialog) cerrar();
      });

      const form = document.getElementById('formEditarPerfilModal');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const token = localStorage.getItem('tecnm_token') || 
                      localStorage.getItem('token') || 
                      sessionStorage.getItem('token');

        if (!token) {
          alert('No se encontró una sesión activa.');
          return;
        }

        const inputTel = document.getElementById('inputEditTelefono');
        const inputCorreo = document.getElementById('inputEditCorreoPersonal');
        const inputFecha = document.getElementById('inputEditFechaNacimiento');

        const tieneCorreo = document.getElementById('campoModalCorreoPersonal').style.display !== 'none';
        const tieneFecha = document.getElementById('campoModalFechaNacimiento').style.display !== 'none';

        const nuevoTelefono = inputTel ? inputTel.value.trim() : '';
        const nuevoCorreoPersonal = inputCorreo ? inputCorreo.value.trim() : '';
        const nuevaFechaNacimiento = inputFecha ? inputFecha.value : '';

        const payload = {};
        if (nuevoTelefono) payload.telefono = nuevoTelefono;
        if (tieneCorreo && nuevoCorreoPersonal) payload.correoPersonal = nuevoCorreoPersonal;
        if (tieneFecha && nuevaFechaNacimiento) payload.fechaNacimiento = nuevaFechaNacimiento;

        if (Object.keys(payload).length === 0) {
          alert('Por favor ingresa al menos un dato para actualizar.');
          return;
        }

        const btnGuardar = document.getElementById('btnGuardarModalEditPerfil');
        if (btnGuardar) {
          btnGuardar.disabled = true;
          btnGuardar.innerHTML = '<span>Guardando...</span>';
        }

        try {
          const respuesta = await fetch('http://localhost:3000/api/perfil/actualizar', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(payload)
          });

          const resultado = await respuesta.json();

          if (!respuesta.ok) {
            throw new Error(resultado.mensaje || 'Error al actualizar el perfil.');
          }

          // Actualizar datos inmediatamente en la pantalla
          if (payload.telefono) asignarTexto('valTelefono', payload.telefono);
          if (payload.correoPersonal) asignarTexto('valCorreoPersonal', payload.correoPersonal);
          if (payload.fechaNacimiento) asignarTexto('valFechaNacimiento', formatearFecha(payload.fechaNacimiento));

          cerrar();
          alert('¡Datos de perfil actualizados exitosamente!');

        } catch (error) {
          console.error('Error al actualizar perfil:', error);
          alert(`Error: ${error.message}`);
        } finally {
          if (btnGuardar) {
            btnGuardar.disabled = false;
            btnGuardar.innerHTML = '<span class="material-symbols-outlined" style="font-size: 1.1rem;">save</span><span>Guardar Cambios</span>';
          }
        }
      });
    }

    // Configurar visibilidad de campos según la vista actual
    const tieneCorreoPersonal = document.getElementById('valCorreoPersonal') !== null;
    const tieneFechaNacimiento = document.getElementById('valFechaNacimiento') !== null;

    const campoCorreo = document.getElementById('campoModalCorreoPersonal');
    if (campoCorreo) campoCorreo.style.display = tieneCorreoPersonal ? 'flex' : 'none';

    const campoFecha = document.getElementById('campoModalFechaNacimiento');
    if (campoFecha) campoFecha.style.display = tieneFechaNacimiento ? 'flex' : 'none';

    // Rellenar campos con los valores vigentes en pantalla
    const telEl = document.getElementById('valTelefono');
    const telActual = (telEl && telEl.textContent !== '—' && telEl.textContent !== 'N/A') ? telEl.textContent.trim() : '';
    document.getElementById('inputEditTelefono').value = telActual;

    if (tieneCorreoPersonal) {
      const correoEl = document.getElementById('valCorreoPersonal');
      const correoActual = (correoEl && correoEl.textContent !== '—' && correoEl.textContent !== 'N/A') ? correoEl.textContent.trim() : '';
      document.getElementById('inputEditCorreoPersonal').value = correoActual;
    }

    // Mostrar modal
    if (typeof modal.showModal === 'function') {
      modal.showModal();
    } else {
      modal.setAttribute('open', '');
      modal.style.display = 'block';
    }
  }

  /**
   * Configura las acciones interactivas de editar perfil y eliminar cuenta
   */
  function inicializarAccionesPerfil() {
    const botonEditarPerfil = document.getElementById('btnEditProfile');
    const botonEliminarCuenta = document.getElementById('btnDeleteAccount');

    if (botonEditarPerfil) {
      botonEditarPerfil.addEventListener('click', () => {
        abrirModalEditarPerfil();
      });
    }

    if (botonEliminarCuenta) {
      botonEliminarCuenta.addEventListener('click', () => {
        const confirmacion = window.confirm(
          '¿Estás completamente seguro de que deseas eliminar tu cuenta permanentemente? Esta acción es irreversible.'
        );

        if (confirmacion) {
          localStorage.setItem('logout_event', Date.now().toString());
          localStorage.removeItem('session_active');
          localStorage.removeItem('tecnm_token');
          sessionStorage.clear();

          const rutaLogin = window.location.pathname.includes('/Administrador/') ||
                            window.location.pathname.includes('/Estudiante/') ||
                            window.location.pathname.includes('/Docente/')
                            ? '../index.html'
                            : 'index.html';

          window.location.replace(rutaLogin);
        }
      });
    }
  }

})();
