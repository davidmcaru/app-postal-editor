import { CONFIG } from './postal-config.ts';
import type { PostalSectionType, PostalSection, PostalLangConfig } from './postal-types.ts';

/** Flag para evitar que blur guarde durante cancelación */
export let _cancellingEdits = false;
export function setCancellingEdits(v: boolean) {
    _cancellingEdits = v;
}

function getSections(lang: string): PostalSection[] {
    return (CONFIG[lang.toUpperCase()] as PostalLangConfig | undefined)?.sections || [];
}

const RICH_ALLOWED = new Set(['b', 'i', 'u', 'strong', 'em']);
// ⚠️ Estos se van CON su contenido: desenvolverlos volcaría código o estilos como texto
const RICH_DROP = new Set(['script', 'style', 'noscript', 'iframe', 'object', 'embed', 'template']);

/** El texto de un nodo, escapado como lo serializa innerHTML: lo que ya era válido sale byte a byte igual que antes. */
function escapeRichText(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/\xa0/g, '&nbsp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function serializeRichText(node: Node): string {
    let out = '';
    for (const child of Array.from(node.childNodes)) {
        if (child.nodeType === Node.TEXT_NODE) {
            out += escapeRichText(child.textContent || '');
        } else if (child.nodeType === Node.ELEMENT_NODE) {
            // localName y no tagName: dentro de <svg> o <math> el nombre no llega en mayúsculas
            const tag = (child as Element).localName.toLowerCase();
            if (RICH_ALLOWED.has(tag)) out += `<${tag}>${serializeRichText(child)}</${tag}>`;
            else if (!RICH_DROP.has(tag)) out += serializeRichText(child);
        }
    }
    return out;
}

/**
 * Sanitiza HTML enriquecido: solo deja <b>, <i>, <u>, <strong> y <em>, SIN atributos.
 * No retoca el árbol: lo recorre y RECONSTRUYE la salida solo con esas etiquetas y con el texto escapado, como
 * `sanitizeCellHTML`. Una etiqueta no permitida se cambia por su contenido, que pasa por el mismo recorrido.
 * ⚠️ No volver a limpiar «en sitio»: al subir los hijos de una etiqueta al padre a mitad del bucle, con dos niveles
 * de anidado quedaba una sin limpiar, con sus manejadores (`<div><div><img onerror>`), y eso era ejecutar código
 * ajeno al importar un código compartido.
 * Parseo INERTE con <template> (no dispara carga de <img> ni scripts). Es el único punto de verdad de saneado
 * (también lo usa el import de códigos compartidos, postal-share-code.ts).
 */
export function sanitizeRichText(html: string): string {
    if (typeof html !== 'string') return html;
    // Si no contiene HTML, devolver tal cual
    if (!html.includes('<')) return html;
    // ⚠️ El contenido de <template> es un DocumentFragment INERTE al parsear: no ejecuta nada
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    return serializeRichText(tpl.content);
}

/**
 * Genera una etiqueta legible para la tarjeta del editor.
 * Numera automáticamente si hay más de uno del mismo tipo.
 */
function getSectionLabel(type: PostalSectionType, sections: PostalSection[], index: number): string {
    const section = sections[index];
    if (section && section._label) return section._label;

    let typeCount = 0;
    for (let i = 0; i < index; i++) {
        if (sections[i]?.type === type) typeCount++;
    }
    const totalOfType = sections.filter((s) => s.type === type).length;

    switch (type) {
        case 'title':
            return 'Título (h1)';
        case 'subtitle':
            return totalOfType > 1 ? `Subtítulo ${typeCount + 1}` : 'Subtítulo';
        case 'paragraph':
            return totalOfType > 1 ? `Párrafo ${typeCount + 1}` : 'Párrafo';
        case 'signature':
            return totalOfType > 1 ? `Firma ${typeCount + 1}` : 'Firma';
        default:
            return type;
    }
}

export function assignSectionLabels(lang: string) {
    const sections = getSections(lang);
    sections.forEach((section, index) => {
        section._label = getSectionLabel(section.type, sections, index);
    });
}

export function clearSectionLabels(lang: string) {
    const sections = getSections(lang);
    sections.forEach((section) => {
        delete section._label;
    });
}

/**
 * Genera todo el contenido HTML dentro de .content-wrapper
 * a partir de CONFIG[lang].sections.
 */
export function renderPostalContent(lang: string) {
    const langUpper = lang.toUpperCase();
    const wrapper = document.querySelector(`#page${langUpper} .content-wrapper`);
    if (!wrapper) return;

    wrapper.innerHTML = '';
    const sections = getSections(langUpper);

    sections.forEach((section, index) => {
        const el = createPageSection(section, index, langUpper);
        wrapper.appendChild(el);
    });
}

/**
 * Crea el elemento DOM de una sección para la postal.
 * Tipos soportados: title, subtitle, paragraph, signature.
 */
function createPageSection(section: PostalSection, index: number, _lang: string): HTMLElement {
    const sectionWrapper = document.createElement('div');
    sectionWrapper.dataset.sectionIndex = String(index);
    sectionWrapper.dataset.sectionType = section.type;

    switch (section.type) {
        case 'title': {
            sectionWrapper.className = 'section-wrapper title-wrapper';
            const h1 = document.createElement('h1');
            h1.className = 'postal-title';
            h1.innerHTML = sanitizeRichText(section.content as string);
            sectionWrapper.appendChild(h1);
            break;
        }
        case 'subtitle': {
            sectionWrapper.className = 'section-wrapper content-section';
            const h3 = document.createElement('h3');
            h3.className = 'postal-subtitle';
            h3.innerHTML = sanitizeRichText(section.content as string);
            sectionWrapper.appendChild(h3);
            break;
        }
        case 'paragraph': {
            sectionWrapper.className = 'section-wrapper content-section';
            const p = document.createElement('p');
            p.className = 'postal-paragraph';
            p.innerHTML = sanitizeRichText(section.content as string);
            sectionWrapper.appendChild(p);
            break;
        }
        case 'signature': {
            sectionWrapper.className = 'section-wrapper signature-wrapper';
            if (Array.isArray(section.content)) {
                section.content.forEach((line, i) => {
                    const p = document.createElement('p');
                    p.className = 'postal-signature signature';
                    p.dataset.lineIndex = String(i);
                    p.innerHTML = sanitizeRichText(line);
                    if (i === 0) p.style.marginBottom = '5px';
                    if (i > 0) p.style.marginTop = '0';
                    sectionWrapper.appendChild(p);
                });
            } else {
                const p = document.createElement('p');
                p.className = 'postal-signature signature';
                p.innerHTML = sanitizeRichText(section.content);
                sectionWrapper.appendChild(p);
            }
            break;
        }
    }

    // Aplicar visibilidad inicial (vía clase, no inline, para permitir override en edit mode)
    if (section.visible === false) {
        sectionWrapper.classList.add('section-hidden');
    }

    sectionWrapper.querySelectorAll<HTMLElement>('h1, h3, p').forEach((el) => {
        el.style.fontWeight = section.bold ? 'bold' : 'normal';
    });

    return sectionWrapper;
}

function applySectionVisibility(lang: string, index: number) {
    const langUpper = lang.toUpperCase();
    const section = (CONFIG[langUpper] as PostalLangConfig).sections[index];
    if (!section) return;

    const page = document.getElementById('page' + langUpper);
    const wrapper = page?.querySelector<HTMLElement>(`[data-section-index="${index}"]`);
    if (wrapper) {
        wrapper.style.display = section.visible ? '' : 'none';
    }
}

export function applySectionBold(lang: string, index: number) {
    const langUpper = lang.toUpperCase();
    const section = (CONFIG[langUpper] as PostalLangConfig).sections[index];
    if (!section) return;

    const fontWeight = section.bold ? 'bold' : 'normal';

    const page = document.getElementById('page' + langUpper);
    const wrapper = page?.querySelector(`[data-section-index="${index}"]`);
    if (wrapper) {
        wrapper.querySelectorAll<HTMLElement>('h1, h3, p').forEach((el) => {
            el.style.fontWeight = fontWeight;
        });
    }
}

export function applySectionStyles(lang: string) {
    const langUpper = lang.toUpperCase();
    const sections = (CONFIG[langUpper] as PostalLangConfig | undefined)?.sections;
    if (!sections) return;
    sections.forEach((_, index) => {
        applySectionVisibility(langUpper, index);
        applySectionBold(langUpper, index);
    });
}
