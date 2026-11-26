import { CONFIG, resetPostalConfig } from './postal-config.ts';
import { refreshAfterSectionChange, isEditing, enterEditMode, saveEdits, cancelEdits } from './postal-sections-edit.ts';
import {
    syncDeleteSectionToJA,
    syncAddSectionToJA,
    syncDeleteSectionToES,
    syncAddSectionToES,
} from './postal-translation.ts';
import { setEditSubMode, clearGlobalSnapshot, _closeAllPanels, updateTopbarButtonStates } from './postal-ui.ts';
import { showCloneConfirm } from './postal-ui-language.ts';
import { currentLanguage } from './postal-core.ts';
import { t } from './postal-i18n.ts';
import type { PostalSectionType, PostalSection, PostalLangConfig } from './postal-types.ts';

// Sección arrastrable: el reordenado marca la posición de inserción con una
// propiedad transitoria _insertBefore en el propio elemento DOM.
type DraggableSection = HTMLElement & { _insertBefore?: boolean };

// INLINE CRUD OVERLAYS (modo edición texto)

/**
 * Añade overlays CRUD a cada sección de la postal:
 * ⠿ drag handle (reordenar), 👁 toggle visibilidad, 🗑 eliminar
 * Alineados a la derecha de la primera línea de cada sección.
 * y botones "+" entre secciones para añadir.
 */
export function addInlineCRUD(lang: string) {
    const page = document.getElementById('page' + lang);
    if (!page) return;
    removeInlineCRUD(lang); // limpiar si ya existen

    // SVG icons inline (stroke-based, clean)
    const ICONS = {
        grip: '<svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></svg>',
        eye: '<svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
        eyeOff: '<svg viewBox="0 0 24 24"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>',
        trash: '<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
    };

    const allSections = (CONFIG[lang] as PostalLangConfig | undefined)?.sections || [];
    const sections = page.querySelectorAll<HTMLElement>('[data-section-index]');
    sections.forEach((sectionEl, _i) => {
        const idx = parseInt(sectionEl.getAttribute('data-section-index')!, 10);
        const sectionData = allSections[idx];
        if (!sectionData) return;

        const overlay = document.createElement('div');
        overlay.className = 'section-crud-overlay';
        overlay.setAttribute('data-crud-index', String(idx));

        const isFixed = sectionData.fixed;
        const isTitle = sectionData.type === 'title';
        const isSignature = sectionData.type === 'signature';
        const isVisible = sectionData.visible !== false;

        // Drag handle para reordenar (no en fixed:'top' title)
        if (!isFixed && !isTitle) {
            const dragHandle = document.createElement('button');
            dragHandle.type = 'button';
            dragHandle.className = 'crud-btn crud-drag-handle';
            dragHandle.innerHTML = ICONS.grip;
            // data-i18n-*: los repinta translateEditorUI si cambia el idioma con el modo edición abierto
            dragHandle.title = t('tipCrudDrag');
            dragHandle.dataset.i18nTitle = 'tipCrudDrag';
            dragHandle.setAttribute('data-drag-index', String(idx));
            overlay.appendChild(dragHandle);
        }

        const toggleVis = document.createElement('button');
        toggleVis.type = 'button';
        toggleVis.className = 'crud-btn crud-toggle-vis';
        toggleVis.innerHTML = isVisible ? ICONS.eye : ICONS.eyeOff;
        const visKey = isVisible ? 'tipCrudHide' : 'tipCrudShow';
        toggleVis.title = t(visKey);
        toggleVis.dataset.i18nTitle = visKey;
        toggleVis.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleSectionVisibilityInline(lang, idx);
        });
        overlay.appendChild(toggleVis);

        // Eliminar — permitido en título y firma (no en fixed genérico)
        if (!isFixed || isTitle || isSignature) {
            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'crud-btn crud-delete';
            delBtn.innerHTML = ICONS.trash;
            delBtn.title = t('tipCrudDelete');
            delBtn.dataset.i18nTitle = 'tipCrudDelete';
            delBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                deleteSectionInline(lang, idx);
            });
            overlay.appendChild(delBtn);
        }

        sectionEl.style.position = 'relative';
        sectionEl.appendChild(overlay);
    });

    initSectionDragDrop(lang);

    const addBar = document.createElement('div');
    addBar.className = 'inline-add-bar';
    addBar.setAttribute('data-crud-add', 'true');

    const addBtn = (type: PostalSectionType, key: string) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'inline-add-btn';
        btn.dataset.addType = type;
        btn.textContent = t(key);
        btn.dataset.i18n = key;
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            insertNewSection(lang, type);
        });
        addBar.appendChild(btn);
    };
    // + Título (solo si no existe uno actualmente)
    if (!allSections.some((s) => s.type === 'title')) addBtn('title', 'crudAddTitle');
    addBtn('subtitle', 'crudAddSubtitle');
    addBtn('paragraph', 'crudAddParagraph');
    addBtn('signature', 'crudAddSignature');

    const contentWrapper = page.querySelector('.content-wrapper');
    if (contentWrapper) {
        contentWrapper.appendChild(addBar);
    } else {
        page.appendChild(addBar);
    }
}

/**
 * Inicializa drag-and-drop para reordenar secciones arrastrando el grip handle.
 * Funciona tanto con mouse (drag events) como con touch.
 * Usa AbortController para limpiar listeners anteriores y evitar leaks.
 */
// AbortController compartido para limpiar listeners entre re-inicializaciones
let _dragDropAbortController: AbortController | null = null;

function initSectionDragDrop(lang: string) {
    const page = document.getElementById('page' + lang);
    if (!page) return;

    const contentWrapper = page.querySelector<HTMLElement>('.content-wrapper');
    if (!contentWrapper) return;

    // Abortar listeners previos para evitar acumulación
    if (_dragDropAbortController) {
        _dragDropAbortController.abort();
    }
    _dragDropAbortController = new AbortController();
    const signal = _dragDropAbortController.signal;

    let draggedEl: HTMLElement | null = null;
    let draggedIdx = -1;
    let placeholder: HTMLElement | null = null;
    let touchOffsetY = 0;
    let touchOffsetX = 0;
    let isDraggingSection = false;
    // Última posición táctil conocida: touchcancel no trae coordenadas fiables y con
    // (0,0) el drop-target era el PRIMER hueco → la sección se reordenaba al principio.
    let lastSectionTouch: { x: number; y: number } | null = null;

    let dragScale = 1; // escala efectiva de la página
    let dragBaseTop = 0; // viewport-top que corresponde a style.top = 0 (medido)
    let dragBaseLeft = 0; // viewport-left que corresponde a style.left = 0 (medido)
    let dragStartTopVp = 0; // posición viewport inicial (eje fijo)
    let dragStartLeftVp = 0;

    const isVerticalWriting = lang === 'JA';

    // Escala efectiva de la página (getBoundingClientRect ya viene escalado; offsetWidth no)
    function _getPageScale() {
        const r = page!.getBoundingClientRect();
        const w = page!.offsetWidth || r.width;
        const s = w ? r.width / w : 1;
        return s || 1;
    }

    // Saca la sección del flujo a position:fixed. Como su bloque contenedor es la página
    // (que tiene transform: scale()), top/left se interpretan en coords LOCALES y el tamaño
    // se reescala. Compensamos: medimos dónde cae el origen y fijamos el tamaño sin escalar.
    function _beginFixedDrag(sectionEl: HTMLElement) {
        const startRect = sectionEl.getBoundingClientRect();
        dragScale = _getPageScale();
        dragStartTopVp = startRect.top;
        dragStartLeftVp = startRect.left;

        sectionEl.classList.add('crud-dragging');
        sectionEl.style.position = 'fixed';
        sectionEl.style.zIndex = '100';
        sectionEl.style.pointerEvents = 'none';
        sectionEl.style.margin = '0';
        sectionEl.style.width = startRect.width / dragScale + 'px';
        sectionEl.style.height = startRect.height / dragScale + 'px';

        // Medir el origen: con top/left a 0, ¿en qué punto del viewport cae?
        sectionEl.style.top = '0px';
        sectionEl.style.left = '0px';
        const zeroRect = sectionEl.getBoundingClientRect();
        dragBaseTop = zeroRect.top;
        dragBaseLeft = zeroRect.left;

        _moveFixedDrag(startRect.top, startRect.left);
    }

    // Coloca la sección de modo que su esquina sup-izq quede en (viewportTop, viewportLeft),
    // convirtiendo a coords locales del contenedor escalado.
    function _moveFixedDrag(viewportTop: number, viewportLeft: number) {
        if (!draggedEl) return;
        draggedEl.style.top = (viewportTop - dragBaseTop) / dragScale + 'px';
        draggedEl.style.left = (viewportLeft - dragBaseLeft) / dragScale + 'px';
    }

    // Helper: obtener todas las secciones ordenables (no fixed:'top' title)
    function getSortableSections(): DraggableSection[] {
        return Array.from(contentWrapper!.querySelectorAll<HTMLElement>('[data-section-index]')).filter((el) => {
            const type = el.getAttribute('data-section-type');
            const idx = parseInt(el.getAttribute('data-section-index')!, 10);
            const sectionData = (CONFIG[lang] as PostalLangConfig | undefined)?.sections?.[idx];
            return !(type === 'title' && sectionData?.fixed);
        }) as DraggableSection[];
    }

    function createPlaceholder() {
        const ph = document.createElement('div');
        ph.className = 'crud-drag-placeholder';
        return ph;
    }

    function getDropTarget(y: number, x: number): DraggableSection | null {
        const sortable = getSortableSections();
        let closest: DraggableSection | null = null;
        let closestDist = Infinity;
        for (const el of sortable) {
            if (el === draggedEl) continue;
            const rect = el.getBoundingClientRect();
            let dist, beforeThreshold;
            if (isVerticalWriting) {
                const mid = rect.left + rect.width / 2;
                dist = Math.abs(x - mid);
                beforeThreshold = x > mid; // En vertical-rl, "before" = más a la derecha
            } else {
                const mid = rect.top + rect.height / 2;
                dist = Math.abs(y - mid);
                beforeThreshold = y < mid;
            }
            if (dist < closestDist) {
                closestDist = dist;
                closest = el;
                closest._insertBefore = beforeThreshold;
            }
        }
        return closest;
    }

    function finishDrag(dropY: number, dropX: number) {
        if (!draggedEl || !isDraggingSection) return;

        const target = getDropTarget(dropY, dropX);
        const fromIdx = draggedIdx;

        if (draggedEl) {
            draggedEl.classList.remove('crud-dragging');
            draggedEl.style.transform = '';
            draggedEl.style.position = '';
            draggedEl.style.zIndex = '';
            draggedEl.style.width = '';
            draggedEl.style.height = '';
            draggedEl.style.pointerEvents = '';
            draggedEl.style.top = '';
            draggedEl.style.left = '';
            draggedEl.style.margin = '';
        }
        if (placeholder && placeholder.parentNode) {
            placeholder.parentNode.removeChild(placeholder);
        }

        if (target && fromIdx >= 0) {
            const toIdx = parseInt(target.getAttribute('data-section-index')!, 10);
            if (fromIdx !== toIdx) {
                const sections = (CONFIG[lang] as PostalLangConfig | undefined)?.sections;
                if (sections) {
                    const [moved] = sections.splice(fromIdx, 1);
                    const adjustedTo = fromIdx < toIdx ? toIdx - 1 : toIdx;
                    const insertAt = target._insertBefore ? adjustedTo : adjustedTo + 1;
                    sections.splice(insertAt, 0, moved!);
                    refreshAfterSectionChange(lang);

                    // Espejo bidireccional: replicar el reordenado por arrastre en el
                    // OTRO idioma (mismo movimiento fromIdx → insertAt, soporta multi-paso).
                    // La estructura es compartida EN AMBOS SENTIDOS (como el CRUD de añadir/
                    // borrar/mover): arrastrar en JA sin espejar al ES pierde el reorden en el
                    // siguiente reconcileJaFromEs — el orden lo dicta el ES — aunque las
                    // secciones sobrevivan (los subtítulos acababan al final tras "Guardar diseño").
                    const otherLang = lang === 'ES' ? 'JA' : 'ES';
                    const otherSections = (CONFIG[otherLang] as PostalLangConfig | undefined)?.sections;
                    if (otherSections && otherSections.length === sections.length) {
                        const [otherMoved] = otherSections.splice(fromIdx, 1);
                        otherSections.splice(insertAt, 0, otherMoved!);
                        refreshAfterSectionChange(otherLang);
                    }
                }
            }
        }

        draggedEl = null;
        draggedIdx = -1;
        isDraggingSection = false;
        placeholder = null;
    }

    contentWrapper.addEventListener(
        'mousedown',
        function (e) {
            const handle = (e.target as HTMLElement | null)?.closest<HTMLElement>('.crud-drag-handle');
            if (!handle) return;
            e.preventDefault();
            e.stopPropagation();

            const sectionEl = handle.closest<HTMLElement>('[data-section-index]');
            if (!sectionEl) return;

            draggedEl = sectionEl;
            draggedIdx = parseInt(sectionEl.getAttribute('data-section-index')!, 10);
            isDraggingSection = true;
            placeholder = createPlaceholder();

            const rect = sectionEl.getBoundingClientRect();
            if (isVerticalWriting) {
                placeholder.style.width = rect.width + 'px';
                placeholder.style.height = rect.height + 'px';
            } else {
                placeholder.style.height = rect.height + 'px';
            }

            _beginFixedDrag(sectionEl);

            sectionEl.parentNode!.insertBefore(placeholder, sectionEl);
        },
        { signal }
    );

    window.addEventListener(
        'mousemove',
        function (e) {
            if (!isDraggingSection || !draggedEl) return;
            if (isVerticalWriting) {
                _moveFixedDrag(dragStartTopVp, e.clientX - 20);
            } else {
                _moveFixedDrag(e.clientY - 20, dragStartLeftVp);
            }

            const target = getDropTarget(e.clientY, e.clientX);
            if (target && placeholder) {
                if (target._insertBefore) {
                    target.parentNode!.insertBefore(placeholder, target);
                } else {
                    target.parentNode!.insertBefore(placeholder, target.nextSibling);
                }
            }
        },
        { signal }
    );

    window.addEventListener(
        'mouseup',
        function (e) {
            if (isDraggingSection) {
                finishDrag(e.clientY, e.clientX);
            }
        },
        { signal }
    );

    contentWrapper.addEventListener(
        'touchstart',
        function (e) {
            const handle = (e.target as HTMLElement | null)?.closest<HTMLElement>('.crud-drag-handle');
            if (!handle) return;
            e.preventDefault();
            e.stopPropagation();

            const sectionEl = handle.closest<HTMLElement>('[data-section-index]');
            if (!sectionEl) return;

            const touch = e.touches[0]!;
            lastSectionTouch = { x: touch.clientX, y: touch.clientY };
            draggedEl = sectionEl;
            draggedIdx = parseInt(sectionEl.getAttribute('data-section-index')!, 10);
            isDraggingSection = true;
            placeholder = createPlaceholder();

            const rect = sectionEl.getBoundingClientRect();
            touchOffsetY = touch.clientY - rect.top;
            touchOffsetX = touch.clientX - rect.left;
            if (isVerticalWriting) {
                placeholder.style.width = rect.width + 'px';
                placeholder.style.height = rect.height + 'px';
            } else {
                placeholder.style.height = rect.height + 'px';
            }

            _beginFixedDrag(sectionEl);

            sectionEl.parentNode!.insertBefore(placeholder, sectionEl);
        },
        { signal }
    );

    window.addEventListener(
        'touchmove',
        function (e) {
            if (!isDraggingSection || !draggedEl) return;
            const touch = e.touches[0]!;
            lastSectionTouch = { x: touch.clientX, y: touch.clientY };
            if (isVerticalWriting) {
                _moveFixedDrag(dragStartTopVp, touch.clientX - touchOffsetX);
            } else {
                _moveFixedDrag(touch.clientY - touchOffsetY, dragStartLeftVp);
            }

            const target = getDropTarget(touch.clientY, touch.clientX);
            if (target && placeholder) {
                if (target._insertBefore) {
                    target.parentNode!.insertBefore(placeholder, target);
                } else {
                    target.parentNode!.insertBefore(placeholder, target.nextSibling);
                }
            }
        },
        { signal }
    );

    window.addEventListener(
        'touchend',
        function (e) {
            if (isDraggingSection) {
                const touch = e.changedTouches[0];
                finishDrag(touch?.clientY || 0, touch?.clientX || 0);
            }
        },
        { signal }
    );

    // Gesto interrumpido por el SO (llamada, notificación, gesto de borde): terminar el
    // drag para no dejar la sección colgada en position:fixed. Se usa la ÚLTIMA
    // posición táctil conocida — touchcancel no trae coordenadas fiables y con (0,0)
    // la sección se reordenaba al principio en vez de quedarse donde estaba.
    window.addEventListener(
        'touchcancel',
        function (e) {
            if (isDraggingSection) {
                const touch = e.changedTouches && e.changedTouches[0];
                const y = (touch && touch.clientY) || (lastSectionTouch && lastSectionTouch.y) || 0;
                const x = (touch && touch.clientX) || (lastSectionTouch && lastSectionTouch.x) || 0;
                finishDrag(y, x);
            }
        },
        { signal }
    );
}

export function removeInlineCRUD(lang: string) {
    const page = document.getElementById('page' + lang);
    if (!page) return;
    page.querySelectorAll('.section-crud-overlay').forEach((el) => el.remove());
    page.querySelectorAll('.inline-add-bar').forEach((el) => el.remove());
    page.querySelectorAll('.crud-drag-placeholder').forEach((el) => el.remove());
}

/** Toggle visibilidad de sección inline */
function toggleSectionVisibilityInline(lang: string, idx: number) {
    const section = (CONFIG[lang] as PostalLangConfig | undefined)?.sections?.[idx];
    if (!section) return;
    section.visible = section.visible === false ? true : false;
    refreshAfterSectionChange(lang);
}

/** Eliminar sección inline */
function deleteSectionInline(lang: string, idx: number) {
    const sections = (CONFIG[lang] as PostalLangConfig | undefined)?.sections;
    if (!sections) return;
    const sec = sections[idx];
    // Título y firma SÍ se pueden borrar: solo se bloquea el fixed genérico
    if (sec?.fixed && sec.type !== 'title' && sec.type !== 'signature') return;
    sections.splice(idx, 1);
    refreshAfterSectionChange(lang);

    // Sincronizar eliminación con el otro idioma (la estructura es compartida)
    if (lang === 'ES' && typeof syncDeleteSectionToJA === 'function') {
        syncDeleteSectionToJA(idx);
    } else if (lang === 'JA' && typeof syncDeleteSectionToES === 'function') {
        syncDeleteSectionToES(idx);
    }
}

function insertNewSection(lang: string, type: PostalSectionType) {
    const sections = (CONFIG[lang] as PostalLangConfig | undefined)?.sections;
    if (!sections) return;

    let newSection: PostalSection;
    if (type === 'title') {
        newSection = {
            type: 'title',
            content: lang === 'JA' ? '新しいタイトル' : 'Nuevo título',
            visible: true,
            bold: true,
            fixed: 'top',
            placeholder: lang === 'JA' ? 'タイトルを入力...' : 'Título...',
        };
        sections.splice(0, 0, newSection);
        refreshAfterSectionChange(lang);
        if (lang === 'ES' && typeof syncAddSectionToJA === 'function') {
            syncAddSectionToJA('title', 0);
        } else if (lang === 'JA' && typeof syncAddSectionToES === 'function') {
            syncAddSectionToES('title', 0);
        }
        return;
    }

    if (type === 'signature') {
        newSection = {
            type: 'signature',
            content: lang === 'JA' ? '署名' : ['Despedida,', 'Nombre'],
            visible: true,
            bold: false,
            placeholder: lang === 'JA' ? '署名を入力...' : ['Ej: Con cariño,', 'Ej: Tu nombre'],
        };
    } else {
        newSection = {
            type: type,
            content:
                type === 'subtitle'
                    ? lang === 'JA'
                        ? '新しいサブタイトル'
                        : 'Nuevo subtítulo'
                    : lang === 'JA'
                      ? '新しいテキスト...'
                      : 'Nuevo texto...',
            visible: true,
            bold: type === 'subtitle',
            // Legacy: las secciones no ancladas guardan `fixed: false` explícito en runtime
            // (el modelo de tipos solo declara 'top' | 'bottom'); se conserva el valor.
            fixed: false as unknown as undefined,
            placeholder:
                type === 'subtitle'
                    ? lang === 'JA'
                        ? 'サブタイトルを入力...'
                        : 'Nuevo subtítulo'
                    : lang === 'JA'
                      ? 'テキストを入力...'
                      : 'Nuevo párrafo...',
        };
    }

    const insertIdx = sections.length;
    sections.splice(insertIdx, 0, newSection);
    refreshAfterSectionChange(lang);

    // Sincronizar adición con el otro idioma: la estructura es compartida. Sin el espejo
    // JA→ES, la sección añadida en japonés no existe en español y el siguiente
    // reconcileJaFromEs (guardar/compartir/cambiar idioma) la descarta en silencio.
    if (lang === 'ES' && typeof syncAddSectionToJA === 'function') {
        syncAddSectionToJA(type, insertIdx);
    } else if (lang === 'JA' && typeof syncAddSectionToES === 'function') {
        syncAddSectionToES(type, insertIdx);
    }
}

let _directEditLang: string | null = null;

export function hideEditHint() {
    _directEditLang = null;
}

export function enterDirectEdit() {
    const lang = _directEditLang || (typeof currentLanguage !== 'undefined' ? currentLanguage.toUpperCase() : 'ES');
    hideEditHint();
    const wasEditing = typeof isEditing === 'function' && isEditing(lang);
    if (!wasEditing) enterEditMode(lang);
    if (typeof setEditSubMode === 'function') setEditSubMode('text');
    if (typeof syncTopbarEditButtons === 'function') syncTopbarEditButtons();
}

export function saveDirectEdit() {
    if (typeof clearGlobalSnapshot === 'function') clearGlobalSnapshot();
    const lang = getCurrentEditingLang();
    if (lang) saveEdits(lang);
    if (typeof _closeAllPanels === 'function') _closeAllPanels();
    if (typeof updateTopbarButtonStates === 'function') updateTopbarButtonStates();
}

export function cancelDirectEdit() {
    const lang = getCurrentEditingLang();
    if (lang) cancelEdits(lang);
    if (typeof _closeAllPanels === 'function') _closeAllPanels();
    if (typeof updateTopbarButtonStates === 'function') updateTopbarButtonStates();
}

// «Restaurar todo» (footer del panel Config) borra solo la configuración de la postal y recarga, como al entrar por
// primera vez: Mis postales, favoritos y ajustes de plantilla sobreviven. Nunca localStorage.clear(), que es de todo el sitio
export async function restoreAllConfig() {
    if (await showCloneConfirm(t('resetMessage'), t('resetTitle'))) resetPostalConfig();
}

export function getCurrentEditingLang() {
    if (isEditing('JA')) return 'JA';
    if (isEditing('ES')) return 'ES';
    return null;
}

export function syncTopbarEditButtons() {
    // El topbar no tiene Editar/Guardar/Cancelar de edición: el guardar/cancelar
    // vive en el footer de cada panel (Textos y Diseño). Aquí solo marcamos el body
    // como "en edición" — las asas de imagen y otros estilos de edición lo necesitan.
    const anyEditing = isEditing('JA') || isEditing('ES');
    document.body.classList.toggle('editing-active', anyEditing);
}

// Click-to-edit desactivado: no-op que conserva la llamada de postal-init.ts.
export function initPostalClickToEdit(_lang: string) {
    // No-op: la edición se entra desde los paneles Textos y Diseño (openTextEdit / openImageDesign de postal-ui.ts)
}
