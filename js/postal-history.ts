import { createHistory } from '../components/core/history/history.ts';
import { clearGlobalSnapshot, takeGlobalSnapshot, _templatePreviewActive, applyFullConfig } from './postal-ui.ts';
import { cancelTemplatePreview } from './postal-ui-templates.ts';
import { getPersistableConfig, savePostalConfigToStorage, registerHistoryHooks } from './postal-config.ts';
import { PostalPanelStore } from './postal-panel-store.ts';

function _updateButtons() {
    const btnUndo = document.getElementById('btnUndo') as HTMLButtonElement | null;
    const btnRedo = document.getElementById('btnRedo') as HTMLButtonElement | null;
    if (btnUndo) btnUndo.disabled = !PostalHistory.canUndo();
    if (btnRedo) btnRedo.disabled = !PostalHistory.canRedo();
}

export const PostalHistory = createHistory<Record<string, unknown>>({
    snapshot: () => (typeof getPersistableConfig === 'function' ? JSON.stringify(getPersistableConfig()) : null),

    // Re-aplica el snapshot a CONFIG (secuencia probada del Cancelar) y lo persiste
    // para que el estado deshecho/rehecho sobreviva a un F5. El motor ya parsea el
    // JSON, gestiona el guard de re-entrada y re-sincroniza el present tras el render.
    apply: (cfg) => {
        // Un preview de plantilla activo debe descartarse ANTES de aplicar: si quedara
        // vivo, un Escape/Cancelar posterior resucitaría el estado pre-preview por
        // encima del estado deshecho (su restore queda sobrescrito por applyFullConfig).
        if (
            typeof _templatePreviewActive !== 'undefined' &&
            _templatePreviewActive &&
            typeof cancelTemplatePreview === 'function'
        ) {
            cancelTemplatePreview();
        }
        // El undo sustituye cualquier draft de panel pendiente: limpiar el snapshot
        // global para que un Cancelar posterior no resucite un estado ya superado.
        if (typeof clearGlobalSnapshot === 'function') clearGlobalSnapshot();
        if (typeof applyFullConfig === 'function') applyFullConfig(cfg);
        if (typeof savePostalConfigToStorage === 'function') savePostalConfigToStorage();
        // Si hay un panel abierto, re-tomar el snapshot draft sobre el estado recién
        // aplicado — así su Cancelar sigue revirtiendo los cambios posteriores al undo.
        if (PostalPanelStore.get() && typeof takeGlobalSnapshot === 'function') {
            takeGlobalSnapshot();
        }
    },

    onChange: _updateButtons,
    cap: 30,
});

// Punto de commit del historial SIN window ni ciclo de imports: history importa config
// y se registra aquí (config no importa history). Los demás consumidores (init) importan
// el export normal.
registerHistoryHooks(PostalHistory);
