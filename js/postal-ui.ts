import { CONFIG, POSTAL_STATIC_KEYS, savePostalConfigToStorage } from './postal-config.ts';
import { PostalBp } from './postal-bp.ts';
import { PostalFavorites } from './postal-favorites.ts';
import {
    currentLanguage,
    syncConfigPanel,
    populateTextoPanel,
    applyAllStyles,
    applyPageConfig,
    getCurrentDesignId,
    getCurrentDesignsList,
} from './postal-core.ts';
import { renderPostalContent } from './postal-sections.ts';
import { isEditing, initDirectTextEditing, setContentEditable } from './postal-sections-edit.ts';
import {
    addInlineCRUD,
    removeInlineCRUD,
    enterDirectEdit,
    syncTopbarEditButtons,
    getCurrentEditingLang,
} from './postal-sections-inline.ts';
import { generateDesignGallery, updateGalleryActiveState, expandGalleryGroupForDesign } from './postal-ui-language.ts';
import {
    generateTemplatesPanel,
    reapplyCurrentTemplate,
    cancelTemplatePreview,
    _showPreviewButtons,
} from './postal-ui-templates.ts';
import { setStyle, applySvgConfig, preloadAdjacentImages, ensureActiveDecoHandles } from './postal-svg.ts';
import { PostalSavedUI } from './postal-saved-ui.ts';
import { t } from './postal-i18n.ts';
import { setFlipToggle } from '../components/widgets/flip-toggle/flip-toggle.ts';

export function getCurrentDesignGroups() {
    const langUpper = (typeof currentLanguage !== 'undefined' ? currentLanguage : CONFIG.defaultLanguage).toUpperCase();
    const langCfg = CONFIG[langUpper] as PostalLangConfig | undefined;
    const currentGallery = (langCfg && langCfg.currentGallery) || CONFIG.currentGallery;

    // Si estamos en Galería 02, devolver sus grupos; si no, los de Galería 01
    // (Asumiendo que CONFIG.designGroups2 existe para G2 y CONFIG.designGroups para G1)
    if (currentGallery === 2) {
        return CONFIG.designGroups2 || [];
    }
    return CONFIG.designGroups || [];
}

// Re-export a propósito: hay importadores que lo toman de postal-ui
export { PostalPanelStore } from './postal-panel-store.ts';
import { PostalPanelStore } from './postal-panel-store.ts';
import { renderFull } from './postal-render.ts';
import type { PostalSvgLayer, PostalDesignRef, PostalLangConfig } from './postal-types.ts';

let galleryInitialized = false;

export let _templatePreviewActive = false;
// Snapshot de CONFIG[lang] antes del preview: mapa por idioma ('ES'/'JA') del clon
// deep de cada PostalLangConfig (o null). Se indexa dinámicamente en _restoreFromSnapshot.
export let _templatePreviewSnapshot: Record<string, Record<string, unknown> | null> | null = null;
export let _templatePreviewLang: string | null = null;
export let _templatePreviewId: string | null = null;
export function setTemplatePreviewActive(v: boolean) {
    _templatePreviewActive = v;
}
export function setTemplatePreviewSnapshot(v: Record<string, Record<string, unknown> | null> | null) {
    _templatePreviewSnapshot = v;
}
export function setTemplatePreviewLang(v: string | null) {
    _templatePreviewLang = v;
}
export function setTemplatePreviewId(v: string | null) {
    _templatePreviewId = v;
}

// Máscara de aplicación de plantillas: controla qué secciones aplica cada plantilla
const _TEMPLATE_MASK_DEFAULTS = { config: true, textos: true, diseno: true, galeria: true, editar: true };
let _templateMask = { ..._TEMPLATE_MASK_DEFAULTS };
// Solo se persiste el modo (postalTemplateApplyMode:v1). postalTemplateApplyMask:v1 guardaba la máscara
// y nada la leía: se borra al arrancar de los navegadores que aún la tengan.
try {
    localStorage.removeItem('postalTemplateApplyMask:v1');
} catch (_e) {}

let _globalSnapshot: string | null = null;

export function takeGlobalSnapshot() {
    _globalSnapshot = JSON.stringify(CONFIG);
}

export function clearGlobalSnapshot() {
    _globalSnapshot = null;
}

// Devuelve el CONFIG del snapshot del panel abierto (estado al entrar), o null si no hay.
// Lo usan los botones "Restablecer" para volver al estado de apertura, no a defaults de fábrica.
export function getGlobalSnapshotConfig() {
    if (!_globalSnapshot) return null;
    try {
        return JSON.parse(_globalSnapshot);
    } catch (_e) {
        return null;
    }
}

// La secuencia PROBADA del Cancelar, que reusan applyFullConfig y «Mis postales»: una propia olvida refrescar algo
export function _rerenderFromConfig() {
    // Sincronizar los inputs/selects de los paneles con CONFIG ANTES de aplicar estilos.
    // applyAllStyles/applyPageConfig LEEN el valor del <input>/<select> del panel; si ese
    // control todavía muestra el estado anterior (p. ej. al aplicar una postal guardada con
    // otra orientación/tamaño/color), esos update* reescribirían CONFIG con el valor viejo
    // (clobber) y se perdería lo aplicado. Sincronizar primero (cada helper fija el input
    // desde CONFIG y luego aplica) garantiza lecturas correctas. Se vuelve a sincronizar al
    // final para reflejar cambios derivados del re-render.
    if (typeof syncConfigPanel === 'function') syncConfigPanel();
    if (typeof populateTextoPanel === 'function') populateTextoPanel(currentLanguage);

    // Una pasada por galería con el diseño del idioma ACTIVO: setStyle escribe los dos y un bucle por idioma se pisa
    const activeUpper = (
        typeof currentLanguage !== 'undefined' && currentLanguage ? currentLanguage : 'es'
    ).toUpperCase();
    const otherUpper = activeUpper === 'ES' ? 'JA' : 'ES';

    // setStyle sobrescribe el alias legacy currentDesign (de AMBOS idiomas) en cada llamada
    // (el bucle lo dejaría apuntando a la galería 2) → preservar el del config aplicado.
    const savedAliases: Record<string, unknown> = {};
    const savedLangGalleries: Record<string, number | undefined> = {};
    (['ES', 'JA'] as const).forEach(function (l) {
        if (!CONFIG[l]) return;
        if (CONFIG[l].currentDesign) savedAliases[l] = CONFIG[l].currentDesign;
        savedLangGalleries[l] = CONFIG[l].currentGallery;
    });
    const savedGallery = CONFIG.currentGallery;

    for (const gNum of [1, 2]) {
        const dKey = 'currentDesign' + gNum;
        const activeCfg = CONFIG[activeUpper] as PostalLangConfig | undefined;
        const otherCfg = CONFIG[otherUpper] as PostalLangConfig | undefined;
        const activeRef = activeCfg && (activeCfg[dKey] as PostalDesignRef | undefined);
        const otherRef = otherCfg && (otherCfg[dKey] as PostalDesignRef | undefined);
        const dData = (activeRef && activeRef.id && activeRef) || (otherRef && otherRef.id && otherRef);
        if (dData) {
            CONFIG.currentGallery = gNum;
            (['ES', 'JA'] as const).forEach(function (l) {
                if (CONFIG[l]) CONFIG[l].currentGallery = gNum;
            });
            if (typeof setStyle === 'function') setStyle(dData.id);
        }
    }

    CONFIG.currentGallery = savedGallery;
    (['ES', 'JA'] as const).forEach(function (l) {
        if (!CONFIG[l]) return;
        const savedGal = savedLangGalleries[l];
        if (savedGal !== undefined) CONFIG[l].currentGallery = savedGal;
        if (savedAliases[l]) CONFIG[l].currentDesign = savedAliases[l] as PostalDesignRef;
    });

    // Un idioma en edición inline no se repinta: su contenido es del modo edición y se destruirían sus contenteditable
    (['ES', 'JA'] as const).forEach((langUpper) => {
        if (!CONFIG[langUpper]) return;
        const editingThisLang = typeof isEditing === 'function' && isEditing(langUpper);
        if (!editingThisLang) {
            if (typeof renderPostalContent === 'function') renderPostalContent(langUpper);
            // OBLIGATORIO tras cada renderPostalContent: los nodos recién creados no tienen
            // atributo [contenteditable] ni listeners; sin re-init, setContentEditable no
            // encuentra nada al entrar a Textos y la postal deja de ser editable.
            if (typeof initDirectTextEditing === 'function') initDirectTextEditing(langUpper);
        }
        if (typeof applyAllStyles === 'function') applyAllStyles(langUpper);
        if (typeof applyPageConfig === 'function') applyPageConfig(langUpper);
    });

    if (typeof syncConfigPanel === 'function') syncConfigPanel();
    if (typeof populateTextoPanel === 'function') populateTextoPanel(currentLanguage);
    if (typeof updateLayerVisButtons === 'function') updateLayerVisButtons();
    if (typeof _updateImagenGalleryTabs === 'function') _updateImagenGalleryTabs();
    if (typeof generateDesignGallery === 'function') generateDesignGallery();
    if (typeof updateGalleryActiveState === 'function') updateGalleryActiveState();
    if (typeof applyLayerOrder === 'function') applyLayerOrder();
    if (typeof updateLayerOrderUI === 'function') updateLayerOrderUI();

    // Los setStyle del bucle dejan los sliders del panel Diseño con los valores de la
    // ÚLTIMA iteración (JA/svg2) → re-sincronizar con el idioma/capa activos reales.
    if (typeof applySvgConfig === 'function') applySvgConfig(currentLanguage);

    // Botones de galería de la toolbar + toggle móvil (solo switchGallery los tocaba;
    // sin esto, deshacer un cambio de capa dejaba la toolbar marcando la capa antigua).
    const activeG = typeof getActiveLayer === 'function' ? getActiveLayer() : CONFIG.currentGallery || 2;
    document.querySelectorAll<HTMLElement>('.gallery-tab-btn').forEach(function (btn) {
        btn.classList.toggle('active', parseInt(btn.dataset.gallery!) === activeG);
    });
    document.querySelectorAll<HTMLElement>('.gallery-num-btn').forEach(function (btn) {
        const on = parseInt(btn.dataset.gallery!) === activeG;
        btn.classList.toggle('active', on);
        btn.classList.toggle('is-active', on);
    });
    if (typeof _updateDesignIndicator === 'function') _updateDesignIndicator();
}

// Punto ÚNICO del Cancelar y del undo/redo. El catálogo estático NUNCA se toca: el getter `designs` debe sobrevivir
export function applyFullConfig(configObj: Record<string, unknown> | null | undefined) {
    if (!configObj || typeof configObj !== 'object' || typeof CONFIG === 'undefined') return;
    const staticKeys =
        typeof POSTAL_STATIC_KEYS !== 'undefined' ? POSTAL_STATIC_KEYS : ['designGroups', 'designGroups2', 'designs'];
    // Replace simétrico: claves editables que ya no existan en el config entrante se eliminan
    Object.keys(CONFIG).forEach((k) => {
        if (!staticKeys.includes(k) && !(k in configObj)) delete CONFIG[k];
    });
    Object.keys(configObj).forEach((k) => {
        if (!staticKeys.includes(k)) CONFIG[k] = configObj[k];
    });
    // Síncrono y por el coordinador, que silencia su propio eco: PostalHistory re-toma el snapshot justo después
    renderFull();
}

export function restoreGlobalSnapshot() {
    if (_globalSnapshot) {
        const snap = JSON.parse(_globalSnapshot);
        _globalSnapshot = null;
        applyFullConfig(snap);
    }
}
export let editSubMode = 'text'; // 'text' o 'image' — sub-modo dentro de edición
let _opacityPreviewTimer: ReturnType<typeof setTimeout> | null = null; // Timer para previsualización temporal de opacidad

// No-op a propósito: editar la imagen no atenúa la decoración (la selección es .deco-active y lo visto se exporta)
export function applyEditImageOpacity(_lang?: string) {
    /* no-op intencional — ver restoreDesignOpacity para la opacidad real */
}

/**
 * Restaura la opacidad real del diseño (desde CONFIG) en todos los deco-containers
 * del idioma dado. Se usa al salir del modo imagen o al guardar/cancelar.
 */
export function restoreDesignOpacity(lang?: string) {
    const langUpper = (lang || currentLanguage || 'es').toUpperCase();
    if (_opacityPreviewTimer) {
        clearTimeout(_opacityPreviewTimer);
        _opacityPreviewTimer = null;
    }
    [1, 2].forEach((g) => {
        const langCfg = CONFIG[langUpper] as PostalLangConfig | undefined;
        const svgConfig = langCfg && (langCfg['svg' + g] as PostalSvgLayer | undefined);
        const opacity = svgConfig ? 1 - (svgConfig.opacity || 0) / 100 : 1;
        const dc = document.getElementById('decorationAreaG' + g + langUpper);
        if (dc) dc.style.opacity = String(opacity);
    });
}

/**
 * Muestra la opacidad real del slider durante 5 segundos y luego
 * vuelve a 50% si seguimos en modo imagen.
 */
export function previewRealOpacityTemporarily() {
    if (editSubMode !== 'image') return;
    const lang = getCurrentEditingLang ? getCurrentEditingLang() : currentLanguage.toUpperCase();
    if (!lang) return;

    const activeGallery = CONFIG.currentGallery || 2;
    const langCfg = CONFIG[lang] as PostalLangConfig | undefined;
    const svgConfig = langCfg && (langCfg['svg' + activeGallery] as PostalSvgLayer | undefined);
    const realOpacity = svgConfig ? 1 - (svgConfig.opacity || 0) / 100 : 1;
    const dc = document.getElementById('decorationAreaG' + activeGallery + lang);
    if (dc) dc.style.opacity = String(realOpacity);

    if (_opacityPreviewTimer) clearTimeout(_opacityPreviewTimer);

    _opacityPreviewTimer = setTimeout(() => {
        _opacityPreviewTimer = null;
        if (editSubMode === 'image' && getCurrentEditingLang && getCurrentEditingLang() === lang) {
            applyEditImageOpacity(lang);
        }
    }, 5000);
}

/**
 * Cambia entre sub-modo texto e imagen dentro del modo edición.
 * - 'text': contenteditable activo, CRUD overlays visibles, decos no interactivos
 * - 'image': contenteditable desactivado, decos interactivos (arrastrar SVG), CRUD oculto
 */
export function setEditSubMode(mode: string) {
    const prevMode = editSubMode;
    editSubMode = mode;

    try {
        localStorage.setItem('postalEditSubMode', mode);
    } catch (_e) {}

    const lang = getCurrentEditingLang ? getCurrentEditingLang() : currentLanguage.toUpperCase();
    if (!lang) return;

    const page = document.getElementById('page' + lang);
    const btnText = document.getElementById('btnSubmodeText');
    const btnImage = document.getElementById('btnSubmodeImage');

    if (mode === 'text') {
        if (page) {
            page.classList.add('edit-mode-text');
            page.classList.remove('edit-mode-image');
        }
        setContentEditable(lang, true);
        addInlineCRUD(lang);
        if (btnText) btnText.classList.add('active');
        if (btnImage) btnImage.classList.remove('active');
        if (prevMode === 'image') {
            restoreDesignOpacity(lang);
        }
    } else {
        if (page) {
            page.classList.remove('edit-mode-text');
            page.classList.add('edit-mode-image');
        }
        setContentEditable(lang, false);
        removeInlineCRUD(lang);
        updateDecoActiveClass(lang);
        if (btnText) btnText.classList.remove('active');
        if (btnImage) btnImage.classList.add('active');
        if (typeof ensureActiveDecoHandles === 'function') {
            ensureActiveDecoHandles();
        }
    }
}

/**
 * Marca el deco-container de la galería activa con la clase .deco-active
 * para que solo ese muestre el borde pulsante en modo imagen.
 */
export function updateDecoActiveClass(lang?: string) {
    const langUpper = (lang || currentLanguage || 'es').toUpperCase();
    const activeGallery = CONFIG.currentGallery || 2;

    ['JA', 'ES'].forEach((l) => {
        [1, 2].forEach((g) => {
            const dc = document.getElementById('decorationAreaG' + g + l);
            if (dc) {
                dc.classList.toggle('deco-active', g === activeGallery && l === langUpper);
            }
        });
    });

    if (typeof ensureActiveDecoHandles === 'function') {
        ensureActiveDecoHandles();
    }
}

/**
 * Genera mini-previews de las capas (deco-containers) dentro
 * de la sección Imagen del panel Diseño.
 */
function updateLayerPreviews() {
    const langUpper = currentLanguage.toUpperCase();
    const container = document.getElementById('layerPreviewsContainer');
    if (!container) return;

    container.innerHTML = '';
    const activeGallery = CONFIG.currentGallery || 2;

    [1, 2].forEach((g) => {
        const decoId = 'decorationAreaG' + g + langUpper;
        const deco = document.getElementById(decoId);
        const preview = document.createElement('div');
        preview.className = 'layer-preview' + (g === activeGallery ? ' layer-active' : '');
        preview.title = 'Capa ' + g;

        const thumb = document.createElement('div');
        thumb.className = 'layer-thumb';
        if (deco) {
            const svgEl = deco.querySelector('svg');
            const imgEl = deco.querySelector('img');
            if (svgEl) {
                const clone = svgEl.cloneNode(true) as SVGElement;
                clone.removeAttribute('style');
                clone.setAttribute('width', '100%');
                clone.setAttribute('height', '100%');
                thumb.appendChild(clone);
            } else if (imgEl && imgEl.src) {
                const img = document.createElement('img');
                img.src = imgEl.src;
                img.style.cssText = 'width:100%;height:100%;object-fit:contain;';
                thumb.appendChild(img);
            }
        }

        const label = document.createElement('span');
        label.className = 'layer-label';
        label.textContent = String(g);

        preview.appendChild(thumb);
        preview.appendChild(label);
        preview.addEventListener('click', () => {
            switchDesignPanelGallery(g);
            updateLayerPreviews();
        });
        container.appendChild(preview);
    });
}

// ⚠️ FUENTE ÚNICA de la capa seleccionada. 1 = líneas/vectores · 2 = ilustraciones
// Sincroniza Diseño / Galería / Plantillas: todos LEEN con getActiveLayer y ESCRIBEN con
// setActiveLayer (pareja global + idioma), igual que el patrón del ojo (updateLayerVisButtons).
export function getActiveLayer(langUpper?: string) {
    if (typeof CONFIG === 'undefined') return 2;
    const lu = (langUpper || (typeof currentLanguage !== 'undefined' ? currentLanguage : 'es')).toUpperCase();
    const luCfg = CONFIG[lu] as PostalLangConfig | undefined;
    return (luCfg && luCfg.currentGallery) || CONFIG.currentGallery || 2;
}
export function setActiveLayer(galleryNumber: number, langUpper?: string) {
    if (typeof CONFIG === 'undefined') return;
    const lu = (langUpper || (typeof currentLanguage !== 'undefined' ? currentLanguage : 'es')).toUpperCase();
    CONFIG.currentGallery = galleryNumber;
    if (CONFIG[lu]) (CONFIG[lu] as PostalLangConfig).currentGallery = galleryNumber;
}

export function switchGallery(galleryNumber: number) {
    const langUpper = currentLanguage.toUpperCase();

    // Guardar la galería (fuente de verdad única: global + idioma)
    setActiveLayer(galleryNumber, langUpper);

    document.querySelectorAll<HTMLElement>('.gallery-tab-btn').forEach((btn) => {
        btn.classList.remove('active');
        if (parseInt(btn.dataset.gallery!) === galleryNumber) {
            btn.classList.add('active');
        }
    });

    // Actualizar botones de selector de galería (topbar legacy + nueva toolbar)
    document.querySelectorAll<HTMLElement>('.gallery-num-btn').forEach((btn) => {
        btn.classList.remove('active', 'is-active');
        if (parseInt(btn.dataset.gallery!) === galleryNumber) {
            btn.classList.add('active', 'is-active');
        }
    });

    galleryInitialized = false;
    generateDesignGallery();
    galleryInitialized = true;

    const groups = getCurrentDesignGroups();

    outerLoop: for (const group of groups) {
        if (group.designs && group.designs.length > 0) {
            const firstDesign = group.designs[0]!;
            const folder = group.folder || '';
            selectDesign(firstDesign.id, firstDesign.emoji!, firstDesign.name!, folder, '');
            break outerLoop;
        }
        if (group.subgroups) {
            for (const subgroup of group.subgroups) {
                if (subgroup.designs && subgroup.designs.length > 0) {
                    const firstDesign = subgroup.designs[0]!;
                    const folder = group.folder || '';
                    const subfolder = subgroup.folder || '';
                    selectDesign(firstDesign.id, firstDesign.emoji!, firstDesign.name!, folder, subfolder);
                    break outerLoop;
                }
            }
        }
    }

    updateDecoActiveClass(langUpper);

    updateGalleryActiveState();
}

export function switchGalleryWithoutSelect(galleryNumber: number) {
    const langUpper = currentLanguage.toUpperCase();

    // Guardar la galería (fuente de verdad única: global + idioma)
    setActiveLayer(galleryNumber, langUpper);

    document.querySelectorAll<HTMLElement>('.gallery-tab-btn').forEach((btn) => {
        btn.classList.remove('active');
        if (parseInt(btn.dataset.gallery!) === galleryNumber) {
            btn.classList.add('active');
        }
    });

    // Actualizar botones de selector de galería (topbar legacy + nueva toolbar)
    document.querySelectorAll<HTMLElement>('.gallery-num-btn').forEach((btn) => {
        btn.classList.remove('active', 'is-active');
        if (parseInt(btn.dataset.gallery!) === galleryNumber) {
            btn.classList.add('active', 'is-active');
        }
    });

    galleryInitialized = false;
    generateDesignGallery();
    galleryInitialized = true;

    updateDecoActiveClass(langUpper);
}

export function updateTopbarButtonStates() {
    // Botones legacy (top-bar)
    const btnDesign = document.getElementById('btnDesign');
    // Botones nuevos (.edt-toolbar, la pill compartida)
    const btnGallery = document.getElementById('btnGallery');
    const btnConfig = document.getElementById('btnConfig');
    const btnTexto = document.getElementById('btnTextos'); // "Textos" abre el panel de estilos
    const btnImagen = document.getElementById('btnImagen');
    const btnPlantillas = document.getElementById('btnPlantillas');
    const btnGuardados = document.getElementById('btnGuardados');
    const btnMas = document.getElementById('btnMas');

    const mainContainer = document.querySelector('.main-container');
    const isPanelOpen = PostalPanelStore.get() !== null;

    [btnDesign, btnGallery, btnConfig, btnTexto, btnImagen, btnPlantillas, btnGuardados, btnMas].forEach(
        function (btn) {
            if (btn) {
                btn.classList.remove('panel-active', 'is-active');
            }
        }
    );

    if (mainContainer) {
        if (isPanelOpen) {
            mainContainer.classList.add('panel-open');
        } else {
            mainContainer.classList.remove('panel-open');
        }
    }

    // Desktop: permitir reposicionar la barra vertical (evitar solape con panel lateral)
    document.body.classList.toggle('postal-panel-open', isPanelOpen);

    // Marcar el botón activo (soporta ambas clases para compatibilidad)
    if (PostalPanelStore.get() === 'design' || PostalPanelStore.get() === 'gallery') {
        if (btnGallery) {
            btnGallery.classList.add('is-active');
            btnGallery.classList.add('panel-active');
        }
        if (btnDesign) {
            btnDesign.classList.add('panel-active');
        }
    }
    if (PostalPanelStore.get() === 'config' && btnConfig) {
        btnConfig.classList.add('is-active');
    }
    if (PostalPanelStore.get() === 'texto' && btnTexto) {
        btnTexto.classList.add('is-active');
    }
    if (PostalPanelStore.get() === 'imagen' && btnImagen) {
        btnImagen.classList.add('is-active');
    }
    if (PostalPanelStore.get() === 'plantillas' && btnPlantillas) {
        btnPlantillas.classList.add('is-active');
    }
    if (PostalPanelStore.get() === 'guardados' && btnGuardados) {
        btnGuardados.classList.add('is-active');
    }
    if (PostalPanelStore.get() === 'mas' && btnMas) {
        btnMas.classList.add('is-active');
    }

    [
        { btn: btnGallery, name: 'gallery' },
        { btn: btnConfig, name: 'config' },
        { btn: btnTexto, name: 'texto' },
        { btn: btnImagen, name: 'imagen' },
        { btn: btnPlantillas, name: 'plantillas' },
        { btn: btnGuardados, name: 'guardados' },
        { btn: btnMas, name: 'mas' },
    ].forEach(function (item) {
        if (item.btn) {
            item.btn.setAttribute('aria-expanded', PostalPanelStore.get() === item.name ? 'true' : 'false');
        }
    });
}

export function saveConfig() {
    clearGlobalSnapshot();
    if (typeof savePostalConfigToStorage === 'function') savePostalConfigToStorage();
    _closeAllPanels();
}

export function cancelConfig() {
    restoreGlobalSnapshot();
    _closeAllPanels();
}

export function saveText() {
    clearGlobalSnapshot();
    if (typeof savePostalConfigToStorage === 'function') savePostalConfigToStorage();
    _closeAllPanels();
}

export function cancelText() {
    restoreGlobalSnapshot();
    _closeAllPanels();
}

// Mismo draft que Config/Textos: una tarjeta aplica en vivo y Cancelar vuelve al snapshot de togglePostalPanel
export function saveGuardados() {
    if (typeof clearGlobalSnapshot === 'function') clearGlobalSnapshot();
    if (typeof savePostalConfigToStorage === 'function') savePostalConfigToStorage();
    _closeAllPanels();
}

export function cancelGuardados() {
    restoreGlobalSnapshot();
    _closeAllPanels();
}

export function _closeAllPanels() {
    let shouldRestore = false;
    [
        'designGalleryPanel',
        'designsDropdown',
        'postal-panel-config',
        'postal-panel-texto',
        'postal-panel-imagen',
        'postal-panel-plantillas',
        'postal-panel-guardados',
        'postal-panel-mas',
    ].forEach(function (id) {
        const el = document.getElementById(id);
        if (el && (el.classList.contains('active') || el.classList.contains('is-active'))) {
            shouldRestore = true;
            if (id === 'postal-panel-plantillas' && typeof cancelTemplatePreview === 'function') {
                cancelTemplatePreview();
            }
            el.classList.remove('active', 'is-active', 'no-animation');
        }
    });

    if (shouldRestore) {
        restoreGlobalSnapshot();
    }
    PostalPanelStore.set(null);
}

export function togglePostalPanel(name: string) {
    const panelIdMap: Record<string, string> = {
        config: 'postal-panel-config',
        texto: 'postal-panel-texto',
        imagen: 'postal-panel-imagen',
        plantillas: 'postal-panel-plantillas',
        guardados: 'postal-panel-guardados',
        mas: 'postal-panel-mas',
    };
    const panelId = panelIdMap[name];
    const panel = panelId ? document.getElementById(panelId) : null;
    if (!panel) return;

    if (PostalPanelStore.get() === name) {
        panel.classList.remove('is-active');
        PostalPanelStore.set(null);
        updateTopbarButtonStates();
        return;
    }
    // Sin snapshot para «Más» (acciones inmediatas): cerrarlo lo restauraría y desharía lo recién hecho desde él
    if (name !== 'mas' && !PostalPanelStore.get() && !_globalSnapshot) {
        takeGlobalSnapshot();
    }

    // Cerrar todos los paneles antes de abrir el nuevo
    _closeAllPanels();

    if (name !== 'mas' && !_globalSnapshot) {
        takeGlobalSnapshot();
    }

    panel.classList.add('is-active');
    PostalPanelStore.set(name);

    if (name === 'imagen') {
        applySvgConfig(currentLanguage);
        updateLayerPreviews();
        updateLayerVisButtons();
        applyLayerOrder();
        updateLayerOrderUI();
        _updateImagenGalleryTabs();
        _updateDesignIndicator();
    }
    if (name === 'plantillas') {
        _loadTemplateApplyMode();
        _syncTemplateApplyModeUI();
        _loadTemplateOrientation();
        _syncTemplateOrientationUI();
        applyTemplateOrientationFilter();
        if (typeof generateTemplatesPanel === 'function') generateTemplatesPanel(currentLanguage);
        _updateImagenGalleryTabs();
        applyLayerOrder();
        updateLayerOrderUI();
        _updateDesignIndicator();
    }
    if (name === 'guardados' && PostalSavedUI) {
        PostalSavedUI.render();
    }

    updateTopbarButtonStates();
}

/**
 * "Diseño" (toolbar): abre el panel de imagen Y entra en edición de imagen
 * (arrastrar / redimensionar / rotar la decoración activa). Reusa el modo edición
 * con snapshot para que Guardar/Cancelar afecten también a la imagen.
 */
export function openImageDesign() {
    const lang = (typeof currentLanguage !== 'undefined' ? currentLanguage : 'es').toUpperCase();
    // Ya abierto: no togglear. El panel Diseño solo se cierra con el Guardar/Cancelar de su footer
    if (PostalPanelStore.get() === 'imagen') return;
    // Respetar la capa seleccionada por el usuario (persistida y sincronizada entre los tres
    // paneles); default g2 = Ilustraciones. NO se sobreescribe según el contenido.
    const editLayer = getActiveLayer(lang);
    setActiveLayer(editLayer, lang);

    if (typeof isEditing === 'function' && !isEditing(lang) && typeof enterDirectEdit === 'function') {
        enterDirectEdit();
    }
    if (typeof setEditSubMode === 'function') setEditSubMode('image');
    togglePostalPanel('imagen');
    if (typeof syncTopbarEditButtons === 'function') syncTopbarEditButtons();
}

/**
 * "Editar" (toolbar): abre el panel de texto Y entra en edición de texto
 * (contenteditable + CRUD de secciones).
 */
export function openTextEdit() {
    const lang = (typeof currentLanguage !== 'undefined' ? currentLanguage : 'es').toUpperCase();
    // Ya abierto: no togglear. El panel Textos solo se cierra con Guardar/Cancelar
    // del footer, porque el usuario edita también el contenido sobre la postal.
    if (PostalPanelStore.get() === 'texto') return;
    if (typeof isEditing === 'function' && !isEditing(lang) && typeof enterDirectEdit === 'function') {
        enterDirectEdit();
    }
    if (typeof setEditSubMode === 'function') setEditSubMode('text');
    togglePostalPanel('texto');
    if (typeof syncTopbarEditButtons === 'function') syncTopbarEditButtons();
}

// Función para alternar el desplegable de diseños (alias legacy → abre la Galería)
export function toggleDesignsDropdown() {
    toggleDesignGallery();
}

export function _updateDesignIndicator() {
    const dns = document.querySelectorAll('.selected-design-number');
    const nms = document.querySelectorAll('.selected-design-name');
    if (dns.length === 0 && nms.length === 0) return;
    const id = typeof getCurrentDesignId === 'function' ? getCurrentDesignId() : null;
    if (!id || id === 'blank') {
        dns.forEach((dn) => (dn.textContent = '-'));
        nms.forEach((nm) => (nm.textContent = t ? t('Ninguno') : 'Ninguno'));
        return;
    }
    let name = id;
    let num = '';
    if (typeof getCurrentDesignsList === 'function') {
        const all = getCurrentDesignsList(); // [visibles..., ocultos...]
        const idx = all.findIndex((d) => d.id === id);
        const item = all[idx]; // undefined si idx < 0
        if (idx >= 0 && item && item.name) name = item.name;
        // Número = posición 1-based entre los visibles (coincide con la galería).
        // Los ocultos no tienen número visible.
        const isHidden =
            typeof PostalFavorites !== 'undefined' && PostalFavorites.isHidden && PostalFavorites.isHidden(id);
        if (!isHidden && idx >= 0) num = String(idx + 1);
    }
    dns.forEach((dn) => (dn.textContent = num || '-'));
    nms.forEach((nm) => (nm.textContent = t ? t(name) : name));
}

export function switchDesignPanelGallery(galleryNumber: number) {
    switchGalleryWithoutSelect(galleryNumber);
    _updateImagenGalleryTabs();
    applySvgConfig(currentLanguage);
    updateGalleryActiveState();
    updateLayerPreviews();
    _updateDesignIndicator();
    const _switchDesignId = typeof getCurrentDesignId === 'function' ? getCurrentDesignId() : null;
    if (_switchDesignId) {
        setTimeout(() => {
            if (typeof expandGalleryGroupForDesign === 'function') expandGalleryGroupForDesign(_switchDesignId);
            const panel = document.getElementById('designGalleryPanel');
            const activeItem = panel && panel.querySelector('.gallery-item.active');
            // Móvil: con 'center' la cabecera del grupo queda cortada bajo el bloque Capas
            const _blockMode = PostalBp.isMobile() ? 'nearest' : 'center';
            if (activeItem) activeItem.scrollIntoView({ block: _blockMode, behavior: 'auto' });
        }, 50);
    }
}

// Ocultar/Mostrar capa SVG (visibilidad). Persistido en CONFIG[lang].svgN.hidden
// para que se respete en el render y la exportación.
export function toggleLayerVisibility(galleryNumber: number) {
    const btns = document.querySelectorAll('.layer-vis-btn[data-gallery="' + galleryNumber + '"]');
    if (!btns.length) return;
    const willHide = btns[0]!.classList.contains('is-on'); // estaba visible → ocultar

    btns.forEach(function (btn) {
        btn.classList.toggle('is-on', !willHide);
        const icon = btn.querySelector('i');
        if (icon) {
            icon.classList.toggle('fa-eye', !willHide);
            icon.classList.toggle('fa-eye-slash', willHide);
        }
    });

    (['ES', 'JA'] as const).forEach((lang) => {
        const langCfg = CONFIG[lang];
        const svgLayer = langCfg && (langCfg['svg' + galleryNumber] as PostalSvgLayer | undefined);
        if (svgLayer) {
            svgLayer.hidden = willHide;
        }
        const deco = document.getElementById('decorationAreaG' + galleryNumber + lang);
        if (deco) {
            deco.style.display = willHide ? 'none' : '';
        }
    });
}

export function updateLayerVisButtons() {
    const langUpper = (typeof currentLanguage !== 'undefined' ? currentLanguage : 'es').toUpperCase();
    [1, 2].forEach((g) => {
        const langCfg = CONFIG[langUpper] as PostalLangConfig | undefined;
        const svgLayer = langCfg && (langCfg['svg' + g] as PostalSvgLayer | undefined);
        const hidden = !!(svgLayer && svgLayer.hidden);
        document.querySelectorAll('.layer-vis-btn[data-gallery="' + g + '"]').forEach(function (btn) {
            btn.classList.toggle('is-on', !hidden);
            const icon = btn.querySelector('i');
            if (icon) {
                icon.classList.toggle('fa-eye', !hidden);
                icon.classList.toggle('fa-eye-slash', hidden);
            }
        });
    });
}

// Por defecto: capa 1 (Líneas y Vectores) ARRIBA, capa 2 (Ilustraciones) DEBAJO. Al tocar
// cualquiera de las dos badges se invierte el orden (z-index) y los números. Es DRAFT del
// panel Diseño: se persiste al Guardar y se revierte al Cancelar (vía snapshot + re-render).
export function toggleLayerOrder() {
    if (typeof CONFIG === 'undefined') return;
    CONFIG.layersSwapped = !CONFIG.layersSwapped;
    applyLayerOrder();
    updateLayerOrderUI();
}
// Aplica el orden a la postal: clase global en <body> → el CSS invierte el z-index de las decos.
export function applyLayerOrder() {
    document.body.classList.toggle('layers-swapped', !!(typeof CONFIG !== 'undefined' && CONFIG.layersSwapped));
}
// Refleja el orden en las badges: la capa de ARRIBA muestra "1" y la de abajo "2". El
// resaltado azul lo pone el CSS sobre la capa SELECCIONADA (.is-editing), no sobre el número.
export function updateLayerOrderUI() {
    const swapped = !!(typeof CONFIG !== 'undefined' && CONFIG.layersSwapped);
    document.querySelectorAll('.layer-row .layer-num').forEach(function (el) {
        const row = el.closest<HTMLElement>('.layer-row');
        const g = row ? parseInt(row.dataset.gallery!, 10) : 0;
        if (!g) return;
        const shown = swapped ? (g === 1 ? 2 : 1) : g; // sin swap: G1→1, G2→2
        el.textContent = String(shown);
    });
}
if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', function () {
        applyLayerOrder();
        updateLayerOrderUI();
    });
}

// Refleja la capa SELECCIONADA en los TRES paneles (Diseño, Galería, Plantillas) a la vez.
// Lee la fuente de verdad (getActiveLayer) e ignora cualquier argumento: mismo patrón
// idempotente que updateLayerVisButtons (ojo). Los selectores son globales, sin scope de panel.
export function _updateImagenGalleryTabs() {
    const galleryNumber = getActiveLayer();
    document.querySelectorAll<HTMLElement>('.imagen-tab-btn').forEach((btn) => {
        btn.classList.toggle('active', parseInt(btn.dataset.gallery!) === galleryNumber);
    });
    [1, 2].forEach((g) => {
        document.querySelectorAll('.layer-row[data-gallery="' + g + '"]').forEach(function (row) {
            row.classList.toggle('is-editing', g === galleryNumber);
        });
        document.querySelectorAll('.segmented-btn[data-gallery="' + g + '"]').forEach(function (btn) {
            btn.classList.toggle('is-editing', g === galleryNumber);
            btn.classList.toggle('active', g === galleryNumber);
        });
        // Acciones inline de la galería (ojo y reset)
        document.querySelectorAll<HTMLElement>('.layer-actions-' + g).forEach(function (actions) {
            actions.style.display = g === galleryNumber ? 'flex' : 'none';
        });
    });
}

// Los presets Todo/Solo diseño (más abajo) son la ÚNICA fuente de _templateMask
export function getTemplateMask() {
    return _templateMask;
}

// ⚠️ Los dos modos de «qué aplicar» son EXCLUYENTES
// UI: dos botones alternos (Todo / Solo diseño). Cada modo es un preset de la máscara
// subyacente (_templateMask), que es lo que consume _applyTemplateToConfig.
//   Todo        → aplica las 5 secciones.
//   Solo diseño → config + diseño + galería; deja fuera textos (fuente) y contenido (editar),
//                 para conservar lo que el usuario haya escrito.
const _TEMPLATE_MASK_PRESETS = {
    todo: { config: true, textos: true, diseno: true, galeria: true, editar: true },
    diseno: { config: true, textos: false, diseno: true, galeria: true, editar: false },
};
let _templateApplyMode: 'todo' | 'diseno' = 'todo';

function _loadTemplateApplyMode() {
    try {
        const saved = localStorage.getItem('postalTemplateApplyMode:v1');
        if (saved === 'todo' || saved === 'diseno') _templateApplyMode = saved;
    } catch (_e) {}
    _templateMask = { ..._TEMPLATE_MASK_PRESETS[_templateApplyMode] };
}

export function setTemplateApplyMode(mode: string) {
    if (mode !== 'todo' && mode !== 'diseno') return;
    _templateApplyMode = mode;
    _templateMask = { ..._TEMPLATE_MASK_PRESETS[mode] };
    try {
        localStorage.setItem('postalTemplateApplyMode:v1', mode);
    } catch (_e) {}
    _syncTemplateApplyModeUI();
    if (typeof reapplyCurrentTemplate === 'function') reapplyCurrentTemplate();
}

export function toggleTemplateApplyMode() {
    setTemplateApplyMode(_templateApplyMode === 'todo' ? 'diseno' : 'todo');
}

function _syncTemplateApplyModeUI() {
    const btn = document.getElementById('tplApplyToggle');
    if (!btn) return;
    const diseno = _templateApplyMode === 'diseno';
    setFlipToggle(btn, diseno); // is-active + aria-pressed
    const label = btn.querySelector<HTMLElement>('.edt-flip__label');
    if (label) {
        const key = diseno ? 'tplApplyDesign' : 'tplApplyAll';
        label.setAttribute('data-i18n', key);
        label.textContent = t(key);
    }
}

// No es solo un filtro de texto: alterna entre el conjunto de grupos horizontales y el de
// verticales (data-orientation en cada .gallery-group). Default por dispositivo: móvil arranca
// en vertical (default de móvil), escritorio en horizontal.
let _templateOrientation = 'horizontal';

function _defaultTemplateOrientation() {
    return PostalBp.isMobile() ? 'vertical' : 'horizontal';
}

function _loadTemplateOrientation() {
    let saved = null;
    try {
        saved = localStorage.getItem('postalTemplateOrientation:v1');
    } catch (_e) {}
    _templateOrientation = saved === 'horizontal' || saved === 'vertical' ? saved : _defaultTemplateOrientation();
}

export function setTemplateOrientation(orient: string) {
    if (orient !== 'horizontal' && orient !== 'vertical') return;
    _templateOrientation = orient;
    try {
        localStorage.setItem('postalTemplateOrientation:v1', orient);
    } catch (_e) {}
    _syncTemplateOrientationUI();
    applyTemplateOrientationFilter();
}

export function toggleTemplateOrientation() {
    setTemplateOrientation(_templateOrientation === 'horizontal' ? 'vertical' : 'horizontal');
}

function _syncTemplateOrientationUI() {
    const btn = document.getElementById('tplOrientToggle');
    if (!btn) return;
    const vertical = _templateOrientation === 'vertical';
    setFlipToggle(btn, vertical); // is-active + aria-pressed
    // La etiqueta refleja el estado ACTUAL (traducida) y su data-i18n se actualiza para
    // que translateEditorUI la resuelva bien al cambiar de idioma.
    const label = btn.querySelector<HTMLElement>('.edt-flip__label');
    if (label) {
        const key = vertical ? 'tplOrientVert' : 'tplOrientHoriz';
        label.setAttribute('data-i18n', key);
        label.textContent = t(key);
    }
}

function applyTemplateOrientationFilter() {
    const panel = document.getElementById('postal-panel-plantillas');
    if (!panel) return;
    panel.querySelectorAll<HTMLElement>('.gallery-group[data-orientation]').forEach((g) => {
        g.style.display = g.dataset.orientation === _templateOrientation ? '' : 'none';
    });
}

// Restablecer los "Ajustes de Plantilla" a sus valores por defecto: modo "Todo" y orientación
// por dispositivo (móvil → vertical, escritorio → horizontal).
export function resetTemplateSettings() {
    setTemplateApplyMode('todo');
    setTemplateOrientation(_defaultTemplateOrientation());
}

const _gallerySnapshot = null;

export function toggleDesignGallery() {
    const panel = document.getElementById('designGalleryPanel');

    if (!panel) return;

    if (PostalPanelStore.get() === 'gallery') {
        panel.classList.remove('active', 'is-active', 'no-animation');
        PostalPanelStore.set(null);
        restoreGlobalSnapshot();
        updateTopbarButtonStates();
        return;
    }

    if (!_globalSnapshot) {
        takeGlobalSnapshot();
    }

    const hadPanelOpen = PostalPanelStore.get() !== null;
    _closeAllPanels();

    if (hadPanelOpen) {
        panel.classList.add('no-animation');
    } else {
        panel.classList.remove('no-animation');
    }
    panel.classList.add('active', 'is-active');
    PostalPanelStore.set('gallery');

    // Inicializar galería la primera vez que se abre
    if (!galleryInitialized) {
        generateDesignGallery();
        galleryInitialized = true;
    }

    updateGalleryActiveState();
    _updateImagenGalleryTabs();
    applyLayerOrder();
    updateLayerOrderUI();
    updateTopbarButtonStates();

    const currentDesign = getCurrentDesignId();
    setTimeout(() => {
        if (currentDesign) {
            expandGalleryGroupForDesign(currentDesign);
        }
        const activeItem = panel.querySelector('.gallery-item.active');
        if (activeItem) {
            // Móvil: con 'center' la cabecera del grupo queda cortada bajo el bloque Capas
            const _blockMode = PostalBp.isMobile() ? 'nearest' : 'center';
            activeItem.scrollIntoView({ block: _blockMode, behavior: 'auto' });
        }
    }, 100);
}

// Guarda los cambios de la galería (solo cierra el panel)
export function saveGallery() {
    clearGlobalSnapshot();
    if (typeof savePostalConfigToStorage === 'function') savePostalConfigToStorage();
    if (typeof _templatePreviewActive !== 'undefined' && _templatePreviewActive) {
        _templatePreviewActive = false;
        _templatePreviewSnapshot = null;
        _templatePreviewLang = null;
        _templatePreviewId = null;
        if (typeof _showPreviewButtons === 'function') _showPreviewButtons(false);
    }
    _closeAllPanels();
}

// Cancela los cambios hechos en la galería
export function cancelGallery() {
    if (typeof _templatePreviewActive !== 'undefined' && _templatePreviewActive) {
        _templatePreviewActive = false;
        _templatePreviewSnapshot = null;
        _templatePreviewLang = null;
        _templatePreviewId = null;
        if (typeof _showPreviewButtons === 'function') _showPreviewButtons(false);
    }

    restoreGlobalSnapshot();
    _closeAllPanels();
}

export function selectDesign(designId: string, emoji: string, name: string, folder = '', subfolder = '') {
    const designItem = document.querySelector<HTMLElement>(`.design-item[data-design="${designId}"]`);
    const galleryItem = document.querySelector<HTMLElement>(`.gallery-item[data-design="${designId}"]`);
    const designNumber = designItem ? designItem.dataset.number : galleryItem ? galleryItem.dataset.number : '1';

    const displayNumbers = document.querySelectorAll('.selected-design-number');
    const displayEmojis = document.querySelectorAll('#selectedDesignEmoji, .selectedDesignEmoji');
    const displayNames = document.querySelectorAll('.selected-design-name');
    displayNumbers.forEach((el) => (el.textContent = designNumber as string));
    displayEmojis.forEach((el) => (el.textContent = emoji));
    displayNames.forEach((el) => (el.textContent = t ? t(name) : name));

    (setStyle as (style: string, folder?: string, subfolder?: string) => void)(designId, folder, subfolder);

    if (typeof preloadAdjacentImages === 'function') {
        preloadAdjacentImages(designId);
    }

    document.querySelectorAll<HTMLElement>('.design-item').forEach((item) => {
        item.classList.remove('active');
        if (item.dataset.design === designId) {
            item.classList.add('active');
        }
    });

    if (typeof updateLayerPreviews === 'function') {
        setTimeout(updateLayerPreviews, 100);
    }
}

export function expandGroupForDesign(designId: string) {
    const dropdownItem = document.querySelector(
        `.design-group-items .design-item[data-design="${designId}"], .design-subgroup-items .design-item[data-design="${designId}"]`
    );
    if (dropdownItem) {
        const subgroup = dropdownItem.closest('.design-subgroup');
        const group = dropdownItem.closest('.design-group');

        document.querySelectorAll('.design-group').forEach((g) => {
            if (g === group) {
                g.classList.add('expanded');
            } else {
                g.classList.remove('expanded');
            }
        });

        document.querySelectorAll('.design-subgroup').forEach((sg) => {
            if (subgroup && sg === subgroup) {
                sg.classList.add('expanded');
            } else {
                sg.classList.remove('expanded');
            }
        });

        const list = document.getElementById('designDropdownList');
        if (list && list.classList.contains('open')) {
            setTimeout(() => dropdownItem.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50);
        }
    }

    const galleryItem = document.querySelector(`.gallery-item[data-design="${CSS.escape(designId)}"]`);
    if (galleryItem) {
        const panel = document.getElementById('designGalleryPanel');
        if (panel && panel.classList.contains('active')) {
            setTimeout(() => galleryItem.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50);
        }
    }
}
