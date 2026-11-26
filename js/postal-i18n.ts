import es from '../i18n/es.json';
import ja from '../i18n/ja.json';
import { createI18n } from '../components/features/i18n/i18n.ts';
import { currentLanguage } from './postal-core.ts';
import { _updateDesignIndicator } from './postal-ui.ts';
import { rebuildPostalSelects } from './postal-searchable-select.ts';

const i18n = createI18n({
    dicts: { ES: es, JA: ja },
    getLang: () => (currentLanguage ? currentLanguage.toUpperCase() : 'ES'),
    fallbackLang: 'ES',
});

// Dropdowns y nombres de diseño van sin data-i18n: se rehacen aquí, ya en runtime (el ciclo de imports no muerde).
i18n.onApplied(() => {
    if (rebuildPostalSelects) rebuildPostalSelects();
    if (typeof _updateDesignIndicator === 'function') _updateDesignIndicator();
});

/** Traducción de una clave al idioma activo (`currentLanguage`); fallback ES → la propia clave. */
export function t(key: string, vars?: Record<string, string | number>): string {
    return i18n.t(key, vars);
}

/**
 * Aplica las traducciones a los `[data-i18n*]` del editor. `lang` fuerza el idioma
 * (postal lo pasa ya en mayúsculas: `'ES'` | `'JA'`) para no depender del momento en que
 * se actualiza `currentLanguage`.
 */
export function translateEditorUI(lang: string): void {
    i18n.apply(lang);
}
