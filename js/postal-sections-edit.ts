import { CONFIG, savePostalConfigToStorage } from './postal-config.ts';
import {
    sanitizeRichText,
    applySectionBold,
    assignSectionLabels,
    clearSectionLabels,
    renderPostalContent,
    _cancellingEdits,
    setCancellingEdits,
} from './postal-sections.ts';
import { addInlineCRUD, removeInlineCRUD, syncTopbarEditButtons } from './postal-sections-inline.ts';
import { applyAllStyles } from './postal-core.ts';
import { updateDecoActiveClass, setEditSubMode, restoreDesignOpacity, editSubMode } from './postal-ui.ts';
import { setStyle, applySvgConfig, getImagePath } from './postal-svg.ts';
import { createFloatingFormatToolbar } from '../components/widgets/floating-format-toolbar/floating-format-toolbar.ts';
import { t } from './postal-i18n.ts';
import type { PostalSection, PostalSvgLayer, PostalDesignRef, PostalLangConfig } from './postal-types.ts';

interface PostalSvgLangSnapshot {
    svg1: PostalSvgLayer;
    svg2: PostalSvgLayer;
    currentDesign1: PostalDesignRef;
    currentDesign2: PostalDesignRef;
    currentDesign: PostalDesignRef;
}
interface PostalSvgSnapshot {
    currentGallery: number;
    ES?: PostalSvgLangSnapshot;
    JA?: PostalSvgLangSnapshot;
}
interface PostalEditState {
    editing: boolean;
    snapshot: PostalSection[] | null;
    svgSnapshot?: PostalSvgSnapshot | null;
}

// Estado de composición IME (japonés): true mientras el usuario compone kana→kanji.
// Compartido por blur/keydown/selectionchange para no cortar ni guardar texto sin confirmar.
let _isComposing = false;

// ⚠️ Se lee el font-weight COMPUTADO, no las etiquetas: la negrita base viene de section.bold como
// style inline, y al quitarla la toolbar el navegador la expresa con un span que sanitizeRichText
// borra — con lo que la negrita «volvía» en el siguiente re-render.
// Todo en negrita → section.bold = true sin tags; nada o parcial → false y los tramos van en <b>.
// Devuelve null si la sección no está en el DOM o no tiene texto: entonces NO se toca el estado
function _syncSectionBoldFromDom(langUpper: string, index: number): string[] | null {
    const section = (CONFIG[langUpper] as PostalLangConfig | undefined)?.sections?.[index];
    const page = document.getElementById('page' + langUpper);
    const wrapper = page?.querySelector(`[data-section-index="${index}"]`);
    if (!section || !wrapper) return null;

    // Solo las líneas de texto de la sección (los overlays CRUD son button/svg, no entran)
    const lineEls = Array.from(wrapper.querySelectorAll('h1, h3, p'));
    if (!lineEls.length) return null;

    const isBoldNode = (textNode: Node) => {
        const el = textNode.parentElement;
        if (!el) return false;
        const w = getComputedStyle(el).fontWeight;
        const n = parseInt(w, 10);
        return Number.isNaN(n) ? /bold/i.test(w) : n >= 600;
    };

    const textNodes: Node[] = [];
    lineEls.forEach((el) => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let node: Node | null;
        while ((node = walker.nextNode())) {
            if ((node.textContent || '').trim()) textNodes.push(node);
        }
    });
    if (!textNodes.length) return null;

    const allBold = textNodes.every(isBoldNode);
    section.bold = allBold;

    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const serialize = (node: Node): string => {
        let out = '';
        node.childNodes.forEach((child) => {
            if (child.nodeType === Node.TEXT_NODE) {
                const raw = child.textContent || '';
                if (!raw) return;
                out += !allBold && raw.trim() && isBoldNode(child) ? `<b>${esc(raw)}</b>` : esc(raw);
            } else if (child.nodeType === Node.ELEMENT_NODE) {
                const inner = serialize(child);
                const tag = (child as Element).tagName;
                if (tag === 'I' || tag === 'EM') out += `<i>${inner}</i>`;
                else if (tag === 'U') out += `<u>${inner}</u>`;
                // B/STRONG/SPAN…: la negrita ya va re-expresada por nodo de texto
                else out += inner;
            }
        });
        return out;
    };

    return lineEls.map(serialize);
}

/**
 * Configura contenteditable en los elementos de texto de la postal
 * y sincroniza con los inputs del editor.
 */
export function initDirectTextEditing(lang: string) {
    const langUpper = lang.toUpperCase();
    const sections = (CONFIG[langUpper] as PostalLangConfig | undefined)?.sections;
    const page = document.getElementById('page' + langUpper);
    if (!page || !sections) return;

    sections.forEach((section, index) => {
        const wrapper = page.querySelector(`[data-section-index="${index}"]`);
        if (!wrapper) return;

        const textElements = wrapper.querySelectorAll<HTMLElement>('h1, h3, p');

        textElements.forEach((element, lineIndex) => {
            if (!element) return;

            // Marcar el atributo contenteditable, pero su valor depende del MODO EDICIÓN:
            // solo es editable si el idioma está en edición (se entra vía panel "Textos").
            // initDirectTextEditing se re-llama tras re-renders/traducción, así que NO debe
            // forzar 'true' siempre (si no, la postal quedaría editable sin entrar a Textos).
            element.setAttribute(
                'contenteditable',
                typeof isEditing === 'function' && isEditing(langUpper) ? 'true' : 'false'
            );
            element.setAttribute('spellcheck', 'false');

            // ⚠️ Lo llaman blur Y compositionend: sin el segundo, un IME pierde lo último tecleado
            const commitEdit = () => {
                // Persistir el estado de negrita ANTES de sanear: recalcula section.bold desde
                // el DOM y re-expresa los tramos en negrita como <b> (ver _syncSectionBoldFromDom).
                const normalized = _syncSectionBoldFromDom(langUpper, index);
                if (section.type === 'signature' && Array.isArray(section.content)) {
                    const sigContent = section.content;
                    if (normalized) {
                        normalized.forEach((html, i) => {
                            if (i < sigContent.length) sigContent[i] = sanitizeRichText(html);
                        });
                    } else {
                        sigContent[lineIndex] = sanitizeRichText(element.innerHTML);
                    }
                    // Marcar línea editada para traducción ES → JA
                    if (!section._editedLines) section._editedLines = new Set();
                    section._editedLines.add(lineIndex);
                } else {
                    section.content = sanitizeRichText((normalized ? normalized[0] : element.innerHTML) as string);
                    // Marcar como editada para traducción ES → JA
                    section._edited = true;
                }
                // Dejar el estilo base coherente con el section.bold recalculado (el próximo
                // render reconstruye desde CONFIG; el DOM debe reflejarlo ya).
                if (normalized) applySectionBold(langUpper, index);
            };

            // IME japonés: trackear la composición kana→kanji.
            element.addEventListener('compositionstart', () => {
                _isComposing = true;
            });
            element.addEventListener('compositionend', () => {
                _isComposing = false;
                // El texto ya está confirmado tras la conversión: guardarlo
                // (cubre el caso en que el blur ocurrió durante la composición).
                if (!_cancellingEdits) commitEdit();
            });

            // Guardar cambios al perder foco (sincronizar directamente con CONFIG).
            element.addEventListener('blur', () => {
                // No guardar si cancelamos (race blur→cancel) ni durante una composición IME
                // (el texto aún no está confirmado — sería romaji/kana intermedio).
                if (_cancellingEdits || _isComposing) return;
                commitEdit();
            });

            // Enter sale de edición (no soportamos saltos de línea). PERO durante una
            // composición IME, Enter CONFIRMA el candidato kanji: no interceptarlo.
            element.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
                    e.preventDefault();
                    element.blur();
                }
            });

            // Pegado SEGURO: saneamos SIEMPRE el HTML del portapapeles antes de
            // insertarlo (evita <b onmouseover=…>, <img onerror=…>, style, etc. que el navegador
            // insertaría tal cual). HTML → sanitizeRichText + insertHTML (coherente con el
            // bold/italic vía execCommand); texto plano → insertText (se escapa solo).
            element.addEventListener('paste', (e) => {
                e.preventDefault();
                const cd = e.clipboardData || window.clipboardData;
                if (!cd) return;
                const html = cd.getData('text/html');
                if (html) {
                    document.execCommand('insertHTML', false, sanitizeRichText(html));
                } else {
                    document.execCommand('insertText', false, cd.getData('text/plain') || '');
                }
            });
        });
    });
}

// MINI-TOOLBAR FLOTANTE (Negrita/Cursiva/Subrayado) — componente compartido: trae
// guard de composición IME propio, teardown por AbortController y styleWithCSS=false
// → produce <b>/<i>/<u> semánticos (compatibles con sanitizeRichText y
// _syncSectionBoldFromDom). Se activa una vez (always-on): solo se muestra si hay
// selección dentro de un [contenteditable]. El guard _isComposing local NO sobra: lo
// usa el commit en blur, no solo la toolbar. CSS: floating-format-toolbar.css
// (enlazado en postal-head.html).
// labels es un getter: se lee al mostrarse la barra, no al cargar, cuando el ciclo con postal-i18n aún no le da t
createFloatingFormatToolbar({
    labels: () => ({
        toolbar: t('fmtToolbar'),
        bold: t('fmtBold'),
        italic: t('fmtItalic'),
        underline: t('fmtUnderline'),
    }),
}).activate();

export function refreshAfterSectionChange(lang: string) {
    const langUpper = lang.toUpperCase();

    renderPostalContent(langUpper);
    initDirectTextEditing(langUpper);

    if (isEditing(langUpper)) {
        setContentEditable(langUpper, true);
        addInlineCRUD(langUpper);
    } else {
        setContentEditable(langUpper, false);
    }

    applyAllStyles(langUpper);
}

const _editState: { ES: PostalEditState; JA: PostalEditState } = {
    JA: { editing: false, snapshot: null },
    ES: { editing: false, snapshot: null },
};

/**
 * Inicializa el estado de edición para un idioma.
 * Empieza en modo vista (contenteditable deshabilitado).
 */
export function initEditMode(lang: string) {
    const langUpper = lang.toUpperCase();
    _editState[langUpper as 'ES' | 'JA'] = { editing: false, snapshot: null, svgSnapshot: null };
    setContentEditable(langUpper, false);
}

export function enterEditMode(lang: string) {
    const langUpper = lang.toUpperCase();
    _editState[langUpper as 'ES' | 'JA'].editing = true;
    _editState[langUpper as 'ES' | 'JA'].snapshot = JSON.parse(
        JSON.stringify((CONFIG[langUpper] as PostalLangConfig).sections)
    );

    // Snapshot de estado SVG (diseños e imágenes) para poder revertir al cancelar.
    // BILINGÜE: los updateSvg*/setStyle escriben en AMBOS idiomas, así que revertir solo
    // el idioma en edición dejaría ES y JA desincronizados.
    const _svgSnap: PostalSvgSnapshot = { currentGallery: CONFIG.currentGallery };
    (['ES', 'JA'] as const).forEach((l) => {
        if (!CONFIG[l]) return;
        _svgSnap[l] = {
            svg1: JSON.parse(JSON.stringify(CONFIG[l].svg1 || {})),
            svg2: JSON.parse(JSON.stringify(CONFIG[l].svg2 || {})),
            currentDesign1: JSON.parse(JSON.stringify(CONFIG[l].currentDesign1 || {})),
            currentDesign2: JSON.parse(JSON.stringify(CONFIG[l].currentDesign2 || {})),
            currentDesign: JSON.parse(JSON.stringify(CONFIG[l].currentDesign || {})),
        };
    });
    _editState[langUpper as 'ES' | 'JA'].svgSnapshot = _svgSnap;

    assignSectionLabels(langUpper);

    // Aplicar sub-modo de edición (texto por defecto)
    if (typeof editSubMode !== 'undefined') {
        // Default
        setEditSubMode('text');
        try {
            const stored = localStorage.getItem('postalEditSubMode');
            if (stored === 'image' || stored === 'text') {
                setEditSubMode(stored);
            }
        } catch (_e) {}
    }
    const page = document.getElementById('page' + langUpper);
    if (page) {
        page.classList.add('edit-mode-text');
        page.classList.remove('edit-mode-image');
    }
    setContentEditable(langUpper, true);

    // Añadir overlays CRUD inline
    addInlineCRUD(langUpper);

    if (typeof updateDecoActiveClass === 'function') {
        updateDecoActiveClass(langUpper);
    }

    const submodeToggle = document.getElementById('editSubmodeToggle');
    if (submodeToggle) {
        submodeToggle.removeAttribute('hidden');
        submodeToggle.style.display = '';
    }
    const btnText = document.getElementById('btnSubmodeText');
    const btnImage = document.getElementById('btnSubmodeImage');
    if (btnText) btnText.classList.add('active');
    if (btnImage) btnImage.classList.remove('active');

    // Si el stored era 'image', activar modo imagen sin duplicar la setup base
    if (typeof editSubMode !== 'undefined' && editSubMode === 'image' && typeof setEditSubMode === 'function') {
        try {
            setEditSubMode('image');
        } catch (_e) {}
    } else {
        try {
            localStorage.setItem('postalEditSubMode', 'text');
        } catch (_e) {}
    }

    syncTopbarEditButtons();
}

export function saveEdits(lang: string) {
    const langUpper = lang.toUpperCase();

    try {
        if (typeof editSubMode !== 'undefined') localStorage.setItem('postalEditSubMode', editSubMode);
    } catch (_e) {}

    _editState[langUpper as 'ES' | 'JA'].editing = false;
    _editState[langUpper as 'ES' | 'JA'].snapshot = null;
    _editState[langUpper as 'ES' | 'JA'].svgSnapshot = null;

    clearSectionLabels(langUpper);

    if (typeof savePostalConfigToStorage === 'function') savePostalConfigToStorage();

    const page = document.getElementById('page' + langUpper);
    if (page) {
        page.classList.remove('edit-mode-text', 'edit-mode-image');
    }
    removeInlineCRUD(langUpper);
    setContentEditable(langUpper, false);

    document.querySelectorAll('.deco-container.deco-active').forEach((el) => el.classList.remove('deco-active'));

    if (typeof restoreDesignOpacity === 'function') restoreDesignOpacity(langUpper);

    const submodeToggle = document.getElementById('editSubmodeToggle');
    if (submodeToggle) {
        submodeToggle.setAttribute('hidden', '');
        submodeToggle.style.display = 'none';
    }

    syncTopbarEditButtons();

    const btnEdit = document.getElementById('btnEdit');
    if (btnEdit) {
        btnEdit.classList.add('save-success');
        setTimeout(() => btnEdit.classList.remove('save-success'), 1200);
    }

    // La traducción ES → JA NO ocurre al guardar, sino al cambiar de idioma
    // (reconcileJaFromEs, memoizado). Aquí solo limpiamos los flags transitorios de
    // edición del idioma guardado (si no, quedan pegados en CONFIG/localStorage).
    ((CONFIG[langUpper] as PostalLangConfig | undefined)?.sections || []).forEach((section) => {
        if (section && typeof section === 'object') {
            delete section._edited;
            delete section._editedLines;
        }
    });
}

export function cancelEdits(lang: string) {
    const langUpper = lang.toUpperCase();

    try {
        if (typeof editSubMode !== 'undefined') localStorage.setItem('postalEditSubMode', editSubMode);
    } catch (_e) {}

    // Activar flag para evitar que blur guarde durante la cancelación
    setCancellingEdits(true);

    if (_editState[langUpper as 'ES' | 'JA'].snapshot) {
        (CONFIG[langUpper] as PostalLangConfig).sections = JSON.parse(
            JSON.stringify(_editState[langUpper as 'ES' | 'JA'].snapshot)
        );
    }

    // Restaurar estado SVG (diseños e imágenes) desde snapshot — BILINGÜE: las
    // escrituras de la edición son duales, así que la reversión también.
    if (_editState[langUpper as 'ES' | 'JA'].svgSnapshot) {
        const snap = _editState[langUpper as 'ES' | 'JA'].svgSnapshot!;
        (['ES', 'JA'] as const).forEach((l) => {
            const s = snap[l];
            if (!s || !CONFIG[l]) return;
            CONFIG[l].svg1 = JSON.parse(JSON.stringify(s.svg1));
            CONFIG[l].svg2 = JSON.parse(JSON.stringify(s.svg2));
            CONFIG[l].currentDesign1 = JSON.parse(JSON.stringify(s.currentDesign1));
            CONFIG[l].currentDesign2 = JSON.parse(JSON.stringify(s.currentDesign2));
            CONFIG[l].currentDesign = JSON.parse(JSON.stringify(s.currentDesign));
        });
        CONFIG.currentGallery = snap.currentGallery;

        // Re-aplicar las imágenes de cada galería (solo si el diseño cambió). setStyle es
        // bilingüe: UNA pasada por galería con el diseño restaurado, preservando el alias
        // recién restaurado (setStyle lo sobrescribe en ambos idiomas).
        const _savedAliases: Record<string, PostalDesignRef> = {};
        (['ES', 'JA'] as const).forEach((l) => {
            if (CONFIG[l] && CONFIG[l].currentDesign) {
                _savedAliases[l] = JSON.parse(JSON.stringify(CONFIG[l].currentDesign));
            }
        });
        [1, 2].forEach((gNum) => {
            const designKey = 'currentDesign' + gNum;
            const designRef = (CONFIG[langUpper] as PostalLangConfig)[designKey] as PostalDesignRef | undefined;
            const snappedId = designRef && designRef.id;
            if (!snappedId) return;

            const decoArea = document.getElementById('decorationAreaG' + gNum + langUpper);
            const currentImg = decoArea && decoArea.querySelector('img');
            const alreadyCorrect =
                (snappedId === 'blank' && (!currentImg || !decoArea?.innerHTML.trim())) ||
                (currentImg &&
                    currentImg.src &&
                    typeof getImagePath === 'function' &&
                    currentImg.src.includes(snappedId));

            if (!alreadyCorrect) {
                const savedGallery = CONFIG.currentGallery;
                CONFIG.currentGallery = gNum;
                if (typeof setStyle === 'function') setStyle(snappedId);
                CONFIG.currentGallery = savedGallery;
            }
        });
        (['ES', 'JA'] as const).forEach((l) => {
            const alias = _savedAliases[l];
            if (alias && CONFIG[l]) CONFIG[l].currentDesign = alias;
        });

        // Re-aplicar transformaciones SVG en AMBOS idiomas (las escrituras revertidas
        // eran duales); la última llamada deja los inputs del panel con el idioma activo.
        if (typeof applySvgConfig === 'function') {
            applySvgConfig(langUpper === 'ES' ? 'JA' : 'ES');
            applySvgConfig(langUpper);
        }
    }

    _editState[langUpper as 'ES' | 'JA'].editing = false;
    _editState[langUpper as 'ES' | 'JA'].snapshot = null;
    _editState[langUpper as 'ES' | 'JA'].svgSnapshot = null;

    clearSectionLabels(langUpper);

    const page = document.getElementById('page' + langUpper);
    if (page) {
        page.classList.remove('edit-mode-text', 'edit-mode-image');
    }
    removeInlineCRUD(langUpper);

    document.querySelectorAll('.deco-container.deco-active').forEach((el) => el.classList.remove('deco-active'));

    if (typeof restoreDesignOpacity === 'function') restoreDesignOpacity(langUpper);

    renderPostalContent(langUpper);
    initDirectTextEditing(langUpper);
    setContentEditable(langUpper, false);
    applyAllStyles(langUpper);

    const submodeToggle = document.getElementById('editSubmodeToggle');
    if (submodeToggle) {
        submodeToggle.setAttribute('hidden', '');
        submodeToggle.style.display = 'none';
    }

    syncTopbarEditButtons();

    requestAnimationFrame(() => {
        setCancellingEdits(false);
    });
}

export function setContentEditable(lang: string, enabled: boolean) {
    const page = document.getElementById('page' + lang);
    if (!page) return;
    page.querySelectorAll<HTMLElement>('[contenteditable]').forEach((el) => {
        el.setAttribute('contenteditable', enabled ? 'true' : 'false');
        if (!enabled) el.style.cursor = '';
    });
}

export function isEditing(lang?: string) {
    return _editState[lang?.toUpperCase() as 'ES' | 'JA']?.editing || false;
}

export function cancelAllEditing() {
    ['JA', 'ES'].forEach((lang) => {
        if (isEditing(lang)) cancelEdits(lang);
    });
}
