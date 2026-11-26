import { CONFIG, getPersistableConfig } from './postal-config.ts';
import { currentLanguage } from './postal-core.ts';
import { showCloneConfirm } from './postal-ui-language.ts';
import {
    ensureFontsLoaded,
    convertImagesToDataURIs,
    restoreOriginalImages,
    generateFontEmbedCSS,
} from './postal-export.ts';
import { t as tGlobal } from './postal-i18n.ts';
import { showToast } from './postal-toasts.ts';
import { postalLogger } from './postal-logger.ts';
import { PostalSaved } from './postal-saved.ts';
import { PostalShareCode } from './postal-share-code.ts';
import { stampJaSourceHashes, reconcileJaFromEs } from './postal-translation.ts';
import { toJpeg } from 'html-to-image';
import { sanitizeCodeInput } from '../components/features/utils/share-codec.ts';
import { uniqueName } from '../components/features/utils/saved-store.ts';
import { copyTextToClipboard } from '../components/core/utils/copy-to-clipboard.ts';
import { escapeHtml as esc } from '../components/core/utils/escape-html.ts';
import { freezeDraftFooter, initSavedReorder } from '../components/widgets/saved-panel/saved-panel.ts';
import type { PostalSection, PostalLangConfig, PostalDecodeResult } from './postal-types.ts';

const LIST_ID = 'postal-saved-list';

const t = (k: string, fb?: string): string => (typeof tGlobal === 'function' ? tGlobal(k) : fb || k);
const toast = (msg: string, type?: 'info' | 'success' | 'warning' | 'error', ms?: number) => {
    if (typeof showToast === 'function') showToast(msg, type, ms);
};

// Los códigos salen de parseShareCode (share-codec) y decodeAndSanitize: uno nuevo cae al aviso genérico.
const BAD_CODE_KEY: Record<string, string> = {
    formato: 'savedBadCodeFormat',
    version: 'savedBadCodeVersion',
    checksum: 'savedBadCodeChecksum',
    esquema: 'savedBadCodeSchema',
    excepcion: 'savedBadCodeRead',
};

function _toastBadCode(res: PostalDecodeResult) {
    postalLogger.warn('Código de postal rechazado:', res.error, res.detail || '');
    toast(t(BAD_CODE_KEY[res.error || ''] || 'savedBadCode', 'Código inválido'), 'error', 5000);
}

// Solo de esta sesión: sin resaltar su card, aplicar una guardada no da ninguna señal
let _appliedId: string | null = null;

function _titleFrom(langObj: PostalLangConfig | null | undefined) {
    try {
        const secs = (langObj && langObj.sections) || [];
        const title = secs.find((s) => s && s.type === 'title');
        let txt = title ? (Array.isArray(title.content) ? title.content.join(' ') : title.content) : '';
        txt = String(txt || '')
            .replace(/<[^>]*>/g, '')
            .trim();
        return txt.slice(0, 40);
    } catch (_e) {
        return '';
    }
}
// Nombre único a partir del título ES (para reconocerla rápido); añade (2), (3)… si repite.
// Sufijos: helper compartido (components/features/utils/saved-store.ts).
function _uniqueName(base: string | null | undefined) {
    const existing = (typeof PostalSaved !== 'undefined' ? PostalSaved.list() : []).map((x) => x && x.name);
    return uniqueName(base, existing, t('savedDefaultName', 'Postal'));
}
function _currentName() {
    const base = (typeof CONFIG !== 'undefined' && _titleFrom(CONFIG.ES)) || t('savedDefaultName', 'Postal');
    return _uniqueName(base);
}

// Identidad del diseño para deduplicar guardados: hash (djb2) del lado ES + partes compartidas
// (todo menos el JA, que es DERIVADO y cambia al visitar japonés). Las secciones ES se
// normalizan a los campos que definen el diseño (sin flags transitorios como _srcEs/_label).
function _designKey() {
    try {
        if (typeof getPersistableConfig !== 'function') return '';
        const cfg = getPersistableConfig();
        const pick: Record<string, unknown> = {};
        ['defaultLanguage', 'defaultStyle', 'svgOpacity', 'svgMode', 'currentGallery', 'layersSwapped'].forEach((k) => {
            if (cfg[k] !== undefined) pick[k] = cfg[k];
        });
        if (cfg.ES) {
            const es = JSON.parse(JSON.stringify(cfg.ES));
            if (Array.isArray(es.sections)) {
                es.sections = es.sections.map((s: PostalSection) => ({
                    type: s.type,
                    content: s.content,
                    visible: s.visible !== false,
                    bold: !!s.bold,
                    fixed: s.fixed,
                }));
            }
            pick.ES = es;
        }
        const str = JSON.stringify(pick);
        let h = 5381;
        for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
        return 'k' + h.toString(36);
    } catch (_e) {
        return '';
    }
}

// Miniatura best-effort: baja resolución, tier web y sin bloquear el guardado
// Captura la página del idioma ACTIVO (la visible). Esa ÚNICA miniatura se muestra tanto en
// ES como en JA: guardas en el idioma que estés viendo y esa captura representa la postal.
async function captureThumb() {
    try {
        const langUpper = typeof currentLanguage !== 'undefined' && currentLanguage === 'ja' ? 'JA' : 'ES';
        const el = document.getElementById('page' + langUpper);
        if (!el) return null;
        // Pipeline de captura (fuentes → convertir imágenes CORS a base64 → html-to-image).
        const doCapture = async (): Promise<string | null> => {
            if (typeof ensureFontsLoaded === 'function') await ensureFontsLoaded(el);
            let originals: { el: HTMLImageElement; src: string }[] = [];
            if (typeof convertImagesToDataURIs === 'function') {
                const r = await convertImagesToDataURIs(el);
                originals = (r && r.originals) || [];
            }
            // ⚠️ Sin fontEmbedCSS, html-to-image rastrea TODAS las @font-face del catálogo: >15 s y salta el timeout.
            // Sin CSS embebible (familia fuera del mapa), skipFonts: nunca rastrear.
            let fontEmbedCSS = '';
            try {
                fontEmbedCSS = (await generateFontEmbedCSS(el)) || '';
            } catch (_e) {}
            try {
                const bg =
                    (typeof CONFIG !== 'undefined' &&
                        CONFIG[langUpper] &&
                        CONFIG[langUpper].page &&
                        CONFIG[langUpper].page.bgColor) ||
                    '#ffffff';
                // La card muestra ~130 px: a 0.3 (folio de 800-1120 px → 240-340) ya es ~2× para HiDPI.
                return await toJpeg(el, {
                    quality: 0.5,
                    pixelRatio: 0.3,
                    backgroundColor: /^#[0-9a-fA-F]{6}$/.test(bg) ? bg : '#ffffff',
                    ...(fontEmbedCSS ? { fontEmbedCSS, skipFonts: false } : { skipFonts: true }),
                    style: { transform: 'none', transformOrigin: 'top left', margin: '0', boxShadow: 'none' },
                });
            } finally {
                if (typeof restoreOriginalImages === 'function') restoreOriginalImages(originals);
            }
        };
        // Timeout de seguridad (15s): la miniatura es best-effort; si el pipeline (fuentes/red/
        // html-to-image) tarda más, se sigue SIN miniatura (cae al swatch de color). Evita que el
        // guardado quede colgado y, con el freeze del footer, que el usuario quede bloqueado de más.
        return await Promise.race([
            doCapture(),
            new Promise<string | null>((resolve) => setTimeout(() => resolve(null), 15000)),
        ]);
    } catch (_e) {
        return null; // best-effort: sin miniatura, se usa el swatch de color
    }
}

// Congela los botones Guardar/Cancelar del footer draft durante los guardados async:
// helper compartido (components/widgets/saved-panel/saved-panel.ts), parametrizado con
// el footer de paneles de postal.
const _freezeDraftFooter = (): (() => void) => freezeDraftFooter('.postal-panel__footer');

// Cada tarjeta: miniatura clicable (aplica el diseño en vivo) + botones superpuestos
// Copiar código / Borrar. Sin textos bajo el diseño (solo la imagen). Las postales
// añadidas por código no traen miniatura → se muestra un swatch de color con un icono.
function render() {
    const list = document.getElementById(LIST_ID);
    if (!list || typeof PostalSaved === 'undefined') return;
    // Siempre la primera y sin asa: el drag compartido la excluye por el modificador --add
    const addCard = `
                <div class="edt-saved-card edt-saved-card--add">
                    <button type="button" class="edt-saved-card__apply" data-action="saved-save-current" title="${esc(t('savedSaveCurrent', 'Guardar diseño actual'))}" aria-label="${esc(t('savedSaveCurrent', 'Guardar diseño actual'))}">
                        <span class="edt-saved-card__add-box">
                            <i class="fas fa-plus" aria-hidden="true"></i>
                            <span data-i18n="savedSaveDesign">${esc(t('savedSaveDesign', 'Guardar diseño'))}</span>
                        </span>
                    </button>
                </div>`;
    const items = PostalSaved.list();
    list.innerHTML =
        addCard +
        items
            .map((it) => {
                const thumb = it.thumb || it.thumbEs || it.thumbJa || null;
                const media = thumb
                    ? `<img class="edt-saved-card__thumb" src="${esc(thumb)}" alt="${esc(it.name)}" loading="lazy">`
                    : `<span class="edt-saved-card__swatch" style="background:${esc(it.bgSwatch || '#fff')}"><i class="fas fa-image" aria-hidden="true"></i></span>`;
                return `
                <div class="edt-saved-card${it.id === _appliedId ? ' is-applied' : ''}" data-id="${esc(it.id)}" title="${esc(it.name)}">
                    <button type="button" class="edt-saved-card__apply" data-action="saved-apply" data-id="${esc(it.id)}" title="${esc(t('savedApply', 'Aplicar esta postal'))}" aria-label="${esc(it.name)}">
                        ${media}
                    </button>
                    <div class="edt-saved-card__actions">
                        <button type="button" class="edt-saved-card__act edt-saved-card__drag" title="${esc(t('savedReorder', 'Reordenar (arrastrar)'))}" aria-label="${esc(t('savedReorder', 'Reordenar (arrastrar)'))}"><i class="fas fa-arrows-alt" aria-hidden="true"></i></button>
                        <button type="button" class="edt-saved-card__act" data-action="saved-copy" data-id="${esc(it.id)}" title="${esc(t('savedCopy', 'Copiar código'))}" aria-label="${esc(t('savedCopy', 'Copiar código'))}"><i class="fas fa-copy" aria-hidden="true"></i></button>
                        <button type="button" class="edt-saved-card__act edt-saved-card__act--danger" data-action="saved-delete" data-id="${esc(it.id)}" title="${esc(t('savedDelete', 'Borrar'))}" aria-label="${esc(t('savedDelete', 'Borrar'))}"><i class="fas fa-trash" aria-hidden="true"></i></button>
                    </div>
                </div>`;
            })
            .join('');
}

async function saveCurrent() {
    // Feedback: la generación (código + miniatura) tarda unos segundos → spinner DENTRO
    // de la caja interior de la tarjeta añadir (mismo contenedor que el estado normal).
    const btn = document.querySelector<HTMLButtonElement>('[data-action="saved-save-current"]');
    const prevHtml = btn ? btn.innerHTML : null;
    if (btn) {
        btn.disabled = true;
        btn.classList.add('is-loading'); // fondo homogéneo tarjeta+caja mientras genera
        btn.innerHTML =
            '<span class="edt-saved-card__add-box"><i class="fas fa-spinner fa-spin" aria-hidden="true"></i> <span>' +
            esc(t('savedSaving', 'Generando…')) +
            '</span></span>';
    }
    // Congelar Guardar/Cancelar del draft durante el guardado async (evita commit/revert a mitad).
    const unfreeze = _freezeDraftFooter();
    const avisarLleno = () => {
        const msg = t('savedFull', 'Mis postales está lleno').replace('{max}', String(PostalSaved.max));
        toast(msg, 'warning', 5000);
    };
    try {
        if (typeof PostalShareCode === 'undefined') return;
        const key = _designKey();
        // Antes de refrescar el japonés y capturar la miniatura: si no cabe, que el usuario no espere para nada.
        if (!PostalSaved.canAdd({ key })) {
            avisarLleno();
            return;
        }
        // Antes de generar el código, refrescar el JAPONÉS desde el español (traducir lo que
        // haya cambiado) para que el guardado/compartido sea FIEL en ES y JA sin tener que
        // visitar japonés a mano. Best-effort: si falla la red, se guarda con el JA que haya.
        if (typeof reconcileJaFromEs === 'function') {
            try {
                await reconcileJaFromEs({ force: false });
            } catch (_e) {}
        }
        const code = await PostalShareCode.encodeCurrent();
        const isJa = typeof currentLanguage !== 'undefined' && currentLanguage === 'ja';
        const langUpper = isJa ? 'JA' : 'ES';
        const bg =
            (typeof CONFIG !== 'undefined' &&
                CONFIG[langUpper] &&
                CONFIG[langUpper].page &&
                CONFIG[langUpper].page.bgColor) ||
            '#ffffff';
        const thumb = await captureThumb();
        const res = PostalSaved.add({
            name: _currentName(),
            lang: isJa ? 'ja' : 'es',
            bgSwatch: bg,
            thumb,
            code,
            key,
        });
        render();
        if (!res.ok) avisarLleno();
        else if (res.persisted) toast(t('savedSaved', 'Postal guardada'), 'success', 2500);
        else toast(t('savedQuota', 'No cabe en el almacenamiento del navegador'), 'error', 5000);
    } catch (_e) {
        toast(t('savedError', 'No se pudo guardar la postal'), 'error', 5000);
    } finally {
        unfreeze();
        if (btn) {
            btn.disabled = false;
            btn.classList.remove('is-loading');
            if (prevHtml !== null) btn.innerHTML = prevHtml;
        }
    }
}

// "Compartir" (barra superior): genera el código del diseño ACTUAL del folio y lo muestra
// en un modal (mismo estilo que "Añadir desde código") con Cancelar / Copiar. No guarda ni
// toca el draft. Spinner mientras genera: el refresco del japonés puede tardar ~1s con red.
async function shareCurrent() {
    const btn = document.querySelector<HTMLButtonElement>('[data-action="saved-share-current"]');
    const prevHtml = btn ? btn.innerHTML : null;
    if (btn) {
        btn.disabled = true;
        btn.innerHTML =
            '<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> <span>' +
            esc(t('savedSaving', 'Generando…')) +
            '</span>';
    }
    try {
        if (typeof PostalShareCode === 'undefined') return;
        // Igual que al guardar: refrescar el JA desde el ES para que el código compartido
        // sea fiel en ambos idiomas. Best-effort: si falla la red, se comparte el JA actual.
        if (typeof reconcileJaFromEs === 'function') {
            try {
                await reconcileJaFromEs({ force: false });
            } catch (_e) {
                /* red caída: se comparte el japonés actual */
            }
        }
        openShare(await PostalShareCode.encodeCurrent());
    } catch (_e) {
        toast(t('savedError', 'No se pudo guardar la postal'), 'error', 5000);
    } finally {
        if (btn) {
            btn.disabled = false;
            if (prevHtml !== null) btn.innerHTML = prevHtml;
        }
    }
}

function openShare(code: string) {
    const m = document.getElementById('postal-saved-share-modal');
    const ta = document.getElementById('postal-saved-share-code') as HTMLTextAreaElement | null;
    if (!m || !ta) return;
    ta.value = code;
    m.classList.add('active');
    m.setAttribute('aria-hidden', 'false');
    // Foco + selección completa: quien prefiera Ctrl+C manual lo tiene a un gesto.
    setTimeout(() => {
        ta.focus();
        ta.select();
    }, 50);
}
function closeShare() {
    const m = document.getElementById('postal-saved-share-modal');
    if (!m) return;
    m.classList.remove('active');
    m.setAttribute('aria-hidden', 'true');
}
async function copyShare() {
    const ta = document.getElementById('postal-saved-share-code') as HTMLTextAreaElement | null;
    if (!ta || !ta.value) return;
    // Clipboard con fallback <textarea>/execCommand: helper compartido del widget.
    if (await copyTextToClipboard(ta.value)) {
        toast(t('savedCopied', 'Código copiado al portapapeles'), 'success', 2000);
        closeShare();
    } else {
        // Si no se pudo copiar, el modal QUEDA abierto: el código sigue visible y
        // seleccionado para copiarlo a mano.
        toast(t('savedCopyFail', 'No se pudo copiar'), 'error', 4000);
        ta.focus();
        ta.select();
    }
}

async function applyId(id: string) {
    const it = PostalSaved.get(id);
    if (!it) return;
    const res = await PostalShareCode.decodeAndSanitize(it.code);
    if (!res.ok) {
        _toastBadCode(res);
        return;
    }
    PostalShareCode.applyPayload(res.payload); // deep-merge + guardar + recargar
    // El JA cargado va emparejado con su ES → sellar para que pasar a JA no lo retraduzca.
    if (typeof stampJaSourceHashes === 'function') stampJaSourceHashes();
    _appliedId = id;
    render();
}

async function copyId(id: string) {
    const it = PostalSaved.get(id);
    if (!it) return;
    // Clipboard con fallback <textarea>/execCommand: helper compartido del widget.
    if (await copyTextToClipboard(it.code)) toast(t('savedCopied', 'Código copiado al portapapeles'), 'success', 2000);
    else toast(t('savedCopyFail', 'No se pudo copiar'), 'error', 4000);
}

async function deleteId(id: string) {
    const msg = t('savedConfirmDelete', '¿Borrar esta postal guardada?');
    const ok =
        typeof showCloneConfirm === 'function'
            ? await showCloneConfirm(msg, t('savedDeleteTitle', 'Borrar postal'))
            : window.confirm(msg);
    if (!ok) return;
    PostalSaved.remove(id);
    render();
}

function openImport() {
    const m = document.getElementById('postal-saved-import-modal');
    if (!m) return;
    m.classList.add('active');
    m.setAttribute('aria-hidden', 'false');
    const ta = document.getElementById('postal-saved-paste') as HTMLTextAreaElement | null;
    if (ta) {
        ta.value = '';
        setTimeout(() => ta.focus(), 50);
    }
}
function closeImport() {
    const m = document.getElementById('postal-saved-import-modal');
    if (!m) return;
    m.classList.remove('active');
    m.setAttribute('aria-hidden', 'true');
}

async function importPasted() {
    const ta = document.getElementById('postal-saved-paste') as HTMLTextAreaElement | null;
    if (!ta) return;
    // Saneado del pegado (espacios + alfabeto del código + límite): helper compartido.
    const code = sanitizeCodeInput(ta.value);
    if (!code) return;
    const res = await PostalShareCode.decodeAndSanitize(code);
    if (!res.ok) {
        _toastBadCode(res);
        return;
    }
    ta.value = '';
    closeImport(); // cerrar SOLO el modal; el panel Mis Postales queda abierto detrás
    // Solo en vivo y sin guardar, a propósito: guardar es de la tarjeta «+ Guardar diseño» (README, Decisiones)
    PostalShareCode.applyPayload(res.payload);
    // El JA importado va emparejado con su ES → sellar para que pasar a JA no lo retraduzca.
    if (typeof stampJaSourceHashes === 'function') stampJaSourceHashes();
    toast(
        t('savedImported', 'Postal aplicada — guárdala con «+ Guardar diseño» si quieres conservarla'),
        'success',
        3500
    );
    if (res.warnings && res.warnings.length) toast(res.warnings[0]!, 'info', 5000);
}

document.addEventListener('click', (e) => {
    // Cerrar los modales al hacer clic en el fondo (fuera de la caja).
    const modal = document.getElementById('postal-saved-import-modal');
    if (modal && e.target === modal) {
        closeImport();
        return;
    }
    const shareModal = document.getElementById('postal-saved-share-modal');
    if (shareModal && e.target === shareModal) {
        closeShare();
        return;
    }
    const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-action]');
    if (!btn) return;
    switch (btn.dataset.action) {
        case 'saved-save-current':
            e.preventDefault();
            saveCurrent();
            break;
        case 'saved-share-current':
            e.preventDefault();
            shareCurrent();
            break;
        case 'saved-close-share':
            e.preventDefault();
            closeShare();
            break;
        case 'saved-copy-share':
            e.preventDefault();
            copyShare();
            break;
        case 'saved-apply':
            e.preventDefault();
            applyId(btn.dataset.id || '');
            break;
        case 'saved-copy':
            e.preventDefault();
            copyId(btn.dataset.id || '');
            break;
        case 'saved-delete':
            e.preventDefault();
            deleteId(btn.dataset.id || '');
            break;
        case 'saved-open-import':
            e.preventDefault();
            openImport();
            break;
        case 'saved-close-import':
            e.preventDefault();
            closeImport();
            break;
        case 'saved-import-code':
            e.preventDefault();
            importPasted();
            break;
    }
});

// Cerrar los modales con Escape (y NO dejar que el handler global cierre el panel detrás).
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const m = document.getElementById('postal-saved-import-modal');
    if (m && m.classList.contains('active')) {
        e.stopImmediatePropagation();
        closeImport();
        return;
    }
    const s = document.getElementById('postal-saved-share-modal');
    if (s && s.classList.contains('active')) {
        e.stopImmediatePropagation();
        closeShare();
    }
});

// Comportamiento compartido del widget (components/widgets/saved-panel/saved-panel.ts):
// el arrastre SOLO se activa al pulsar el asa, para no romper "clic en miniatura =
// aplicar". El contenedor #postal-saved-list persiste entre renders → delegación.
initSavedReorder({
    gridId: LIST_ID,
    onReorder: (ids) => {
        if (typeof PostalSaved !== 'undefined' && typeof PostalSaved.reorder === 'function') PostalSaved.reorder(ids);
    },
});

export const PostalSavedUI = { render };
