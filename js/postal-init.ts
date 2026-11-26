import { markPageReady } from '../components/core/page-fade/page-fade.ts';
import { CONFIG, savePostalConfigToStorage } from './postal-config.ts';
import { PostalBp } from './postal-bp.ts';
import {
    currentLanguage,
    setCurrentLanguage,
    applyPageConfig,
    applyAllStyles,
    updateTitleSize,
    updateSubtitleSize,
    updateParagraphSize,
    updateSignatureSize,
    editTitleColor,
    editSubtitleColor,
    editParagraphColor,
    editSignatureColor,
    editTitleLine,
    editSubtitleLine,
    updateFontFamily,
    updatePageColor,
    updatePageSize,
    updatePageOrientation,
    updateLineHeight,
    updateSubtitleSpacing,
    updateParagraphMargin,
    updateSignatureSpacing,
    updateMargin,
    resetPageConfig,
    resetSpacing,
    resetMargins,
    resetTextSizes,
    resetTextColors,
    resetDecorativeLines,
} from './postal-core.ts';
import { renderPostalContent } from './postal-sections.ts';
import { initDirectTextEditing, initEditMode, isEditing } from './postal-sections-edit.ts';
import {
    initPostalClickToEdit,
    saveDirectEdit,
    restoreAllConfig,
    cancelDirectEdit,
    getCurrentEditingLang,
} from './postal-sections-inline.ts';
import {
    PostalPanelStore,
    updateTopbarButtonStates,
    togglePostalPanel,
    toggleDesignGallery,
    openImageDesign,
    openTextEdit,
    switchGallery,
    cancelGallery,
    saveConfig,
    cancelConfig,
    saveText,
    cancelText,
    saveGallery,
    saveGuardados,
    cancelGuardados,
    _templatePreviewActive,
    clearGlobalSnapshot,
    toggleTemplateOrientation,
    toggleTemplateApplyMode,
    resetTemplateSettings,
    toggleLayerVisibility,
    switchDesignPanelGallery,
    toggleLayerOrder,
    _closeAllPanels,
    toggleDesignsDropdown,
    restoreGlobalSnapshot,
    applyLayerOrder,
    updateLayerOrderUI,
    getActiveLayer,
} from './postal-ui.ts';
import {
    setLanguage,
    initNumberInputButtons,
    toggleLanguage,
    prevDesign,
    nextDesign,
    resolveCloneConfirm,
} from './postal-ui-language.ts';
import {
    cancelTemplatePreview,
    confirmTemplatePreview,
    applyTemplate,
    highlightTemplateButton,
    navTemplate,
} from './postal-ui-templates.ts';
import { filterDesignGallery } from './postal-search.ts';
import {
    setStyle,
    initImageDragDrop,
    updateSvgOpacity,
    updateSvgScale,
    updateSvgPosX,
    updateSvgPosY,
    updateSvgRotation,
    updateImageFilter,
    updateSvgTransform,
    adjustSvgParam,
    toggleSvgFlip,
    resetSvgParams,
    loadExternalSVGs,
    resetSvgOpacity,
    resetSvgScale,
    resetSvgPosX,
    resetSvgPosY,
    resetSvgRotation,
} from './postal-svg.ts';
import { toggleExportModal, selectQuality, exportToImage, exportToPDF } from './postal-export.ts';
import { subscribeState } from './postal-state.ts';
import { postalLogger } from './postal-logger.ts';
import { PostalHistory } from './postal-history.ts';
import { t } from './postal-i18n.ts';
import { showToast } from './postal-toasts.ts';
import { stampJaSourceHashes, translateAllToJapanese } from './postal-translation.ts';
import { attachHoldRepeat, initPostalComponents } from './postal-components.ts';
import { refreshPostalSelect } from './postal-searchable-select.ts';
import type { PostalPage, PostalDesignRef, PostalLangConfig } from './postal-types.ts';

export function resetAllDesign(lang?: string) {
    const langUpper = (lang || 'ES').toUpperCase();

    if (typeof resetPageConfig === 'function') resetPageConfig(langUpper);

    if (typeof resetMargins === 'function') resetMargins(langUpper);
    if (typeof resetSpacing === 'function') resetSpacing(langUpper);

    if (typeof resetTextSizes === 'function') resetTextSizes(langUpper);
    if (typeof resetTextColors === 'function') resetTextColors(langUpper);
    if (typeof resetDecorativeLines === 'function') resetDecorativeLines(langUpper);

    // 4. Resetear SVG (compartido)
    if (typeof resetSvgParams === 'function') (resetSvgParams as () => void)();

    // 5. Resetear diseños de galería 1 y 2 al valor por defecto
    const langCfg = CONFIG[langUpper] as PostalLangConfig | undefined;
    if (langCfg) {
        const def1 = langCfg.defaultDesign1 || { id: 'blank', gallery: 1 };
        const def2 = langCfg.defaultDesign2 || { id: 'blank', gallery: 2 };
        langCfg.currentDesign1 = JSON.parse(JSON.stringify(def1));
        langCfg.currentDesign2 = JSON.parse(JSON.stringify(def2));
        langCfg.currentDesign = JSON.parse(JSON.stringify(def1));

        // Aplicar los diseños por defecto visualmente
        [1, 2].forEach((gNum) => {
            const defKey = gNum === 1 ? def1 : def2;
            if (defKey && defKey.id && typeof setStyle === 'function') {
                const savedGallery = CONFIG.currentGallery;
                const savedLang = currentLanguage;
                CONFIG.currentGallery = gNum;
                setCurrentLanguage(langUpper.toLowerCase());
                setStyle(defKey.id);
                CONFIG.currentGallery = savedGallery;
                setCurrentLanguage(savedLang);
            }
        });
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    // 0. GUARDAR DEFAULTS (antes de cualquier modificación)
    CONFIG._defaults = {
        JA: { sections: JSON.parse(JSON.stringify(CONFIG.JA.sections)) },
        ES: { sections: JSON.parse(JSON.stringify(CONFIG.ES.sections)) },
    };
    // Guardar la galería por defecto antes de que el bucle de carga la sobreescriba
    CONFIG._initialGallery = CONFIG.currentGallery;

    initNumberInputButtons();
    initImageDragDrop();

    if (typeof PostalPanelStore !== 'undefined' && PostalPanelStore.subscribe) {
        PostalPanelStore.subscribe(function () {
            if (typeof updateTopbarButtonStates === 'function') updateTopbarButtonStates();
        });
    }

    // Traza de DEV (postalLogger es no-op en producción): enseña en consola que el proxy de CONFIG notifica
    subscribeState(function (changes) {
        postalLogger.debug(
            '[state]',
            changes.length,
            'cambio(s):',
            changes
                .map(function (c) {
                    return c.path;
                })
                .join(', ')
        );
    });

    if (typeof initPostalComponents === 'function') initPostalComponents();

    function bindControl(id: string, value: string | number | boolean, evtType?: string, callback?: EventListener) {
        const el = document.getElementById(id) as HTMLInputElement | null;
        if (!el) return;
        if (el.type === 'checkbox') {
            el.checked = !!value;
        } else {
            el.value = value as string;
            // Sincronizar el display del searchable-select (no dispara 'change')
            if (typeof refreshPostalSelect === 'function') refreshPostalSelect(el);
        }
        if (evtType && callback) {
            el.addEventListener(evtType, callback);
        }
    }

    (['JA', 'ES'] as const).forEach((lang) => {
        const C = CONFIG[lang];
        if (!C) return;

        renderPostalContent(lang);

        // --- B. Apariencia y Estilos (por tipo, no por sección) ---
        // Tamaños de fuente
        bindControl(`h1SizeInput${lang}`, C.fontSize.title, 'input', () => updateTitleSize(lang));
        bindControl(`h3SizeInput${lang}`, C.fontSize.subtitle, 'input', () => updateSubtitleSize(lang));
        bindControl(`pSizeInput${lang}`, C.fontSize.paragraph, 'input', () => updateParagraphSize(lang));
        bindControl(`signatureSizeInput${lang}`, C.fontSize.signature, 'input', () => updateSignatureSize(lang));

        // Colores — DISEÑO COMPARTIDO (ver postal-core.ts): editar en un idioma replica al otro (edit*Color).
        bindControl(`titleColorInput${lang}`, C.colors.title, 'input', () => editTitleColor(lang));
        bindControl(`subtitleColorInput${lang}`, C.colors.subtitle, 'input', () => editSubtitleColor(lang));
        bindControl(`paragraphColorInput${lang}`, C.colors.paragraph, 'input', () => editParagraphColor(lang));
        bindControl(`signatureColorInput${lang}`, C.colors.signature, 'input', () => editSignatureColor(lang));

        // Líneas decorativas — DISEÑO COMPARTIDO: edit*Line replica al otro idioma.
        bindControl(`titleLineColor${lang}`, C.lines.titleColor, 'input', () => editTitleLine(lang));
        bindControl(`titleLineWidth${lang}`, C.lines.titleWidth, 'input', () => editTitleLine(lang));
        bindControl(`subtitleLineColor${lang}`, C.lines.subtitleColor, 'input', () => editSubtitleLine(lang));
        bindControl(`subtitleLineWidth${lang}`, C.lines.subtitleWidth, 'input', () => editSubtitleLine(lang));

        bindControl(`fontFamilySelect${lang}`, C.fontFamily, 'change', () => updateFontFamily(lang));

        bindControl(`pageColorInput${lang}`, C.page.bgColor, 'input', () =>
            (updatePageColor as (l: string) => void)(lang)
        );
        bindControl(`pageSizeSelect${lang}`, C.page.size, 'change', () =>
            (updatePageSize as (l: string) => void)(lang)
        );
        bindControl(`pageOrientationSelect${lang}`, C.page.orientation, 'change', () =>
            (updatePageOrientation as (l: string) => void)(lang)
        );
        // El filtro no va por idioma: es el #svgFilterSelect de la capa activa, que se vincula en la sección 4

        bindControl(`lineHeightInput${lang}`, C.spacing.lineHeight, 'input', () => updateLineHeight(lang));
        bindControl(`subtitleSpacingInput${lang}`, C.spacing.subtitleSpacing, 'input', () =>
            updateSubtitleSpacing(lang)
        );
        bindControl(`paragraphMarginInput${lang}`, C.spacing.paragraphMargin, 'input', () =>
            updateParagraphMargin(lang)
        );
        bindControl(`signatureSpacingInput${lang}`, C.spacing.signatureTopSpacing, 'input', () =>
            updateSignatureSpacing(lang)
        );

        const margins = { Top: 'marginTop', Bottom: 'marginBottom', Left: 'marginLeft', Right: 'marginRight' };
        for (const [side, key] of Object.entries(margins)) {
            bindControl(`margin${side}Input${lang}`, C.page[key as keyof PostalPage] as number, 'input', () =>
                updateMargin(side, lang)
            );
        }

        applyAllStyles(lang);
    });

    initDirectTextEditing('JA');
    initDirectTextEditing('ES');

    // Sellar el japonés inicial como "en sincronía" con el español actual, SOLO donde aún no
    // haya hash (primera carga / config de fábrica). No re-sellar lo ya sellado en localStorage:
    // una edición de ES pendiente de traducir de una sesión anterior debe retraducirse al pasar a JA.
    if (typeof stampJaSourceHashes === 'function') stampJaSourceHashes({ onlyMissing: true });

    initEditMode('JA');
    initEditMode('ES');

    initPostalClickToEdit('JA');
    initPostalClickToEdit('ES');

    // 4. CONFIGURACIÓN GLOBAL SVG
    // El slider muestra OPACIDAD (100 = opaco); CONFIG.svgOpacity guarda transparencia
    bindControl('svgOpacityInput', 100 - (CONFIG.svgOpacity || 0), 'input', updateSvgOpacity);
    // Estos campos NO existen en CONFIG raíz (la config SVG real vive en CONFIG[LANG].svg1/svg2
    // y se sincroniza tras el init): pasamos el valor por defecto directo.
    bindControl('svgScaleInput', 100, 'input', updateSvgScale);
    bindControl('svgPosXInput', 0, 'input', updateSvgPosX);
    bindControl('svgPosYInput', 0, 'input', updateSvgPosY);
    bindControl('svgRotationInput', 0, 'input', updateSvgRotation);

    // Selector único que sigue a la capa activa: applySvgConfig lo re-sincroniza al cambiar de capa o de diseño
    const _defLangUpper = (CONFIG.defaultLanguage || 'es').toUpperCase();
    const _defLang = CONFIG[_defLangUpper] as PostalLangConfig | undefined;
    const _defPage: Partial<PostalPage> = (_defLang && _defLang.page) || {};
    const _initialLayerFilter =
        _defPage[('imageFilter' + (CONFIG.currentGallery || 2)) as keyof PostalPage] || _defPage.imageFilter || 'none';
    bindControl('svgFilterSelect', _initialLayerFilter, 'change', () => {
        const sel = document.getElementById('svgFilterSelect') as HTMLSelectElement | null;
        if (sel && typeof updateImageFilter === 'function') {
            updateImageFilter(currentLanguage, CONFIG.currentGallery || 2, sel.value);
        }
    });

    // Actualizar etiquetas de valor (no son inputs)
    const setLabel = (id: string, val: string) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };
    setLabel('svgScaleValue', '100%');
    setLabel('svgPosXValue', '0mm');
    setLabel('svgPosYValue', '0mm');
    setLabel('svgRotationValue', '0°');

    updateSvgTransform();

    // 5. INICIALIZACIÓN DE DISEÑOS (AMBAS GALERÍAS)
    // Respeta el currentDesignN guardado: el borrón y cuenta nueva solo lo hace resetPostalConfig
    // Una pasada por galería con el diseño del idioma ACTIVO: setStyle escribe los dos y un bucle por idioma se pisa
    setCurrentLanguage(CONFIG.defaultLanguage);

    const canonUpper = (CONFIG.defaultLanguage || 'es').toUpperCase() as 'ES' | 'JA';
    const otherUpper = canonUpper === 'ES' ? 'JA' : 'ES';

    // Un guardado con idiomas divergentes converge al activo y se persiste UNA vez: si no, reaparece en cada arranque
    let legacyDiverged = false;
    [1, 2].forEach((g) => {
        const canonCfg = CONFIG[canonUpper];
        const otherCfg = CONFIG[otherUpper];
        if (!canonCfg || !otherCfg) return;
        const svgKey = 'svg' + g;
        if (
            canonCfg[svgKey] &&
            otherCfg[svgKey] &&
            JSON.stringify(canonCfg[svgKey]) !== JSON.stringify(otherCfg[svgKey])
        ) {
            otherCfg[svgKey] = JSON.parse(JSON.stringify(canonCfg[svgKey]));
            legacyDiverged = true;
        }
        const dKey = 'currentDesign' + g;
        const canonId = canonCfg[dKey] && (canonCfg[dKey] as PostalDesignRef).id;
        const otherId = otherCfg[dKey] && (otherCfg[dKey] as PostalDesignRef).id;
        if (canonId && otherId && canonId !== otherId) legacyDiverged = true;
    });

    [1, 2].forEach((gNum) => {
        const dKey = 'currentDesign' + gNum;
        const canonCfg = (CONFIG[canonUpper] || {}) as PostalLangConfig;
        const otherCfg = (CONFIG[otherUpper] || {}) as PostalLangConfig;
        // Preferir el diseño guardado del idioma activo; si no hay, el del otro idioma
        // (estado legado donde solo se usó un idioma); si no, el default.
        const canonRef = canonCfg[dKey] as PostalDesignRef | undefined;
        const otherRef = otherCfg[dKey] as PostalDesignRef | undefined;
        const design =
            (canonRef && canonRef.id && canonRef) ||
            (otherRef && otherRef.id && otherRef) ||
            (canonCfg['defaultDesign' + gNum] as PostalDesignRef | undefined);

        if (design && design.id) {
            CONFIG.currentGallery = gNum;
            (['JA', 'ES'] as const).forEach((l) => {
                if (CONFIG[l]) CONFIG[l].currentGallery = gNum;
            });
            setStyle(design.id); // escribe currentDesignN + renderiza en AMBOS idiomas
        }
    });

    // Restaurar galería activa + alias legacy (COPIA independiente por idioma)
    const defaultGallery = CONFIG._initialGallery || 2;
    (['JA', 'ES'] as const).forEach((l) => {
        if (!CONFIG[l]) return;
        const sourceDesign =
            (CONFIG[l]['currentDesign' + defaultGallery] as PostalDesignRef | undefined) || CONFIG[l].defaultDesign;
        CONFIG[l].currentDesign = { ...sourceDesign } as PostalDesignRef;
        CONFIG[l].currentGallery = defaultGallery;
    });
    CONFIG.currentGallery = defaultGallery;

    // Persistir la convergencia del estado legado (una sola vez, no en cada arranque)
    if (legacyDiverged && typeof savePostalConfigToStorage === 'function') {
        savePostalConfigToStorage();
    }

    setLanguage(CONFIG.defaultLanguage);
    (applyPageConfig as () => void)();

    const gallerySearchInput = document.getElementById('designGallerySearch') as HTMLInputElement | null;
    const gallerySearchClear = document.getElementById('designGallerySearchClear') as HTMLButtonElement | null;
    if (gallerySearchInput) {
        gallerySearchInput.addEventListener('input', function () {
            if (typeof filterDesignGallery === 'function') filterDesignGallery(this.value);
            if (gallerySearchClear) gallerySearchClear.style.display = this.value ? '' : 'none';
        });
    }
    if (gallerySearchClear) {
        gallerySearchClear.addEventListener('click', function () {
            if (gallerySearchInput) {
                gallerySearchInput.value = '';
                gallerySearchInput.focus();
            }
            if (typeof filterDesignGallery === 'function') filterDesignGallery('');
            this.style.display = 'none';
        });
    }

    enhancePostalControlPanels();

    // Plegados en móvil: abiertos, en el bottom sheet (~55dvh) dejaban la rejilla de diseños o plantillas en una fila
    if (PostalBp.isMobile()) {
        document
            .querySelectorAll(
                '#designGalleryCapasSection, #postal-panel-plantillas .svg-controls-panel.postal-panel__section'
            )
            .forEach((section) => section.classList.add('is-collapsed'));
    }

    // Los botones del panel Diseño son estáticos (data-action="adjust-svg") y se
    // gestionan por click delegado; attachHoldRepeat suprime ese click y añade el
    // hold continuo invocando adjustSvgParam directamente.
    if (typeof attachHoldRepeat === 'function') {
        document.querySelectorAll<HTMLElement>('[data-action="adjust-svg"]').forEach((btn) => {
            const param = btn.dataset.param;
            const delta = parseInt(btn.dataset.delta as string, 10);
            if (!param || isNaN(delta)) return;
            attachHoldRepeat(btn, () => {
                if (typeof adjustSvgParam === 'function') adjustSvgParam(param, delta);
            });
        });
    }

    // Dispatcher central: por delegación y sin handlers inline, que la CSP no permite
    document.addEventListener('click', function postalActionDispatcher(e) {
        const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
        if (!btn) return;
        const action = btn.dataset.action;

        switch (action) {
            case 'toggle-language':
                if (typeof toggleLanguage === 'function') toggleLanguage();
                break;
            case 'toggle-panel':
                if (typeof togglePostalPanel === 'function') togglePostalPanel(btn.dataset.panel as string);
                break;
            case 'toggle-gallery':
                if (typeof toggleDesignGallery === 'function') toggleDesignGallery();
                break;
            case 'open-image-design':
                if (typeof openImageDesign === 'function') openImageDesign();
                break;
            case 'open-text-edit':
                if (typeof openTextEdit === 'function') openTextEdit();
                break;
            case 'save-direct-edit':
                if (typeof saveDirectEdit === 'function') saveDirectEdit();
                break;
            case 'restore-all':
                if (typeof restoreAllConfig === 'function') restoreAllConfig();
                break;
            case 'translate-all':
                if (typeof translateAllToJapanese === 'function') translateAllToJapanese();
                break;
            case 'desktop-only':
                // 'info' y no 'warning': en móvil solo se dice dónde vive la función, no hay riesgo que avisar.
                if (typeof showToast === 'function') {
                    showToast(
                        typeof t === 'function'
                            ? t('lblDesktopOnly')
                            : 'Esta función solo está disponible para escritorio',
                        'info',
                        2500
                    );
                }
                break;
            case 'toggle-export-modal':
                if (typeof toggleExportModal === 'function') toggleExportModal();
                break;
            case 'select-quality':
                if (typeof selectQuality === 'function') selectQuality(btn);
                break;
            case 'export-image':
                if (typeof exportToImage === 'function') exportToImage();
                break;
            case 'export-pdf':
                if (typeof exportToPDF === 'function') exportToPDF();
                break;
            case 'switch-gallery': {
                const gn = parseInt(btn.dataset.gallery as string, 10);
                if (!isNaN(gn) && typeof switchGallery === 'function') switchGallery(gn);
                break;
            }
            case 'prev-design':
                if (typeof prevDesign === 'function') prevDesign();
                break;
            case 'next-design':
                if (typeof nextDesign === 'function') nextDesign();
                break;
            case 'cancel-gallery':
                if (typeof cancelGallery === 'function') cancelGallery();
                break;
            case 'save-config':
                if (typeof saveConfig === 'function') saveConfig();
                break;
            case 'cancel-config':
                if (typeof cancelConfig === 'function') cancelConfig();
                break;
            case 'save-text':
                if (typeof saveText === 'function') saveText();
                break;
            case 'cancel-text':
                if (typeof cancelText === 'function') cancelText();
                break;
            case 'save-gallery':
                if (typeof saveGallery === 'function') saveGallery();
                break;
            case 'save-guardados':
                if (typeof saveGuardados === 'function') saveGuardados();
                break;
            case 'cancel-guardados':
                if (typeof cancelGuardados === 'function') cancelGuardados();
                break;
            case 'cancel-templates':
                if (typeof _templatePreviewActive !== 'undefined' && _templatePreviewActive) {
                    if (typeof cancelTemplatePreview === 'function') cancelTemplatePreview();
                }
                if (typeof togglePostalPanel === 'function') togglePostalPanel('plantillas');
                break;
            case 'save-templates':
                if (typeof clearGlobalSnapshot === 'function') clearGlobalSnapshot();
                if (typeof _templatePreviewActive !== 'undefined' && _templatePreviewActive) {
                    if (typeof confirmTemplatePreview === 'function') {
                        confirmTemplatePreview().finally(() => {
                            // Persistir en localStorage para que la plantilla (diseño incluido)
                            // sobreviva a la recarga, igual que el resto de paneles "Guardar".
                            if (typeof savePostalConfigToStorage === 'function') savePostalConfigToStorage();
                            if (typeof togglePostalPanel === 'function') togglePostalPanel('plantillas');
                        });
                    }
                } else {
                    if (typeof savePostalConfigToStorage === 'function') savePostalConfigToStorage();
                    if (typeof togglePostalPanel === 'function') togglePostalPanel('plantillas');
                }
                break;
            case 'apply-template': {
                const tLang = btn.dataset.tplLang;
                const tpl = btn.dataset.tpl;
                if (tLang && tpl && typeof applyTemplate === 'function') applyTemplate(tLang, tpl);
                if (typeof highlightTemplateButton === 'function') highlightTemplateButton(btn);
                break;
            }
            case 'toggle-template-orientation':
                if (typeof toggleTemplateOrientation === 'function') toggleTemplateOrientation();
                break;
            case 'toggle-template-apply-mode':
                if (typeof toggleTemplateApplyMode === 'function') toggleTemplateApplyMode();
                break;
            case 'reset-template-settings':
                if (typeof resetTemplateSettings === 'function') resetTemplateSettings();
                break;
            case 'reset-page': {
                const lang = btn.dataset.lang;
                if (lang && typeof resetPageConfig === 'function') resetPageConfig(lang);
                break;
            }
            case 'reset-spacing': {
                const lang = btn.dataset.lang;
                if (lang && typeof resetSpacing === 'function') resetSpacing(lang);
                break;
            }
            case 'reset-margins': {
                const lang = btn.dataset.lang;
                if (lang && typeof resetMargins === 'function') resetMargins(lang);
                break;
            }
            case 'reset-text-sizes': {
                const lang = btn.dataset.lang;
                if (lang && typeof resetTextSizes === 'function') resetTextSizes(lang);
                break;
            }
            case 'reset-text-colors': {
                const lang = btn.dataset.lang;
                if (lang && typeof resetTextColors === 'function') resetTextColors(lang);
                break;
            }
            case 'reset-decorative-lines': {
                const lang = btn.dataset.lang;
                if (lang && typeof resetDecorativeLines === 'function') resetDecorativeLines(lang);
                break;
            }
            case 'toggle-layer-vis': {
                const gn = parseInt(btn.dataset.gallery as string, 10);
                if (!isNaN(gn) && typeof toggleLayerVisibility === 'function') toggleLayerVisibility(gn);
                break;
            }
            case 'switch-design-panel-gallery': {
                const gn = parseInt(btn.dataset.gallery as string, 10);
                if (!isNaN(gn) && typeof switchDesignPanelGallery === 'function') switchDesignPanelGallery(gn);
                break;
            }
            case 'toggle-layer-order':
                if (typeof toggleLayerOrder === 'function') toggleLayerOrder();
                break;
            case 'reset-all-layers':
                if (typeof resetAllLayers === 'function') resetAllLayers();
                break;
            case 'toggle-svg-flip':
                if (typeof toggleSvgFlip === 'function') toggleSvgFlip();
                break;
            case 'reset-svg-params': {
                let targetGn: number | null = null;
                const row = btn.closest<HTMLElement>('.layer-row');
                if (row && row.dataset.gallery) {
                    targetGn = parseInt(row.dataset.gallery, 10);
                }
                // Sin .layer-row (el header de Ajustes de Capa), la capa activa: si no, resetSvg* caía a la 2
                if (!targetGn && typeof CONFIG !== 'undefined') {
                    targetGn = CONFIG.currentGallery || 2;
                }
                if (typeof resetSvgParams === 'function') resetSvgParams(targetGn ?? undefined);
                break;
            }
            case 'adjust-svg': {
                const param = btn.dataset.param;
                const delta = parseInt(btn.dataset.delta as string, 10);
                if (param && !isNaN(delta) && typeof adjustSvgParam === 'function') adjustSvgParam(param, delta);
                break;
            }
            case 'reset-svg': {
                const fnMap = {
                    opacity: resetSvgOpacity,
                    scale: resetSvgScale,
                    posx: resetSvgPosX,
                    posy: resetSvgPosY,
                    rotation: resetSvgRotation,
                };
                const fn = fnMap[btn.dataset.param as keyof typeof fnMap];
                if (typeof fn === 'function') fn();
                break;
            }
            case 'toggle-acc': {
                const section = btn.closest('.postal-panel__section');
                if (section) section.classList.toggle('is-collapsed');
                break;
            }
            case 'cancel-direct-edit':
                if (typeof cancelDirectEdit === 'function') cancelDirectEdit();
                break;
            case 'resolve-clone': {
                const confirmed = btn.dataset.confirm === 'true';
                if (typeof resolveCloneConfirm === 'function') resolveCloneConfirm(confirmed);
                break;
            }
            case 'history-undo':
            case 'history-redo': {
                // Mismo guard que el atajo de teclado: en edición inline manda el flujo
                // propio del modo edición (undo nativo + Guardar/Cancelar directos).
                const historyEditingLang = typeof getCurrentEditingLang === 'function' ? getCurrentEditingLang() : null;
                if (historyEditingLang || typeof PostalHistory === 'undefined') break;
                if (action === 'history-undo') PostalHistory.undo();
                else PostalHistory.redo();
                break;
            }
        }
    });

    // Navegación con teclas de dirección (←/→ para cambiar diseño)
    // + CTRL+S para guardar en modo edición, Escape para cancelar
    document.addEventListener('keydown', function (e) {
        // El diálogo de clonación trae su propio handler: aquí se ignora
        const cloneOverlay = document.getElementById('cloneConfirmOverlay');
        if (cloneOverlay && cloneOverlay.classList.contains('active')) return;

        // CTRL+S: guardar edición activa / exportar si no está editando
        if ((e.ctrlKey || e.metaKey) && e.key === 's') {
            e.preventDefault();
            if (typeof isEditing === 'function' && typeof saveDirectEdit === 'function') {
                const editingLang = typeof getCurrentEditingLang === 'function' ? getCurrentEditingLang() : null;
                if (editingLang) {
                    saveDirectEdit();
                    return;
                }
            }
            // Fuera del modo editar: abrir modal de exportación
            if (typeof toggleExportModal === 'function') {
                toggleExportModal();
            }
            return;
        }

        if (typeof _templatePreviewActive !== 'undefined' && _templatePreviewActive) {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                if (typeof cancelTemplatePreview === 'function') cancelTemplatePreview();
                return;
            }
            if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                if (typeof confirmTemplatePreview === 'function') confirmTemplatePreview();
                return;
            }
        }

        if (e.key === 'Escape') {
            if (typeof isEditing === 'function' && typeof cancelDirectEdit === 'function') {
                const editingLang = typeof getCurrentEditingLang === 'function' ? getCurrentEditingLang() : null;
                if (editingLang) {
                    e.preventDefault();
                    cancelDirectEdit();
                    return;
                }
            }
            const exportModal = document.getElementById('exportModal');
            if (exportModal && exportModal.classList.contains('active')) {
                e.preventDefault();
                if (typeof toggleExportModal === 'function') toggleExportModal();
                return;
            }
            const openPanelIds = [
                'designsDropdown',
                'designGalleryPanel',
                'postal-panel-config',
                'postal-panel-texto',
                'postal-panel-imagen',
                'postal-panel-plantillas',
                'postal-panel-guardados',
                'postal-panel-mas',
            ];
            const hasOpenPanel = openPanelIds.some(function (id) {
                const el = document.getElementById(id);
                return el && (el.classList.contains('active') || el.classList.contains('is-active'));
            });
            if (hasOpenPanel) {
                e.preventDefault();
                if (typeof _closeAllPanels === 'function') {
                    _closeAllPanels();
                    if (typeof updateTopbarButtonStates === 'function') updateTopbarButtonStates();
                } else if (typeof toggleDesignsDropdown === 'function') {
                    toggleDesignsDropdown();
                }
                return;
            }
        }

        // El atajo no dispara si se está escribiendo
        if ((e.target as HTMLElement).matches('input, textarea, [contenteditable="true"]')) {
            return;
        }

        // Ni en composición IME ni editando texto: ahí manda el undo NATIVO del navegador
        if (
            (e.ctrlKey || e.metaKey) &&
            !e.altKey &&
            (e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y')
        ) {
            if (e.isComposing) return;
            const editingLang = typeof getCurrentEditingLang === 'function' ? getCurrentEditingLang() : null;
            if (editingLang) return;
            e.preventDefault();
            if (typeof PostalHistory === 'undefined') return;
            if (e.key === 'y' || e.key === 'Y' || e.shiftKey) {
                PostalHistory.redo();
            } else {
                PostalHistory.undo();
            }
            return;
        }

        // Flechas ←/→: si el panel de Plantillas está abierto → cambiar de PLANTILLA (reactivo);
        // si no, navegar entre DISEÑOS de la capa activa.
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            const dir = e.key === 'ArrowRight' ? 1 : -1;
            const plantillas = document.getElementById('postal-panel-plantillas');
            const plantillasOpen =
                plantillas && (plantillas.classList.contains('is-active') || plantillas.classList.contains('active'));
            if (plantillasOpen && typeof navTemplate === 'function') {
                navTemplate(dir);
            } else if (dir < 0) {
                if (typeof prevDesign === 'function') prevDesign();
            } else if (typeof nextDesign === 'function') {
                nextDesign();
            }
        }
    });

    document.addEventListener('click', function (e) {
        // Ignorar si el elemento ya no está en el documento (ej. menús que se autodestruyen al click)
        if (!document.contains(e.target as Node | null)) return;

        const panels = [
            document.getElementById('designGalleryPanel'),
            document.getElementById('designsDropdown'),
            document.getElementById('postal-panel-config'),
            document.getElementById('postal-panel-texto'),
            document.getElementById('postal-panel-imagen'),
            document.getElementById('postal-panel-plantillas'),
            document.getElementById('postal-panel-guardados'),
            document.getElementById('postal-panel-mas'),
        ];

        const toolbar = document.getElementById('postalToolbar') || document.querySelector('.top-bar');
        const exportModal = document.getElementById('exportModal');
        const importModal = document.getElementById('postal-saved-import-modal');
        const shareModal = document.getElementById('postal-saved-share-modal');
        const cloneOverlay = document.getElementById('cloneConfirmOverlay');

        // Ignorar clics en la toolbar/topbar o en CUALQUIER diálogo modal (exportar, añadir
        // por código, confirmar clonar/borrar). Esos diálogos gestionan su propio cierre y
        // NO deben cerrar el panel lateral que queda detrás (si no, "Añadir"/"Aceptar"
        // cerrarían Mis Postales y el usuario no ve el spinner del diseño cargándose).
        if (
            (toolbar && toolbar.contains(e.target as Node | null)) ||
            (exportModal && exportModal.contains(e.target as Node | null)) ||
            (importModal && importModal.contains(e.target as Node | null)) ||
            (shareModal && shareModal.contains(e.target as Node | null)) ||
            (cloneOverlay && cloneOverlay.contains(e.target as Node | null))
        ) {
            return;
        }

        // Clic fuera solo cierra «Más» o el dropdown sin panel (README, Decisiones): cerrar revierte el draft
        const activePanel = PostalPanelStore.get();
        if (activePanel && activePanel !== 'mas') {
            return;
        }

        const path = e.composedPath();
        const clickInsideAny = panels.some((p) => p && path.includes(p));
        const clickInsideDropdown = path.some(
            (el) => (el as HTMLElement).classList && (el as HTMLElement).classList.contains('edt-ss-panel')
        );

        if (!clickInsideAny && !clickInsideDropdown) {
            const hasOpenPanel = panels.some(
                (p) => p && (p.classList.contains('active') || p.classList.contains('is-active'))
            );
            if (hasOpenPanel) {
                if (typeof restoreGlobalSnapshot === 'function') restoreGlobalSnapshot();
                if (typeof _closeAllPanels === 'function') _closeAllPanels();
                if (typeof updateTopbarButtonStates === 'function') updateTopbarButtonStates();
            }
        }
    });

    // Al abrirse el teclado virtual en móvil hay que mantener a la vista el texto que se edita
    // El auto-scroll nativo al enfocar es poco fiable con elementos dentro de
    // transform: scale; con visualViewport re-centramos al abrirse el teclado.
    if (window.visualViewport && window.matchMedia('(pointer: coarse)').matches) {
        let _kbFocusEl: HTMLElement | null = null;
        document.addEventListener('focusin', (e) => {
            const t = e.target as HTMLElement | null;
            if (t && t.isContentEditable && t.closest('.page')) {
                _kbFocusEl = t;
                setTimeout(() => {
                    if (_kbFocusEl === t && document.activeElement === t) {
                        t.scrollIntoView({ block: 'center', behavior: 'smooth' });
                    }
                }, 350);
            }
        });
        document.addEventListener('focusout', () => {
            _kbFocusEl = null;
        });
        window.visualViewport.addEventListener('resize', () => {
            if (_kbFocusEl && document.activeElement === _kbFocusEl) {
                _kbFocusEl.scrollIntoView({ block: 'center' });
            }
        });
    }

    // 7. CARGA DE RECURSOS DIFERIDOS (Lento/Network)
    // Iniciamos la carga de imágenes SOLO después de que la UI esté lista y el texto renderizado
    // Esto evita que bloquee la visualización inicial ("white skeleton")
    loadExternalSVGs();

    // Al FINAL del init: fijada antes, el primer Ctrl+Z revertiría pasos intermedios del propio arranque
    if (PostalHistory) PostalHistory.init();

    requestAnimationFrame(() => markPageReady());
});

// REALCE DE PANELES CONFIG / TEXTOS
// Convierte cada sección en un acordeón colapsable y limpia los títulos.
// (Los steppers − + los crea initNumberInputButtons.)
function _cleanAccTitle(text: string | null) {
    return String(text || '')
        .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '') // banderas (regional indicators)
        .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/gu, '') // emojis/símbolos
        .replace(/\uFE0F|\u200D/gu, '') // variation selector + zero-width joiner (invisibles)
        .replace(/\s+/g, ' ')
        .trim();
}

function enhancePostalControlPanels() {
    ['postal-panel-config', 'postal-panel-texto'].forEach((pid) => {
        const panel = document.getElementById(pid);
        if (!panel) return;

        panel.querySelectorAll('.postal-panel__section').forEach((section) => {
            const header = section.querySelector<HTMLElement>('.postal-panel-header');
            if (!header || header.dataset.accInit) return;
            header.dataset.accInit = '1';
            header.dataset.action = 'toggle-acc';
            header.classList.add('postal-acc__header');

            // Limpiar título: quitar emoji y bandera → minimalista
            const title = header.querySelector('.postal-panel-section-title');
            if (title) {
                const span = title.querySelector('span[data-i18n]');
                if (span) {
                    span.textContent = _cleanAccTitle(span.textContent);
                    Array.from(title.childNodes).forEach((node) => {
                        if (node.nodeType === Node.TEXT_NODE) {
                            node.textContent = _cleanAccTitle(node.textContent);
                        }
                    });
                } else {
                    title.textContent = _cleanAccTitle(title.textContent);
                }
            }

            const chev = document.createElement('span');
            chev.className = 'postal-acc__chevron';
            chev.setAttribute('aria-hidden', 'true');
            chev.innerHTML = '<svg width="12" height="12"><use href="#icon-chevron-right"/></svg>';
            header.appendChild(chev);

            // Colapsar las secciones avanzadas por defecto
            if (/Spacing|Margins|TextLines/.test(section.id || '')) {
                section.classList.add('is-collapsed');
            }
        });
    });
}

function resetAllLayers() {
    if (typeof switchDesignPanelGallery !== 'function' || typeof resetSvgParams !== 'function') return;

    const prevActive = typeof getActiveLayer === 'function' ? (getActiveLayer as () => number)() : 2;

    switchDesignPanelGallery(1);
    resetSvgParams(1);
    switchDesignPanelGallery(2);
    resetSvgParams(2);

    // El ORDEN (badge 1/2) va aparte: resetSvgParams restaura la visibilidad y el filtro de cada capa, no el orden
    if (typeof CONFIG !== 'undefined') {
        CONFIG.layersSwapped = false;
    }
    if (typeof applyLayerOrder === 'function') applyLayerOrder();
    if (typeof updateLayerOrderUI === 'function') updateLayerOrderUI();

    switchDesignPanelGallery(prevActive);
}
