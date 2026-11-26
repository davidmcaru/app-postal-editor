import { CONFIG, POSTAL_DEFAULTS } from './postal-config.ts';
import { PostalFavorites } from './postal-favorites.ts';
import { getGlobalSnapshotConfig, getCurrentDesignGroups } from './postal-ui.ts';
import { updateImageFilter } from './postal-svg.ts';
import { applySectionStyles } from './postal-sections.ts';
import { refreshPostalSelect } from './postal-searchable-select.ts';
import type { PostalFontSize, PostalColors, PostalPage, PostalDesignRef, PostalLangConfig } from './postal-types.ts';

// Contenedor dinámico de diseños (catálogo/galería) sin forma fija en el boundary.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>;

export let currentLanguage: string = CONFIG.defaultLanguage;
export function setCurrentLanguage(v: string) {
    currentLanguage = v;
}
export let currentDesignFolder = '';
export function setCurrentDesignFolder(v: string) {
    currentDesignFolder = v;
}
export let currentDesignSubfolder = '';
export function setCurrentDesignSubfolder(v: string) {
    currentDesignSubfolder = v;
}

// ⚠️ FUENTE ÚNICA de los defaults de reset de espaciado y márgenes: no duplicar estos valores en
// ningún panel. Los leen resetSpacing / resetMargins cuando no hay snapshot del panel abierto.
export const POSTAL_SPACING_DEFAULTS = {
    JA: { lineHeight: 1.5, subtitleSpacing: 6, paragraphMargin: 0, signatureTopSpacing: 0 },
    ES: { lineHeight: 1.25, subtitleSpacing: 6, paragraphMargin: 0, signatureTopSpacing: 6 },
};
export const POSTAL_MARGIN_DEFAULTS = {
    JA: { Top: 15, Bottom: 15, Left: 10, Right: 10 },
    ES: { Top: 10, Bottom: 10, Left: 52, Right: 12 },
};

// Obtener el diseño actual del idioma activo (de la galería activa)
// getCurrentDesignGroups se importa de postal-ui.ts (versión autoritativa, per-language gallery).
export function getCurrentDesignId() {
    const langUpper = currentLanguage.toUpperCase() as 'ES' | 'JA';
    const langConfig = CONFIG[langUpper];
    const activeGallery = (langConfig && langConfig.currentGallery) || CONFIG.currentGallery || 2;

    const designKey = 'currentDesign' + activeGallery;
    if (langConfig && langConfig[designKey] && (langConfig[designKey] as PostalDesignRef).id) {
        return (langConfig[designKey] as PostalDesignRef).id;
    }
    // Fallback: diseño actual legacy
    if (langConfig && langConfig.currentDesign && langConfig.currentDesign.id) {
        return langConfig.currentDesign.id;
    }
    // Si no hay diseño actual, usar el por defecto de la galería
    const defaultKey = 'defaultDesign' + activeGallery;
    if (langConfig && langConfig[defaultKey] && (langConfig[defaultKey] as PostalDesignRef).id) {
        return (langConfig[defaultKey] as PostalDesignRef).id;
    }
    // Fallback legacy
    if (langConfig && langConfig.defaultDesign && langConfig.defaultDesign.id) {
        return langConfig.defaultDesign.id;
    }
    return CONFIG.defaultStyle || 'blank';
}

// Función auxiliar para obtener la lista plana de diseños de la galería actual,
// en el ORDEN VISUAL de la galería: primero los visibles (en orden de grupos/subgrupos)
// y al final los ocultos. Así prev/next recorre 1→último visible → ocultos → vuelve al 1.
export function getCurrentDesignsList() {
    const groups = getCurrentDesignGroups();
    const favorites: Loose[] = [];
    const visible: Loose[] = [];
    const hidden: Loose[] = [];
    const isHidden = (id: string) => typeof PostalFavorites !== 'undefined' && PostalFavorites.isHidden(id);
    const isFavorite = (id: string) => typeof PostalFavorites !== 'undefined' && PostalFavorites.isFavorite(id);
    const push = (design: Loose, folder: string, subfolder: string) => {
        const entry = { ...design, folder: folder || '', subfolder: subfolder || '' };
        if (isFavorite(design.id)) {
            favorites.push({ ...entry, section: 'fav' });
            visible.push({ ...entry, section: 'visible' }); // El usuario quiere que se repitan en la galería
        } else if (isHidden(design.id)) {
            hidden.push({ ...entry, section: 'hidden' });
        } else {
            visible.push({ ...entry, section: 'visible' });
        }
    };
    groups.forEach((group: Loose) => {
        if (group.designs && group.designs.length > 0) {
            group.designs.forEach((design: Loose) => push(design, group.folder, ''));
        }
        if (group.subgroups && group.subgroups.length > 0) {
            group.subgroups.forEach((subgroup: Loose) => {
                if (subgroup.designs && subgroup.designs.length > 0) {
                    subgroup.designs.forEach((design: Loose) => push(design, group.folder, subgroup.folder));
                }
            });
        }
    });
    return [...favorites, ...visible, ...hidden];
}

// Persiste un tamaño de fuente en CONFIG[lang].fontSize para que sobreviva a
// guardar/cancelar/recarga (igual que updateFontFamily). El input ya viene
// sincronizado desde CONFIG en los flujos de render, así que escribir aquí es
// idempotente; solo captura el valor nuevo en el evento 'input' del usuario.
function _persistFontSize(lang: string, key: keyof PostalFontSize, value: string) {
    const num = parseFloat(value);
    const c = CONFIG[lang as 'ES' | 'JA'];
    if (c && c.fontSize && !Number.isNaN(num)) {
        c.fontSize[key] = num;
    }
}

export function updateTitleSize(lang: string) {
    const input = document.getElementById('h1SizeInput' + lang) as HTMLInputElement | null;
    if (!input) return;
    const size = input.value + 'pt';
    document.querySelectorAll<HTMLElement>(`#page${lang} .postal-title`).forEach((el) => {
        el.style.fontSize = size;
    });
    _persistFontSize(lang, 'title', input.value);
}

export function updateSubtitleSize(lang: string) {
    const input = document.getElementById('h3SizeInput' + lang) as HTMLInputElement | null;
    if (!input) return;
    const size = input.value + 'pt';
    document.querySelectorAll<HTMLElement>(`#page${lang} .postal-subtitle`).forEach((el) => {
        el.style.fontSize = size;
    });
    _persistFontSize(lang, 'subtitle', input.value);
}

export function updateParagraphSize(lang: string) {
    const input = document.getElementById('pSizeInput' + lang) as HTMLInputElement | null;
    if (!input) return;
    const size = input.value + 'pt';
    document.querySelectorAll<HTMLElement>(`#page${lang} .postal-paragraph`).forEach((el) => {
        el.style.fontSize = size;
    });
    _persistFontSize(lang, 'paragraph', input.value);
}

export function updateSignatureSize(lang: string) {
    const input = document.getElementById('signatureSizeInput' + lang) as HTMLInputElement | null;
    if (!input) return;
    const size = input.value + 'pt';
    document.querySelectorAll<HTMLElement>(`#page${lang} .postal-signature`).forEach((el) => {
        el.style.fontSize = size;
    });
    _persistFontSize(lang, 'signature', input.value);
}

export function updateFontFamily(lang: string) {
    const selectId = 'fontFamilySelect' + lang;
    const select = document.getElementById(selectId) as HTMLSelectElement | null;
    if (!select) return;

    const fontFamily = select.value;
    const pageId = 'page' + lang;
    const page = document.getElementById(pageId);

    if (page) {
        page.style.fontFamily = fontFamily;
        const c = CONFIG[lang as 'ES' | 'JA'];
        if (c) {
            c.fontFamily = fontFamily;
        }
    }
}

export function resetTextSizes(lang: string) {
    const langUpper = (lang || currentLanguage).toUpperCase() as 'ES' | 'JA';
    let defaultSizes;
    let defaultFont;

    const snap = typeof getGlobalSnapshotConfig === 'function' ? getGlobalSnapshotConfig() : null;
    if (snap && snap[langUpper] && snap[langUpper].fontSize) {
        defaultSizes = snap[langUpper].fontSize;
        defaultFont = snap[langUpper].fontFamily;
    } else if (CONFIG[langUpper] && CONFIG[langUpper].fontSize) {
        defaultSizes = CONFIG[langUpper].fontSize;
        defaultFont = CONFIG[langUpper].fontFamily;
    } else {
        if (langUpper === 'JA') {
            defaultSizes = { title: 26, subtitle: 16, paragraph: 12.5, signature: 12.5 };
            defaultFont = "'Noto Serif JP', serif";
        } else {
            defaultSizes = { title: 20, subtitle: 12, paragraph: 11, signature: 11 };
            defaultFont = "'Noto Serif', serif";
        }
    }

    (document.getElementById('h1SizeInput' + langUpper) as HTMLInputElement).value = defaultSizes.title;
    (document.getElementById('h3SizeInput' + langUpper) as HTMLInputElement).value = defaultSizes.subtitle;
    (document.getElementById('pSizeInput' + langUpper) as HTMLInputElement).value = defaultSizes.paragraph;
    (document.getElementById('signatureSizeInput' + langUpper) as HTMLInputElement).value = defaultSizes.signature;

    const fontSelect = document.getElementById('fontFamilySelect' + langUpper) as HTMLSelectElement | null;
    if (fontSelect) {
        fontSelect.value = defaultFont;
        fontSelect.dispatchEvent(new Event('change'));
        updateFontFamily(langUpper);
    }

    updateTitleSize(langUpper);
    updateSubtitleSize(langUpper);
    updateParagraphSize(langUpper);
    updateSignatureSize(langUpper);
}

// Persiste un color de texto en CONFIG[lang].colors (mismo motivo que _persistFontSize).
function _persistTextColor(lang: string, key: keyof PostalColors, value: string) {
    const c = CONFIG[lang as 'ES' | 'JA'];
    if (c && c.colors) {
        c.colors[key] = value;
    }
}

function updateTitleColor(lang: string) {
    const input = document.getElementById('titleColorInput' + lang) as HTMLInputElement | null;
    if (!input) return;
    const color = input.value;
    document.querySelectorAll<HTMLElement>(`#page${lang} .postal-title`).forEach((el) => {
        el.style.color = color;
    });
    _persistTextColor(lang, 'title', color);
}

function updateSubtitleColor(lang: string) {
    const input = document.getElementById('subtitleColorInput' + lang) as HTMLInputElement | null;
    if (!input) return;
    const color = input.value;
    document.querySelectorAll<HTMLElement>(`#page${lang} .postal-subtitle`).forEach((el) => {
        el.style.color = color;
    });
    _persistTextColor(lang, 'subtitle', color);
}

function updateParagraphColor(lang: string) {
    const input = document.getElementById('paragraphColorInput' + lang) as HTMLInputElement | null;
    if (!input) return;
    const color = input.value;
    document.querySelectorAll<HTMLElement>(`#page${lang} .postal-paragraph`).forEach((el) => {
        el.style.color = color;
    });
    _persistTextColor(lang, 'paragraph', color);
}

function updateSignatureColor(lang: string) {
    const input = document.getElementById('signatureColorInput' + lang) as HTMLInputElement | null;
    if (!input) return;
    const color = input.value;
    document.querySelectorAll<HTMLElement>(`#page${lang} .postal-signature`).forEach((el) => {
        el.style.color = color;
    });
    _persistTextColor(lang, 'signature', color);
}

export function resetTextColors(lang: string) {
    const langUpper = (lang || currentLanguage).toUpperCase() as 'ES' | 'JA';
    let defaultColors;

    const snap = typeof getGlobalSnapshotConfig === 'function' ? getGlobalSnapshotConfig() : null;
    if (snap && snap[langUpper] && snap[langUpper].colors) {
        defaultColors = snap[langUpper].colors;
    } else if (CONFIG[langUpper] && CONFIG[langUpper].colors) {
        defaultColors = CONFIG[langUpper].colors;
    } else {
        if (langUpper === 'JA') {
            defaultColors = {
                title: '#1d1d1d',
                subtitle: '#1d1d1d',
                paragraph: '#2d2d2d',
                signature: '#1d1d1d',
            };
        } else {
            defaultColors = {
                title: '#1d1d1d',
                subtitle: '#1d1d1d',
                paragraph: '#2d2d2d',
                signature: '#444444',
            };
        }
    }

    (document.getElementById('titleColorInput' + langUpper) as HTMLInputElement).value = defaultColors.title;
    (document.getElementById('subtitleColorInput' + langUpper) as HTMLInputElement).value = defaultColors.subtitle;
    (document.getElementById('paragraphColorInput' + langUpper) as HTMLInputElement).value = defaultColors.paragraph;
    (document.getElementById('signatureColorInput' + langUpper) as HTMLInputElement).value = defaultColors.signature;

    updateTitleColor(langUpper);
    updateSubtitleColor(langUpper);
    updateParagraphColor(langUpper);
    updateSignatureColor(langUpper);
}

function updateTitleLine(lang: string) {
    const colorInput = document.getElementById('titleLineColor' + lang) as HTMLInputElement | null;
    const widthInput = document.getElementById('titleLineWidth' + lang) as HTMLInputElement | null;
    if (!colorInput || !widthInput) return;
    const color = colorInput.value;
    const width = widthInput.value + 'px';
    // ES (horizontal): línea DEBAJO del título. JA (vertical): línea ARRIBA (al inicio de la
    // columna), coherente con la del subtítulo → en japonés ambas líneas quedan arriba.
    document.querySelectorAll<HTMLElement>(`#page${lang} .postal-title`).forEach((el) => {
        if (lang === 'ES') {
            el.style.borderBottomColor = color;
            el.style.borderBottomWidth = width;
            el.style.borderBottomStyle = 'solid';
            el.style.borderTop = 'none';
        } else {
            el.style.borderTopColor = color;
            el.style.borderTopWidth = width;
            el.style.borderTopStyle = 'solid';
            el.style.borderBottom = 'none';
        }
    });
    // Persistir en CONFIG[lang].lines (mismo motivo que _persistFontSize).
    const c = CONFIG[lang as 'ES' | 'JA'];
    if (c && c.lines) {
        const w = parseFloat(widthInput.value);
        c.lines.titleColor = color;
        if (!Number.isNaN(w)) c.lines.titleWidth = w;
    }
}

function updateSubtitleLine(lang: string) {
    const colorInput = document.getElementById('subtitleLineColor' + lang) as HTMLInputElement | null;
    const widthInput = document.getElementById('subtitleLineWidth' + lang) as HTMLInputElement | null;
    if (!colorInput || !widthInput) return;
    const color = colorInput.value;
    const width = widthInput.value + 'px';
    // Persistir en CONFIG[lang].lines (mismo motivo que _persistFontSize).
    const c = CONFIG[lang as 'ES' | 'JA'];
    if (c && c.lines) {
        const w = parseFloat(widthInput.value);
        c.lines.subtitleColor = color;
        if (!Number.isNaN(w)) c.lines.subtitleWidth = w;
    }
    document.querySelectorAll<HTMLElement>(`#page${lang} .postal-subtitle`).forEach((el) => {
        if (lang === 'ES') {
            el.style.borderBottomColor = color;
            el.style.borderBottomWidth = width;
            el.style.borderBottomStyle = 'solid';
            el.style.borderTop = 'none';
        } else {
            el.style.borderTopColor = color;
            el.style.borderTopWidth = width;
            el.style.borderTopStyle = 'solid';
            el.style.borderBottom = 'none';
        }
    });
}

export function resetDecorativeLines(lang: string) {
    const langUpper = (lang || currentLanguage).toUpperCase() as 'ES' | 'JA';
    let defaultTitleColor, defaultTitleWidth, defaultSubtitleColor, defaultSubtitleWidth;

    const snap = typeof getGlobalSnapshotConfig === 'function' ? getGlobalSnapshotConfig() : null;
    const snapLines = snap && snap[langUpper] && snap[langUpper].lines;
    if (snapLines) {
        defaultTitleColor = snapLines.titleColor;
        defaultTitleWidth = snapLines.titleWidth;
        defaultSubtitleColor = snapLines.subtitleColor;
        defaultSubtitleWidth = snapLines.subtitleWidth;
    } else if (CONFIG[langUpper] && CONFIG[langUpper].lines) {
        defaultTitleColor = CONFIG[langUpper].lines.titleColor;
        defaultTitleWidth = CONFIG[langUpper].lines.titleWidth;
        defaultSubtitleColor = CONFIG[langUpper].lines.subtitleColor;
        defaultSubtitleWidth = CONFIG[langUpper].lines.subtitleWidth;
    } else {
        if (langUpper === 'JA') {
            defaultTitleColor = '#1d1d1d';
            defaultTitleWidth = 3;
            defaultSubtitleColor = '#454545';
            defaultSubtitleWidth = 2;
        } else {
            defaultTitleColor = '#333333';
            defaultTitleWidth = 2;
            defaultSubtitleColor = '#454545';
            defaultSubtitleWidth = 0;
        }
    }

    (document.getElementById('titleLineColor' + langUpper) as HTMLInputElement).value = defaultTitleColor;
    (document.getElementById('titleLineWidth' + langUpper) as HTMLInputElement).value = defaultTitleWidth;
    (document.getElementById('subtitleLineColor' + langUpper) as HTMLInputElement).value = defaultSubtitleColor;
    (document.getElementById('subtitleLineWidth' + langUpper) as HTMLInputElement).value = defaultSubtitleWidth;

    updateTitleLine(langUpper);
    updateSubtitleLine(langUpper);
}

function applySpacingStyles(lang: string) {
    const langUpper = lang.toUpperCase() as 'ES' | 'JA';
    const config = CONFIG[langUpper];
    const page = document.getElementById('page' + langUpper);

    if (!page || !config) return;

    page.querySelectorAll<HTMLElement>('p, h3').forEach(
        (el) => (el.style.lineHeight = String(config.spacing.lineHeight))
    );

    // Espaciado antes de subtítulo
    const subSpacing = config.spacing.subtitleSpacing + 'mm';
    const subProp = langUpper === 'JA' ? 'marginLeft' : 'marginTop';
    page.querySelectorAll<HTMLElement>('[data-section-type="subtitle"]').forEach(
        (el) => (el.style[subProp] = subSpacing)
    );

    // Espaciado antes de párrafo
    const pMargin = config.spacing.paragraphMargin + 'mm';
    const pProp = langUpper === 'JA' ? 'marginLeft' : 'marginTop';
    page.querySelectorAll<HTMLElement>('[data-section-type="paragraph"] p').forEach(
        (el) => (el.style[pProp] = pMargin)
    );

    // Espaciado antes de la firma
    const sigSpacing = config.spacing.signatureTopSpacing + 'mm';
    const sigProp = langUpper === 'JA' ? 'marginRight' : 'marginTop';
    const sigWrapper = page.querySelector<HTMLElement>('[data-section-type="signature"]');
    if (sigWrapper) sigWrapper.style[sigProp] = sigSpacing;

    page.style.paddingTop = config.page.marginTop + 'mm';
    page.style.paddingBottom = config.page.marginBottom + 'mm';
    page.style.paddingLeft = config.page.marginLeft + 'mm';
    page.style.paddingRight = config.page.marginRight + 'mm';
}

export function updateLineHeight(lang: string) {
    const langUpper = (lang || currentLanguage).toUpperCase() as 'ES' | 'JA';
    const val = parseFloat((document.getElementById('lineHeightInput' + langUpper) as HTMLInputElement).value);
    if (Number.isNaN(val)) return;
    CONFIG[langUpper].spacing.lineHeight = val;
    applySpacingStyles(langUpper.toLowerCase());
}

export function updateSubtitleSpacing(lang: string) {
    const langUpper = (lang || currentLanguage).toUpperCase() as 'ES' | 'JA';
    const val = parseFloat((document.getElementById('subtitleSpacingInput' + langUpper) as HTMLInputElement).value);
    if (Number.isNaN(val)) return;
    CONFIG[langUpper].spacing.subtitleSpacing = val;
    applySpacingStyles(langUpper.toLowerCase());
}

export function updateParagraphMargin(lang: string) {
    const langUpper = (lang || currentLanguage).toUpperCase() as 'ES' | 'JA';
    const val = parseFloat((document.getElementById('paragraphMarginInput' + langUpper) as HTMLInputElement).value);
    if (Number.isNaN(val)) return;
    CONFIG[langUpper].spacing.paragraphMargin = val;
    applySpacingStyles(langUpper.toLowerCase());
}

export function updateSignatureSpacing(lang: string) {
    const langUpper = (lang || currentLanguage).toUpperCase() as 'ES' | 'JA';
    const val = parseFloat((document.getElementById('signatureSpacingInput' + langUpper) as HTMLInputElement).value);
    if (Number.isNaN(val)) return;
    CONFIG[langUpper].spacing.signatureTopSpacing = val;
    applySpacingStyles(langUpper.toLowerCase());
}

export function updateMargin(side: string, lang: string) {
    const langUpper = (lang || currentLanguage).toUpperCase() as 'ES' | 'JA';
    const input = document.getElementById('margin' + side + 'Input' + langUpper) as HTMLInputElement;

    // Clamp al rango [min, max] del input: un margen demasiado grande comprime el
    // área de contenido (box-sizing: border-box + overflow: hidden) y "rompe" el folio.
    let val = parseFloat(input.value);
    if (isNaN(val)) val = 0;
    const min = parseFloat(input.min);
    const max = parseFloat(input.max);
    if (!isNaN(min) && val < min) val = min;
    if (!isNaN(max) && val > max) {
        val = max;
        // Solo reescribimos el input al exceder el máximo (el caso que rompe el folio);
        // no interferimos mientras el usuario teclea valores menores.
        input.value = String(max);
    }

    const marginKey = ('margin' + side) as 'marginTop' | 'marginBottom' | 'marginLeft' | 'marginRight';
    CONFIG[langUpper].page[marginKey] = val;
    applySpacingStyles(langUpper.toLowerCase());
}

export function resetSpacing(lang: string) {
    const langUpper = (lang || currentLanguage.toUpperCase()) as 'ES' | 'JA';
    // Preferir el snapshot del panel abierto (estado al entrar); fallback a defaults de fábrica
    const snap = typeof getGlobalSnapshotConfig === 'function' ? getGlobalSnapshotConfig() : null;
    const src =
        (snap && snap[langUpper] && snap[langUpper].spacing) ||
        (POSTAL_SPACING_DEFAULTS && POSTAL_SPACING_DEFAULTS[langUpper]);
    if (!src) return;

    (document.getElementById('lineHeightInput' + langUpper) as HTMLInputElement).value = src.lineHeight;
    (document.getElementById('subtitleSpacingInput' + langUpper) as HTMLInputElement).value = src.subtitleSpacing;
    (document.getElementById('paragraphMarginInput' + langUpper) as HTMLInputElement).value = src.paragraphMargin;
    (document.getElementById('signatureSpacingInput' + langUpper) as HTMLInputElement).value = src.signatureTopSpacing;

    CONFIG[langUpper].spacing.lineHeight = src.lineHeight;
    CONFIG[langUpper].spacing.subtitleSpacing = src.subtitleSpacing;
    CONFIG[langUpper].spacing.paragraphMargin = src.paragraphMargin;
    CONFIG[langUpper].spacing.signatureTopSpacing = src.signatureTopSpacing;

    applySpacingStyles(langUpper.toLowerCase());
}

export function resetMargins(lang: string) {
    const langUpper = (lang || currentLanguage.toUpperCase()) as 'ES' | 'JA';
    // Preferir el snapshot del panel abierto; fallback a defaults de fábrica.
    // El snapshot guarda los márgenes en page.margin{Top,Bottom,Left,Right};
    // los defaults usan claves {Top,Bottom,Left,Right}.
    const snap = typeof getGlobalSnapshotConfig === 'function' ? getGlobalSnapshotConfig() : null;
    const snapPage = snap && snap[langUpper] && snap[langUpper].page;
    const src = snapPage
        ? {
              Top: snapPage.marginTop,
              Bottom: snapPage.marginBottom,
              Left: snapPage.marginLeft,
              Right: snapPage.marginRight,
          }
        : POSTAL_MARGIN_DEFAULTS && POSTAL_MARGIN_DEFAULTS[langUpper];
    if (!src) return;

    (document.getElementById('marginTopInput' + langUpper) as HTMLInputElement).value = src.Top;
    (document.getElementById('marginBottomInput' + langUpper) as HTMLInputElement).value = src.Bottom;
    (document.getElementById('marginLeftInput' + langUpper) as HTMLInputElement).value = src.Left;
    (document.getElementById('marginRightInput' + langUpper) as HTMLInputElement).value = src.Right;

    CONFIG[langUpper].page.marginTop = src.Top;
    CONFIG[langUpper].page.marginBottom = src.Bottom;
    CONFIG[langUpper].page.marginLeft = src.Left;
    CONFIG[langUpper].page.marginRight = src.Right;

    applySpacingStyles(langUpper.toLowerCase());
}

export function updatePageColor(lang: string, colorValue?: string) {
    const sourceLangUpper = (lang || currentLanguage).toUpperCase();
    const color = colorValue || (document.getElementById('pageColorInput' + sourceLangUpper) as HTMLInputElement).value;

    (['ES', 'JA'] as const).forEach((l) => {
        const page = document.getElementById('page' + l);
        if (page) {
            page.style.setProperty('--page-bg', color);
            page.style.backgroundColor = color;
            if (CONFIG[l]) CONFIG[l].page.bgColor = color;

            const input = document.getElementById('pageColorInput' + l) as HTMLInputElement | null;
            if (input && input.value !== color) input.value = color;
        }
    });
}

export function updatePageSize(lang: string, sizeValue?: string) {
    const sourceLangUpper = (lang || currentLanguage).toUpperCase();
    const size = sizeValue || (document.getElementById('pageSizeSelect' + sourceLangUpper) as HTMLSelectElement).value;

    (['ES', 'JA'] as const).forEach((l) => {
        const page = document.getElementById('page' + l);
        if (page) {
            page.classList.remove('a4');
            if (size === 'a4') {
                page.classList.add('a4');
            }
            if (CONFIG[l]) CONFIG[l].page.size = size as 'a4' | 'a5';

            const select = document.getElementById('pageSizeSelect' + l) as HTMLSelectElement | null;
            if (select && select.value !== size) select.value = size;
        }
    });
}

export function updatePageOrientation(lang: string, orientationValue?: string) {
    const sourceLangUpper = (lang || currentLanguage).toUpperCase();
    const orientation =
        orientationValue ||
        (document.getElementById('pageOrientationSelect' + sourceLangUpper) as HTMLSelectElement).value;

    (['ES', 'JA'] as const).forEach((l) => {
        const page = document.getElementById('page' + l);
        if (page) {
            page.classList.remove('landscape');
            if (orientation === 'landscape') {
                page.classList.add('landscape');
            }
            if (CONFIG[l]) CONFIG[l].page.orientation = orientation as 'portrait' | 'landscape';

            const select = document.getElementById('pageOrientationSelect' + l) as HTMLSelectElement | null;
            if (select && select.value !== orientation) {
                select.value = orientation;
                if (typeof refreshPostalSelect === 'function') refreshPostalSelect(select);
            }
        }
    });
}

export function applyPageConfig(lang: string) {
    const langToUse = lang || currentLanguage;
    updatePageColor(langToUse);
    updatePageSize(langToUse);
    updatePageOrientation(langToUse);
    (updateImageFilter as (l: string, g: number, f?: string) => void)(langToUse, 1);
    (updateImageFilter as (l: string, g: number, f?: string) => void)(langToUse, 2);
}

export function resetPageConfig(lang: string) {
    const langUpper = lang.toUpperCase();

    // Restablecer a valores de FÁBRICA, no al snapshot de apertura del panel como resetSpacing/resetMargins:
    // con el snapshot, si el color de fondo o los filtros ya venían personalizados de una sesión anterior,
    // "Restablecer" devolvía esos mismos valores y parecía que solo reseteaba tamaño/orientación.
    // Fuente canónica: POSTAL_DEFAULTS (postal-config.ts).
    const defLang = (POSTAL_DEFAULTS && POSTAL_DEFAULTS[langUpper]) as PostalLangConfig | undefined;
    const defPage: Partial<PostalPage> = (typeof window !== 'undefined' && defLang && defLang.page) || {};
    const defaultSize = defPage.size || 'a5';
    const defaultOrientation = defPage.orientation || 'landscape'; // A5/Horizontal por defecto
    const defaultColor = defPage.bgColor || '#ffffff';
    const defaultFilter1 = defPage.imageFilter1 || defPage.imageFilter || 'none';
    const defaultFilter2 = defPage.imageFilter2 || defPage.imageFilter || 'none';

    const sizeSelect = document.getElementById(`pageSizeSelect${langUpper}`) as HTMLSelectElement | null;
    if (sizeSelect) {
        sizeSelect.value = defaultSize;
        sizeSelect.dispatchEvent(new Event('change'));
    }

    const orientSelect = document.getElementById(`pageOrientationSelect${langUpper}`) as HTMLSelectElement | null;
    if (orientSelect) {
        orientSelect.value = defaultOrientation;
        orientSelect.dispatchEvent(new Event('change'));
    }

    const colorInput = document.getElementById(`pageColorInput${langUpper}`) as HTMLInputElement | null;
    if (colorInput) colorInput.value = defaultColor;

    updatePageSize(langUpper, defaultSize);
    updatePageOrientation(langUpper, defaultOrientation);
    updatePageColor(langUpper, defaultColor);
    updateImageFilter(langUpper, 1, defaultFilter1);
    updateImageFilter(langUpper, 2, defaultFilter2);
}

export function applyAllStyles(lang: string) {
    // Estilos por sección (visibilidad + negrita) — via postal-sections.ts
    if (typeof applySectionStyles === 'function') {
        applySectionStyles(lang);
    }

    updateTitleSize(lang);
    updateSubtitleSize(lang);
    updateParagraphSize(lang);
    updateSignatureSize(lang);

    updateTitleColor(lang);
    updateSubtitleColor(lang);
    updateParagraphColor(lang);
    updateSignatureColor(lang);

    updateTitleLine(lang);
    updateSubtitleLine(lang);

    updateFontFamily(lang);

    applySpacingStyles(lang);

    applyPageConfig(lang);
}

// SINCRONIZACIÓN CONFIG → INPUTS (repintado al Cancelar / restaurar snapshot)

function _setInputValue(id: string, value: unknown) {
    const el = document.getElementById(id) as HTMLInputElement | null;
    if (el != null && value != null) {
        el.value = value as string;
        // Sincronizar el display del searchable-select (no dispara 'change')
        if (typeof refreshPostalSelect === 'function') refreshPostalSelect(el);
    }
}

// Vuelca CONFIG (página, espaciado, márgenes) a los inputs del panel Config y repinta.
// Invocada desde restoreGlobalSnapshot (postal-ui.ts) al cancelar.
export function syncConfigPanel() {
    (['ES', 'JA'] as const).forEach((lang) => {
        const c = CONFIG[lang];
        if (!c) return;
        if (c.page) {
            _setInputValue('pageSizeSelect' + lang, c.page.size);
            _setInputValue('pageOrientationSelect' + lang, c.page.orientation);
            _setInputValue('pageColorInput' + lang, c.page.bgColor);
            _setInputValue('marginTopInput' + lang, c.page.marginTop);
            _setInputValue('marginBottomInput' + lang, c.page.marginBottom);
            _setInputValue('marginLeftInput' + lang, c.page.marginLeft);
            _setInputValue('marginRightInput' + lang, c.page.marginRight);
        }
        if (c.spacing) {
            _setInputValue('lineHeightInput' + lang, c.spacing.lineHeight);
            _setInputValue('subtitleSpacingInput' + lang, c.spacing.subtitleSpacing);
            _setInputValue('paragraphMarginInput' + lang, c.spacing.paragraphMargin);
            _setInputValue('signatureSpacingInput' + lang, c.spacing.signatureTopSpacing);
        }
        if (typeof applyPageConfig === 'function') applyPageConfig(lang);
        if (typeof applySpacingStyles === 'function') applySpacingStyles(lang.toLowerCase());
    });
}

// Vuelca CONFIG (tamaños, tipografía, colores, líneas) a los inputs del panel Textos y repinta.
// Invocada desde restoreGlobalSnapshot (postal-ui.ts) al cancelar.
export function populateTextoPanel(_lang?: string) {
    (['ES', 'JA'] as const).forEach((lang) => {
        const c = CONFIG[lang];
        if (!c) return;
        if (c.fontSize) {
            _setInputValue('h1SizeInput' + lang, c.fontSize.title);
            _setInputValue('h3SizeInput' + lang, c.fontSize.subtitle);
            _setInputValue('pSizeInput' + lang, c.fontSize.paragraph);
            _setInputValue('signatureSizeInput' + lang, c.fontSize.signature);
        }
        _setInputValue('fontFamilySelect' + lang, c.fontFamily);
        if (c.colors) {
            _setInputValue('titleColorInput' + lang, c.colors.title);
            _setInputValue('subtitleColorInput' + lang, c.colors.subtitle);
            _setInputValue('paragraphColorInput' + lang, c.colors.paragraph);
            _setInputValue('signatureColorInput' + lang, c.colors.signature);
        }
        if (c.lines) {
            _setInputValue('titleLineColor' + lang, c.lines.titleColor);
            _setInputValue('titleLineWidth' + lang, c.lines.titleWidth);
            _setInputValue('subtitleLineColor' + lang, c.lines.subtitleColor);
            _setInputValue('subtitleLineWidth' + lang, c.lines.subtitleWidth);
        }
        if (typeof applyAllStyles === 'function') applyAllStyles(lang);
    });
}

// DISEÑO COMPARTIDO ES↔JA (colores + líneas) / CONFIG·TEXTOS INDEPENDIENTES
// Colores y líneas son DISEÑO compartido: al EDITARLOS (evento del usuario) se replican al
// otro idioma. NO se replica en render/carga (applyAllStyles) para no unificar divergencias
// heredadas de guardados antiguos: solo se comparte lo que el usuario toca (o una plantilla).
// Config (márgenes/espaciado) y Textos (tamaños/tipografía) siguen INDEPENDIENTES por idioma.

const _COLOR_SEL = {
    title: '.postal-title',
    subtitle: '.postal-subtitle',
    paragraph: '.postal-paragraph',
    signature: '.postal-signature',
};

function _mirrorColorEdit(lang: string, key: keyof PostalColors) {
    const other = lang === 'ES' ? 'JA' : 'ES';
    if (!CONFIG[other] || !CONFIG[other].colors) return;
    const val = CONFIG[lang as 'ES' | 'JA'].colors[key];
    CONFIG[other].colors[key] = val;
    const inp = document.getElementById(key + 'ColorInput' + other) as HTMLInputElement | null;
    if (inp) inp.value = val;
    document.querySelectorAll<HTMLElement>(`#page${other} ${_COLOR_SEL[key]}`).forEach((el) => (el.style.color = val));
}

/**
 * Replica al otro idioma SOLO el COLOR de la línea recién editada. El GROSOR (width) es
 * INDEPENDIENTE por idioma: ES y JA tienen líneas distintas por diseño (p. ej. el subtítulo
 * con/sin línea, y el borde va abajo en ES / arriba en JA), así que NO se copia *LineWidth.
 * update*Line(other) reaplica con el color compartido + el grosor propio del otro idioma.
 */
function _mirrorLineEdit(lang: string, type: 'title' | 'subtitle') {
    const other = lang === 'ES' ? 'JA' : 'ES';
    const cIn = document.getElementById(type + 'LineColor' + lang) as HTMLInputElement | null;
    const oC = document.getElementById(type + 'LineColor' + other) as HTMLInputElement | null;
    if (cIn && oC && oC.value !== cIn.value) oC.value = cIn.value;
    if (type === 'title') updateTitleLine(other);
    else updateSubtitleLine(other);
}

export function editTitleColor(lang: string) {
    updateTitleColor(lang);
    _mirrorColorEdit(lang, 'title');
}
export function editSubtitleColor(lang: string) {
    updateSubtitleColor(lang);
    _mirrorColorEdit(lang, 'subtitle');
}
export function editParagraphColor(lang: string) {
    updateParagraphColor(lang);
    _mirrorColorEdit(lang, 'paragraph');
}
export function editSignatureColor(lang: string) {
    updateSignatureColor(lang);
    _mirrorColorEdit(lang, 'signature');
}
export function editTitleLine(lang: string) {
    updateTitleLine(lang);
    _mirrorLineEdit(lang, 'title');
}
export function editSubtitleLine(lang: string) {
    updateSubtitleLine(lang);
    _mirrorLineEdit(lang, 'subtitle');
}
