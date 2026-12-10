/**
 * ============================================================================
 * upload-project.js - Módulo de Carga y Envío de Proyectos Estudiantiles
 * ============================================================================
 */

(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', () => {
    inicializarSubidaArchivo();
    inicializarCamposCoautor();
    inicializarSelectorAsesores();
    inicializarEnvioFormulario();
  });

  /**
   * 1. Configura la zona de arrastre y el botón de seleccionar archivo (Código de Alexander)
   */
  function inicializarSubidaArchivo() {
    const selectorArchivo = document.getElementById('fileInput');
    const botonExplorar = document.getElementById('btnBrowseFile');
    const zonaArrastre = document.getElementById('dropzone');
    const textoZona = document.getElementById('dropzoneText');

    if (!selectorArchivo || !zonaArrastre || !textoZona) return;

    // Hacer que el botón "Seleccionar archivo" abra el explorador de Windows/Linux
    if (botonExplorar) {
      botonExplorar.addEventListener('click', () => selectorArchivo.click());
    }

    function actualizarVisualizacionArchivo(archivo) {
      if (!archivo) return;
      const tamanoMegabytes = (archivo.size / (1024 * 1024)).toFixed(2);
      textoZona.innerHTML = `<strong>${archivo.name}</strong> (${tamanoMegabytes} MB)`;
      zonaArrastre.classList.add('has-file');
    }

    selectorArchivo.addEventListener('change', () => {
      if (selectorArchivo.files.length > 0) {
        actualizarVisualizacionArchivo(selectorArchivo.files[0]);
      }
    });

    ['dragenter', 'dragover'].forEach((nombreEvento) => {
      zonaArrastre.addEventListener(nombreEvento, (evento) => {
        evento.preventDefault();
        zonaArrastre.classList.add('drag-active');
      });
    });

    ['dragleave', 'drop'].forEach((nombreEvento) => {
      zonaArrastre.addEventListener(nombreEvento, (evento) => {
        evento.preventDefault();
        zonaArrastre.classList.remove('drag-active');
      });
    });

    zonaArrastre.addEventListener('drop', (evento) => {
      if (evento.dataTransfer.files.length > 0) {
        selectorArchivo.files = evento.dataTransfer.files;
        actualizarVisualizacionArchivo(selectorArchivo.files[0]);
      }
    });
  }

  // Lista en memoria de coautores agregados { noControl, nombreCompleto, carrera }
  const coautoresSeleccionados = [];

  /**
   * 2. Configura el botón de añadir coautores y la gestión de múltiples integrantes
   */
  function inicializarCamposCoautor() {
    const botonAgregar = document.getElementById('btnAddCoauthor');
    const contenedorCoautor = document.getElementById('coauthorInputWrapper');
    const botonRemover = document.getElementById('btnRemoveCoauthor');
    const inputCoautor = document.getElementById('coautor');
    const coauthorInfo = document.getElementById('coauthorInfo');
    const listaCoautoresEl = document.getElementById('listaCoautores');

    if (!botonAgregar || !contenedorCoautor || !botonRemover || !inputCoautor) return;

    let temporizadorBusqueda = null;
    let alumnoEncontradoActual = null;

    // Renderizar la lista de integrantes agregados
    function actualizarVistaListaCoautores() {
      if (!listaCoautoresEl) return;
      listaCoautoresEl.innerHTML = '';

      coautoresSeleccionados.forEach((alumno, indice) => {
        const item = document.createElement('div');
        item.style.display = 'flex';
        item.style.alignItems = 'center';
        item.style.justifyContent = 'space-between';
        item.style.backgroundColor = '#f1f5f9';
        item.style.border = '1px solid #cbd5e1';
        item.style.borderRadius = '20px';
        item.style.padding = '0.35rem 0.85rem';
        item.style.fontSize = '0.86rem';
        item.style.color = '#1e293b';

        item.innerHTML = `
          <span>
            <strong style="color: #0c63ce;">${alumno.noControl}</strong> - ${alumno.nombreCompleto} <small style="color: #64748b;">(${alumno.carrera})</small>
          </span>
          <button type="button" data-index="${indice}" class="btn-del-coauthor" title="Quitar este integrante" style="background: none; border: none; cursor: pointer; color: #dc2626; display: flex; align-items: center; padding: 2px;">
            <span class="material-symbols-outlined" style="font-size: 18px;">close</span>
          </button>
        `;

        listaCoautoresEl.appendChild(item);
      });

      // Manejar eliminación de integrantes específicos
      const botonesEliminar = listaCoautoresEl.querySelectorAll('.btn-del-coauthor');
      botonesEliminar.forEach(btn => {
        btn.addEventListener('click', (e) => {
          const idx = parseInt(btn.getAttribute('data-index'), 10);
          coautoresSeleccionados.splice(idx, 1);
          actualizarVistaListaCoautores();
        });
      });
    }

    // Abrir campo para ingresar nueva matrícula
    botonAgregar.addEventListener('click', () => {
      botonAgregar.style.display = 'none';
      contenedorCoautor.classList.add('visible');
      inputCoautor.value = '';
      alumnoEncontradoActual = null;
      inputCoautor.focus();
    });

    // Cerrar el campo de búsqueda
    botonRemover.addEventListener('click', () => {
      inputCoautor.value = '';
      alumnoEncontradoActual = null;
      contenedorCoautor.classList.remove('visible');
      botonAgregar.style.display = 'inline-flex';
      if (coauthorInfo) {
        coauthorInfo.innerHTML = '';
        coauthorInfo.style.display = 'none';
      }
    });

    // Búsqueda en tiempo real por número de control
    inputCoautor.addEventListener('input', () => {
      const matricula = inputCoautor.value.trim();
      alumnoEncontradoActual = null;

      if (coauthorInfo) {
        coauthorInfo.innerHTML = '';
        coauthorInfo.style.display = 'none';
      }

      clearTimeout(temporizadorBusqueda);

      if (matricula.length >= 3) {
        temporizadorBusqueda = setTimeout(async () => {
          const miMatricula = localStorage.getItem('tecnm_ultima_matricula');
          if (matricula === miMatricula) {
            coauthorInfo.style.display = 'block';
            coauthorInfo.style.color = '#dc2626';
            coauthorInfo.innerHTML = '⚠️ No puedes agregarte a ti mismo como coautor.';
            return;
          }

          // Verificar si ya fue agregado anteriormente a la lista
          const yaEsta = coautoresSeleccionados.some(c => c.noControl === matricula);
          if (yaEsta) {
            coauthorInfo.style.display = 'block';
            coauthorInfo.style.color = '#d97706';
            coauthorInfo.innerHTML = '⚠️ Este alumno ya está en la lista de integrantes.';
            return;
          }

          if (coauthorInfo) {
            coauthorInfo.style.display = 'block';
            coauthorInfo.style.color = '#64748b';
            coauthorInfo.innerHTML = '🔍 Buscando alumno...';
          }

          try {
            const token = localStorage.getItem('tecnm_token') || localStorage.getItem('token');
            const res = await fetch(`http://localhost:3000/api/estudiante/buscar-estudiante/${encodeURIComponent(matricula)}`, {
              headers: { 'Authorization': token ? `Bearer ${token}` : '' }
            });
            const data = await res.json();

            if (res.ok) {
              // Validar si el alumno encontrado es el mismo usuario que tiene la sesión iniciada
              if (data.esElMismoUsuario || (miMatricula && data.noControl.toLowerCase() === miMatricula.toLowerCase())) {
                alumnoEncontradoActual = null;
                coauthorInfo.style.display = 'block';
                coauthorInfo.style.color = '#dc2626'; // Rojo advertencia
                coauthorInfo.innerHTML = `⚠️ <strong>${data.nombreCompleto}</strong>: Eres tú mismo. El sistema ya te registra automáticamente como autor del proyecto.`;
                return;
              }

              alumnoEncontradoActual = data;
              coauthorInfo.style.display = 'flex';
              coauthorInfo.style.alignItems = 'center';
              coauthorInfo.style.justifyContent = 'space-between';
              coauthorInfo.style.gap = '0.5rem';
              coauthorInfo.style.color = '#15803d'; // Verde éxito
              const origenBadge = data.origen ? ` <small style="background: #e2e8f0; color: #475569; padding: 2px 6px; border-radius: 6px; font-size: 0.72rem; font-weight: 500;">[${data.origen}]</small>` : '';
              coauthorInfo.innerHTML = `
                <span>✓ <strong>${data.nombreCompleto}</strong> (${data.carrera})${origenBadge}</span>
                <button type="button" id="btnConfirmCoauthor" style="background-color: #16365c; color: white; border: none; border-radius: 14px; padding: 0.25rem 0.65rem; font-size: 0.8rem; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 0.2rem;">
                  <span class="material-symbols-outlined" style="font-size: 16px;">add</span> Agregar
                </button>
              `;

              // Botón para confirmar y agregar este alumno a la lista
              const btnConfirm = document.getElementById('btnConfirmCoauthor');
              if (btnConfirm) {
                btnConfirm.addEventListener('click', () => {
                  if (alumnoEncontradoActual) {
                    coautoresSeleccionados.push(alumnoEncontradoActual);
                    actualizarVistaListaCoautores();

                    // Limpiar y resetear campo para permitir agregar otro si se desea
                    inputCoautor.value = '';
                    alumnoEncontradoActual = null;
                    coauthorInfo.innerHTML = '';
                    coauthorInfo.style.display = 'none';
                    contenedorCoautor.classList.remove('visible');
                    botonAgregar.style.display = 'inline-flex';
                  }
                });
              }

            } else {
              coauthorInfo.style.display = 'block';
              coauthorInfo.style.color = '#dc2626'; // Rojo error
              coauthorInfo.innerHTML = `✗ ${data.mensaje || 'Estudiante no encontrado.'}`;
            }
          } catch (err) {
            console.error('Error buscando coautor:', err);
            coauthorInfo.style.display = 'block';
            coauthorInfo.style.color = '#dc2626';
            coauthorInfo.innerHTML = 'Error al consultar datos del alumno.';
          }
        }, 400);
      }
    });
  }

  /**
   * 3. Configura la carga dinámica de Departamentos y el filtrado en cascada de Asesores
   *    utilizando el endpoint /api/docentes/agrupados (API TecNM + Caché).
   */
  async function inicializarSelectorAsesores() {
    const selectDepartamento = document.getElementById('departamento');
    const selectAsesor = document.getElementById('asesor');

    if (!selectDepartamento || !selectAsesor) return;

    // Estructura en memoria para almacenar la lista completa de docentes
    let todosLosDocentes = [];

    // Estado inicial de espera
    selectDepartamento.innerHTML = '<option value="" disabled selected>Cargando departamentos...</option>';
    selectDepartamento.disabled = true;
    selectAsesor.innerHTML = '<option value="" disabled selected>Seleccione primero un departamento</option>';
    selectAsesor.disabled = true;

    try {
      // 1. Obtener los departamentos y docentes agrupados desde el Backend
      const token = localStorage.getItem('tecnm_token') || localStorage.getItem('token');
      const respuesta = await fetch('http://localhost:3000/api/docentes/agrupados', {
        headers: {
          'Authorization': token ? `Bearer ${token}` : ''
        }
      });

      if (!respuesta.ok) {
        throw new Error(`HTTP ${respuesta.status}: No se pudieron cargar los docentes y departamentos.`);
      }

      const datos = await respuesta.json();
      const departamentos = datos.departamentos || [];
      todosLosDocentes = datos.docentes || [];

      // 2. Llenar el <select> de Departamento con la lista única
      selectDepartamento.innerHTML = '<option value="" disabled selected>Seleccione departamento</option>';
      departamentos.forEach((depto) => {
        const opcion = document.createElement('option');
        opcion.value = depto;
        opcion.textContent = depto;
        selectDepartamento.appendChild(opcion);
      });

      selectDepartamento.disabled = false;

    } catch (error) {
      console.error('Error al cargar catálogo de docentes:', error);
      selectDepartamento.innerHTML = '<option value="" disabled selected>Error al cargar departamentos</option>';
      // Si falla, permitir interacción con opciones estáticas de respaldo
      selectDepartamento.disabled = false;
    }

    // 3. Evento 'change' en Departamento: vaciar y filtrar Asesores en cascada
    selectDepartamento.addEventListener('change', () => {
      const deptoSeleccionado = selectDepartamento.value;

      // Vaciar y reiniciar el select de Asesor
      selectAsesor.innerHTML = '<option value="" disabled selected>Seleccione un asesor</option>';

      if (!deptoSeleccionado) {
        selectAsesor.disabled = true;
        return;
      }

      // Filtrar ÚNICAMENTE los docentes que pertenecen al departamento seleccionado
      const docentesFiltrados = todosLosDocentes.filter((docente) => {
        return String(docente.departamento || '').trim().toLowerCase() === String(deptoSeleccionado).trim().toLowerCase();
      });

      if (docentesFiltrados.length === 0) {
        selectAsesor.innerHTML = '<option value="" disabled selected>No hay asesores registrados en este departamento</option>';
        selectAsesor.disabled = true;
      } else {
        docentesFiltrados.forEach((docente) => {
          const opcion = document.createElement('option');
          // El value es el identificador único del docente (RFC o número de tarjeta)
          opcion.value = docente.id;
          // El texto visible es el nombre completo del docente
          opcion.textContent = docente.nombre;
          selectAsesor.appendChild(opcion);
        });
        selectAsesor.disabled = false;
      }
    });
  }

  /**
   * 4. Conecta el formulario con el Backend (Actividad 28)
   */
  function inicializarEnvioFormulario() {
    const formularioSubida = document.getElementById('uploadForm');
    const btnEnviar = document.querySelector('.btn-submit-project');

    if (!formularioSubida) return;

    formularioSubida.addEventListener('submit', async (evento) => {
      evento.preventDefault(); // Evitamos que la página se recargue

      const selectorArchivo = document.getElementById('fileInput');
      if (!selectorArchivo.files.length) {
        window.alert('Por favor selecciona o arrastra un archivo PDF antes de enviar el proyecto.');
        return;
      }

      // Capturamos los datos del HTML
      const formData = new FormData();
      formData.append('titulo', document.getElementById('titulo').value);
      formData.append('resumen', document.getElementById('descripcion').value);
      
      const tipoSelect = document.getElementById('tipoProyecto');
      formData.append('tipoTitulacion', tipoSelect.value);
      
      formData.append('idAsesor', document.getElementById('asesor').value);
      formData.append('tags', document.getElementById('palabraClave').value);
      
      // ======================================================================
      // GESTIÓN DE AUTORES Y COAUTORES: RECOPILACIÓN COMPLETA
      // ======================================================================
      // 1. Matrícula del autor principal (estudiante que tiene la sesión iniciada)
      const miMatriculaRaw = localStorage.getItem('tecnm_ultima_matricula') || '';
      const miMatriculaActual = miMatriculaRaw.split('@')[0].trim().replace(/^l(?=\d)/i, '');

      // 2. Construir la lista completa con los números de control de TODOS los autores
      const todosLosAutores = [];
      if (miMatriculaActual) {
        todosLosAutores.push(miMatriculaActual);
      }

      // Agregar los coautores agregados en la lista visual
      coautoresSeleccionados.forEach(c => {
        const nc = String(c.noControl || '').trim();
        if (nc && !todosLosAutores.includes(nc)) {
          todosLosAutores.push(nc);
        }
      });

      // Si el alumno dejó escrita una matrícula en el input pero no hizo clic en 'Agregar'
      const inputCoautor = document.getElementById('coautor');
      if (inputCoautor && inputCoautor.value.trim() !== '') {
        const extra = inputCoautor.value.trim();
        if (extra !== miMatriculaActual && !todosLosAutores.includes(extra)) {
          todosLosAutores.push(extra);
        }
      }

      // MUY IMPORTANTE: Incluir arreglo con los números de control de TODOS los autores (ej: ["24390184", "24399999"])
      formData.append('autores', JSON.stringify(todosLosAutores));
      
      // Enviamos también como arreglo multipart para soporte estándar de formData
      todosLosAutores.forEach(mat => {
        formData.append('autores[]', mat);
      });

      // Campos adicionales para retrocompatibilidad total con el backend
      formData.append('noControl', miMatriculaActual);
      const soloCoautores = todosLosAutores.filter(m => m !== miMatriculaActual);
      if (soloCoautores.length > 0) {
        formData.append('coautor', soloCoautores.join(','));
      }

      formData.append('archivoPDF', selectorArchivo.files[0]);

      // Efecto visual en el botón
      const textoOriginalBoton = btnEnviar.innerHTML;
      btnEnviar.innerHTML = '<span>Subiendo y validando...</span>';
      btnEnviar.disabled = true;

      const token = localStorage.getItem('tecnm_token') || localStorage.getItem('token');

      try {
        // Hacemos la petición al backend
        const respuesta = await fetch('http://localhost:3000/api/estudiante/subir-trabajo', {
          method: 'POST',
          headers: {
            'Authorization': token ? `Bearer ${token}` : ''
          },
          body: formData
        });

        const datos = await respuesta.json();

        if (respuesta.ok) {
          window.alert(`¡Proyecto subido con éxito!\nSe detectaron ${datos.trabajo.paginasDetectadas} páginas en tu PDF.`);
          window.location.href = 'MisProyectos.html';
        } else {
          window.alert(`Error: ${datos.mensaje}`);
        }

      } catch (error) {
        console.error('Error de conexión:', error);
        window.alert('Error de conexión. Asegúrate de que el servidor Backend esté encendido.');
      } finally {
        btnEnviar.innerHTML = textoOriginalBoton;
        btnEnviar.disabled = false;
      }
    });
  }

})();