import { enhanceAll, destroySelect } from '../components/widgets/searchable-select/searchable-select.ts';
import { PostalBp } from './postal-bp.ts';
import { t } from './postal-i18n.ts';

const SELECTOR = 'select.postal-ss';

export function initPostalSearchableSelects() {
    enhanceAll(SELECTOR, {
        t,
        searchPlaceholder: t ? t('searchFont') : 'Buscar tipografía…',
        // ⚠️ Por --bp y no por innerWidth, que es la regla del proyecto ('t'/'m' = ≤1024px)
        isMobile: () => PostalBp.get() !== 'd',
        syncEventName: 'postal-ss:sync',
    });
}

export function rebuildPostalSelects() {
    document.querySelectorAll<HTMLSelectElement>(SELECTOR).forEach((select) => destroySelect(select));
    initPostalSearchableSelects();
}

// Refresca el display de un select tras asignar su .value por código.
// No-op seguro si el elemento no es un .postal-ss mejorado.
export function refreshPostalSelect(el: Element | null) {
    if (el && el.tagName === 'SELECT' && el.classList.contains('postal-ss')) {
        el.dispatchEvent(new CustomEvent('postal-ss:sync'));
    }
}
