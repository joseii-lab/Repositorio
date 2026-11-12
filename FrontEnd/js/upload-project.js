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

  /**
   * 2. Configura el botón de añadir coautores (Código de Alexander)
   */
  function inicializarCamposCoautor() {
    const botonAgregar = document.getElementById('btnAddCoauthor');
    const contenedorCoautor = document.getElementById('coauthorInputWrapper');
    const botonRemover = document.getElementById('btnRemoveCoauthor');
    const inputCoautor = document.getElementById('coautor');

    if (!botonAgregar || !contenedorCoautor || !botonRemover || !inputCoautor) return;

    botonAgregar.addEventListener('click', () => {
      botonAgregar.style.display = 'none';
      contenedorCoautor.classList.add('visible');
      inputCoautor.focus();
    });

    botonRemover.addEventListener('click', () => {
      inputCoautor.value = '';
      contenedorCoautor.classList.remove('visible');
      botonAgregar.style.display = 'inline-flex';
    });
  }

  /**
   * 3. Configura el filtrado dinámico de asesores según el departamento seleccionado
   */
  function inicializarSelectorAsesores() {
    const selectDepartamento = document.getElementById('departamento');
    const selectAsesor = document.getElementById('asesor');

    if (!selectDepartamento || !selectAsesor) return;

    selectDepartamento.addEventListener('change', async () => {
      const idDepartamento = selectDepartamento.value;
      if (!idDepartamento) return;

      // Estado de espera visual mientras se consultan los asesores
      selectAsesor.innerHTML = '<option value="" disabled selected>Cargando asesores...</option>';
      selectAsesor.disabled = true;

      try {
        const respuesta = await fetch(`http://localhost:3000/api/asesores/${encodeURIComponent(idDepartamento)}`);
        if (!respuesta.ok) {
          throw new Error('Error al consultar los asesores del departamento.');
        }

        const asesores = await respuesta.json();

        selectAsesor.innerHTML = '<option value="" disabled selected>Seleccione un asesor</option>';

        if (asesores.length === 0) {
          selectAsesor.innerHTML = '<option value="" disabled selected>No hay asesores disponibles en este departamento</option>';
        } else {
          asesores.forEach((asesor) => {
            const opcion = document.createElement('option');
            opcion.value = asesor.idAsesor;
            opcion.textContent = asesor.nombreCompleto;
            selectAsesor.appendChild(opcion);
          });
        }
      } catch (error) {
        console.error('Error al cargar asesores:', error);
        selectAsesor.innerHTML = '<option value="" disabled selected>Error al cargar asesores</option>';
      } finally {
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
      formData.append('tipoTitulacion', tipoSelect.options[tipoSelect.selectedIndex].text);
      
      formData.append('idAsesor', document.getElementById('asesor').value);
      formData.append('noControl', localStorage.getItem('tecnm_ultima_matricula')); 
      formData.append('tags', document.getElementById('palabraClave').value);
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