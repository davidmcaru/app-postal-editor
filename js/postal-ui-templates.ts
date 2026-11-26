import './templates/tpl-nat-h.js';
import './templates/tpl-via-h.js';
import './templates/tpl-est-h.js';
import './templates/tpl-nat-v.js';
import './templates/tpl-art-v.js';
import './templates/tpl-jap-v.js';
import './templates/tpl-jap-h.js';

import { CONFIG } from './postal-config.ts';
import { currentLanguage, setCurrentLanguage, applyAllStyles, applyPageConfig } from './postal-core.ts';
import { renderPostalContent } from './postal-sections.ts';
import { initDirectTextEditing } from './postal-sections-edit.ts';
import { _syncDesignPanelInputs } from './postal-ui-language.ts';
import {
    getTemplateMask,
    _updateDesignIndicator,
    updateLayerVisButtons,
    applyLayerOrder,
    updateLayerOrderUI,
    _templatePreviewActive,
    setTemplatePreviewActive,
    _templatePreviewLang,
    setTemplatePreviewLang,
    _templatePreviewId,
    setTemplatePreviewId,
    _templatePreviewSnapshot,
    setTemplatePreviewSnapshot,
} from './postal-ui.ts';
import { setStyle, applySvgConfig } from './postal-svg.ts';
import { stampJaSourceHashes } from './postal-translation.ts';
import { t } from './postal-i18n.ts';
import type { PostalSvgLayer, PostalDesignRef } from './postal-types.ts';

// Equivalencia tipográfica ES ↔ JA (por grupo del desplegable: simple, bold, a mano y otros).
// Se usa al trasladar el diseño de un idioma a otro para conservar el sistema de escritura
// (una fuente latina no renderiza japonés y viceversa).
const FONT_EQUIV: { es2ja: Record<string, string>; ja2es: Record<string, string> } = {
    ja2es: {},
    es2ja: {
        "'Noto Serif', serif": "'Noto Serif JP', serif",
        "'Merriweather', serif": "'Kaisei Decol', serif",
        "'Playfair Display', serif": "'Shippori Mincho', serif",
        "'Roboto', sans-serif": "'Zen Kaku Gothic New', sans-serif",
        "'Lato', sans-serif": "'Zen Kaku Gothic New', sans-serif",
        "'Open Sans', sans-serif": "'Zen Kaku Gothic New', sans-serif",
        "'Dancing Script', cursive": "'Yuji Syuku', serif",
        "'Indie Flower', cursive": "'Yuji Syuku', serif",
        "'Pacifico', cursive": "'Yuji Syuku', serif",
        "'Courier Prime', monospace": "'DotGothic16', sans-serif",
        "'Henny Penny', cursive": "'DotGothic16', sans-serif",
        "'Creepster', cursive": "'DotGothic16', sans-serif",
    },
};
// Hay seis letras japonesas para doce latinas: cada japonesa vuelve a UNA latina, la primera de su grupo
FONT_EQUIV.ja2es = {
    "'Noto Serif JP', serif": "'Noto Serif', serif",
    "'Kaisei Decol', serif": "'Merriweather', serif",
    "'Shippori Mincho', serif": "'Playfair Display', serif",
    "'Zen Kaku Gothic New', sans-serif": "'Lato', sans-serif",
    "'Yuji Syuku', serif": "'Indie Flower', cursive",
    "'DotGothic16', sans-serif": "'Courier Prime', monospace",
};

// Forma de una plantilla (data externa definida en los tpl-*.js): dinámica → any acotado.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type TemplateData = Record<string, any>;

// Devuelve la fuente equivalente en `toLang` ('ES'|'JA'); si no hay equivalencia, conserva la dada.
function equivalentFont(fontValue: string, toLang: string) {
    if (!fontValue) return fontValue;
    const map = toLang === 'JA' ? FONT_EQUIV.es2ja : FONT_EQUIV.ja2es;
    return map[fontValue] || fontValue;
}

// DATOS DE PLANTILLAS: repartidos en editor/js/templates/tpl-*.js (uno por grupo del
// panel), que rellenan window.POSTAL_TEMPLATES / window.POSTAL_TEMPLATE_META ANTES de
// este script. Aquí solo vive la LÓGICA (aplicar, panel, navegación…).
const TEMPLATES = (typeof window !== 'undefined' && window.POSTAL_TEMPLATES) || { ES: {}, JA: {} };

// Metadatos por plantilla (icono + grupo). El grupo NO depende del idioma:
//   códigos *-h (nat-h, via-h, fie-h, est-h, jap-h, ani-h) = folio horizontal;
//   códigos *-v (nat-v, via-v, art-v, jap-v) = folio vertical.
// META cubre TODAS las claves de TEMPLATES.ES (el idioma solo cambia etiquetas, no el grupo).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const _TEMPLATE_META_ALL: Record<string, any> = (typeof window !== 'undefined' && window.POSTAL_TEMPLATE_META) || {};

const TEMPLATE_META = {
    ES: _TEMPLATE_META_ALL,
    JA: _TEMPLATE_META_ALL,
};

/**
 * Re-aplica la plantilla actual en preview si hay una activa.
 * Usado cuando cambian las máscaras de "Qué aplicar".
 */
export function reapplyCurrentTemplate() {
    if (_templatePreviewActive && _templatePreviewLang && _templatePreviewId) {
        applyTemplate(_templatePreviewLang, _templatePreviewId);
    }
}

// Recorre las plantillas VISIBLES de la orientación activa, en el orden del panel,
// y las aplica en preview de forma reactiva. Se usa cuando el panel Plantillas está abierto.
function _visibleTemplateButtons() {
    const panel = document.getElementById('postal-panel-plantillas');
    if (!panel) return [];
    const btns: HTMLElement[] = [];
    panel.querySelectorAll<HTMLElement>('.gallery-group[data-orientation]').forEach((g) => {
        if (g.style.display === 'none') return; // grupo de la otra orientación (oculto por el toggle)
        g.querySelectorAll<HTMLElement>('.template-btn[data-tpl]').forEach((b) => {
            if (b.offsetParent !== null) btns.push(b); // visible (grupo expandido)
        });
    });
    return btns;
}

export function highlightTemplateButton(btn: HTMLElement | null) {
    const panel = document.getElementById('postal-panel-plantillas');
    if (!panel) return;
    panel.querySelectorAll('.template-btn.is-current').forEach((b) => {
        b.classList.remove('is-current');
        b.removeAttribute('aria-current');
    });
    if (btn) {
        btn.classList.add('is-current');
        btn.setAttribute('aria-current', 'true');
        btn.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }
}

// dir: +1 siguiente, −1 anterior. Circular
export function navTemplate(dir: number) {
    const btns = _visibleTemplateButtons();
    if (!btns.length) return;
    let idx = -1;
    if (typeof _templatePreviewId !== 'undefined' && _templatePreviewId) {
        idx = btns.findIndex((b) => b.dataset.tpl === _templatePreviewId);
    }
    if (idx < 0) {
        const cur = document.querySelector<HTMLElement>('#postal-panel-plantillas .template-btn.is-current');
        if (cur) idx = btns.indexOf(cur);
    }
    let next = idx < 0 ? (dir > 0 ? 0 : btns.length - 1) : idx + dir;
    if (next < 0) next = btns.length - 1;
    if (next >= btns.length) next = 0;
    const btn = btns[next];
    if (!btn) return;
    if (typeof applyTemplate === 'function') applyTemplate(btn.dataset.tplLang || '', btn.dataset.tpl || '');
    highlightTemplateButton(btn);
    // Foco real SOLO en la ruta de teclado: el lector de pantalla anuncia la plantilla
    // resaltada (label + aria-current). preventScroll obligatorio: highlightTemplateButton
    // ya posiciona con scrollIntoView({block:'nearest'}) — sin él, doble scroll con saltos.
    if (typeof btn.focus === 'function') btn.focus({ preventScroll: true });
}

/**
 * Aplica una plantilla predefinida como PREVIEW.
 * No pide confirmación: muestra los cambios y activa botones ✖/✔.
 */
export async function applyTemplate(lang: string, templateId: string) {
    const langUpper = lang.toUpperCase() as 'ES' | 'JA';
    const tpl = TEMPLATES[langUpper] && TEMPLATES[langUpper][templateId];
    if (!tpl || !CONFIG[langUpper]) return;

    // Capa/galería que el usuario tiene seleccionada AHORA (antes de restaurar el snapshot).
    const activeGallery = CONFIG.currentGallery || CONFIG[langUpper].currentGallery || 2;

    // Snapshot de AMBOS idiomas (la plantilla se aplica a los dos → Cancelar restaura los dos).
    if (!_templatePreviewActive) {
        setTemplatePreviewSnapshot({
            ES: CONFIG.ES ? JSON.parse(JSON.stringify(CONFIG.ES)) : null,
            JA: CONFIG.JA ? JSON.parse(JSON.stringify(CONFIG.JA)) : null,
        });
        setTemplatePreviewActive(true);
    } else {
        // Ya hay preview: restaurar antes de aplicar otra plantilla
        _restoreFromSnapshot();
    }

    // ⚠️ Reaplicar la capa activa: el snapshot restaurado pudo revertir currentGallery
    CONFIG.currentGallery = activeGallery;
    CONFIG[langUpper].currentGallery = activeGallery;

    setTemplatePreviewLang(langUpper);
    setTemplatePreviewId(templateId);

    // Aplicar a AMBOS idiomas, cada uno con su propia versión (texto/tipografía/tamaños
    // autorados por idioma). El idioma activo se aplica el ÚLTIMO, para que el panel de diseño
    // y la página visible queden sincronizados con él.
    const otherLang: 'ES' | 'JA' = langUpper === 'ES' ? 'JA' : 'ES';
    const otherTpl = TEMPLATES[otherLang] && TEMPLATES[otherLang][templateId];
    if (otherTpl && CONFIG[otherLang]) {
        CONFIG[otherLang].currentGallery = activeGallery;
        _applyTemplateToConfig(otherLang, otherTpl);
    }
    _applyTemplateToConfig(langUpper, tpl);

    // Sincronía del japonés tras aplicar la plantilla:
    //  · Si la plantilla trae JA autorado (TEMPLATES.JA[id]) → se aplicó a CONFIG.JA y va
    //    emparejado con el ES → sellar para conservarlo (solo se retraduce lo que edites en ES).
    //  · Si NO trae JA (la mayoría del catálogo: solo nat-h/via-h traen JA autorado) → el
    //    japonés queda derivado del nuevo ES → invalidar los hashes para que al pasar a JA
    //    se retraduzca TODO desde ese ES.
    const _tplHasJa = !!(TEMPLATES.JA && TEMPLATES.JA[templateId]);
    if (_tplHasJa && typeof stampJaSourceHashes === 'function') {
        stampJaSourceHashes();
    } else {
        (CONFIG.JA && CONFIG.JA.sections ? CONFIG.JA.sections : []).forEach((s) => {
            if (s) delete s._srcEs;
        });
        // Plantilla solo-ES → propagar el DISEÑO compartido (colores/líneas) a JA y SEMBRAR su
        // Config/Textos desde ES (para que JA no salga en defaults). JA queda independiente después.
        if (langUpper === 'ES' && CONFIG.ES && CONFIG.JA) {
            const es = CONFIG.ES;
            const ja = CONFIG.JA;
            ja.colors = JSON.parse(JSON.stringify(es.colors)); // diseño compartido
            ja.lines = JSON.parse(JSON.stringify(es.lines));
            ja.spacing = JSON.parse(JSON.stringify(es.spacing)); // siembra config
            ja.fontSize = JSON.parse(JSON.stringify(es.fontSize)); // siembra textos
            ja.fontFamily = typeof equivalentFont === 'function' ? equivalentFont(es.fontFamily, 'JA') : es.fontFamily;
            (['marginTop', 'marginBottom', 'marginLeft', 'marginRight'] as const).forEach((k) => {
                ja.page[k] = es.page[k];
            });
            // Volcar a los inputs JA y REPINTAR el DOM japonés YA (aunque esté oculto): si no,
            // el JA se queda con los colores viejos hasta que un reconcile lo repinte al cambiar
            // de idioma (y si la traducción por red tarda, se ve descolgado).
            if (typeof _syncDesignPanelInputs === 'function') _syncDesignPanelInputs('JA');
            if (typeof applyAllStyles === 'function') applyAllStyles('JA');
        }
    }

    _showPreviewButtons(true);

    if (typeof _updateDesignIndicator === 'function') _updateDesignIndicator();
}

// Aplica los parámetros de una capa (esquema `layers` de la plantilla) a un objeto svgN de CONFIG.
// La plantilla expresa la opacidad como VISIBLE (0–100); CONFIG guarda TRANSPARENCIA (100 - visible).
function applyTemplateLayerParams(
    target: PostalSvgLayer | null | undefined,
    src:
        | { scale?: number; posX?: number; posY?: number; rotation?: number; opacity?: number; flipH?: boolean }
        | null
        | undefined
) {
    if (!target || !src) return;
    if (src.scale !== undefined) target.scale = src.scale;
    if (src.posX !== undefined) target.posX = src.posX;
    if (src.posY !== undefined) target.posY = src.posY;
    if (src.rotation !== undefined) target.rotation = src.rotation;
    if (src.opacity !== undefined) target.opacity = 100 - src.opacity;
    target.flipH = !!src.flipH; // por defecto sin invertir; una plantilla puede pedir flip explícito
}

/**
 * Aplica los valores de una plantilla a CONFIG[lang] y renderiza.
 * Respeta la máscara de aplicación: solo aplica las secciones activas.
 */
function _applyTemplateToConfig(langUpper: 'ES' | 'JA', tpl: TemplateData) {
    const C = CONFIG[langUpper];
    const mask =
        typeof getTemplateMask === 'function'
            ? getTemplateMask()
            : { config: true, textos: true, diseno: true, galeria: true, editar: true };

    if (mask.config) {
        if (tpl.page) {
            C.page = { ...C.page, ...JSON.parse(JSON.stringify(tpl.page)) };
            // Las plantillas expresan el filtro con el campo único legado (page.imageFilter).
            // Que ese gane sobre cualquier filtro por capa previo → se reparte a ambas capas.
            if (typeof tpl.page.imageFilter === 'string') {
                delete C.page.imageFilter1;
                delete C.page.imageFilter2;
            }
        }
        if (tpl.spacing) C.spacing = JSON.parse(JSON.stringify(tpl.spacing));
    }
    if (mask.textos) {
        if (tpl.fontSize) C.fontSize = JSON.parse(JSON.stringify(tpl.fontSize));
        if (tpl.fontFamily) C.fontFamily = tpl.fontFamily;
    }
    if (mask.diseno) {
        if (tpl.colors) C.colors = JSON.parse(JSON.stringify(tpl.colors));
        if (tpl.lines) C.lines = JSON.parse(JSON.stringify(tpl.lines));
    }

    const tplGallery = CONFIG[langUpper]?.currentGallery || CONFIG.currentGallery || 2;

    const applyGalleryDesign = (galleryNum: number, designId: string) => {
        if (!designId) return;
        C['currentDesign' + galleryNum] = { id: designId, gallery: galleryNum };
        const savedGallery = CONFIG.currentGallery;
        const savedLangGallery = C.currentGallery;
        const savedLang = currentLanguage;

        CONFIG.currentGallery = galleryNum;
        C.currentGallery = galleryNum;
        setCurrentLanguage(langUpper.toLowerCase());

        if (typeof setStyle === 'function') setStyle(designId);

        CONFIG.currentGallery = savedGallery;
        C.currentGallery = savedLangGallery;
        setCurrentLanguage(savedLang);
    };

    if (mask.galeria) {
        if (tplGallery === 1) {
            applyGalleryDesign(2, tpl.gallery2);
            applyGalleryDesign(1, tpl.gallery1);
        } else {
            applyGalleryDesign(1, tpl.gallery1);
            applyGalleryDesign(2, tpl.gallery2);
        }

        // Sincronizar capas en TODOS los idiomas.
        // Esquema `layers`: visibilidad + transform + opacidad + orden explícitos (permite 1 capa,
        // 2 capas u overlap). LEGADO (sin `layers`): se muestra solo la capa activa.
        const L = tpl.layers;
        (['ES', 'JA'] as const).forEach((lang) => {
            const conf = CONFIG[lang];
            if (!conf) return;
            if (!conf.svg1) conf.svg1 = {} as PostalSvgLayer;
            if (!conf.svg2) conf.svg2 = {} as PostalSvgLayer;
            if (L) {
                const show1 = L.show1 !== undefined ? L.show1 : !!tpl.gallery1;
                const show2 = L.show2 !== undefined ? L.show2 : !!tpl.gallery2;
                conf.svg1.hidden = !show1;
                conf.svg2.hidden = !show2;
                applyTemplateLayerParams(conf.svg1, L.svg1);
                applyTemplateLayerParams(conf.svg2, L.svg2);
                if (L.order) CONFIG.layersSwapped = L.order === 'swapped';
            } else {
                conf.svg1.hidden = tplGallery !== 1;
                conf.svg2.hidden = tplGallery !== 2;
            }
            if (lang !== langUpper) {
                const d1 = document.getElementById('decorationAreaG1' + lang);
                if (d1) d1.style.display = conf.svg1.hidden ? 'none' : '';
                const d2 = document.getElementById('decorationAreaG2' + lang);
                if (d2) d2.style.display = conf.svg2.hidden ? 'none' : '';
            }
        });

        if (typeof updateLayerVisButtons === 'function') updateLayerVisButtons();
        if (L && typeof applyLayerOrder === 'function') applyLayerOrder();
        if (L && typeof updateLayerOrderUI === 'function') updateLayerOrderUI();
    }

    if (mask.editar && tpl.sections) {
        C.sections = JSON.parse(JSON.stringify(tpl.sections));
        if (typeof renderPostalContent === 'function') renderPostalContent(langUpper);
    }

    if (typeof _syncDesignPanelInputs === 'function') _syncDesignPanelInputs(langUpper);
    if (typeof applyAllStyles === 'function') applyAllStyles(langUpper);
    if (typeof applyPageConfig === 'function') applyPageConfig(langUpper);

    if (typeof applySvgConfig === 'function') applySvgConfig(langUpper);
}

function _restoreFromSnapshot() {
    const snapshot = _templatePreviewSnapshot;
    if (!snapshot) return;

    (['ES', 'JA'] as const).forEach((lang) => {
        const snap = snapshot[lang];
        const C = CONFIG[lang];
        if (!snap || !C) return;

        Object.keys(snap).forEach((key) => {
            C[key] = JSON.parse(JSON.stringify(snap[key]));
        });

        for (const gNum of [1, 2]) {
            const dData = C['currentDesign' + gNum] as PostalDesignRef | undefined;
            if (dData && dData.id) {
                const savedGallery = CONFIG.currentGallery;
                const savedLangGallery = C.currentGallery;
                const savedLang = currentLanguage;
                CONFIG.currentGallery = gNum;
                C.currentGallery = gNum;
                setCurrentLanguage(lang.toLowerCase());
                if (typeof setStyle === 'function') setStyle(dData.id);
                CONFIG.currentGallery = savedGallery;
                C.currentGallery = savedLangGallery;
                setCurrentLanguage(savedLang);
            }
        }

        if (typeof renderPostalContent === 'function') renderPostalContent(lang);
        // OBLIGATORIO tras cada renderPostalContent: re-cablear contenteditable/listeners
        // de los nodos recién creados (si no, la edición de texto deja de funcionar).
        if (typeof initDirectTextEditing === 'function') initDirectTextEditing(lang);
        if (typeof _syncDesignPanelInputs === 'function') _syncDesignPanelInputs(lang);
        if (typeof applyAllStyles === 'function') applyAllStyles(lang);
        if (typeof applyPageConfig === 'function') applyPageConfig(lang);
    });
}

export function _showPreviewButtons(show: boolean) {
    document.querySelectorAll('.tpl-preview-btn').forEach((btn) => {
        btn.classList.toggle('visible', show);
    });
}

/**
 * Genera los botones del panel Plantillas (el idioma no cambia el catálogo: ver abajo).
 * Lee TEMPLATE_META para icono y grupo; TEMPLATES para datos.
 */
export function generateTemplatesPanel(_lang: string) {
    // El panel se construye SIEMPRE desde TEMPLATES.ES (catálogo completo, ~84 plantillas;
    // TEMPLATES.JA solo contiene las que tienen japonés autorado — hoy nat-h y via-h — y en JA
    // mostraría solo esas). El idioma activo solo cambia la etiqueta (vía t() de postal-i18n sobre
    // los data-i18n "tpl_<id>"). data-tpl-lang="ES" para que applyTemplate resuelva por
    // TEMPLATES.ES[id]; el JA autorado se aplica dentro de applyTemplate vía otherTpl.
    const templates: TemplateData = (typeof TEMPLATES !== 'undefined' && TEMPLATES.ES) || {};
    const meta: TemplateData = (typeof TEMPLATE_META !== 'undefined' && TEMPLATE_META.ES) || {};
    if (!Object.keys(templates).length) return;

    const panel = document.getElementById('postal-panel-plantillas');
    if (!panel) return;
    const els: Record<string, HTMLElement> = {};
    panel.querySelectorAll<HTMLElement>('[data-tpl-group]').forEach((el) => {
        const g = el.dataset.tplGroup;
        if (g) els[g] = el;
        el.innerHTML = '';
    });
    if (!Object.keys(els).length) return;

    const html: Record<string, string> = {};
    Object.entries(templates).forEach(([key, tpl]) => {
        const m = meta[key] || {};
        const icon = m.icon || '📋';
        const group = m.group;
        if (!els[group]) return; // sin rejilla para ese grupo → se ignora
        const label = tpl.label || key;
        const i18nKey = 'tpl_' + key;
        let translatedLabel = label;
        if (t) {
            const tr = t(i18nKey);
            if (tr !== i18nKey) translatedLabel = tr;
        }
        html[group] =
            (html[group] || '') +
            `<button class="template-btn" data-action="apply-template" data-tpl-lang="ES" data-tpl="${key}" title="${translatedLabel}" data-i18n-title="${i18nKey}">` +
            `<span class="template-icon">${icon}</span>` +
            `<span class="template-label" data-i18n="${i18nKey}">${translatedLabel}</span>` +
            `</button>`;
    });

    Object.keys(html).forEach((g) => {
        const el = els[g];
        if (el) el.innerHTML = html[g] ?? '';
    });
}

export function cancelTemplatePreview() {
    if (!_templatePreviewActive || !_templatePreviewLang) return;
    _restoreFromSnapshot();
    setTemplatePreviewActive(false);
    setTemplatePreviewSnapshot(null);
    setTemplatePreviewLang(null);
    setTemplatePreviewId(null);
    _showPreviewButtons(false);

    if (typeof _updateDesignIndicator === 'function') _updateDesignIndicator();
}

/**
 * Confirma el preview: muestra diálogo de confirmación.
 * Si acepta, mantiene los cambios. Si rechaza, restaura.
 */
export async function confirmTemplatePreview() {
    if (!_templatePreviewActive || !_templatePreviewLang || !_templatePreviewId) return;

    // Aceptado: mantener cambios, limpiar estado de preview
    setTemplatePreviewActive(false);
    setTemplatePreviewSnapshot(null);
    setTemplatePreviewLang(null);
    setTemplatePreviewId(null);
    _showPreviewButtons(false);
}
