import { CONFIG } from './postal-config.ts';
import { createFocusTrap } from '../components/core/focus-trap/focus-trap.ts';
import { currentLanguage, setCurrentLanguage, getCurrentDesignId, getCurrentDesignsList } from './postal-core.ts';
import { PostalFavorites } from './postal-favorites.ts';
import { cancelAllEditing } from './postal-sections-edit.ts';
import { hideEditHint } from './postal-sections-inline.ts';
import { switchGalleryWithoutSelect, getCurrentDesignGroups, expandGroupForDesign, selectDesign } from './postal-ui.ts';
import { generateTemplatesPanel } from './postal-ui-templates.ts';
import { applySvgConfig } from './postal-svg.ts';
import { t, translateEditorUI } from './postal-i18n.ts';
import { reconcileJaFromEs } from './postal-translation.ts';
import { attachHoldRepeat } from './postal-components.ts';
import { refreshPostalSelect } from './postal-searchable-select.ts';
import type {
    PostalDesignRef,
    PostalDesign,
    PostalDesignSubgroup,
    PostalDesignGroup,
    PostalLangConfig,
} from './postal-types.ts';

type GalleryDesignEntry = { design: PostalDesign; group: PostalDesignGroup; subgroup: PostalDesignSubgroup | null };
type GalleryGroupBucket = {
    group: PostalDesignGroup;
    designs: Array<{ design: PostalDesign; subgroup: PostalDesignSubgroup | null }>;
};

// title traducido + data-i18n-title: translateEditorUI los repinta al cambiar de idioma sin regenerar la galería
const tip = (key: string) => `title="${t(key)}" data-i18n-title="${key}"`;

export function setLanguage(lang: string) {
    setCurrentLanguage(lang);
    // El <html lang> tiene que seguir al idioma mostrado, o los lectores de pantalla leen mal
    document.documentElement.lang = lang === 'ja' ? 'ja' : 'es';
    const pageJA = document.getElementById('pageJA');
    const pageES = document.getElementById('pageES');
    const designPageJA = document.getElementById('designPageJA');
    const designPageES = document.getElementById('designPageES');
    const designSpacingJA = document.getElementById('designSpacingJA');
    const designSpacingES = document.getElementById('designSpacingES');
    const designMarginsJA = document.getElementById('designMarginsJA');
    const designMarginsES = document.getElementById('designMarginsES');
    const designTextSizeJA = document.getElementById('designTextSizeJA');
    const designTextColorsJA = document.getElementById('designTextColorsJA');
    const designTextLinesJA = document.getElementById('designTextLinesJA');
    const designTextSizeES = document.getElementById('designTextSizeES');
    const designTextColorsES = document.getElementById('designTextColorsES');
    const designTextLinesES = document.getElementById('designTextLinesES');
    const dropdown = document.getElementById('designsDropdown');

    const dropdownWasOpen = dropdown && dropdown.classList.contains('active');

    if (lang === 'ja') {
        pageJA!.style.display = '';
        pageES!.style.display = 'none';
        if (designPageJA) designPageJA.style.display = '';
        if (designPageES) designPageES.style.display = 'none';
        if (designSpacingJA) designSpacingJA.style.display = '';
        if (designSpacingES) designSpacingES.style.display = 'none';
        if (designMarginsJA) designMarginsJA.style.display = '';
        if (designMarginsES) designMarginsES.style.display = 'none';
        if (designTextSizeJA) designTextSizeJA.style.display = '';
        if (designTextColorsJA) designTextColorsJA.style.display = '';
        if (designTextLinesJA) designTextLinesJA.style.display = '';
        if (designTextSizeES) designTextSizeES.style.display = 'none';
        if (designTextColorsES) designTextColorsES.style.display = 'none';
        if (designTextLinesES) designTextLinesES.style.display = 'none';
    } else {
        pageJA!.style.display = 'none';
        pageES!.style.display = '';
        if (designPageJA) designPageJA.style.display = 'none';
        if (designPageES) designPageES.style.display = '';
        if (designSpacingJA) designSpacingJA.style.display = 'none';
        if (designSpacingES) designSpacingES.style.display = '';
        if (designMarginsJA) designMarginsJA.style.display = 'none';
        if (designMarginsES) designMarginsES.style.display = '';
        if (designTextSizeJA) designTextSizeJA.style.display = 'none';
        if (designTextColorsJA) designTextColorsJA.style.display = 'none';
        if (designTextLinesJA) designTextLinesJA.style.display = 'none';
        if (designTextSizeES) designTextSizeES.style.display = '';
        if (designTextColorsES) designTextColorsES.style.display = '';
        if (designTextLinesES) designTextLinesES.style.display = '';
    }

    if (typeof generateTemplatesPanel === 'function') generateTemplatesPanel(lang);

    const langUpper = lang.toUpperCase();
    const langConf = CONFIG[langUpper] as PostalLangConfig;
    const langGallery = langConf.currentGallery || CONFIG.currentGallery;
    switchGalleryWithoutSelect(langGallery);

    const activeDesignKey = 'currentDesign' + langGallery;
    const langDesign = (langConf[activeDesignKey] || langConf.currentDesign || langConf.defaultDesign) as
        | PostalDesignRef
        | undefined;
    if (langDesign && langDesign.id) {
        const designGroups = getCurrentDesignGroups();
        let design = null;

        outerLoop: for (const group of designGroups) {
            if (group.designs) {
                const found = group.designs.find((d) => d.id === langDesign.id);
                if (found) {
                    design = found;
                    break outerLoop;
                }
            }
            if (group.subgroups) {
                for (const subgroup of group.subgroups) {
                    if (subgroup.designs) {
                        const found = subgroup.designs.find((d) => d.id === langDesign.id);
                        if (found) {
                            design = found;
                            break outerLoop;
                        }
                    }
                }
            }
        }

        if (design) {
            const emojiEl = document.getElementById('selectedDesignEmoji');
            if (emojiEl) emojiEl.textContent = design.emoji ?? null;
            const nameEl = document.getElementById('selectedDesignName');
            if (nameEl) nameEl.textContent = t ? t(design.name!) : (design.name ?? null);
        }

        document.querySelectorAll<HTMLElement>('.design-item').forEach((item) => {
            item.classList.remove('active');
            if (item.dataset.design === langDesign.id) {
                item.classList.add('active');
            }
        });
        updateGalleryActiveState();

        expandGroupForDesign(langDesign.id);
        expandGalleryGroupForDesign(langDesign.id);
    }

    applySvgConfig(lang);

    if (dropdownWasOpen) {
        dropdown.classList.add('active');
    }

    updateLanguageToggle();

    // Trigger UI text translations via postal-i18n.js
    if (translateEditorUI) {
        translateEditorUI(lang.toUpperCase());
    }
}

// Traduce solo lo EDITADO (README de js/, «El modelo de traducción»): lo demás conserva su japonés
export async function toggleLanguage() {
    // Cancelar edición activa antes de cambiar idioma
    if (typeof cancelAllEditing === 'function') cancelAllEditing();
    if (typeof hideEditHint === 'function') hideEditHint();

    const fromLang = currentLanguage; // 'es' | 'ja'
    const newLang = fromLang === 'ja' ? 'es' : 'ja';

    // Solo se reconcilia ES → JA. De JA → ES el botón es un simple "volver": el español es la
    // fuente de verdad y no se toca. Al ir a JA se reconstruye su estructura desde ES y se
    // traduce lo que haya cambiado (memoizado); el feedback "Trad…" lo gestiona reconcileJaFromEs.
    if (fromLang === 'es' && typeof reconcileJaFromEs === 'function') {
        try {
            await reconcileJaFromEs({ force: false });
        } catch (_e) {}
    }

    setLanguage(newLang);
}

export function updateLanguageToggle() {
    const isJa = currentLanguage === 'ja';
    const btnLangLabel = document.getElementById('btnLangLabel');
    if (btnLangLabel) {
        btnLangLabel.textContent = isJa ? 'JAP' : 'ESP';
        btnLangLabel.classList.remove('lang-badge--es', 'lang-badge--ja');
        btnLangLabel.classList.add(isJa ? 'lang-badge--ja' : 'lang-badge--es');
    }
    const btnLang = document.getElementById('btnLang');
    const icon = btnLang ? btnLang.querySelector('i') : null;
    if (icon) {
        icon.classList.remove('fa-language', 'fa-arrow-left');
        icon.classList.add(isJa ? 'fa-arrow-left' : 'fa-language');
    }
    if (btnLang) {
        btnLang.setAttribute('aria-label', t(isJa ? 'ariaLangToEs' : 'ariaLangToJa'));
    }
    // Actualizar bandera en sección Imagen del panel Diseño
    const imagenFlag = document.getElementById('imagenLangFlag');
    if (imagenFlag) {
        imagenFlag.textContent = currentLanguage === 'ja' ? '🇯🇵' : '🇪🇸';
    }
}

/*
   CLONAR DISEÑOS DE GALERÍA ENTRE IDIOMAS
   */

let _cloneConfirmResolve: ((value: boolean) => void) | null = null;
let _cloneTrap: ReturnType<typeof createFocusTrap> | null = null;

/**
 * Muestra el diálogo personalizado de confirmación para clonar.
 * Devuelve una Promise<boolean>.
 */
export function showCloneConfirm(message: string, title?: string) {
    return new Promise((resolve) => {
        _cloneConfirmResolve = resolve;
        const overlay = document.getElementById('cloneConfirmOverlay');
        const msgEl = document.getElementById('cloneConfirmMessage');
        const titleEl = document.getElementById('cloneConfirmTitle');
        if (titleEl) titleEl.textContent = title || 'Clonar diseños de galería';
        if (msgEl) msgEl.innerHTML = message;
        if (overlay) {
            overlay.classList.add('active');
            overlay.setAttribute('aria-hidden', 'false');
            // Lo que confirma borra o restaura (Mis postales, «Restaurar todo»): el foco empieza en Cancelar
            if (!_cloneTrap) _cloneTrap = createFocusTrap(overlay, { initialFocus: '#cloneConfirmCancel' });
            _cloneTrap.activate();
        }
    });
}

export function resolveCloneConfirm(result: boolean) {
    const overlay = document.getElementById('cloneConfirmOverlay');
    if (overlay) {
        overlay.classList.remove('active');
        overlay.setAttribute('aria-hidden', 'true');
    }
    if (_cloneTrap) _cloneTrap.deactivate();
    if (_cloneConfirmResolve) {
        _cloneConfirmResolve(result);
        _cloneConfirmResolve = null;
    }
}

// Escape cancela; Enter se deja al botón con el foco: confirmar siempre borraba aunque el foco estuviera en Cancelar
document.addEventListener('keydown', function (e) {
    const overlay = document.getElementById('cloneConfirmOverlay');
    if (!overlay || !overlay.classList.contains('active')) return;
    if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        resolveCloneConfirm(false);
    }
});

/**
 * Sincroniza los inputs del panel de diseño con los valores de CONFIG
 * para el idioma dado. Útil después de copiar diseño entre idiomas.
 */
export function _syncDesignPanelInputs(lang: string) {
    const C = CONFIG[lang] as PostalLangConfig | undefined;
    if (!C) return;

    const setVal = (id: string, val: string | number) => {
        const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
        if (el) el.value = String(val);
    };

    setVal(`h1SizeInput${lang}`, C.fontSize.title);
    setVal(`h3SizeInput${lang}`, C.fontSize.subtitle);
    setVal(`pSizeInput${lang}`, C.fontSize.paragraph);
    setVal(`signatureSizeInput${lang}`, C.fontSize.signature);

    // Tipografía — searchable-select: hay que fijar el value Y refrescar el display, porque
    // updateFontFamily() lee del <select> (no de CONFIG). Sin esto, aplicar una plantilla NO
    // cambiaba la fuente (y encima revertía CONFIG.fontFamily al valor anterior del select).
    if (C.fontFamily) {
        const fsel = document.getElementById(`fontFamilySelect${lang}`) as HTMLSelectElement | null;
        if (fsel) {
            fsel.value = C.fontFamily;
            if (typeof refreshPostalSelect === 'function') refreshPostalSelect(fsel);
        }
    }

    setVal(`titleColorInput${lang}`, C.colors.title);
    setVal(`subtitleColorInput${lang}`, C.colors.subtitle);
    setVal(`paragraphColorInput${lang}`, C.colors.paragraph);
    setVal(`signatureColorInput${lang}`, C.colors.signature);

    setVal(`titleLineColor${lang}`, C.lines.titleColor);
    setVal(`titleLineWidth${lang}`, C.lines.titleWidth);
    setVal(`subtitleLineColor${lang}`, C.lines.subtitleColor);
    setVal(`subtitleLineWidth${lang}`, C.lines.subtitleWidth);

    setVal(`pageColorInput${lang}`, C.page.bgColor);
    setVal(`pageSizeSelect${lang}`, C.page.size);
    setVal(`pageOrientationSelect${lang}`, C.page.orientation);

    setVal(`lineHeightInput${lang}`, C.spacing.lineHeight);
    setVal(`subtitleSpacingInput${lang}`, C.spacing.subtitleSpacing);
    setVal(`paragraphMarginInput${lang}`, C.spacing.paragraphMargin);
    setVal(`signatureSpacingInput${lang}`, C.spacing.signatureTopSpacing);

    setVal(`marginTopInput${lang}`, C.page.marginTop);
    setVal(`marginBottomInput${lang}`, C.page.marginBottom);
    setVal(`marginLeftInput${lang}`, C.page.marginLeft);
    setVal(`marginRightInput${lang}`, C.page.marginRight);
}

let _currentTraversalIndex = -1;

export function prevDesign() {
    const currentDesignId = getCurrentDesignId();
    const designs = getCurrentDesignsList();

    if (
        _currentTraversalIndex < 0 ||
        _currentTraversalIndex >= designs.length ||
        designs[_currentTraversalIndex]!.id !== currentDesignId
    ) {
        _currentTraversalIndex = designs.findIndex((d) => d.id === currentDesignId);
    }

    // Circuito cerrado: al llegar al inicio, volver al final de la misma galería
    let prevIndex = _currentTraversalIndex - 1;
    if (prevIndex < 0) {
        prevIndex = designs.length - 1;
    }

    _currentTraversalIndex = prevIndex;
    const prev = designs[prevIndex];
    if (prev) {
        selectDesign(prev.id, prev.emoji, prev.name, prev.folder, prev.subfolder || '');
        expandGroupForDesign(prev.id);
        expandGalleryGroupForDesign(prev.id, prev.section);
    }
}

export function nextDesign() {
    const currentDesignId = getCurrentDesignId();
    const designs = getCurrentDesignsList();

    if (
        _currentTraversalIndex < 0 ||
        _currentTraversalIndex >= designs.length ||
        designs[_currentTraversalIndex]!.id !== currentDesignId
    ) {
        _currentTraversalIndex = designs.findIndex((d) => d.id === currentDesignId);
    }

    // Circuito cerrado: al llegar al final, volver al inicio de la misma galería
    let nextIdx = _currentTraversalIndex + 1;
    if (nextIdx >= designs.length) {
        nextIdx = 0;
    }

    _currentTraversalIndex = nextIdx;
    const next = designs[nextIdx];
    if (next) {
        selectDesign(next.id, next.emoji, next.name, next.folder, next.subfolder || '');
        expandGroupForDesign(next.id);
        expandGalleryGroupForDesign(next.id, next.section);
    }
}

/**
 * Inicializa los botones +/- para inputs numéricos en móvil
 * Envuelve cada input[type="number"] con botones de incremento/decremento
 */
export function initNumberInputButtons() {
    const numberInputs = document.querySelectorAll<HTMLInputElement>('.svg-controls-panel input[type="number"]');

    numberInputs.forEach((input) => {
        // Evitar doble inicialización
        if (input.parentElement!.classList.contains('number-input-wrapper')) return;

        const wrapper = document.createElement('div');
        wrapper.className = 'number-input-wrapper';

        // Con data-i18n-aria los repinta translateEditorUI al cambiar de idioma (nacen antes del setLanguage inicial)
        const btnMinus = document.createElement('button');
        btnMinus.type = 'button';
        btnMinus.className = 'adjust-btn';
        btnMinus.textContent = '−';
        btnMinus.setAttribute('data-i18n-aria', 'ariaDecrease');
        btnMinus.setAttribute('aria-label', t('ariaDecrease'));

        const btnPlus = document.createElement('button');
        btnPlus.type = 'button';
        btnPlus.className = 'adjust-btn';
        btnPlus.textContent = '+';
        btnPlus.setAttribute('data-i18n-aria', 'ariaIncrease');
        btnPlus.setAttribute('aria-label', t('ariaIncrease'));

        // Insertar wrapper y mover el input dentro
        // Orden: input, btnMinus, btnPlus
        input.parentNode!.insertBefore(wrapper, input);
        wrapper.appendChild(input);
        wrapper.appendChild(btnMinus);
        wrapper.appendChild(btnPlus);

        // Obtener step del input (default 1)
        const step = parseFloat(input.step) || 1;
        const min = parseFloat(input.min);
        const max = parseFloat(input.max);

        const stepDown = () => {
            const currentValue = parseFloat(input.value) || 0;
            const newValue = currentValue - step;
            if (isNaN(min) || newValue >= min) {
                // Redondear para evitar errores de punto flotante
                input.value = String(Math.round(newValue * 1000) / 1000);
                input.dispatchEvent(new Event('input', { bubbles: true }));
            }
        };
        const stepUp = () => {
            const currentValue = parseFloat(input.value) || 0;
            const newValue = currentValue + step;
            if (isNaN(max) || newValue <= max) {
                // Redondear para evitar errores de punto flotante
                input.value = String(Math.round(newValue * 1000) / 1000);
                input.dispatchEvent(new Event('input', { bubbles: true }));
            }
        };

        // Auto-repeat al mantener pulsado (fallback a click si no está disponible)
        if (typeof attachHoldRepeat === 'function') {
            attachHoldRepeat(btnMinus, stepDown);
            attachHoldRepeat(btnPlus, stepUp);
        } else {
            btnMinus.addEventListener('click', stepDown);
            btnPlus.addEventListener('click', stepUp);
        }
    });
}

function _buildGalleryItemHtml(
    design: PostalDesign,
    imgPath: string,
    globalIndex: number,
    groupIndex: number,
    groupFolder: string,
    subgroupIndex?: number,
    subgroupFolder?: string
) {
    const isFav = typeof PostalFavorites !== 'undefined' && PostalFavorites.isFavorite(design.id);
    const isHide = typeof PostalFavorites !== 'undefined' && PostalFavorites.isHidden(design.id);
    const safeName = design.name!.replace(/"/g, '&quot;');
    const subgroupAttrs =
        subgroupIndex !== undefined ? `data-subgroup="${subgroupIndex}" data-subfolder="${subgroupFolder || ''}"` : '';

    return `
    <div class="gallery-item${isFav ? ' is-favorite' : ''}${isHide ? ' is-hidden-design' : ''}"
         data-design="${design.id}"
         data-name="${design.name!.toLowerCase()}"
         data-display-name="${safeName}"
         data-emoji="${design.emoji}"
         data-number="${globalIndex}"
         data-group="${groupIndex}"
         data-folder="${groupFolder || ''}"
         ${subgroupAttrs}
         data-action="gal-select">
        <div class="gallery-item-number">${globalIndex}</div>
        <div class="gallery-item-preview">
            <img src="${imgPath}" alt="${design.name}" loading="lazy" decoding="async">
        </div>
        <div class="gallery-item-name">${t ? t(design.name!) : design.name}</div>
        <div class="gallery-item-actions">
            <button class="gallery-fav-btn${isFav ? ' active' : ''}" ${tip(isFav ? 'tipGalFavRemove' : 'tipGalFavAdd')}
                    data-action="gal-fav">★</button>
            <button class="gallery-hide-btn${isHide ? ' active' : ''}" ${tip(isHide ? 'tipGalDesignShow' : 'tipGalDesignHide')}
                    data-action="gal-hide">●</button>
        </div>
    </div>`;
}

export function generateDesignGallery() {
    const content = document.getElementById('designGalleryContent');
    if (!content) return;

    // Guardar estado de grupos y subgrupos expandidos antes de regenerar
    // Se consultan AMBOS contenedores (favoritos vive en #designGalleryFavorites)
    const favContainer = document.getElementById('designGalleryFavorites');
    const expandedGroups = [
        ...Array.from(content.querySelectorAll<HTMLElement>('.gallery-group.expanded')),
        ...Array.from(favContainer ? favContainer.querySelectorAll<HTMLElement>('.gallery-group.expanded') : []),
    ].map((g) => g.dataset.group);
    const expandedSubgroups = Array.from(
        content.querySelectorAll<HTMLElement>(
            '.gallery-subgroup:not([data-fav-group]):not([data-hidden-group]).expanded'
        )
    ).map((sg) => `${sg.dataset.group}-${sg.dataset.subgroup}`);
    const expandedFavSubgroups = Array.from(
        (favContainer || content).querySelectorAll<HTMLElement>('.gallery-subgroup[data-fav-group].expanded')
    ).map((sg) => sg.dataset.favGroup);
    const expandedHiddenSubgroups = Array.from(
        content.querySelectorAll<HTMLElement>('.gallery-subgroup[data-hidden-group].expanded')
    ).map((sg) => sg.dataset.hiddenGroup);
    const isFirstRender = content.innerHTML.trim() === '';

    const designGroups = getCurrentDesignGroups();

    const currentDesignId = CONFIG.defaultStyle || 'blank';
    let activeGroupIndex = 0;
    let activeSubgroupIndex = -1;

    designGroups.forEach((group, index) => {
        if (group.designs && group.designs.some((d) => d.id === currentDesignId)) {
            activeGroupIndex = index;
        }
        if (group.subgroups) {
            group.subgroups.forEach((subgroup, subIndex) => {
                if (subgroup.designs && subgroup.designs.some((d) => d.id === currentDesignId)) {
                    activeGroupIndex = index;
                    activeSubgroupIndex = subIndex;
                }
            });
        }
    });

    let html = '';
    let globalIndex = 1;

    // Se itera designGroups (no favIds) para preservar el orden de la galería
    const favIds = typeof PostalFavorites !== 'undefined' ? new Set(PostalFavorites.getFavorites()) : new Set();
    const favDesigns: GalleryDesignEntry[] = [];
    if (favIds.size > 0) {
        designGroups.forEach((group) => {
            if (group.designs) {
                group.designs.forEach((d) => {
                    if (favIds.has(d.id)) favDesigns.push({ design: d, group, subgroup: null });
                });
            }
            if (group.subgroups) {
                group.subgroups.forEach((sg) => {
                    if (sg.designs) {
                        sg.designs.forEach((d) => {
                            if (favIds.has(d.id)) favDesigns.push({ design: d, group, subgroup: sg });
                        });
                    }
                });
            }
        });
    }

    const isFavExpanded = !isFirstRender ? expandedGroups.includes('fav') : false; // Favoritos plegado por defecto la primera vez

    const favByGroup = new Map<string | undefined, GalleryGroupBucket>();
    favDesigns.forEach(({ design, group, subgroup }) => {
        const key = group.folder;
        if (!favByGroup.has(key)) favByGroup.set(key, { group, designs: [] });
        favByGroup.get(key)!.designs.push({ design, subgroup });
    });

    let favHtml = `
    <div class="gallery-group gallery-group--favorites${isFavExpanded ? ' expanded' : ''}" data-group="fav" data-group-name="favoritos">
        <div class="gallery-group-header" data-action="gallery-group-expand">
            <span class="emoji">⭐</span>
            <span class="name">${t ? t('Favoritos') : 'Favoritos'}</span>
            <div class="gallery-group-actions">
                <button class="gallery-group-action-btn fav-btn${favDesigns.length > 0 ? ' active' : ''}" ${tip('tipGalFavRemoveAll')} data-action="gal-bulk" data-bulk="allFavsFav">★</button>
                <button class="gallery-group-action-btn hide-btn" ${tip('tipGalHideAllFavs')} data-action="gal-bulk" data-bulk="allFavsHide">👁</button>
            </div>
            <span class="count">${favDesigns.length}</span>
            <span class="arrow">▶</span>
        </div>
        <div class="gallery-group-content">`;

    if (favByGroup.size > 0) {
        favByGroup.forEach(({ group, designs }, groupFolder) => {
            const isSubExpanded = isFirstRender ? true : expandedFavSubgroups.includes(groupFolder);
            const anyHiddenInFavGroup =
                typeof PostalFavorites !== 'undefined' &&
                designs.some(({ design }) => PostalFavorites.isHidden(design.id));
            favHtml += `
        <div class="gallery-subgroup${isSubExpanded ? ' expanded' : ''}" data-group="fav" data-fav-group="${groupFolder}" data-subgroup-name="${group.name!.toLowerCase()}">
            <div class="gallery-subgroup-header" data-action="gallery-subgroup-expand">
                <span class="emoji">${group.emoji}</span>
                <span class="name">${t ? t(group.name!) : group.name}</span>
                <div class="gallery-group-actions">
                    <button class="gallery-group-action-btn fav-btn active" ${tip('tipGalFavRemove')} data-action="gal-bulk" data-bulk="favSubFav" data-folder="${groupFolder}">★</button>
                    <button class="gallery-group-action-btn hide-btn${anyHiddenInFavGroup ? ' active' : ''}" ${tip(anyHiddenInFavGroup ? 'tipGalShowAll' : 'tipGalHideAll')} data-action="gal-bulk" data-bulk="favSubHide" data-folder="${groupFolder}">👁</button>
                </div>
                <span class="count">${designs.length}</span>
                <span class="arrow">▶</span>
            </div>
            <div class="gallery-grid">`;

            designs.forEach(({ design, subgroup }) => {
                const imgPath = subgroup
                    ? CONFIG.currentGallery === 2
                        ? `${import.meta.env.BASE_URL}gallery/th/Galeria-02/${group.folder}/${subgroup.folder}/${design.id}.webp`
                        : `${import.meta.env.BASE_URL}gallery/th/Galeria-01/${group.folder}/${subgroup.folder}/${design.id}.webp`
                    : CONFIG.currentGallery === 2
                      ? `${import.meta.env.BASE_URL}gallery/th/Galeria-02/${group.folder}/${design.id}.webp`
                      : `${import.meta.env.BASE_URL}gallery/th/Galeria-01/${group.folder}/${design.id}.webp`;
                const safeName = design.name!.replace(/"/g, '&quot;');
                const isHiddenFav = typeof PostalFavorites !== 'undefined' && PostalFavorites.isHidden(design.id);
                favHtml += `
            <div class="gallery-item is-favorite"
                 data-design="${design.id}"
                 data-name="${design.name!.toLowerCase()}"
                 data-display-name="${safeName}"
                 data-emoji="${design.emoji}"
                 data-group="fav"
                 data-folder="${group.folder || ''}"
                 data-subfolder="${subgroup ? subgroup.folder || '' : ''}"
                 data-action="gal-select">
                <div class="gallery-item-preview">
                    <img src="${imgPath}" alt="${design.name}" loading="lazy" decoding="async">
                </div>
                <div class="gallery-item-name">${t ? t(design.name!) : design.name}</div>
                <div class="gallery-item-actions">
                    <button class="gallery-fav-btn active" ${tip('tipGalFavRemove')} data-action="gal-fav">★</button>
                    <button class="gallery-hide-btn${isHiddenFav ? ' active' : ''}" ${tip(isHiddenFav ? 'tipGalShow' : 'tipGalHide')} data-action="gal-hide">👁</button>
                </div>
            </div>`;
            });

            favHtml += `
            </div>
        </div>`;
        });
    } else {
        favHtml += `
            <div class="gallery-empty-state">Marca diseños con ★ para guardarlos aquí.</div>`;
    }

    favHtml += `
        </div>
    </div>`;

    const _favEl = document.getElementById('designGalleryFavorites');
    if (_favEl) {
        // Solo animar la entrada en la primera apertura, no al re-renderizar (evita parpadeo).
        _favEl.classList.toggle('gallery-no-anim', !isFirstRender);
        _favEl.innerHTML = favHtml;
    }

    designGroups.forEach((group, groupIndex) => {
        let visibleDesigns = group.designs
            ? group.designs.filter((d) => !(typeof PostalFavorites !== 'undefined' && PostalFavorites.isHidden(d.id)))
                  .length
            : 0;
        if (group.subgroups) {
            group.subgroups.forEach((sg) => {
                visibleDesigns += sg.designs
                    ? sg.designs.filter(
                          (d) => !(typeof PostalFavorites !== 'undefined' && PostalFavorites.isHidden(d.id))
                      ).length
                    : 0;
            });
        }

        if (visibleDesigns === 0) return;

        const isExpanded = !isFirstRender
            ? expandedGroups.includes(String(groupIndex))
            : groupIndex === activeGroupIndex;

        const _allGroupDesigns = (group.designs || []).concat(
            (group.subgroups || []).flatMap((sg) => sg.designs || [])
        );
        const allGroupFav =
            _allGroupDesigns.length > 0 &&
            typeof PostalFavorites !== 'undefined' &&
            _allGroupDesigns.every((d) => PostalFavorites.isFavorite(d.id));
        const anyGroupHidden =
            typeof PostalFavorites !== 'undefined' && _allGroupDesigns.some((d) => PostalFavorites.isHidden(d.id));

        html += `
        <div class="gallery-group${isExpanded ? ' expanded' : ''}" data-group="${groupIndex}" data-group-name="${group.name!.toLowerCase()}">
            <div class="gallery-group-header" data-action="gallery-group-expand">
                <span class="emoji">${group.emoji}</span>
                <span class="name">${t ? t(group.name!) : group.name}</span>
                <div class="gallery-group-actions">
                    <button class="gallery-group-action-btn fav-btn${allGroupFav ? ' active' : ''}" ${tip(allGroupFav ? 'tipGalFavRemoveAll' : 'tipGalFavAddAll')} data-action="gal-bulk" data-bulk="groupFav" data-group-index="${groupIndex}">★</button>
                    <button class="gallery-group-action-btn hide-btn${anyGroupHidden ? ' active' : ''}" ${tip(anyGroupHidden ? 'tipGalShowAll' : 'tipGalHideAll')} data-action="gal-bulk" data-bulk="groupHide" data-group-index="${groupIndex}">👁</button>
                </div>
                <span class="count">${visibleDesigns}</span>
                <span class="arrow">▶</span>
            </div>
            <div class="gallery-group-content">`;

        if (group.designs && group.designs.length > 0) {
            html += `<div class="gallery-grid gallery-grid-direct">`;
            group.designs.forEach((design) => {
                if (typeof PostalFavorites !== 'undefined' && PostalFavorites.isHidden(design.id)) return;
                const imgPath =
                    CONFIG.currentGallery === 2
                        ? `${import.meta.env.BASE_URL}gallery/th/Galeria-02/${group.folder}/${design.id}.webp`
                        : `${import.meta.env.BASE_URL}gallery/th/Galeria-01/${group.folder}/${design.id}.webp`;

                html += _buildGalleryItemHtml(design, imgPath, globalIndex, groupIndex, group.folder || '');
                globalIndex++;
            });
            html += `</div>`;
        }

        if (group.subgroups && group.subgroups.length > 0) {
            group.subgroups.forEach((subgroup, subgroupIndex) => {
                if (!subgroup.designs || subgroup.designs.length === 0) return;

                const visibleSub = subgroup.designs.filter(
                    (d) => !(typeof PostalFavorites !== 'undefined' && PostalFavorites.isHidden(d.id))
                );
                if (visibleSub.length === 0) return;

                const isSubExpanded = !isFirstRender
                    ? expandedSubgroups.includes(`${groupIndex}-${subgroupIndex}`)
                    : groupIndex === activeGroupIndex && subgroupIndex === activeSubgroupIndex;

                const allSubFav =
                    visibleSub.length > 0 &&
                    typeof PostalFavorites !== 'undefined' &&
                    visibleSub.every((d) => PostalFavorites.isFavorite(d.id));
                const anySubHidden = subgroup.designs.length > visibleSub.length;

                html += `
                <div class="gallery-subgroup${isSubExpanded ? ' expanded' : ''}" data-group="${groupIndex}" data-subgroup="${subgroupIndex}" data-subgroup-name="${subgroup.name!.toLowerCase()}">
                    <div class="gallery-subgroup-header" data-action="gallery-subgroup-expand">
                        <span class="emoji">${subgroup.emoji}</span>
                        <span class="name">${t ? t(subgroup.name!) : subgroup.name}</span>
                        <div class="gallery-group-actions">
                            <button class="gallery-group-action-btn fav-btn${allSubFav ? ' active' : ''}" ${tip(allSubFav ? 'tipGalFavRemoveAll' : 'tipGalFavAddAll')} data-action="gal-bulk" data-bulk="subFav" data-group-index="${groupIndex}" data-subgroup-index="${subgroupIndex}">★</button>
                            <button class="gallery-group-action-btn hide-btn${anySubHidden ? ' active' : ''}" ${tip(anySubHidden ? 'tipGalShowAll' : 'tipGalHideAll')} data-action="gal-bulk" data-bulk="subHide" data-group-index="${groupIndex}" data-subgroup-index="${subgroupIndex}">👁</button>
                        </div>
                        <span class="count">${visibleSub.length}</span>
                        <span class="arrow">▶</span>
                    </div>
                    <div class="gallery-grid">`;

                subgroup.designs.forEach((design) => {
                    if (typeof PostalFavorites !== 'undefined' && PostalFavorites.isHidden(design.id)) return;
                    const imgPath =
                        CONFIG.currentGallery === 2
                            ? `${import.meta.env.BASE_URL}gallery/th/Galeria-02/${group.folder}/${subgroup.folder}/${design.id}.webp`
                            : `${import.meta.env.BASE_URL}gallery/th/Galeria-01/${group.folder}/${subgroup.folder}/${design.id}.webp`;

                    html += _buildGalleryItemHtml(
                        design,
                        imgPath,
                        globalIndex,
                        groupIndex,
                        group.folder || '',
                        subgroupIndex,
                        subgroup.folder || ''
                    );
                    globalIndex++;
                });

                html += `
                    </div>
                </div>`;
            });
        }

        html += `
            </div>
        </div>`;
    });

    if (typeof PostalFavorites !== 'undefined') {
        // Se itera designGroups para preservar el orden de la galería
        const hiddenIds = new Set(PostalFavorites.getHidden());
        const hiddenDesigns: GalleryDesignEntry[] = [];
        if (hiddenIds.size > 0) {
            designGroups.forEach((group) => {
                if (group.designs) {
                    group.designs.forEach((d) => {
                        if (hiddenIds.has(d.id)) hiddenDesigns.push({ design: d, group, subgroup: null });
                    });
                }
                if (group.subgroups) {
                    group.subgroups.forEach((sg) => {
                        if (sg.designs) {
                            sg.designs.forEach((d) => {
                                if (hiddenIds.has(d.id)) hiddenDesigns.push({ design: d, group, subgroup: sg });
                            });
                        }
                    });
                }
            });
        }

        if (hiddenDesigns.length > 0) {
            const isHiddenExpanded = !isFirstRender ? expandedGroups.includes('hidden') : false;

            const hiddenByGroup = new Map<string | undefined, GalleryGroupBucket>();
            hiddenDesigns.forEach(({ design, group, subgroup }) => {
                const key = group.folder;
                if (!hiddenByGroup.has(key)) hiddenByGroup.set(key, { group, designs: [] });
                hiddenByGroup.get(key)!.designs.push({ design, subgroup });
            });

            html += `
        <div class="gallery-group gallery-group--hidden${isHiddenExpanded ? ' expanded' : ''}" data-group="hidden" data-group-name="ocultos">
            <div class="gallery-group-header" data-action="gallery-group-expand">
                <span class="emoji">🚫</span>
                <span class="name">${t ? t('Diseños ocultos') : 'Diseños ocultos'}</span>
                <div class="gallery-group-actions">
                    <button class="gallery-group-action-btn fav-btn" ${tip('tipGalFavAddAll')} data-action="gal-bulk" data-bulk="hiddenFav">★</button>
                    <button class="gallery-group-action-btn hide-btn active" ${tip('tipGalShowAll')} data-action="gal-bulk" data-bulk="hiddenShow">👁</button>
                </div>
                <span class="count">${hiddenDesigns.length}</span>
                <span class="arrow">▶</span>
            </div>
            <div class="gallery-group-content">`;

            hiddenByGroup.forEach(({ group, designs }, groupFolder) => {
                const isSubExpanded = isFirstRender ? true : expandedHiddenSubgroups.includes(groupFolder);
                const anyFavInHiddenGroup =
                    typeof PostalFavorites !== 'undefined' &&
                    designs.some(({ design }) => PostalFavorites.isFavorite(design.id));
                html += `
                <div class="gallery-subgroup${isSubExpanded ? ' expanded' : ''}" data-group="hidden" data-hidden-group="${groupFolder}" data-subgroup-name="${group.name!.toLowerCase()}">
                    <div class="gallery-subgroup-header" data-action="gallery-subgroup-expand">
                        <span class="emoji">${group.emoji}</span>
                        <span class="name">${t ? t(group.name!) : group.name}</span>
                        <div class="gallery-group-actions">
                            <button class="gallery-group-action-btn fav-btn${anyFavInHiddenGroup ? ' active' : ''}" ${tip(anyFavInHiddenGroup ? 'tipGalFavRemoveAll' : 'tipGalFavAddAll')} data-action="gal-bulk" data-bulk="hiddenSubFav" data-folder="${groupFolder}">★</button>
                            <button class="gallery-group-action-btn hide-btn active" ${tip('tipGalShowAll')} data-action="gal-bulk" data-bulk="hiddenSubHide" data-folder="${groupFolder}">👁</button>
                        </div>
                        <span class="count">${designs.length}</span>
                        <span class="arrow">▶</span>
                    </div>
                    <div class="gallery-grid">`;

                designs.forEach(({ design, subgroup }) => {
                    const imgPath = subgroup
                        ? CONFIG.currentGallery === 2
                            ? `${import.meta.env.BASE_URL}gallery/th/Galeria-02/${group.folder}/${subgroup.folder}/${design.id}.webp`
                            : `${import.meta.env.BASE_URL}gallery/th/Galeria-01/${group.folder}/${subgroup.folder}/${design.id}.webp`
                        : CONFIG.currentGallery === 2
                          ? `${import.meta.env.BASE_URL}gallery/th/Galeria-02/${group.folder}/${design.id}.webp`
                          : `${import.meta.env.BASE_URL}gallery/th/Galeria-01/${group.folder}/${design.id}.webp`;
                    const safeName = design.name!.replace(/"/g, '&quot;');
                    const isFavHidden = typeof PostalFavorites !== 'undefined' && PostalFavorites.isFavorite(design.id);

                    html += `
                    <div class="gallery-item is-hidden-design"
                         data-design="${design.id}"
                         data-name="${design.name!.toLowerCase()}"
                         data-display-name="${safeName}"
                         data-emoji="${design.emoji}"
                         data-group="hidden"
                         data-folder="${group.folder || ''}"
                         data-subfolder="${subgroup ? subgroup.folder || '' : ''}"
                         data-action="gal-select">
                        <div class="gallery-item-preview">
                            <img src="${imgPath}" alt="${design.name}" loading="lazy" decoding="async">
                        </div>
                        <div class="gallery-item-name">${design.name}</div>
                        <div class="gallery-item-actions">
                            <button class="gallery-fav-btn${isFavHidden ? ' active' : ''}" ${tip(isFavHidden ? 'tipGalFavRemove' : 'tipGalFavAdd')} data-action="gal-fav">★</button>
                            <button class="gallery-hide-btn active" ${tip('tipGalDesignShow')} data-action="gal-hide">👁</button>
                        </div>
                    </div>`;
                });

                html += `
                    </div>
                </div>`;
            });

            html += `
            </div>
        </div>`;
        }
    }

    // No re-animar las rejillas al re-renderizar (p.ej. toggle favorito/oculto): la animación
    // slideDownGallery solo debe correr en la primera apertura → evita el parpadeo molesto.
    content.classList.toggle('gallery-no-anim', !isFirstRender);
    content.innerHTML = html;
}

// Alterna el estado favorito de un diseño y regenera la galería
function toggleDesignFavorite(designId: string) {
    if (typeof PostalFavorites === 'undefined') return;
    PostalFavorites.toggleFavorite(designId);
    generateDesignGallery();
    const active = document.querySelector(`.gallery-item[data-design="${CSS.escape(CONFIG.defaultStyle || '')}"]`);
    if (active) active.classList.add('active');
}

// Alterna el estado oculto de un diseño y regenera la galería
function toggleDesignHidden(designId: string) {
    if (typeof PostalFavorites === 'undefined') return;
    PostalFavorites.toggleHidden(designId);
    generateDesignGallery();
    const active = document.querySelector(`.gallery-item[data-design="${CSS.escape(CONFIG.defaultStyle || '')}"]`);
    if (active) active.classList.add('active');
}

function _bulkGalleryAction(action: string, ids: string[]) {
    if (!ids.length || typeof PostalFavorites === 'undefined') return;
    if (action === 'fav') {
        const allFav = ids.every((id) => PostalFavorites.isFavorite(id));
        ids.forEach((id) => {
            if (allFav ? PostalFavorites.isFavorite(id) : !PostalFavorites.isFavorite(id))
                PostalFavorites.toggleFavorite(id);
        });
    } else if (action === 'hide') {
        const allHide = ids.every((id) => PostalFavorites.isHidden(id));
        ids.forEach((id) => {
            if (allHide ? PostalFavorites.isHidden(id) : !PostalFavorites.isHidden(id))
                PostalFavorites.toggleHidden(id);
        });
    }
    generateDesignGallery();
    if (typeof updateGalleryActiveState === 'function') updateGalleryActiveState();
}

function _getGroupAllIds(groupIndex: number) {
    const groups = getCurrentDesignGroups();
    const group = groups[groupIndex];
    if (!group) return [];
    return (group.designs || []).concat((group.subgroups || []).flatMap((sg) => sg.designs || [])).map((d) => d.id);
}

function _getFolderIds(groupFolder: string, filterFn?: (id: string) => boolean) {
    const groups = getCurrentDesignGroups();
    const group = groups.find((g) => g.folder === groupFolder);
    if (!group) return [];
    return (group.designs || [])
        .concat((group.subgroups || []).flatMap((sg) => sg.designs || []))
        .map((d) => d.id)
        .filter(filterFn || (() => true));
}

function bulkToggleGroupFav(groupIndex: number) {
    _bulkGalleryAction('fav', _getGroupAllIds(groupIndex));
}
function bulkToggleGroupHide(groupIndex: number) {
    _bulkGalleryAction('hide', _getGroupAllIds(groupIndex));
}

function bulkToggleSubgroupFav(groupIndex: number, subgroupIndex: number) {
    const groups = getCurrentDesignGroups();
    const sg = groups[groupIndex]?.subgroups?.[subgroupIndex];
    if (!sg?.designs) return;
    _bulkGalleryAction(
        'fav',
        sg.designs.map((d) => d.id)
    );
}
function bulkToggleSubgroupHide(groupIndex: number, subgroupIndex: number) {
    const groups = getCurrentDesignGroups();
    const sg = groups[groupIndex]?.subgroups?.[subgroupIndex];
    if (!sg?.designs) return;
    _bulkGalleryAction(
        'hide',
        sg.designs.map((d) => d.id)
    );
}

function bulkFavSubgroupFav(groupFolder: string) {
    const ids = _getFolderIds(groupFolder, (id) => PostalFavorites.isFavorite(id));
    ids.forEach((id) => PostalFavorites.toggleFavorite(id)); // todos son favs → toggle = quitar
    generateDesignGallery();
    if (typeof updateGalleryActiveState === 'function') updateGalleryActiveState();
}
function bulkFavSubgroupHide(groupFolder: string) {
    _bulkGalleryAction(
        'hide',
        _getFolderIds(groupFolder, (id) => PostalFavorites.isFavorite(id))
    );
}

function bulkAllFavsFav() {
    const ids = typeof PostalFavorites !== 'undefined' ? PostalFavorites.getFavorites() : [];
    ids.forEach((id) => {
        if (PostalFavorites.isFavorite(id)) PostalFavorites.toggleFavorite(id);
    });
    generateDesignGallery();
    if (typeof updateGalleryActiveState === 'function') updateGalleryActiveState();
}
function bulkAllFavsHide() {
    const ids = typeof PostalFavorites !== 'undefined' ? PostalFavorites.getFavorites() : [];
    ids.forEach((id) => {
        if (!PostalFavorites.isHidden(id)) PostalFavorites.toggleHidden(id);
    });
    generateDesignGallery();
    if (typeof updateGalleryActiveState === 'function') updateGalleryActiveState();
}

function bulkHiddenSubgroupFav(groupFolder: string) {
    _bulkGalleryAction(
        'fav',
        _getFolderIds(groupFolder, (id) => PostalFavorites.isHidden(id))
    );
}
function bulkHiddenSubgroupHide(groupFolder: string) {
    const ids = _getFolderIds(groupFolder, (id) => PostalFavorites.isHidden(id));
    ids.forEach((id) => {
        if (PostalFavorites.isHidden(id)) PostalFavorites.toggleHidden(id);
    }); // todos ocultos → toggle = mostrar
    generateDesignGallery();
    if (typeof updateGalleryActiveState === 'function') updateGalleryActiveState();
}

function bulkAllHiddenFav() {
    const ids = typeof PostalFavorites !== 'undefined' ? PostalFavorites.getHidden() : [];
    ids.forEach((id) => {
        if (!PostalFavorites.isFavorite(id)) PostalFavorites.toggleFavorite(id);
    });
    generateDesignGallery();
    if (typeof updateGalleryActiveState === 'function') updateGalleryActiveState();
}
function bulkAllHiddenShow() {
    const ids = typeof PostalFavorites !== 'undefined' ? PostalFavorites.getHidden() : [];
    ids.forEach((id) => {
        if (PostalFavorites.isHidden(id)) PostalFavorites.toggleHidden(id);
    });
    generateDesignGallery();
    if (typeof updateGalleryActiveState === 'function') updateGalleryActiveState();
}

export function expandGalleryGroupForDesign(designId: string, section: string | null = null) {
    let galleryItem: HTMLElement | null | undefined;
    if (section === 'fav' || section === 'hidden') {
        galleryItem = document.querySelector<HTMLElement>(
            `.gallery-item[data-design="${designId}"][data-group="${section}"]`
        );
    } else if (section === 'visible') {
        const items = document.querySelectorAll<HTMLElement>(`.gallery-item[data-design="${designId}"]`);
        for (const item of items) {
            if (item.dataset.group !== 'fav' && item.dataset.group !== 'hidden') {
                galleryItem = item;
                break;
            }
        }
    }

    if (!galleryItem) {
        galleryItem = document.querySelector<HTMLElement>(`.gallery-item[data-design="${designId}"]`);
    }
    if (!galleryItem) return;

    const targetGroupIndex = galleryItem.dataset.group;
    // En fav/hidden no hay data-subgroup, usan data-folder
    const targetSubgroupIndex = galleryItem.dataset.subgroup || galleryItem.dataset.folder;

    document.querySelectorAll<HTMLElement>('#designGalleryPanel .gallery-group').forEach((group) => {
        if (group.dataset.group === targetGroupIndex) {
            group.classList.add('expanded');
        } else {
            group.classList.remove('expanded');
        }
    });

    document.querySelectorAll<HTMLElement>('.gallery-subgroup').forEach((subgroup) => {
        const subgroupFolder = subgroup.dataset.subgroup || subgroup.dataset.favGroup || subgroup.dataset.hiddenGroup;
        if (
            targetSubgroupIndex !== undefined &&
            subgroup.dataset.group === targetGroupIndex &&
            subgroupFolder === targetSubgroupIndex
        ) {
            subgroup.classList.add('expanded');
        } else {
            subgroup.classList.remove('expanded');
        }
    });

    const panel = document.getElementById('designGalleryPanel');
    if (panel && panel.classList.contains('active')) {
        setTimeout(() => galleryItem!.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 100);
    }
}

function selectDesignFromGallery(
    designId: string,
    emoji: string,
    name: string,
    folder = '',
    subfolder = '',
    section = ''
) {
    selectDesign(designId, emoji, name, folder, subfolder);

    if (section) {
        const designs = getCurrentDesignsList();
        const idx = designs.findIndex((d) => d.id === designId && d.section === section);
        if (idx !== -1) {
            _currentTraversalIndex = idx;
        }
    }

    updateGalleryActiveState();
}

export function updateGalleryActiveState() {
    const currentStyle = getCurrentDesignId() || 'blank';

    document.querySelectorAll<HTMLElement>('.gallery-item').forEach((item) => {
        item.classList.remove('active');
        if (item.dataset.design === currentStyle) {
            item.classList.add('active');
        }
    });
}

/*
   PLANTILLAS RÁPIDAS
   */

/**
 * Definiciones de plantillas por idioma.
 * Cada plantilla puede sobrescribir: fontSize, colors, lines, spacing, page,
 * fontFamily, y diseños de galería (gallery1, gallery2).
 */

// Un listener en document y no por nodo: la galería se re-renderiza entera y su markup no lleva onclick (CSP)
// Los toggles de cabecera de grupo y subgrupo los delega postal-chrome (gallery-group-expand / -subgroup-expand)

// Acciones bulk de cabecera (★/👁 de grupo/subgrupo), despachadas por data-bulk.
const _GALLERY_BULK_ACTIONS: Record<string, (d: DOMStringMap) => void> = {
    allFavsFav: () => bulkAllFavsFav(),
    allFavsHide: () => bulkAllFavsHide(),
    favSubFav: (d) => bulkFavSubgroupFav(d.folder || ''),
    favSubHide: (d) => bulkFavSubgroupHide(d.folder || ''),
    groupFav: (d) => bulkToggleGroupFav(Number(d.groupIndex)),
    groupHide: (d) => bulkToggleGroupHide(Number(d.groupIndex)),
    subFav: (d) => bulkToggleSubgroupFav(Number(d.groupIndex), Number(d.subgroupIndex)),
    subHide: (d) => bulkToggleSubgroupHide(Number(d.groupIndex), Number(d.subgroupIndex)),
    hiddenFav: () => bulkAllHiddenFav(),
    hiddenShow: () => bulkAllHiddenShow(),
    hiddenSubFav: (d) => bulkHiddenSubgroupFav(d.folder || ''),
    hiddenSubHide: (d) => bulkHiddenSubgroupHide(d.folder || ''),
};

if (typeof document !== 'undefined') {
    document.addEventListener('click', (e) => {
        const target = e.target as HTMLElement | null;
        if (!target) return;
        const el = target.closest<HTMLElement>('[data-action]');
        if (!el) return;
        switch (el.dataset.action) {
            case 'gal-select': {
                // El área de acciones (★/👁) no selecciona aunque el clic caiga fuera de sus botones
                if (target.closest('.gallery-item-actions')) return;
                const d = el.dataset;
                const section = d.group === 'fav' || d.group === 'hidden' ? d.group : 'visible';
                selectDesignFromGallery(
                    d.design || '',
                    d.emoji || '',
                    d.displayName || '',
                    d.folder || '',
                    d.subfolder || '',
                    section
                );
                break;
            }
            case 'gal-fav':
            case 'gal-hide': {
                const id = el.closest<HTMLElement>('.gallery-item')?.dataset.design;
                if (!id) return;
                if (el.dataset.action === 'gal-fav') toggleDesignFavorite(id);
                else toggleDesignHidden(id);
                break;
            }
            case 'gal-bulk': {
                const fn = _GALLERY_BULK_ACTIONS[el.dataset.bulk || ''];
                if (fn) fn(el.dataset);
                break;
            }
        }
    });

    // Fallback de miniatura rota: 'error' no burbujea → captura.
    document.addEventListener(
        'error',
        (e) => {
            const img = e.target as HTMLElement | null;
            if (!img || img.tagName !== 'IMG' || !img.closest('.gallery-item-preview')) return;
            const emoji = img.closest<HTMLElement>('.gallery-item')?.dataset.emoji || '🎨';
            img.parentElement!.innerHTML = `<span style="font-size:32px">${emoji}</span>`;
        },
        true
    );
}
