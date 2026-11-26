import { CONFIG } from './postal-config.ts';
import { postalLogger } from './postal-logger.ts';
import { PostalBp } from './postal-bp.ts';
import {
    currentLanguage,
    getCurrentDesignsList,
    currentDesignFolder,
    setCurrentDesignFolder,
    currentDesignSubfolder,
    setCurrentDesignSubfolder,
} from './postal-core.ts';
import {
    previewRealOpacityTemporarily,
    updateLayerVisButtons,
    updateDecoActiveClass,
    _updateImagenGalleryTabs,
    applyEditImageOpacity,
    expandGroupForDesign,
    getCurrentDesignGroups,
    editSubMode,
} from './postal-ui.ts';
import { updateGalleryActiveState } from './postal-ui-language.ts';
import { refreshPostalSelect } from './postal-searchable-select.ts';
import { t } from './postal-i18n.ts';
import type { PostalPage, PostalDesignRef } from './postal-types.ts';

// Galería activa usada por los resets de capa (estado interno de este archivo, sin lectores externos).
let activeGalleryNumber: number | undefined;

// Asas de decoración: la implementación real vive en un closure de initImageDragDrop() (usa
// helpers locales), así que exportamos un binding vivo que dicha init reasigna. Los lectores
// (postal-ui.ts) lo importan.
export let ensureActiveDecoHandles = () => {};

const SVG_LIST = [
    'blank',
    'asahaba',
    'asahaba-clasico',
    'asahaba-kin',
    'asahaba-sumi',
    'karakusa-original',
    'nami',
    'bonsai',
    'bamboo',
    'matsu',
    'ume',
    'momiji',
    'karakusa-hana',
    'karakusa-dento',
    'tsuki',
    'koi',
    'chidori',
    'cho',
    'crane',
    'tonbo',
    'tonbo-sumi',
    'tonbo-sakura',
    'hotaru',
    'hotaru-minimal',
    'higanbana-clasico',
    'higanbana-shiro',
    'higanbana-sumi',
    'fuji-sumi-e',
    'yanagi-sumi',
    'yanagi',
    'yanagi-clasico',
    'yanagi-kin',
    'ume-hakubai',
    'sakura',
    'ume-kobai',
    'kiku-imperial',
    'kiku-otono',
    'bonsai-sakura',
    'bonsai-matsu',
    'bonsai-momiji',
    'bonsai-kengai',
    'matsu-clasico',
    'matsu-nevado',
    'tsuki-mikazuki',
    'bamboo2',
    'hotaru-take',
    'hotaru-take2',
    'crane2',
    'tonbo-kintsugi',
    'tonbo-ukiyoe',
    'maneki-shiro',
    'maneki-kin',
    'maneki-engimono',
    'maneki-mise',
    'tanuki-kawaii',
    'tanuki-shigaraki2',
    'tanuki-onsen',
    'tanuki-taiko3',
    'origami-original',
    'origami-senbazuru',
    'origami-washi',
    'origami-chirashi',
    'tonbo-origami',
    'origami-orizuru',
    'enso-heisa',
    'enso-do',
    'enso-rinne',
    'enso-rasen',
    'enso-kaiho',
    'enso-niju',
    'enso-bokashi',
    'enso-yuki',
    'enso-sakura',
    'enso-fuji',
    'enso-hi',
    'enso-mori',
    'enso-mizu',
    'enso-umi',
    'enso-tsuki',
    'karakusa-waku',
    'karakusa-furoshiki',
    'kumo',
    'yukiwa-clasico',
    'nami2',
    'hotaru-kanji',
    'hotaru-hoshi',
    'Z-Temportal 01',
    'Z-Temportal 02',
    'Z-Temportal 03',
    'Z-Temportal 04',
    // Default (Pinguino)
    'Pinguino-01',
    'torii',
    'torii-chamon',
    'torii-minimal',
    'torii-sansui',
    'hotaru-torii',
    'daruma-matsuri',
    'daruma-dento',
    'daruma-sakura',
    'daruma-kintsugi',
    'kokeshi-dento',
    'kokeshi-sakura',
    'kokeshi-chiiki',
    'kokeshi-shiki',
    'lantern-izakaya',
    'lantern-marugata',
    'lantern-kyu',
    'toro-ishi',
    'toro-do',
    'lantern-marugata-night',
    'lantern-kyu-night',
    'toro-ishi-night',
    'fan',
    'fan2',
    'uchiwa-matsuri',
    'uchiwa-edo',
    'uchiwa-koi',
    'yukiwa-koi',
    'uchiwa-fuji',
    'yukiwa-sekkei',
    'shuriken-yonkaku',
    'shuriken-iga',
    'shuriken-shippu',
    'shuriken-yashu',
];

const svgs: Record<string, string> = {};

export async function loadExternalSVGs() {
    postalLogger.debug('🔄 Inicializando imágenes webp...');

    // Detectar la ruta base (relativa al HTML que carga este script)
    // Tres tamaños por dibujo, en public/gallery: th (miniatura), web (pantalla) y full (exportación)
    const basePath = `${import.meta.env.BASE_URL}gallery/web/Galeria-01/`;

    // Simplemente registrar las rutas de los webp (no necesitan pre-carga)
    SVG_LIST.forEach((name) => {
        svgs[name] = `${basePath}${name}.webp`;
    });

    postalLogger.debug('✅ Imágenes registradas (R2):', Object.keys(svgs).length);
}

export function getImagePath(
    designId: string,
    groupFolder: string | null = null,
    subgroupFolder: string | null = null
) {
    const r2BaseG1 = `${import.meta.env.BASE_URL}gallery/web/Galeria-01`;
    const r2BaseG2 = `${import.meta.env.BASE_URL}gallery/web/Galeria-02`;

    // OPTIMIZACIÓN: Imagen por defecto carga localmente
    if (designId === 'Pinguino-01') {
        return 'defaults/defaults-img.webp';
    }

    if (CONFIG.currentGallery === 2) {
        if (groupFolder && subgroupFolder) {
            return `${r2BaseG2}/${groupFolder}/${subgroupFolder}/${designId}.webp`;
        } else if (groupFolder) {
            return `${r2BaseG2}/${groupFolder}/${designId}.webp`;
        }
        return `${r2BaseG2}/${designId}.webp`;
    }

    if (groupFolder && subgroupFolder) {
        return `${r2BaseG1}/${groupFolder}/${subgroupFolder}/${designId}.webp`;
    } else if (groupFolder) {
        return `${r2BaseG1}/${groupFolder}/${designId}.webp`;
    }
    return `${r2BaseG1}/${designId}.webp`;
}

export function preloadAdjacentImages(currentId: string) {
    const designs = getCurrentDesignsList();
    if (!designs || designs.length === 0) return;

    const currentIndex = designs.findIndex((d) => d.id === currentId);
    if (currentIndex === -1) return;

    const prevIndex = (currentIndex - 1 + designs.length) % designs.length;
    const nextIndex = (currentIndex + 1) % designs.length;

    [designs[prevIndex], designs[nextIndex]].forEach((design) => {
        if (!design) return;
        const url = getImagePath(design.id, design.folder, design.subfolder);
        if (url && !url.includes('defaults/')) {
            // No precargar lo local (ya está en caché)
            const img = new Image();
            img.src = url;
        }
    });

    // OPCIONAL: Precargar imágenes de la otra galería si estamos cerca del borde
    // Esto mejora la transición entre galerías
    if (currentIndex === 0 || currentIndex === designs.length - 1) {
        const otherGallery = CONFIG.currentGallery === 1 ? 2 : 1;
        const currentGallery = CONFIG.currentGallery;

        // ⚠️ Cambio TEMPORAL de galería para leer sus diseños; se restaura justo después
        CONFIG.currentGallery = otherGallery;
        const otherDesigns = getCurrentDesignsList();
        CONFIG.currentGallery = currentGallery; // Restaurar galería actual

        if (otherDesigns && otherDesigns.length > 0) {
            const designToPreload =
                currentIndex === 0
                    ? otherDesigns[otherDesigns.length - 1] // Último de la otra galería
                    : otherDesigns[0]; // Primero de la otra galería

            if (designToPreload) {
                const url = getImagePath(designToPreload.id, designToPreload.folder, designToPreload.subfolder);
                if (url && !url.includes('defaults/')) {
                    const img = new Image();
                    img.src = url;
                }
            }
        }
    }
}

// Presets de filtro CSS (compartidos por updateImageFilter y getCurrentImageFilterCSS)
const IMAGE_FILTERS: Record<string, string> = {
    none: 'none',
    grayscale: 'grayscale(100%)',
    sepia: 'sepia(100%)',
    vintage: 'sepia(40%) contrast(90%) brightness(90%) saturate(80%)',
    blue: 'sepia(100%) saturate(300%) brightness(90%) hue-rotate(180deg)',
    cyan: 'sepia(100%) saturate(300%) brightness(90%) hue-rotate(150deg)',
    yellow: 'sepia(100%) saturate(300%) brightness(100%) hue-rotate(20deg)',
    red: 'sepia(100%) saturate(400%) brightness(85%) hue-rotate(330deg)',
    green: 'sepia(100%) saturate(300%) brightness(90%) hue-rotate(80deg)',
    orange: 'sepia(100%) saturate(400%) brightness(95%) hue-rotate(360deg)',
    purple: 'sepia(100%) saturate(300%) brightness(85%) hue-rotate(240deg)',
    pink: 'sepia(100%) saturate(250%) brightness(100%) hue-rotate(290deg)',
    teal: 'sepia(100%) saturate(250%) brightness(90%) hue-rotate(130deg)',
    warm: 'sepia(30%) saturate(120%) brightness(105%)',
    cool: 'sepia(20%) saturate(90%) brightness(100%) hue-rotate(180deg)',
    'high-contrast': 'contrast(140%) saturate(110%)',
    'low-contrast': 'contrast(80%) saturate(90%)',
    bright: 'brightness(120%) saturate(105%)',
    dark: 'brightness(70%) contrast(110%)',
};

// 1 = líneas/vectores = galería 1; 2 = ilustraciones = galería 2
function _normLayer(layer?: number | string): 1 | 2 {
    return layer === 1 || layer === '1' ? 1 : 2;
}

// Actualizar el filtro de UNA capa (1 o 2), INDEPENDIENTE de la otra. Se aplica a esa
// galería en AMBOS idiomas (el filtro es común a ES/JA) y se guarda en page.imageFilter{N}.
export function updateImageFilter(lang?: string | null, layer?: number | string, filterValue?: string) {
    layer = _normLayer(layer);
    const key = ('imageFilter' + layer) as 'imageFilter1' | 'imageFilter2';
    const sourceLangUpper = (lang || currentLanguage).toUpperCase() as 'ES' | 'JA';
    // Sin valor explícito, el fallback es el CONFIG actual y NO 'none': applyPageConfig llama sin valor
    // y resetearía los filtros en cada re-render.
    const srcPage = ((CONFIG[sourceLangUpper] && CONFIG[sourceLangUpper].page) || {}) as PostalPage;
    const filter = filterValue || srcPage[key] || srcPage.imageFilter || 'none';
    const filterCSS = IMAGE_FILTERS[filter] || 'none';

    (['ES', 'JA'] as const).forEach((l) => {
        const deco = document.getElementById('decorationAreaG' + layer + l);
        if (deco) {
            const img = deco.querySelector('img');
            if (img) img.style.filter = filterCSS;
        }
        if (CONFIG[l] && CONFIG[l].page) CONFIG[l].page[key] = filter;
    });

    // Selector único del panel Diseño: reflejar el cambio si esta capa
    // es la activa (el selector sigue a la capa seleccionada, como los sliders).
    const sharedSel = document.getElementById('svgFilterSelect') as HTMLInputElement | null;
    if (sharedSel && layer === (CONFIG.currentGallery || 2) && sharedSel.value !== filter) {
        sharedSel.value = filter;
        if (typeof refreshPostalSelect === 'function') refreshPostalSelect(sharedSel);
    }
}

// Filtro CSS actual de una capa (Helper para setStyle). Con fallback al antiguo
// page.imageFilter (único, común a ambas capas) para códigos/plantillas anteriores.
function getCurrentImageFilterCSS(lang?: string, layer?: number | string) {
    const langUpper = (lang || currentLanguage).toUpperCase() as 'ES' | 'JA';
    const page = ((CONFIG[langUpper] && CONFIG[langUpper].page) || {}) as PostalPage;
    const filter =
        page[('imageFilter' + _normLayer(layer)) as 'imageFilter1' | 'imageFilter2'] || page.imageFilter || 'none';
    return IMAGE_FILTERS[filter] || 'none';
}

function _getActiveSvgKey(): 'svg1' | 'svg2' {
    return ('svg' + (CONFIG.currentGallery || 2)) as 'svg1' | 'svg2';
}

function _getActiveDecoContainer(langUpper?: string) {
    return document.getElementById(
        'decorationAreaG' + (CONFIG.currentGallery || 2) + (langUpper || currentLanguage.toUpperCase())
    );
}

// Función de opacidad SVG (aplica a la galería activa del idioma actual)
// El slider representa OPACIDAD (100 = opaco, 0 = invisible); internamente
// CONFIG[].opacity sigue almacenando TRANSPARENCIA (0 = opaco) por compatibilidad.
export function updateSvgOpacity() {
    const svgKey = _getActiveSvgKey();
    const sliderVal = parseInt((document.getElementById('svgOpacityInput') as HTMLInputElement).value); // 0-100 = opacidad
    const transparency = 100 - sliderVal; // valor interno almacenado en CONFIG
    const opacity = sliderVal / 100;
    (document.getElementById('svgOpacityValue') as HTMLElement).textContent = sliderVal + '%';

    (['ES', 'JA'] as const).forEach((langUpper) => {
        if (CONFIG[langUpper] && CONFIG[langUpper][svgKey]) {
            CONFIG[langUpper][svgKey].opacity = transparency;
        }

        const decoContainer = _getActiveDecoContainer(langUpper);
        if (decoContainer) {
            decoContainer.style.opacity = String(opacity);
        }
    });

    if (
        typeof editSubMode !== 'undefined' &&
        editSubMode === 'image' &&
        typeof previewRealOpacityTemporarily === 'function'
    ) {
        previewRealOpacityTemporarily();
    }
}

export function updateSvgScale() {
    const svgKey = _getActiveSvgKey();
    const value = (document.getElementById('svgScaleInput') as HTMLInputElement).value;
    (document.getElementById('svgScaleValue') as HTMLElement).textContent = value + '%';

    (['ES', 'JA'] as const).forEach((langUpper) => {
        if (CONFIG[langUpper] && CONFIG[langUpper][svgKey]) {
            CONFIG[langUpper][svgKey].scale = parseInt(value);
        }
    });

    updateSvgTransform();
}

export function updateSvgPosX() {
    const svgKey = _getActiveSvgKey();
    const value = (document.getElementById('svgPosXInput') as HTMLInputElement).value;
    (document.getElementById('svgPosXValue') as HTMLElement).textContent = value + 'mm';

    (['ES', 'JA'] as const).forEach((langUpper) => {
        if (CONFIG[langUpper] && CONFIG[langUpper][svgKey]) {
            CONFIG[langUpper][svgKey].posX = parseInt(value);
        }
    });

    updateSvgTransform();
}

export function updateSvgPosY() {
    const svgKey = _getActiveSvgKey();
    const value = (document.getElementById('svgPosYInput') as HTMLInputElement).value;
    (document.getElementById('svgPosYValue') as HTMLElement).textContent = value + 'mm';

    (['ES', 'JA'] as const).forEach((langUpper) => {
        if (CONFIG[langUpper] && CONFIG[langUpper][svgKey]) {
            CONFIG[langUpper][svgKey].posY = parseInt(value);
        }
    });

    updateSvgTransform();
}

export function updateSvgRotation() {
    const svgKey = _getActiveSvgKey();
    const value = (document.getElementById('svgRotationInput') as HTMLInputElement).value;
    (document.getElementById('svgRotationValue') as HTMLElement).textContent = value + '°';

    (['ES', 'JA'] as const).forEach((langUpper) => {
        if (CONFIG[langUpper] && CONFIG[langUpper][svgKey]) {
            CONFIG[langUpper][svgKey].rotation = parseInt(value);
        }
    });

    updateSvgTransform();
}

// Deriva la escala (1.0 = 100%) de un deco-container a partir de su id + CONFIG
function _getContainerScale(container: Element | null) {
    if (!container) return 1;
    const id = container.id || '';
    const lang: 'JA' | 'ES' = id.includes('JA') ? 'JA' : 'ES';
    const g = id.includes('G1') ? 1 : 2;
    const cfg = CONFIG[lang] && CONFIG[lang][('svg' + g) as 'svg1' | 'svg2'];
    return cfg && cfg.scale ? cfg.scale / 100 : 1;
}

// Escala CSS aplicada a la .page contenedora (en móvil el folio va con transform:
// scale(--pscale)): las asas deben contra-escalarla TAMBIÉN o quedan a ~8px táctiles.
function _getPageScaleOf(el: Element | null) {
    const page = el && el.closest ? el.closest('.page') : null;
    if (!page) return 1;
    const t = window.getComputedStyle(page).transform;
    if (!t || t === 'none') return 1;
    try {
        return new DOMMatrix(t).a || 1;
    } catch (_e) {
        return 1;
    }
}

// Devuelve el rectángulo del contenedor (bounding box del layer decorativo completo).
// Los handles cubren toda la capa, no solo el área del SVG dentro del contenedor.
function _getImageRectInContainer(container: Element) {
    const img = container.querySelector<HTMLElement>('img');
    const svg = container.querySelector<HTMLElement>('svg');
    const target = img || svg;

    if (target) {
        return {
            x: target.offsetLeft || 0,
            y: target.offsetTop || 0,
            w: target.clientWidth || target.getBoundingClientRect().width,
            h: target.clientHeight || target.getBoundingClientRect().height,
        };
    }
    return { x: 0, y: 0, w: container.clientWidth, h: container.clientHeight };
}

// Posiciona las 4 asas en las esquinas de la imagen real y el asa de rotar
// fuera de la esquina superior-derecha. Mantiene tamaño constante (contra-escala).
function positionDecoHandles(container: Element | null) {
    if (!container) return;
    const rect = _getImageRectInContainer(container);
    const s = _getContainerScale(container);
    const ps = _getPageScaleOf(container);
    const inv = (s > 0 ? 1 / s : 1) / (ps > 0 ? ps : 1);
    const tf = 'translate(-50%, -50%) scale(' + inv + ')';

    const place = (sel: string, x: number, y: number) => {
        const el = container.querySelector<HTMLElement>(sel);
        if (el) {
            el.style.left = x + 'px';
            el.style.top = y + 'px';
            el.style.right = 'auto';
            el.style.bottom = 'auto';
            el.style.transform = tf;
        }
    };

    place('.resize-handle[data-corner="nw"]', rect.x, rect.y);
    place('.resize-handle[data-corner="ne"]', rect.x + rect.w, rect.y);
    place('.resize-handle[data-corner="sw"]', rect.x, rect.y + rect.h);
    place('.resize-handle[data-corner="se"]', rect.x + rect.w, rect.y + rect.h);

    // Rotar: fuera de la esquina superior-derecha de la imagen
    place('.rotate-handle', rect.x + rect.w + 24 * inv, rect.y - 24 * inv);

    // El marco va ceñido a la imagen real: escala con el contenedor y NO lleva contra-escala
    const frame = container.querySelector<HTMLElement>('.deco-frame');
    if (frame) {
        frame.style.left = rect.x + 'px';
        frame.style.top = rect.y + 'px';
        frame.style.width = rect.w + 'px';
        frame.style.height = rect.h + 'px';
    }
}

export function updateSvgTransform() {
    const scale = Number((document.getElementById('svgScaleInput') as HTMLInputElement).value) / 100;
    const posX = (document.getElementById('svgPosXInput') as HTMLInputElement).value;
    const posY = (document.getElementById('svgPosYInput') as HTMLInputElement).value;
    const rotation = (document.getElementById('svgRotationInput') as HTMLInputElement).value;

    // Flip horizontal: se aplica a la <img> (clase deco-flipped), NO al contenedor. El
    // contenedor está descentrado respecto a la imagen (anclada a la izquierda y más ancha),
    // así que espejar el contenedor la desplazaba. Espejar la <img> conserva su posición.
    const _fkey = _getActiveSvgKey();
    const _flang = (typeof currentLanguage !== 'undefined' ? currentLanguage : 'es').toUpperCase() as 'ES' | 'JA';
    const flipH = !!(CONFIG[_flang] && CONFIG[_flang][_fkey] && CONFIG[_flang][_fkey].flipH);
    const transform = `translate(${posX}mm, ${posY}mm) scale(${scale}) rotate(${rotation}deg)`;

    (['ES', 'JA'] as const).forEach((langUpper) => {
        const decoContainer = _getActiveDecoContainer(langUpper);
        if (decoContainer) {
            decoContainer.style.transform = transform;
            decoContainer.style.transformOrigin = 'center center';
            decoContainer.classList.toggle('deco-flipped', flipH);
            positionDecoHandles(decoContainer);
        }
    });
}

function updateSvgFlipButton(active: boolean) {
    const btn = document.getElementById('svgFlipBtn');
    if (!btn) return;
    btn.classList.toggle('is-active', !!active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
}

// Alterna el flip horizontal de la capa activa (ambos idiomas comparten el valor) y re-renderiza.
// flipH vive en CONFIG.svgN → hereda guardado, snapshots, código compartido y export.
export function toggleSvgFlip() {
    const svgKey = _getActiveSvgKey();
    const langNow = (typeof currentLanguage !== 'undefined' ? currentLanguage : 'es').toUpperCase() as 'ES' | 'JA';
    const cur = !!(CONFIG[langNow] && CONFIG[langNow][svgKey] && CONFIG[langNow][svgKey].flipH);
    const target = !cur;
    (['ES', 'JA'] as const).forEach((l) => {
        if (CONFIG[l] && CONFIG[l][svgKey]) CONFIG[l][svgKey].flipH = target;
    });
    updateSvgFlipButton(target);
    updateSvgTransform();
}

function _applyGalleryVisuals(langUpper: 'ES' | 'JA', galleryNum: number) {
    const svgConfig = CONFIG[langUpper] && CONFIG[langUpper][('svg' + galleryNum) as 'svg1' | 'svg2'];
    if (!svgConfig) return;

    const opacity = 1 - (svgConfig.opacity || 0) / 100;
    const scale = (svgConfig.scale || 100) / 100;
    const posX = svgConfig.posX || 0;
    const posY = svgConfig.posY || 0;
    const rotation = svgConfig.rotation || 0;

    const decoContainer = document.getElementById('decorationAreaG' + galleryNum + langUpper);
    if (decoContainer) {
        decoContainer.style.display = svgConfig.hidden ? 'none' : '';
        decoContainer.style.opacity = String(opacity);
        decoContainer.style.transform = `translate(${posX}mm, ${posY}mm) scale(${scale}) rotate(${rotation}deg)`;
        decoContainer.style.transformOrigin = 'center center';
        // Flip horizontal en la <img> (conserva la posición), no en el contenedor.
        decoContainer.classList.toggle('deco-flipped', !!svgConfig.flipH);
        positionDecoHandles(decoContainer);
    }
}

export function applySvgConfig(lang?: string) {
    const langUpper = (lang || currentLanguage).toUpperCase() as 'ES' | 'JA';
    const activeGallery = CONFIG.currentGallery || 2;
    const svgConfig = CONFIG[langUpper] && CONFIG[langUpper][('svg' + activeGallery) as 'svg1' | 'svg2'];

    if (svgConfig) {
        // Cargar la config de la galería activa en los inputs del panel
        // El slider muestra OPACIDAD (100 - transparencia almacenada)
        const _opacityVal = 100 - (svgConfig.opacity || 0);
        (document.getElementById('svgOpacityInput') as HTMLInputElement).value = String(_opacityVal);
        (document.getElementById('svgScaleInput') as HTMLInputElement).value = String(svgConfig.scale || 100);
        (document.getElementById('svgPosXInput') as HTMLInputElement).value = String(svgConfig.posX || 0);
        (document.getElementById('svgPosYInput') as HTMLInputElement).value = String(svgConfig.posY || 0);
        (document.getElementById('svgRotationInput') as HTMLInputElement).value = String(svgConfig.rotation || 0);

        (document.getElementById('svgOpacityValue') as HTMLElement).textContent = _opacityVal + '%';
        (document.getElementById('svgScaleValue') as HTMLElement).textContent = (svgConfig.scale || 100) + '%';
        (document.getElementById('svgPosXValue') as HTMLElement).textContent = (svgConfig.posX || 0) + 'mm';
        (document.getElementById('svgPosYValue') as HTMLElement).textContent = (svgConfig.posY || 0) + 'mm';
        (document.getElementById('svgRotationValue') as HTMLElement).textContent = (svgConfig.rotation || 0) + '°';
    }

    // Filtro de la capa activa (selector único del panel Diseño)
    const filterSel = document.getElementById('svgFilterSelect') as HTMLInputElement | null;
    if (filterSel) {
        const page = ((CONFIG[langUpper] && CONFIG[langUpper].page) || {}) as PostalPage;
        const filterVal =
            page[('imageFilter' + activeGallery) as 'imageFilter1' | 'imageFilter2'] || page.imageFilter || 'none';
        if (filterSel.value !== filterVal) {
            filterSel.value = filterVal;
            if (typeof refreshPostalSelect === 'function') refreshPostalSelect(filterSel);
        }
    }

    updateSvgFlipButton(!!(svgConfig && svgConfig.flipH));

    _applyGalleryVisuals(langUpper, 1);
    _applyGalleryVisuals(langUpper, 2);
}

function getSvgDefaultValue(param: string, defaultFallback: number): number {
    // Tomar siempre los valores por defecto de fábrica,
    // específicos para cada capa (pasados como defaultFallback),
    // ignorando snapshots o config actual
    return defaultFallback;
}

export function resetSvgOpacity() {
    const transp = getSvgDefaultValue('opacity', activeGalleryNumber === 1 ? 70 : 0);
    (document.getElementById('svgOpacityInput') as HTMLInputElement).value = String(100 - transp);
    updateSvgOpacity();
}

export function resetSvgScale() {
    // Capa 1: 115% en móvil / 125% en escritorio; Capa 2: 100%. El default móvil (postal-config.ts)
    // pone la capa 1 a 115%/4mm, así que el reset debe respetarlo en móvil (bug: cogía el de escritorio).
    const isG1 = activeGalleryNumber === 1;
    const isMobile = PostalBp.isMobile();
    const def = getSvgDefaultValue('scale', isG1 ? (isMobile ? 115 : 125) : 100);
    (document.getElementById('svgScaleInput') as HTMLInputElement).value = String(def);
    updateSvgScale();
}

export function resetSvgPosX() {
    // Capa 1: 4mm en móvil / 8mm en escritorio; Capa 2: 0. (Ver default móvil en postal-config.ts.)
    const isG1 = activeGalleryNumber === 1;
    const isMobile = PostalBp.isMobile();
    const def = getSvgDefaultValue('posX', isG1 ? (isMobile ? 4 : 8) : 0);
    (document.getElementById('svgPosXInput') as HTMLInputElement).value = String(def);
    updateSvgPosX();
}

export function resetSvgPosY() {
    const def = getSvgDefaultValue('posY', 0);
    (document.getElementById('svgPosYInput') as HTMLInputElement).value = String(def);
    updateSvgPosY();
}

export function resetSvgRotation() {
    const def = getSvgDefaultValue('rotation', 0);
    (document.getElementById('svgRotationInput') as HTMLInputElement).value = String(def);
    updateSvgRotation();
}

function resetSvgImage() {
    const langUpper = _activeLangUpper(); // no existe window.currentLanguage (ver _activeLangUpper)
    const gn = activeGalleryNumber || 2;
    const defKey = gn === 1 ? 'defaultDesign1' : 'defaultDesign2';
    const defId = CONFIG[langUpper]?.[defKey]?.id || (gn === 1 ? 'nami2' : 'Pinguino-01');
    if (typeof setStyle === 'function') {
        const savedGallery = CONFIG.currentGallery;
        CONFIG.currentGallery = gn;
        setStyle(defId);
        CONFIG.currentGallery = savedGallery;
    }
}

export function resetSvgParams(targetGn?: number) {
    const langUpper = _activeLangUpper(); // no existe window.currentLanguage (ver _activeLangUpper)
    const prevActive = activeGalleryNumber;
    const prevConfigGallery = CONFIG.currentGallery;
    const prevLangConfigGallery = CONFIG[langUpper] ? CONFIG[langUpper].currentGallery : null;

    if (targetGn) {
        activeGalleryNumber = targetGn;
        CONFIG.currentGallery = targetGn;
        if (CONFIG[langUpper]) {
            CONFIG[langUpper].currentGallery = targetGn;
        }
    }

    resetSvgImage(); // Restaurar imagen por defecto
    resetSvgOpacity();
    resetSvgScale();
    resetSvgPosX();
    resetSvgPosY();
    resetSvgRotation();

    // El reset de capa restaura también su FILTRO (→ Original; el filtro vive en
    // Ajustes de Capa) y su VISIBILIDAD (ojo → visible). El ORDEN de
    // capas (badge 1/2) NO se toca aquí: solo lo restablece el reset del bloque CAPAS.
    const gnToReset = targetGn || CONFIG.currentGallery || 2;
    if (typeof updateImageFilter === 'function') updateImageFilter(langUpper, gnToReset, 'none');
    (['ES', 'JA'] as const).forEach((l) => {
        const svgLayer = CONFIG[l] && CONFIG[l][('svg' + gnToReset) as 'svg1' | 'svg2'];
        if (svgLayer) {
            svgLayer.hidden = false;
            svgLayer.flipH = false; // el reset de capa también deshace el flip
        }
        const deco = document.getElementById('decorationAreaG' + gnToReset + l);
        if (deco) deco.style.display = '';
    });
    if (typeof updateLayerVisButtons === 'function') updateLayerVisButtons();
    if (typeof updateSvgFlipButton === 'function') updateSvgFlipButton(false);
    if (typeof updateSvgTransform === 'function') updateSvgTransform();

    if (targetGn && targetGn !== prevActive) {
        activeGalleryNumber = prevActive;
        CONFIG.currentGallery = prevConfigGallery;
        if (CONFIG[langUpper] && prevLangConfigGallery !== null) {
            CONFIG[langUpper].currentGallery = prevLangConfigGallery;
        }
        if (typeof applySvgConfig === 'function') {
            applySvgConfig(_activeLangUpper());
        }
    }
}

export function adjustSvgParam(inputId: string, delta: number) {
    const input = document.getElementById(inputId) as HTMLInputElement | null;
    if (!input) return;

    let newVal = parseInt(input.value) + delta;
    const min = parseInt(input.min);
    const max = parseInt(input.max);

    if (newVal < min) newVal = min;
    if (newVal > max) newVal = max;

    input.value = String(newVal);

    // Despachar evento 'input' para disparar la actualización (manejada por bindControl en postal-init.ts)
    input.dispatchEvent(new Event('input'));
}

// Idioma activo en MAYÚSCULAS, leído del binding vivo de postal-core. OJO: NO existe
// window.currentLanguage (ese fallback silencioso dejaba las ramas "idioma actual"
// hardcodeadas a 'ES' y en japonés las asas no se reposicionaban).
function _activeLangUpper(): 'ES' | 'JA' {
    return (typeof currentLanguage !== 'undefined' && currentLanguage ? currentLanguage : 'es').toUpperCase() as
        | 'ES'
        | 'JA';
}

export function setStyle(style: string) {
    const activeGallery = CONFIG.currentGallery || 2;

    const designKey = ('currentDesign' + activeGallery) as 'currentDesign1' | 'currentDesign2';
    (['ES', 'JA'] as const).forEach((langUpper) => {
        if (!CONFIG[langUpper]) return;
        if (!CONFIG[langUpper][designKey]) {
            CONFIG[langUpper][designKey] = {} as PostalDesignRef;
        }
        CONFIG[langUpper][designKey]!.id = style;
        CONFIG[langUpper][designKey]!.gallery = activeGallery;

        // Mantener alias legacy currentDesign (objeto NUEVO para evitar referencia compartida)
        CONFIG[langUpper].currentDesign = { id: style, gallery: activeGallery };
    });

    const designGroups = getCurrentDesignGroups();
    let design = null;
    let folder = '';
    let subfolder = '';

    outerLoop: for (const group of designGroups) {
        if (group.designs) {
            const found = group.designs.find((d) => d.id === style);
            if (found) {
                design = found;
                folder = group.folder || '';
                break outerLoop;
            }
        }
        if (group.subgroups) {
            for (const subgroup of group.subgroups) {
                if (subgroup.designs) {
                    const found = subgroup.designs.find((d) => d.id === style);
                    if (found) {
                        design = found;
                        folder = group.folder || '';
                        subfolder = subgroup.folder || '';
                        break outerLoop;
                    }
                }
            }
        }
    }

    // Actualizar las variables de carpeta de postal-core.ts
    if (typeof currentDesignFolder !== 'undefined') setCurrentDesignFolder(folder);
    if (typeof currentDesignSubfolder !== 'undefined') setCurrentDesignSubfolder(subfolder);

    if (design) {
        const emojiEl = document.getElementById('selectedDesignEmoji');
        if (emojiEl) emojiEl.textContent = design.emoji as string;
        const nameEl = document.getElementById('selectedDesignName');
        if (nameEl) nameEl.textContent = t ? t(design.name as string) : (design.name as string);
    }

    document.querySelectorAll<HTMLElement>('.design-item').forEach((item) => {
        item.classList.remove('active');
        if (item.dataset.design === style) {
            item.classList.add('active');
        }
    });

    if (typeof updateGalleryActiveState === 'function') updateGalleryActiveState();

    // Expandir el grupo/subgrupo correcto en el dropdown y galería
    if (typeof expandGroupForDesign === 'function') expandGroupForDesign(style);

    // Determinar la ruta de la imagen usando la función centralizada
    // Esto asegura que usamos la misma lógica (incluyendo optimización de defaults)
    // que la función getImagePath
    const imagePath = getImagePath(style, folder, subfolder);

    const isGallery2 = activeGallery === 2;

    (['ES', 'JA'] as const).forEach((langUpper) => {
        const decoArea = document.getElementById('decorationAreaG' + activeGallery + langUpper);
        if (!decoArea) return;

        if (style === 'blank' || !imagePath) {
            decoArea.innerHTML = '';
        } else {
            const existingImg = decoArea.querySelector('img');
            if (existingImg) {
                existingImg.classList.add('loading');
            }

            const gallery2Class = isGallery2 ? ' gallery2-img' : '';
            const currentFilter = getCurrentImageFilterCSS(langUpper, activeGallery);

            const newImg = document.createElement('img');
            newImg.src = imagePath;
            newImg.alt = ''; // Alt vacío para no mostrar nombre si falla la carga
            if (gallery2Class) newImg.className = gallery2Class.trim() + ' loading';
            else newImg.className = 'loading';
            if (currentFilter !== 'none') newImg.style.filter = currentFilter;

            newImg.addEventListener('load', function () {
                this.classList.remove('loading');
                // Reposicionar las asas a las esquinas de la nueva imagen (ya conocemos su tamaño)
                // Solo llamar a pos handles si es el idioma actual (evaluado al CARGAR)
                if (langUpper === _activeLangUpper()) {
                    positionDecoHandles(decoArea);
                }
            });

            // Si falla la carga se conserva la clase loading, para que quede invisible en vez de rota
            newImg.addEventListener('error', function () {
                if (langUpper === _activeLangUpper()) {
                    postalLogger.warn('Error al cargar imagen:', imagePath);
                }
            });

            decoArea.innerHTML = '';
            decoArea.appendChild(newImg);
        }

        applySvgConfig(langUpper);
    });

    // Re-sincronizar los INPUTS del panel Imagen con el idioma activo: el bucle anterior
    // termina en applySvgConfig('JA'), que además de aplicar visuales carga los sliders
    // con la config de JA — el primer toque de un slider clobbearía los parámetros.
    applySvgConfig(_activeLangUpper());

    if (typeof editSubMode !== 'undefined' && editSubMode === 'image' && typeof applyEditImageOpacity === 'function') {
        applyEditImageOpacity(_activeLangUpper());
    }
}

export function initImageDragDrop() {
    const containers = document.querySelectorAll<HTMLElement>('.deco-container');
    // Cast a no-nulo: la guarda de runtime siguiente sigue cubriendo el caso ausente,
    // pero el tipo no-nulo evita falsos 'possibly null' en los closures (el narrowing de
    // TS no cruza fronteras de función anidada).
    const inputX = document.getElementById('svgPosXInput') as HTMLInputElement;
    const inputY = document.getElementById('svgPosYInput') as HTMLInputElement;
    const inputScale = document.getElementById('svgScaleInput') as HTMLInputElement;
    const inputRotation = document.getElementById('svgRotationInput') as HTMLInputElement;

    if (!inputX || !inputY || !inputScale || !inputRotation || containers.length === 0) return;

    let isDragging = false;
    let isPinching = false;

    let startX: number, startY: number; // Posición inicial puntero
    let initialValX: number, initialValY: number; // Valores iniciales inputs (mm)
    let cachedPageScale = 1; // Escala CSS de la página (cacheada al iniciar)

    let startDist = 0;
    let startScale = 100;

    let activeContainer: Element | null = null;
    let rafId: number | null = null; // RequestAnimationFrame ID

    let isRotating = false;
    let rotateStartAngle = 0;
    let rotateStartRotation = 0;
    let rotateCenterX = 0;
    let rotateCenterY = 0;
    let activeRotateHandle: Element | null = null;

    let isResizing = false;
    let resizeStartDist = 0;
    let resizeStartScale = 100;
    let resizeCenterX = 0;
    let resizeCenterY = 0;

    let targetX = 0,
        targetY = 0,
        targetScale = 100;
    let updateScheduled = false; // Flag para no apilar updates

    const PIXELS_PER_MM = 3.78;

    function normalize180(deg: number) {
        let d = ((((deg + 180) % 360) + 360) % 360) - 180;
        d = Math.max(-180, Math.min(180, d));
        return d;
    }

    function getAngleDeg(clientX: number, clientY: number, cx: number, cy: number) {
        const rad = Math.atan2(clientY - cy, clientX - cx);
        return rad * (180 / Math.PI);
    }

    function ensureRotateHandle(container: Element | null) {
        if (!container) return null;
        let handle = container.querySelector<HTMLElement>('.rotate-handle');
        if (!handle) {
            handle = document.createElement('div');
            handle.className = 'rotate-handle';
            // Con data-i18n-title lo repinta translateEditorUI: nace una vez y sobrevive a los cambios de idioma
            handle.title = t('tipRotateHandle');
            handle.dataset.i18nTitle = 'tipRotateHandle';
            handle.textContent = '⟳';
            container.appendChild(handle);
        }
        return handle;
    }

    const RESIZE_CORNERS = ['nw', 'ne', 'sw', 'se'];

    function ensureResizeHandles(container: Element | null) {
        if (!container) return;
        // Marco discontinuo ceñido a la imagen (no al contenedor)
        if (!container.querySelector('.deco-frame')) {
            const frame = document.createElement('div');
            frame.className = 'deco-frame';
            frame.setAttribute('aria-hidden', 'true');
            container.appendChild(frame);
        }
        RESIZE_CORNERS.forEach((corner) => {
            if (!container.querySelector('.resize-handle[data-corner="' + corner + '"]')) {
                const h = document.createElement('div');
                h.className = 'resize-handle';
                h.dataset.corner = corner;
                h.title = t('tipResizeHandle');
                h.dataset.i18nTitle = 'tipResizeHandle';
                container.appendChild(h);
            }
        });
        positionDecoHandles(container);
    }

    // Asegura rotate + resize handles en el contenedor activo (llamado al entrar en modo imagen).
    // Reasigna el binding de módulo exportado (postal-ui.ts lo importa como
    // `ensureActiveDecoHandles`).
    ensureActiveDecoHandles = function () {
        const langUpper = currentLanguage.toUpperCase();
        const page = document.getElementById('page' + langUpper);
        if (!page || !page.classList.contains('edit-mode-image')) return;
        const active = _getActiveDecoContainer(langUpper);
        if (!active) return;
        ensureRotateHandle(active);
        ensureResizeHandles(active);
    };

    function getHypot(touches: TouchList) {
        const dx = touches[0]!.clientX - touches[1]!.clientX;
        const dy = touches[0]!.clientY - touches[1]!.clientY;
        return Math.hypot(dx, dy);
    }

    function getPageScale(element: Element | null) {
        let scale = 1;
        if (element) {
            const pageParent = element.closest('.page');
            if (pageParent) {
                const style = window.getComputedStyle(pageParent);
                if (style.transform && style.transform !== 'none') {
                    try {
                        const matrix = new DOMMatrix(style.transform);
                        scale = matrix.a; // scaleX
                    } catch (_err) {}
                }
            }
        }
        return scale;
    }

    function updateVisuals() {
        if (!isDragging && !isPinching) {
            updateScheduled = false;
            return;
        }

        // Actualizamos los inputs solo cuando el navegador está listo para pintar
        if (isDragging) {
            // Evitamos setear el mismo valor repetidamente si no ha cambiado significativamente
            if (Math.abs(Number(inputX.value) - targetX) >= 1 || Math.abs(Number(inputY.value) - targetY) >= 1) {
                inputX.value = String(Math.round(targetX));
                inputY.value = String(Math.round(targetY));
                // Disparamos evento para que se actualice el SVG visualmente
                // (updateSvgPosX/Y ejecutan código ligero)
                inputX.dispatchEvent(new Event('input', { bubbles: true }));
                inputY.dispatchEvent(new Event('input', { bubbles: true }));
            }
        }

        if (isPinching) {
            if (Math.abs(Number(inputScale.value) - targetScale) >= 1) {
                inputScale.value = String(Math.round(targetScale));
                inputScale.dispatchEvent(new Event('input', { bubbles: true }));
            }
        }

        updateScheduled = false;
    }

    function requestUpdate() {
        if (!updateScheduled) {
            updateScheduled = true;
            rafId = requestAnimationFrame(updateVisuals);
        }
    }

    function onPointerDown(e: MouseEvent | TouchEvent) {
        const resizeHandle =
            e.target && (e.target as HTMLElement).closest ? (e.target as HTMLElement).closest('.resize-handle') : null;
        if (resizeHandle) {
            const container = resizeHandle.closest('.deco-container');
            const page = container ? container.closest('.page') : null;
            if (!container || !page || !page.classList.contains('edit-mode-image')) return;

            const id = container.id || '';
            let g = CONFIG.currentGallery || 2;
            if (id.includes('G1')) g = 1;
            else if (id.includes('G2')) g = 2;
            const langUpper = currentLanguage.toUpperCase() as 'ES' | 'JA';
            CONFIG.currentGallery = g;
            if (CONFIG[langUpper]) CONFIG[langUpper].currentGallery = g;
            if (typeof updateDecoActiveClass === 'function') updateDecoActiveClass(langUpper);

            const svgConfig = CONFIG[langUpper] && CONFIG[langUpper][('svg' + g) as 'svg1' | 'svg2'];
            if (svgConfig) inputScale.value = String(svgConfig.scale || 100);

            const rect = container.getBoundingClientRect();
            resizeCenterX = rect.left + rect.width / 2;
            resizeCenterY = rect.top + rect.height / 2;

            const clientX = 'touches' in e ? e.touches[0]!.clientX : e.clientX;
            const clientY = 'touches' in e ? e.touches[0]!.clientY : e.clientY;
            resizeStartDist = Math.hypot(clientX - resizeCenterX, clientY - resizeCenterY) || 1;
            resizeStartScale = parseFloat(inputScale.value) || 100;

            isResizing = true;
            activeContainer = container;

            try {
                if ((e as PointerEvent).pointerId != null && resizeHandle.setPointerCapture) {
                    resizeHandle.setPointerCapture((e as PointerEvent).pointerId);
                }
            } catch (_) {}

            if (e.cancelable) e.preventDefault();
            return;
        }

        const rotateHandle =
            e.target && (e.target as HTMLElement).closest ? (e.target as HTMLElement).closest('.rotate-handle') : null;
        if (rotateHandle) {
            const container = rotateHandle.closest('.deco-container');
            const page = container ? container.closest('.page') : null;
            if (!container || !page || !page.classList.contains('edit-mode-image')) return;

            const langUpper = currentLanguage.toUpperCase() as 'ES' | 'JA';
            const activeDeco = _getActiveDecoContainer(langUpper);
            if (activeDeco && container !== activeDeco) {
                const id = container.id || '';
                let g = CONFIG.currentGallery || 2;
                if (id.includes('G1')) g = 1;
                else if (id.includes('G2')) g = 2;
                CONFIG.currentGallery = g;
                if (CONFIG[langUpper]) CONFIG[langUpper].currentGallery = g;
                if (typeof updateDecoActiveClass === 'function') updateDecoActiveClass(langUpper);
                applySvgConfig(currentLanguage);
            }

            const rect = container.getBoundingClientRect();
            rotateCenterX = rect.left + rect.width / 2;
            rotateCenterY = rect.top + rect.height / 2;

            const clientX = 'touches' in e ? e.touches[0]!.clientX : e.clientX;
            const clientY = 'touches' in e ? e.touches[0]!.clientY : e.clientY;

            isRotating = true;
            activeContainer = container;
            activeRotateHandle = rotateHandle;

            rotateStartAngle = getAngleDeg(clientX, clientY, rotateCenterX, rotateCenterY);
            rotateStartRotation = parseFloat(inputRotation.value) || 0;

            try {
                if ((e as PointerEvent).pointerId != null && rotateHandle.setPointerCapture) {
                    rotateHandle.setPointerCapture((e as PointerEvent).pointerId);
                }
            } catch (_) {}

            if (e.cancelable) e.preventDefault();
            return;
        }

        const tgt = e.target as HTMLElement;
        if (tgt.tagName === 'BUTTON' || tgt.tagName === 'INPUT' || tgt.tagName === 'SELECT') return;

        const page = (e.currentTarget as HTMLElement).closest('.page');
        if (!page || !page.classList.contains('edit-mode-image')) return;

        activeContainer = e.currentTarget as HTMLElement;

        // Táctil (1 dedo): iniciar drag SOLO si el toque cae sobre la imagen/SVG real de
        // la capa — el contenedor puede ocupar media página y bloqueaba el scroll del
        // folio. El pinch (2 dedos) y el ratón no llevan esa restricción.
        if ('touches' in e && e.touches.length === 1) {
            const media = activeContainer.querySelector('img, svg');
            const onMedia =
                media &&
                (e.target === media ||
                    media.contains(e.target as Node | null) ||
                    !!((e.target as HTMLElement).closest && (e.target as HTMLElement).closest('.deco-frame')));
            if (media && !onMedia) {
                activeContainer = null;
                return;
            }
        }

        activeRotateHandle = ensureRotateHandle(activeContainer);
        ensureResizeHandles(activeContainer);

        const containerId = activeContainer.id || '';
        let dragGallery = CONFIG.currentGallery || 2;
        if (containerId.includes('G1')) dragGallery = 1;
        else if (containerId.includes('G2')) dragGallery = 2;

        CONFIG.currentGallery = dragGallery;
        const langUpper = currentLanguage.toUpperCase() as 'ES' | 'JA';
        if (CONFIG[langUpper]) CONFIG[langUpper].currentGallery = dragGallery;

        const svgConfig = CONFIG[langUpper] && CONFIG[langUpper][('svg' + dragGallery) as 'svg1' | 'svg2'];
        if (svgConfig) {
            inputX.value = String(svgConfig.posX || 0);
            inputY.value = String(svgConfig.posY || 0);
            inputScale.value = String(svgConfig.scale || 100);
        }

        if (typeof _updateImagenGalleryTabs === 'function')
            (_updateImagenGalleryTabs as (g?: number) => void)(dragGallery);

        // Cachear escala de la página AQUÍ (no en cada movimiento)
        cachedPageScale = getPageScale(activeContainer);

        if ('touches' in e && e.touches.length === 2) {
            isDragging = false;
            isPinching = true;
            startDist = getHypot(e.touches);
            startScale = parseFloat(inputScale.value) || 100;
            e.preventDefault();
            return;
        }

        const clientX = 'touches' in e ? e.touches[0]!.clientX : e.clientX;
        const clientY = 'touches' in e ? e.touches[0]!.clientY : e.clientY;

        isDragging = true;
        isPinching = false;
        activeContainer.classList.add('grabbing');

        startX = clientX;
        startY = clientY;

        initialValX = parseFloat(inputX.value) || 0;
        initialValY = parseFloat(inputY.value) || 0;

        targetX = initialValX;
        targetY = initialValY;

        if (e.cancelable && e.type === 'touchstart') e.preventDefault();
        if (e.type === 'mousedown') e.preventDefault();
    }

    function onPointerMove(e: MouseEvent | TouchEvent) {
        if (isResizing && activeContainer) {
            const clientX = 'touches' in e ? e.touches[0]!.clientX : e.clientX;
            const clientY = 'touches' in e ? e.touches[0]!.clientY : e.clientY;
            const dist = Math.hypot(clientX - resizeCenterX, clientY - resizeCenterY);
            const factor = dist / resizeStartDist;
            let newScale = resizeStartScale * factor;
            newScale = Math.max(1, Math.min(500, newScale));
            inputScale.value = String(Math.round(newScale));
            inputScale.dispatchEvent(new Event('input', { bubbles: true }));
            if (e.cancelable) e.preventDefault();
            return;
        }

        if (isRotating && activeContainer) {
            const clientX = 'touches' in e ? e.touches[0]!.clientX : e.clientX;
            const clientY = 'touches' in e ? e.touches[0]!.clientY : e.clientY;
            const angleNow = getAngleDeg(clientX, clientY, rotateCenterX, rotateCenterY);
            let delta = angleNow - rotateStartAngle;
            // Normalizar delta a [-180, 180] para evitar saltos
            delta = ((((delta + 180) % 360) + 360) % 360) - 180;
            const newRotation = normalize180(rotateStartRotation + delta);
            // Táctil: snap a 5° — con el folio escalado el radio de giro efectivo es
            // pequeño y unos px de dedo producen saltos de varios grados.
            inputRotation.value = String('touches' in e ? Math.round(newRotation / 5) * 5 : Math.round(newRotation));
            inputRotation.dispatchEvent(new Event('input', { bubbles: true }));
            if (e.cancelable) e.preventDefault();
            return;
        }

        if (isPinching && 'touches' in e && e.touches.length === 2) {
            e.preventDefault();
            const currentDist = getHypot(e.touches);
            if (startDist > 0) {
                const scaleFactor = currentDist / startDist;
                const newScale = startScale * scaleFactor;
                targetScale = Math.max(1, Math.min(500, newScale));
                requestUpdate();
            }
            return;
        }

        if (!isDragging) return;

        // iOS/WebKit: sin esto la página puede hacer scroll/rubber-band EN PARALELO
        // al arrastre de la decoración (doble movimiento).
        if (e.cancelable) e.preventDefault();

        const clientX = 'touches' in e ? e.touches[0]!.clientX : e.clientX;
        const clientY = 'touches' in e ? e.touches[0]!.clientY : e.clientY;

        const deltaX = clientX - startX;
        const deltaY = clientY - startY;

        // Puramente matemático: aquí no se lee el DOM
        const moveX = deltaX / cachedPageScale / PIXELS_PER_MM;
        const moveY = deltaY / cachedPageScale / PIXELS_PER_MM;

        const finalX = initialValX + moveX;
        const finalY = initialValY + moveY;

        targetX = Math.max(-500, Math.min(500, finalX));
        targetY = Math.max(-500, Math.min(500, finalY));

        requestUpdate();
    }

    function onPointerUp(e: MouseEvent | TouchEvent) {
        if (isResizing) {
            isResizing = false;
            activeContainer = null;
            return;
        }

        if (isRotating) {
            isRotating = false;
            try {
                if (
                    (e as PointerEvent).pointerId != null &&
                    activeRotateHandle &&
                    activeRotateHandle.releasePointerCapture
                ) {
                    activeRotateHandle.releasePointerCapture((e as PointerEvent).pointerId);
                }
            } catch (_) {}
            return;
        }

        if (isDragging || isPinching) {
            isDragging = false;
            isPinching = false;
            if (activeContainer) {
                activeContainer.classList.remove('grabbing');
                activeContainer = null;
            }
            if (rafId) {
                cancelAnimationFrame(rafId);
                updateScheduled = false;
            }
        }
    }

    function onWheel(e: WheelEvent) {
        const page = (e.currentTarget as HTMLElement).closest('.page');
        if (!page || !page.classList.contains('edit-mode-image')) return;

        e.preventDefault();
        const ZOOM_STEP = 5;
        let currentVal = parseFloat(inputScale.value) || 100;

        if (e.deltaY < 0) currentVal += ZOOM_STEP;
        else currentVal -= ZOOM_STEP;

        currentVal = Math.max(1, Math.min(500, currentVal));

        inputScale.value = String(currentVal);
        inputScale.dispatchEvent(new Event('input', { bubbles: true }));
    }

    containers.forEach((c) => {
        c.addEventListener('mousedown', onPointerDown);
        c.addEventListener('touchstart', onPointerDown, { passive: false });
        c.addEventListener('wheel', onWheel, { passive: false });
        c.addEventListener('contextmenu', (e) => e.preventDefault());
    });

    window.addEventListener('mousemove', onPointerMove);
    window.addEventListener('mouseup', onPointerUp);

    window.addEventListener('touchmove', onPointerMove, { passive: false });
    window.addEventListener('touchend', onPointerUp);
    // Gesto interrumpido por el SO (llamada, notificación, gesto de borde): soltar el
    // drag/pinch igual que touchend para no dejar el estado colgado.
    window.addEventListener('touchcancel', onPointerUp);
}
