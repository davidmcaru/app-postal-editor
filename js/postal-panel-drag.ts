import { PostalBp } from './postal-bp.ts';
import { PostalPanelStore } from './postal-ui.ts';
import { t } from './postal-i18n.ts';
import { initPanelSheet } from '../components/widgets/panel-sheet/panel-sheet.ts';

const PANEL_IDS = [
    'designGalleryPanel',
    'postal-panel-config',
    'postal-panel-texto',
    'postal-panel-imagen',
    'postal-panel-plantillas',
    'postal-panel-guardados',
    'postal-panel-mas',
];

function start(): void {
    initPanelSheet({
        panelIds: PANEL_IDS,
        isOpen: (p) => p.classList.contains('is-active') || p.classList.contains('active'),
        subscribe: (cb) => PostalPanelStore.subscribe(cb),
        isMobile: () => PostalBp.isMobile(),
        handleLabel: () => t('ariaSheetHandle'),
        pinnedTop: '.postal-panel__header, .edt-saved-topbar',
        pinnedBottom: '.postal-panel__footer, .postal-panel__reset-row',
        ownScroller: '.gallery-scrollable-area, .postal-panel__body, .edt-saved-grid',
        // Skin propio de postal (postal-topbar.css) → sin cambios de CSS al migrar.
        classes: {
            handle: 'postal-panel__drag-handle',
            handleBar: 'postal-panel__drag-handle-bar',
            body: 'postal-panel__drag-body',
        },
    });
}

if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start, { once: true });
    } else {
        start();
    }
}
