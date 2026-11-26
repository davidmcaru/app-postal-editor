import { CONFIG, _mergeStoredConfig, POSTAL_DEFAULTS, getPersistableConfig } from './postal-config.ts';
import { sanitizeRichText } from './postal-sections.ts';
import { renderFull } from './postal-render.ts'; // full render vía coordinador
import { t } from './postal-i18n.ts';
import {
    DROP,
    buildShareCode,
    invertKeyMap,
    jsonEq,
    makeKeyMapper,
    mergeDefaults,
    oneOf,
    parseShareCode,
    prune,
} from '../components/features/utils/share-codec.ts';
import type {
    PostalSectionType,
    PostalSection,
    PostalSvgLayer,
    PostalDesignRef,
    PostalDecodeResult,
} from './postal-types.ts';

export const PostalShareCode = (() => {
    'use strict';

    // Datos externos/dinámicos (código decodificado sin forma fija): any acotado a este códec.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    type Loose = Record<string, any>;

    const clampNum = (v: unknown, min: number, max: number, def: number): number => {
        const n = typeof v === 'string' ? parseFloat(v) : (v as number);
        return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
    };
    const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
    const hexOr = (v: unknown, def: string): string => (isHex(v) ? v : def);
    const cleanRich = (c: unknown): string =>
        typeof c === 'string' ? (typeof sanitizeRichText === 'function' ? sanitizeRichText(c) : c) : '';

    function sanSection(s: Loose): PostalSection | null {
        if (!s || typeof s !== 'object') return null;
        const type = oneOf(s.type, ['title', 'subtitle', 'paragraph', 'signature'], null) as PostalSectionType | null;
        if (!type) return null;
        const out = { type, visible: s.visible !== false, bold: !!s.bold } as unknown as PostalSection;
        if (s.fixed === 'top' || s.fixed === 'bottom') out.fixed = s.fixed;
        out.content = Array.isArray(s.content) ? s.content.slice(0, 6).map(cleanRich) : cleanRich(s.content);
        if (Array.isArray(s.placeholder)) out.placeholder = s.placeholder.slice(0, 6).map(cleanRich);
        else if (typeof s.placeholder === 'string') out.placeholder = cleanRich(s.placeholder);
        return out;
    }

    // El giro se lleva a −180…180, el rango del deslizador: 270 es −90, y un negativo ya no se queda en 0
    const giro = (v: unknown): number => {
        const g = ((clampNum(v, -3600, 3600, 0) % 360) + 360) % 360;
        return g > 180 ? g - 360 : g;
    };

    // Los mismos rangos que los deslizadores de la capa (#svgScaleInput, #svgPosXInput… en postal-body.html):
    // con otros más estrechos, abrir un código o una postal guardada recortaba el diseño sin avisar
    function sanSvg(s: Loose): PostalSvgLayer {
        s = s && typeof s === 'object' ? s : {};
        return {
            opacity: clampNum(s.opacity, 0, 100, 0),
            scale: clampNum(s.scale, 1, 500, 100),
            posX: clampNum(s.posX, -500, 500, 0),
            posY: clampNum(s.posY, -500, 500, 0),
            rotation: giro(s.rotation),
            hidden: !!s.hidden,
            flipH: !!s.flipH,
        };
    }

    function sanDesignRef(d: Loose): PostalDesignRef | null {
        if (!d || typeof d !== 'object' || typeof d.id !== 'string' || d.id.length > 80) return null;
        return { gallery: oneOf(d.gallery, [1, 2], 2), id: d.id };
    }

    function sanLang(lang: Loose): Loose | null {
        if (!lang || typeof lang !== 'object') return null;
        const out: Loose = {};
        if (Array.isArray(lang.sections)) out.sections = lang.sections.map(sanSection).filter(Boolean);
        out.fontFamily =
            typeof lang.fontFamily === 'string' && lang.fontFamily.length <= 100
                ? lang.fontFamily
                : "'Noto Serif', serif";
        const fs = lang.fontSize || {};
        out.fontSize = {
            title: clampNum(fs.title, 6, 200, 20),
            subtitle: clampNum(fs.subtitle, 6, 200, 12),
            paragraph: clampNum(fs.paragraph, 6, 200, 11),
            signature: clampNum(fs.signature, 6, 200, 11),
        };
        const co = lang.colors || {};
        out.colors = {
            title: hexOr(co.title, '#1d1d1d'),
            subtitle: hexOr(co.subtitle, '#1d1d1d'),
            paragraph: hexOr(co.paragraph, '#2d2d2d'),
            signature: hexOr(co.signature, '#444444'),
        };
        const li = lang.lines || {};
        out.lines = {
            titleColor: hexOr(li.titleColor, '#333333'),
            titleWidth: clampNum(li.titleWidth, 0, 20, 2),
            subtitleColor: hexOr(li.subtitleColor, '#454545'),
            subtitleWidth: clampNum(li.subtitleWidth, 0, 20, 0),
        };
        const sp = lang.spacing || {};
        out.spacing = {
            lineHeight: clampNum(sp.lineHeight, 0.5, 5, 1.25),
            subtitleSpacing: clampNum(sp.subtitleSpacing, 0, 100, 6),
            paragraphMargin: clampNum(sp.paragraphMargin, 0, 100, 0),
            signatureTopSpacing: clampNum(sp.signatureTopSpacing, 0, 100, 0),
        };
        const pg = lang.page || {};
        out.page = {
            size: oneOf(pg.size, ['a4', 'a5'], 'a5'),
            orientation: oneOf(pg.orientation, ['portrait', 'landscape'], 'landscape'),
            bgColor: hexOr(pg.bgColor, '#ffffff'),
            marginTop: clampNum(pg.marginTop, 0, 100, 10),
            marginBottom: clampNum(pg.marginBottom, 0, 100, 10),
            marginLeft: clampNum(pg.marginLeft, 0, 200, 52),
            marginRight: clampNum(pg.marginRight, 0, 200, 12),
        };
        ['imageFilter1', 'imageFilter2'].forEach((k) => {
            if (typeof pg[k] === 'string' && pg[k].length <= 40) out.page[k] = pg[k];
        });
        // Compat.: formato antiguo con un único page.imageFilter (común a ambas capas) → se
        // reparte a las dos capas si no vienen los nuevos campos por separado.
        if (typeof pg.imageFilter === 'string' && pg.imageFilter.length <= 40) {
            if (out.page.imageFilter1 === undefined) out.page.imageFilter1 = pg.imageFilter;
            if (out.page.imageFilter2 === undefined) out.page.imageFilter2 = pg.imageFilter;
        }
        out.svg1 = sanSvg(lang.svg1);
        out.svg2 = sanSvg(lang.svg2);
        out.currentGallery = oneOf(lang.currentGallery, [1, 2], 2);
        [
            'currentDesign1',
            'currentDesign2',
            'currentDesign',
            'defaultDesign1',
            'defaultDesign2',
            'defaultDesign',
        ].forEach((k) => {
            const d = sanDesignRef(lang[k]);
            if (d) out[k] = d;
        });
        return out;
    }

    // ¿Existe un id de diseño en el catálogo? Recorre AMBAS galerías (designGroups y
    // designGroups2, con sus subgrupos). OJO: CONFIG.designs solo aplana la galería 1, así
    // que NO sirve para validar diseños de la galería 2 (p. ej. 'Plantas-Ortensias', que es
    // el defaultStyle por defecto) → daba un falso aviso en cada importación.
    function _catalogHasDesign(id: string): boolean {
        if (typeof CONFIG === 'undefined') return true; // sin catálogo cargado → no avisar
        const inGroups = (groups: unknown): boolean =>
            Array.isArray(groups) &&
            groups.some(
                (g: Loose) =>
                    (Array.isArray(g.designs) && g.designs.some((d: Loose) => d && d.id === id)) ||
                    (Array.isArray(g.subgroups) &&
                        g.subgroups.some(
                            (sg: Loose) => Array.isArray(sg.designs) && sg.designs.some((d: Loose) => d && d.id === id)
                        ))
            );
        return inGroups(CONFIG.designGroups) || inGroups(CONFIG.designGroups2);
    }

    // Construye un payload NUEVO copiando solo claves conocidas (bloquea __proto__ y
    // campos raros por diseño: nunca hacemos out[k] = raw[k] con k arbitrario).
    function sanitizePayload(raw: Loose, warnings: string[]): Loose | null {
        if (!raw || typeof raw !== 'object') return null;
        const out: Loose = {
            defaultLanguage: oneOf(raw.defaultLanguage, ['es', 'ja'], 'es'),
            svgOpacity: clampNum(raw.svgOpacity, 0, 100, 0),
            svgMode: oneOf(raw.svgMode, ['overlay', 'margin'], 'overlay'),
            currentGallery: oneOf(raw.currentGallery, [1, 2], 2),
            layersSwapped: !!raw.layersSwapped,
        };
        const es = sanLang(raw.ES);
        const ja = sanLang(raw.JA);
        if (es) out.ES = es;
        if (ja) out.JA = ja;
        if (!out.ES && !out.JA) return null; // sin contenido válido
        // El diseño es un texto libre que después va a un selector: solo se acepta si el catálogo lo reconoce. Si
        // no, se avisa y no se copia, así que la postal sale con el de por defecto (lo que ya decía el aviso)
        if (typeof raw.defaultStyle === 'string' && raw.defaultStyle.length <= 80) {
            let known = true;
            try {
                known = _catalogHasDesign(raw.defaultStyle);
                if (!known) warnings.push(t('savedUnknownDesign').replace('{design}', raw.defaultStyle));
            } catch (_e) {}
            if (known) out.defaultStyle = raw.defaultStyle;
        }
        return out;
    }

    // PCD2 comprime dos veces: delta contra los defaults y claves cortas
    // PCD2/PCU2 solo serializan lo que DIFIERE de POSTAL_DEFAULTS (el decode rellena el
    // resto) y abrevian los nombres de campo: ~85-90% más corto que PCD1, que llevaba la
    // config entera, ambos idiomas y todos los campos aunque valieran el default. Los
    // códigos PCD1/PCU1 se SIGUEN decodificando.
    // Nota: los `placeholder` de las secciones no se comparten (son ayudas del editor,
    // no contenido del usuario) → se omiten en el código y no se reconstruyen.
    const KMAP: Record<string, string> = {
        defaultLanguage: 'dl',
        defaultStyle: 'ds',
        svgOpacity: 'so',
        svgMode: 'sm',
        currentGallery: 'cg',
        layersSwapped: 'ls',
        ES: 'E',
        JA: 'J',
        defaultDesign1: 'd1',
        defaultDesign2: 'd2',
        defaultDesign: 'd0',
        currentDesign1: 'k1',
        currentDesign2: 'k2',
        currentDesign: 'k0',
        sections: 's',
        fontFamily: 'ff',
        fontSize: 'fs',
        colors: 'co',
        lines: 'li',
        spacing: 'sp',
        page: 'pg',
        svg1: 'v1',
        svg2: 'v2',
        gallery: 'g',
        id: 'i',
        type: 't',
        content: 'c',
        visible: 'vi',
        bold: 'b',
        fixed: 'fx',
        placeholder: 'ph',
        title: 'ti',
        subtitle: 'su',
        paragraph: 'pa',
        signature: 'si',
        titleColor: 'tc',
        titleWidth: 'tw',
        subtitleColor: 'xc',
        subtitleWidth: 'xw',
        lineHeight: 'lh',
        subtitleSpacing: 'xs',
        paragraphMargin: 'pm',
        signatureTopSpacing: 'gt',
        size: 'z',
        orientation: 'o',
        bgColor: 'bg',
        marginTop: 'mt',
        marginBottom: 'mb',
        marginLeft: 'ml',
        marginRight: 'mr',
        imageFilter: 'if',
        imageFilter1: 'i1',
        imageFilter2: 'i2',
        opacity: 'op',
        scale: 'sl',
        posX: 'px',
        posY: 'py',
        rotation: 'ro',
        hidden: 'hd',
        flipH: 'fh',
    };
    const shorten = makeKeyMapper(KMAP);
    const expand = makeKeyMapper(invertKeyMap(KMAP));

    // Defaults por tipo de sección (para podar/rellenar visible/bold/fixed de cada sección).
    const SEC_DEF: Record<string, { visible?: boolean; bold?: boolean; fixed?: string }> = {
        title: { visible: true, bold: true, fixed: 'top' },
        subtitle: { visible: true, bold: true },
        paragraph: { visible: true, bold: false },
        signature: { visible: true, bold: false },
    };

    const _defaults = (): Loose => (typeof window !== 'undefined' && POSTAL_DEFAULTS) || {};

    function pruneSection(sec: Loose): Loose {
        const d = SEC_DEF[sec.type] || {};
        const out: Loose = { type: sec.type, content: sec.content };
        if (sec.visible !== (d.visible !== undefined ? d.visible : true)) out.visible = sec.visible;
        if (!!sec.bold !== !!d.bold) out.bold = !!sec.bold;
        if (sec.fixed && sec.fixed !== d.fixed) out.fixed = sec.fixed;
        return out; // placeholder omitido a propósito
    }
    function fillSection(sec: Loose): Loose {
        const d = SEC_DEF[sec.type] || {};
        const out: Loose = {
            type: sec.type,
            content: sec.content,
            visible: sec.visible !== undefined ? sec.visible : d.visible !== undefined ? d.visible : true,
            bold: sec.bold !== undefined ? !!sec.bold : !!d.bold,
        };
        if (sec.fixed) out.fixed = sec.fixed;
        else if (d.fixed) out.fixed = d.fixed;
        return out;
    }

    // Caso especial de poda de postal: 'sections' es un array que se poda POR SECCIÓN
    // (el prune genérico compartido lo delega vía este hook).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    function pruneSpecial(cur: any, def: any, key: string | null): any {
        if (key === 'sections' && Array.isArray(cur)) {
            const norm = (arr: Loose[]): Loose[] =>
                arr.map((s) => ({
                    type: s.type,
                    content: s.content,
                    visible: s.visible !== false,
                    bold: !!s.bold,
                    fixed: s.fixed,
                }));
            if (Array.isArray(def) && jsonEq(norm(cur), norm(def))) return DROP;
            return cur.map(pruneSection);
        }
        return undefined;
    }

    function rebuildFromDelta(delta: Loose): Loose {
        const merged = mergeDefaults(JSON.parse(JSON.stringify(_defaults())), delta);
        (['ES', 'JA'] as const).forEach((L) => {
            if (delta[L] && Array.isArray(delta[L].sections)) merged[L].sections = delta[L].sections.map(fillSection);
        });
        return merged;
    }

    async function encodeCurrent(): Promise<string> {
        const full = typeof getPersistableConfig === 'function' ? getPersistableConfig() : {};
        let delta = prune(full, _defaults(), null, pruneSpecial);
        if (delta === DROP) delta = {};
        return buildShareCode(shorten(delta), 'PCD2', 'PCU2');
    }

    async function decodeAndSanitize(code: string): Promise<PostalDecodeResult> {
        const warnings: string[] = [];
        const parsed = await parseShareCode(code, ['PCD1', 'PCU1', 'PCD2', 'PCU2'], ['PCD1', 'PCD2']);
        if (!parsed.ok) return parsed;
        try {
            let raw = parsed.raw as Loose;
            // PCD2/PCU2: delta + claves cortas → expandir claves y rehidratar sobre defaults.
            if (parsed.prefix === 'PCD2' || parsed.prefix === 'PCU2') raw = rebuildFromDelta(expand(raw));
            const payload = sanitizePayload(raw, warnings);
            if (!payload) return { ok: false, error: 'esquema' };
            return { ok: true, payload, warnings };
        } catch (e) {
            const err = e as { message?: string } | null;
            return { ok: false, error: 'excepcion', detail: String((err && err.message) || e) };
        }
    }

    // Aplica un payload ya saneado EN VIVO: deep-merge sobre CONFIG + re-render completo
    // (secuencia probada del "Cancelar"). NO persiste ni cierra: lo gestiona quien llama
    // (el panel "Mis postales" con su Guardar/Cancelar, o el deep-link que persiste aparte).
    function applyPayload(payload: Record<string, unknown> | null | undefined): boolean {
        if (!payload || typeof CONFIG === 'undefined') return false;
        Object.keys(payload).forEach((k) => {
            CONFIG[k] =
                typeof _mergeStoredConfig === 'function' ? _mergeStoredConfig(CONFIG[k], payload[k]) : payload[k];
        });
        if (typeof renderFull === 'function') renderFull();
        return true;
    }

    return { encodeCurrent, decodeAndSanitize, applyPayload };
})();
