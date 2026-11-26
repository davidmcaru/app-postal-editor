import { subscribeState } from './postal-state.ts';
import { syncConfigPanel, applyAllStyles, applyPageConfig, currentLanguage } from './postal-core.ts';
import { applySvgConfig } from './postal-svg.ts';
import { _rerenderFromConfig, _templatePreviewActive } from './postal-ui.ts';
import { getCurrentEditingLang } from './postal-sections-inline.ts';

// ⚠️ Anti-eco: sin el silenciado, un render propio dispara otro render
let _muted = false;

function _runMuted(fn: () => void) {
    _muted = true;
    try {
        fn();
    } finally {
        // El flush de postal-state es un microtask encolado DURANTE el render (en la
        // primera mutación) → se procesa antes que este unmute, con _muted aún true,
        // y el eco se descarta. Después, se reabre.
        queueMicrotask(() => {
            _muted = false;
        });
    }
}

export function renderFull() {
    _pendingDomains.clear();
    _runMuted(() => {
        _rerenderFromConfig();
    });
}

// Dominio → conjunto de idiomas afectados ('ES'/'JA'); 'svg' es global (capa activa).
const _pendingDomains = new Map(); // 'styles' | 'page' → Set<lang>; 'svg' → true

function _classify(path: string) {
    if (path === 'currentGallery' || path === 'layersSwapped' || path === 'svgOpacity') {
        return { domain: 'svg' };
    }
    const m = path.match(/^(ES|JA)\.(.+)$/);
    if (!m) return null; // defaultLanguage, _initialGallery, etc.: sin auto-render
    const lang = m[1]!;
    const sub = m[2]!;
    if (sub.startsWith('page.')) return { domain: 'page', lang };
    if (
        sub.startsWith('colors.') ||
        sub.startsWith('fontSize.') ||
        sub.startsWith('spacing.') ||
        sub.startsWith('lines.') ||
        sub === 'fontFamily'
    ) {
        return { domain: 'styles', lang };
    }
    if (
        sub.startsWith('svg1') ||
        sub.startsWith('svg2') ||
        sub.startsWith('currentDesign') ||
        sub === 'currentGallery'
    ) {
        return { domain: 'svg' };
    }
    // sections.* y demás: fuera del orgánico (ver cabecera)
    return null;
}

let _rafScheduled = false;

function _organicFlush() {
    _rafScheduled = false;
    if (!_pendingDomains.size) return;

    // Guardas: en edición inline, preview de plantilla o exportación NO se auto-repinta
    // (igual que hoy). El lote se descarta: esos flujos ya poseen su propio repintado.
    const editing = typeof getCurrentEditingLang === 'function' ? getCurrentEditingLang() : null;
    const exporting =
        typeof document !== 'undefined' && document.body && document.body.classList.contains('is-exporting');
    if (editing || _templatePreviewActive || exporting) {
        _pendingDomains.clear();
        return;
    }

    const domains = new Map(_pendingDomains);
    _pendingDomains.clear();

    _runMuted(() => {
        // Anti-clobber: los appliers leen los inputs de los paneles → fijarlos desde
        // CONFIG primero (mismo orden probado que _rerenderFromConfig).
        syncConfigPanel();
        const styles = domains.get('styles');
        if (styles) styles.forEach((lang: string) => applyAllStyles(lang));
        const page = domains.get('page');
        if (page) page.forEach((lang: string) => applyPageConfig(lang.toLowerCase()));
        if (domains.has('svg')) applySvgConfig(currentLanguage);
    });
}

subscribeState((changes) => {
    if (_muted) return; // eco de un render propio: descartar
    let scheduled = false;
    for (const c of changes) {
        const hit = _classify(c.path);
        if (!hit) continue;
        if (hit.domain === 'svg') {
            _pendingDomains.set('svg', true);
        } else {
            if (!_pendingDomains.has(hit.domain)) _pendingDomains.set(hit.domain, new Set());
            _pendingDomains.get(hit.domain).add(hit.lang);
        }
        scheduled = true;
    }
    if (scheduled && !_rafScheduled) {
        _rafScheduled = true;
        requestAnimationFrame(_organicFlush);
    }
});
