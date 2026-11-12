-- ============================================================================
-- SCRIPT DE LIMPIEZA DE DATOS DE PRUEBA - REPOSITORIO INSTITUCIONAL ITCH
-- ============================================================================
-- Propósito:
-- Elimina registros huérfanos y datos de prueba acumulados en el sistema,
-- restableciendo la base de datos a su estado limpio inicial para presentaciones
-- y pruebas, conservando únicamente la cuenta del Administrador principal.
-- ============================================================================

USE Repositorio;
GO

BEGIN TRY
    BEGIN TRANSACTION;

    PRINT 'Iniciando limpieza de base de datos...';

    -- 1. Limpiar revisiones y archivos documentales (dependientes de trabajos)
    DELETE FROM revisiones;
    PRINT '- Revisiones eliminadas.';

    DELETE FROM archivosDocumentales;
    PRINT '- Archivos documentales eliminados.';

    -- 2. Limpiar relaciones de trabajos con etiquetas y alumnos
    DELETE FROM trabajoTags;
    PRINT '- Etiquetas de trabajos eliminadas.';

    DELETE FROM trabajoAlumnos;
    PRINT '- Asignaciones de alumnos a trabajos eliminadas.';

    -- 3. Limpiar trabajos de titulación
    DELETE FROM trabajosTitulacion;
    PRINT '- Trabajos de titulación eliminados.';

    -- 4. Limpiar todos los teléfonos
    DELETE FROM telefonos;
    PRINT '- Teléfonos eliminados.';

    -- 5. Eliminar todos los estudiantes
    DELETE FROM estudiantes;
    PRINT '- Estudiantes de prueba eliminados.';

    -- 6. Desvincular coordinadores en carreras (si estuviesen asignados)
    UPDATE carreras 
    SET idCoordinador = NULL 
    WHERE idCoordinador NOT IN (
        SELECT idAsesor FROM asesores WHERE correoInstitucional = 'admin.repo@chetumal.tecnm.mx'
    );
    PRINT '- Coordinaciones de carreras desvinculadas.';

    -- 7. Eliminar todos los asesores excepto el administrador
    DELETE FROM asesores 
    WHERE correoInstitucional <> 'admin.repo@chetumal.tecnm.mx';
    PRINT '- Asesores de prueba eliminados (conservando Admin).';

    -- 8. Limpiar sesiones activas y bitácora de logs
    DELETE FROM sesiones;
    PRINT '- Sesiones activas eliminadas.';

    DELETE FROM logsSistema;
    PRINT '- Bitácora de logs limpiada.';

    -- 9. Eliminar todos los usuarios excepto el administrador principal
    DELETE FROM usuarios 
    WHERE correoInstitucional <> 'admin.repo@chetumal.tecnm.mx';
    PRINT '- Usuarios de prueba eliminados (conservando Admin).';

    COMMIT TRANSACTION;
    PRINT '=======================================================';
    PRINT 'Limpieza finalizada con éxito. Base de datos lista.';
    PRINT '=======================================================';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;

    DECLARE @MensajeError NVARCHAR(4000) = ERROR_MESSAGE();
    RAISERROR(@MensajeError, 16, 1);
END CATCH
GO
