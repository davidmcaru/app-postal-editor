import { CONFIG, savePostalConfigToStorage } from './postal-config.ts';
import { postalLogger } from './postal-logger.ts';
import { currentLanguage, applyAllStyles } from './postal-core.ts';
import { sanitizeRichText, renderPostalContent } from './postal-sections.ts';
import { initDirectTextEditing, refreshAfterSectionChange } from './postal-sections-edit.ts';
import { _syncDesignPanelInputs, updateLanguageToggle } from './postal-ui-language.ts';
import { showToast } from './postal-toasts.ts';
import { t } from './postal-i18n.ts';
import { createTranslationConsent, enlacePolitica } from '../components/features/translate/mymemory.ts';
import { translateText as traducirConRespaldo } from '../components/features/translate/traducir.ts';
import { confirmDialog } from '../components/widgets/dialog/dialog.ts';
import { AJUSTE_TRADUCCION_POSTAL } from '../components/core/ajustes/ajustes-postal.ts';
import { leerAjuste, escribirAjuste } from '../components/core/ajustes/ajustes-sync.ts';
import type { PostalSectionType, PostalSection } from './postal-types.ts';

let _isTranslating = false;

const FETCH_TIMEOUT_MS = 8000;

// Los textos viajan por GET a un tercero: nada sale sin el permiso de Ajustes › Postal Editor.
const _consent = createTranslationConsent({
    read: () => leerAjuste(AJUSTE_TRADUCCION_POSTAL),
    // ⚠️ Por escribirAjuste y no a mano: el panel de Ajustes abierto seguiría marcando «Preguntar»
    write: (eleccion) => escribirAjuste(AJUSTE_TRADUCCION_POSTAL, eleccion),
    confirm: () =>
        confirmDialog(t('translateConsentMsg'), {
            okLabel: t('translateConsentYes'),
            cancelLabel: t('translateConsentNo'),
            dismissible: false,
            content: enlacePolitica(t('translateConsentPolicy')),
        }),
});

// ensure() solo mira al empezar: retirado en Ajustes a mitad, lo que falta ya no sale
const _retirado = (): boolean => leerAjuste(AJUSTE_TRADUCCION_POSTAL) === 'denied';

function _stripHtml(html: string): string {
    if (!html) return '';
    // En un <template>, que es inerte: en un <div> normal un `<img onerror>` se dispara al analizarse
    const tmp = document.createElement('template');
    tmp.innerHTML = html;
    return tmp.content.textContent || '';
}

/**
 * Si TODO el contenido está envuelto en una sola etiqueta de formato (b/i/u/strong/em),
 * devuelve esa etiqueta; si no (texto suelto o formato parcial), devuelve null.
 * Permite preservar el formato "de todo el párrafo" al traducir (el formato PARCIAL
 * de palabras sueltas no puede mapearse tras una traducción automática).
 */
function _outerFormatTag(html: unknown): string | null {
    if (!html || typeof html !== 'string') return null;
    const tmp = document.createElement('template');
    tmp.innerHTML = html.trim();
    const kids = Array.from(tmp.content.childNodes).filter(
        (n) => !(n.nodeType === Node.TEXT_NODE && !(n.textContent || '').trim())
    );
    const only = kids[0];
    if (kids.length !== 1 || !only || only.nodeType !== Node.ELEMENT_NODE) return null;
    const el = only as Element;
    const tag = el.tagName.toLowerCase();
    if (!['b', 'i', 'u', 'strong', 'em'].includes(tag)) return null;
    if ((el.textContent || '') !== (tmp.content.textContent || '')) return null;
    return tag;
}

/**
 * Traduce el texto de un párrafo/título preservando el formato envolvente si lo hay.
 * Devuelve '' si no hay texto que traducir y null si no se pudo traducir.
 */
async function _translateRich(html: string, fromLower: string, toLower: string) {
    const plain = _stripHtml(html).trim();
    if (!plain) return '';
    let translated = await translateText(plain, fromLower, toLower);
    if (translated == null) return null;
    if (typeof sanitizeRichText === 'function') translated = sanitizeRichText(translated);
    const tag = _outerFormatTag(html);
    if (tag) translated = `<${tag}>${translated}</${tag}>`;
    return translated;
}

// Un solo traductor, MyMemory (components/features/translate/traducir.ts). null si no tradujo,
// nunca el original: el reconcile no puede sellar como japonés un texto sin traducir
function translateText(text: string, fromLang: string, toLang: string): Promise<string | null> {
    return traducirConRespaldo(text, fromLang, toLang, {
        timeoutMs: FETCH_TIMEOUT_MS,
    });
}

/** Hash corto y estable (djb2 → base36) del texto fuente, para memoizar por sección. */
function _hashText(str: unknown) {
    let h = 5381;
    const s = String(str == null ? '' : str);
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h.toString(36);
}

function _sectionSourceText(section: PostalSection | null | undefined) {
    if (!section) return '';
    if (Array.isArray(section.content)) {
        return section.content
            .map((l) => _stripHtml(l).trim())
            .filter(Boolean)
            .join('\n');
    }
    return _stripHtml(section.content).trim();
}

/**
 * Marca cada sección JA con el hash del ES que la generó (_srcEs), para que un cambio de
 * idioma posterior SIN cambios en ES NO la retraduzca (preserva el japonés autorado/retocado).
 * Se llama tras aplicar plantilla / cargar código / init: el JA de ese momento se considera
 * "en sincronía" con el ES actual.
 * @param {{ onlyMissing?: boolean }} [opts] onlyMissing: solo sella las que aún no tienen _srcEs
 *        (init: no re-sellar una edición de ES pendiente de traducir de una sesión anterior).
 */
export function stampJaSourceHashes(opts?: { onlyMissing?: boolean }) {
    const onlyMissing = !!(opts && opts.onlyMissing);
    const es = CONFIG.ES && CONFIG.ES.sections;
    const ja = CONFIG.JA && CONFIG.JA.sections;
    if (!es || !ja) return;
    const n = Math.min(es.length, ja.length);
    for (let i = 0; i < n; i++) {
        const j = ja[i];
        if (!j) continue;
        if (onlyMissing && j._srcEs != null) continue;
        j._srcEs = _hashText(_sectionSourceText(es[i]));
    }
}

/** Traduce el contenido de UNA sección ES → JA (respeta firma multilínea y formato envolvente); null si falló. */
async function _translateSectionContent(esSection: PostalSection): Promise<string | string[] | null> {
    if (esSection.type === 'signature' && Array.isArray(esSection.content)) {
        const plain = esSection.content
            .map((l) => _stripHtml(l).trim())
            .filter(Boolean)
            .join(' ');
        if (!plain) return ['', ''];
        let translated = await translateText(plain, 'es', 'ja');
        if (translated == null) return null;
        if (typeof sanitizeRichText === 'function') translated = sanitizeRichText(translated);
        return [translated, ''];
    }
    return _translateRich(esSection.content as string, 'es', 'ja');
}

// Lo que no se tradujo va en castellano y con _srcEs '', que no casa con ningún hash: el siguiente reconcile lo reintenta
function _copiaSinTraducir(es: PostalSection): string | string[] {
    return Array.isArray(es.content) ? [...es.content] : es.content;
}

/**
 * Reconstruye CONFIG.JA.sections para reflejar la ESTRUCTURA de ES y traduce lo cambiado.
 * Memoizado por _srcEs (hash-keyed): una sección cuyo ES no cambió reutiliza su japonés y NO
 * re-llama a la API; añadidos/movimientos/ediciones se (re)traducen. Emparejar por hash y no
 * por índice evita el desalineado (japonés de otra sección), da igual lo que se añada/quite/mueva.
 * @param {{ force?: boolean, record?: boolean }} [opts]
 *        force: retraduce TODO ignorando la memo. record: crea entrada de deshacer propia
 *        (acción explícita "Traducir todo") en vez de absorberse (cambio de idioma).
 */
export async function reconcileJaFromEs(opts?: {
    force?: boolean;
    record?: boolean;
}): Promise<{ fallidos: number; enCastellano: number; desactivada: boolean } | null> {
    const force = !!(opts && opts.force);
    const record = !!(opts && opts.record);
    const esSections = CONFIG.ES && CONFIG.ES.sections;
    const jaSections = CONFIG.JA && CONFIG.JA.sections;
    if (!esSections || !jaSections) return null;

    // Guard de reentrancia: no lanzar dos reconciliaciones a la vez.
    if (_isTranslating) return null;
    _isTranslating = true;

    const btnLang = document.getElementById('btnLang') as HTMLButtonElement | null;
    const btnLangLabel = document.getElementById('btnLangLabel');
    const resultado = { fallidos: 0, enCastellano: 0, desactivada: false };

    try {
        // Pool de secciones JA existentes indexadas por _srcEs (para reutilizar traducciones
        // tras mover/reordenar). Se consumen al emparejar (greedy, soporta ES repetidos).
        // Con `force` también se monta: es el respaldo si la retraducción no sale.
        const pool = new Map<string, PostalSection[]>();
        jaSections.forEach((s) => {
            if (s && s._srcEs != null) {
                if (!pool.has(s._srcEs)) pool.set(s._srcEs, []);
                pool.get(s._srcEs)!.push(s);
            }
        });

        const plan = esSections
            .filter((es): es is PostalSection => !!es)
            .map((es) => {
                const srcHash = _hashText(_sectionSourceText(es));
                const pareja = pool.get(srcHash)?.shift() ?? null;
                return { es, srcHash, pareja, traducir: force || !pareja };
            });

        // El permiso solo se pide si de verdad va a salir algo: sin texto nuevo no hay diálogo ni red
        const hayQueTraducir = plan.some((p) => p.traducir && _sectionSourceText(p.es) !== '');
        const permitido = hayQueTraducir ? await _consent.ensure() : true;
        resultado.desactivada = hayQueTraducir && !permitido;

        // Feedback en el label del idioma (badge ESP/JAP) → "Trad…", ya con el permiso resuelto
        if (btnLangLabel && hayQueTraducir && permitido) btnLangLabel.textContent = t('langBadgeTranslating');
        if (btnLang) btnLang.disabled = true;

        const newJa: PostalSection[] = [];
        for (const { es, srcHash, pareja, traducir } of plan) {
            const content = traducir && permitido && !_retirado() ? await _translateSectionContent(es) : null;
            if (content == null && traducir && permitido && _sectionSourceText(es) !== '') resultado.fallidos++;
            if (content == null && pareja) {
                // Conservar el japonés (content + visibilidad + NEGRITA propias); actualizar
                // solo la estructura que dicta ES (tipo/fijado) y re-sellar el hash. La negrita
                // es estado POR IDIOMA (como la visibilidad): quitarla en JA debe sobrevivir a
                // los cambios de idioma aunque el título/subtítulo ES siga en negrita.
                pareja.type = es.type;
                if ((pareja.bold as boolean | undefined) === undefined) pareja.bold = !!es.bold;
                if (es.fixed) pareja.fixed = es.fixed;
                else delete pareja.fixed;
                pareja._srcEs = srcHash;
                newJa.push(pareja);
                continue;
            }
            const created: PostalSection = {
                type: es.type,
                content: content ?? _copiaSinTraducir(es),
                visible: es.visible !== false,
                bold: !!es.bold,
            };
            if (content != null) created._srcEs = srcHash;
            else {
                // '' y no sin _srcEs: el sellado del arranque (onlyMissing) lo daría por traducido tras recargar
                created._srcEs = '';
                if (_sectionSourceText(es) !== '') resultado.enCastellano++;
            }
            if (es.fixed) created.fixed = es.fixed;
            newJa.push(created);
        }
        CONFIG.JA.sections = newJa;

        // DISEÑO COMPARTIDO: el color de texto (título/subtítulo/párrafo/firma) y el color de
        // las líneas son SIEMPRE los del español. Se re-propagan a JA en cada cambio de idioma
        // para que un diseño con colores divergentes (guardado antiguo, etc.) quede unificado.
        // El GROSOR de línea NO se toca (independiente por idioma). Hay que sincronizar los
        // inputs JA antes de repintar, porque applyAllStyles lee el valor del input.
        if (CONFIG.ES.colors) CONFIG.JA.colors = JSON.parse(JSON.stringify(CONFIG.ES.colors));
        if (CONFIG.ES.lines && CONFIG.JA.lines) {
            CONFIG.JA.lines.titleColor = CONFIG.ES.lines.titleColor;
            CONFIG.JA.lines.subtitleColor = CONFIG.ES.lines.subtitleColor;
        }
        if (typeof _syncDesignPanelInputs === 'function') _syncDesignPanelInputs('JA');

        // Re-render JA + re-cablear edición directa (OBLIGATORIO tras renderPostalContent) + estilos.
        if (typeof renderPostalContent === 'function') renderPostalContent('JA');
        if (typeof initDirectTextEditing === 'function') initDirectTextEditing('JA');
        if (typeof applyAllStyles === 'function') applyAllStyles('JA');

        // Persistir. Cambio de idioma → derivado (absorb). "Traducir todo" → commit propio.
        if (typeof savePostalConfigToStorage === 'function') {
            savePostalConfigToStorage({ absorbHistory: !record });
        }

        if (resultado.desactivada) {
            if (force || resultado.enCastellano > 0) showToast(t('translateOffToast'), 'info', 6000);
        } else if (resultado.enCastellano > 0) {
            showToast(t('translatePartial', { count: resultado.enCastellano }), 'warning', 6000);
        } else if (resultado.fallidos > 0) {
            showToast(t('translateKeptToast'), 'warning', 6000);
        }
    } catch (error) {
        if (typeof postalLogger !== 'undefined') {
            postalLogger.error('Error reconciliando JA desde ES:', error);
        }
    } finally {
        _isTranslating = false;
        if (typeof updateLanguageToggle === 'function') {
            updateLanguageToggle();
        } else if (btnLangLabel) {
            btnLangLabel.textContent = currentLanguage === 'ja' ? 'JAP' : 'ESP';
        }
        if (btnLang) btnLang.disabled = false;
    }
    return resultado;
}

export async function translateAllToJapanese() {
    if (typeof reconcileJaFromEs !== 'function') return;
    const r = await reconcileJaFromEs({ force: true, record: true });
    // Sin permiso o con algo sin traducir ya avisó el reconcile: el «hecho» mentiría
    if (!r || r.desactivada || r.fallidos > 0) return;
    showToast(t('tplTranslateAllDone'), 'success', 2500);
}

// SINCRONIZACIÓN CRUD  ES → JA

export function syncAddSectionToJA(type: PostalSectionType, insertIndex: number) {
    const jaSections = CONFIG.JA?.sections;
    if (!jaSections) return;

    let newSection: PostalSection;
    if (type === 'title') {
        newSection = {
            type: 'title',
            content: '新しいタイトル',
            visible: true,
            bold: true,
            fixed: 'top',
            placeholder: 'タイトルを入力...',
        };
    } else if (type === 'signature') {
        newSection = {
            type: 'signature',
            content: '署名',
            visible: true,
            bold: false,
            placeholder: '署名を入力...',
        };
    } else {
        newSection = {
            type: type,
            content: type === 'subtitle' ? '新しいサブタイトル' : '新しいテキスト...',
            visible: true,
            bold: type === 'subtitle',
            placeholder: type === 'subtitle' ? 'サブタイトルを入力...' : 'テキストを入力...',
        };
    }

    jaSections.splice(insertIndex, 0, newSection);
    // Emparejar la gemela con su ES DE NACIMIENTO (no esperar al sellado del init): sin
    // _srcEs, el siguiente reconcileJaFromEs de la MISMA sesión no la reconoce en el pool
    // y la retraduce desde el español, pisando lo que el usuario haya escrito en JA.
    _stampJaAt(insertIndex);
    if (typeof refreshAfterSectionChange === 'function') refreshAfterSectionChange('JA');
}

export function syncDeleteSectionToJA(index: number) {
    const jaSections = CONFIG.JA?.sections;
    if (!jaSections || !jaSections[index]) return;

    jaSections.splice(index, 1);
    if (typeof refreshAfterSectionChange === 'function') refreshAfterSectionChange('JA');
}

// SINCRONIZACIÓN CRUD  JA → ES (espejo de las de arriba)
// El CONTENIDO fluye ES→JA vía reconcileJaFromEs, pero la ESTRUCTURA debe quedar
// idéntica en ambos idiomas EN EL MOMENTO del cambio, se edite donde se edite.
// Sin este espejo, una sección añadida en modo JA no existe en ES y el siguiente
// reconcile (cambio de idioma, "Guardar diseño", compartir) la DESCARTA en
// silencio: los subtítulos añadidos en japonés desaparecían al guardar.

function _stampJaAt(index: number) {
    const es = CONFIG.ES?.sections?.[index];
    const ja = CONFIG.JA?.sections?.[index];
    if (!es || !ja) return;
    ja._srcEs = _hashText(_sectionSourceText(es));
}

/**
 * Sincronizar adición de sección de JA a ES (la gemela nace con el placeholder español,
 * igual que la dirección ES→JA crea la suya en japonés) y emparejarlas (_srcEs).
 */
export function syncAddSectionToES(type: PostalSectionType, insertIndex: number) {
    const esSections = CONFIG.ES?.sections;
    if (!esSections) return;

    let newSection: PostalSection;
    if (type === 'title') {
        newSection = {
            type: 'title',
            content: 'Nuevo título',
            visible: true,
            bold: true,
            fixed: 'top',
            placeholder: 'Título...',
        };
    } else if (type === 'signature') {
        newSection = {
            type: 'signature',
            content: ['Despedida,', 'Nombre'],
            visible: true,
            bold: false,
            placeholder: ['Ej: Con cariño,', 'Ej: Tu nombre'],
        };
    } else {
        newSection = {
            type: type,
            content: type === 'subtitle' ? 'Nuevo subtítulo' : 'Nuevo texto...',
            visible: true,
            bold: type === 'subtitle',
            placeholder: type === 'subtitle' ? 'Nuevo subtítulo' : 'Nuevo párrafo...',
        };
    }

    esSections.splice(insertIndex, 0, newSection);
    _stampJaAt(insertIndex);
    if (typeof refreshAfterSectionChange === 'function') refreshAfterSectionChange('ES');
}

export function syncDeleteSectionToES(index: number) {
    const esSections = CONFIG.ES?.sections;
    if (!esSections || !esSections[index]) return;

    esSections.splice(index, 1);
    if (typeof refreshAfterSectionChange === 'function') refreshAfterSectionChange('ES');
}
