/**
 *                    POSTAL-CONFIG.JS
 *          Configuración Global y Textos (ES / JA)
 */

import { cancelPendingWrite, setItemDebounced } from '../components/core/storage/debounced-storage.ts';
import { DESIGN_GROUPS_1 } from './postal-config-gallery1.ts';
import { DESIGN_GROUPS_2 } from './postal-config-gallery2.ts';
import { PostalBp } from './postal-bp.ts';
import { createDeepReactive } from './postal-state.ts';
import type { PostalDesign, PostalConfig } from './postal-types.ts';
// PostalHistory NO se importa (cerraría el ciclo config→history→ui→core→CONFIG, TDZ): usa registerHistoryHooks

const POSTAL_CONFIG_VERSION = 'v1.0';

const _configRaw: PostalConfig = {
    defaultLanguage: 'es', // 'ja' = japonés, 'es' = español
    defaultStyle: 'Plantas-Ortensias', // Diseño SVG inicial
    svgOpacity: 0, // 0-100 (0 = opaco, 100 = transparente)
    svgMode: 'overlay', // 'overlay' = superpuesto, 'margin' = margen
    layersSwapped: false, // orden de capas: false = G1(líneas) arriba; true = G2(ilustración) arriba
    // 1 = Líneas, 2 = Ilustraciones
    currentGallery: 2, // 1 = Galería 01 (Líneas), 2 = Galería 02 — default 2 = Ilustraciones

    // DISEÑOS GALERÍA 01 (se generan automáticamente en el dropdown)
    designGroups: DESIGN_GROUPS_1,

    designGroups2: DESIGN_GROUPS_2,

    // Lista plana de diseños (generada automáticamente para compatibilidad)
    get designs() {
        const allDesigns: PostalDesign[] = [];
        this.designGroups.forEach((group) => {
            if (group.designs && group.designs.length > 0) {
                allDesigns.push(...group.designs);
            }
            if (group.subgroups && group.subgroups.length > 0) {
                group.subgroups.forEach((subgroup) => {
                    if (subgroup.designs && subgroup.designs.length > 0) {
                        allDesigns.push(...subgroup.designs);
                    }
                });
            }
        });
        return allDesigns;
    },

    JA: {
        // Diseño por defecto por galería
        defaultDesign1: {
            gallery: 1,
            id: 'nami2',
        },
        defaultDesign2: {
            gallery: 2,
            id: 'Pinguino-01',
        },
        // Alias legacy (apunta a la galería activa por defecto)
        defaultDesign: {
            gallery: 2,
            id: 'Pinguino-01',
        },

        // Secciones de contenido (array dinámico)
        // Cada sección: { type, content, visible, bold, fixed?, placeholder }
        // type: 'title' | 'subtitle' | 'paragraph' | 'signature'
        // fixed: 'top' | 'bottom' (no se puede mover)
        sections: [
            {
                type: 'title',
                content: 'タイトルまたは挨拶',
                visible: true,
                bold: true,
                fixed: 'top',
                placeholder: '例: ミミロルとミミロップ',
            },
            {
                type: 'subtitle',
                content: '見出し 1 (例: 日付)',
                visible: true,
                bold: true,
                placeholder: '例: 絵に描かれているもの',
            },
            {
                type: 'paragraph',
                content:
                    'ここに手紙の導入部分を書きます。挨拶（「皆さん、こんにちは！」）や、今いる場所、メッセージの理由などを短く伝えるのに最適な場所です。',
                visible: true,
                bold: false,
                placeholder: '段落のテキスト...',
            },
            {
                type: 'subtitle',
                content: '見出し 2 (例: 場所)',
                visible: true,
                bold: true,
                placeholder: '例: 現実世界 - 北海道',
            },
            {
                type: 'paragraph',
                content:
                    'この中央のスペースを使ってストーリーを展開します。最も視覚的な段落なので、旅行の詳細やイベントの主なエピソード、または最も重要な感情をここで語ることができます。',
                visible: true,
                bold: false,
                placeholder: '段落のテキスト...',
            },
            {
                type: 'subtitle',
                content: '見出し 3 (例: テーマ)',
                visible: true,
                bold: true,
                placeholder: '任意のサブタイトル',
            },
            {
                type: 'paragraph',
                content:
                    '最後の数行は結論のために残しておきます。追伸を追加したり、またすぐにお会いできることを楽しみにしている気持ちを伝えたり、単に感動的な言葉でメッセージを締めくくることもできます。',
                visible: true,
                bold: false,
                placeholder: '段落のテキスト...',
            },
            {
                type: 'signature',
                content: ['結びの言葉 (例: 敬具),', 'あなたの名前または署名'],
                visible: true,
                bold: false,
                placeholder: ['例: 心を込めて,', '例: デビッド M.'],
            },
        ],

        fontSize: {
            title: 26,
            subtitle: 16,
            paragraph: 12.5,
            signature: 12.5,
        },

        fontFamily: "'Noto Serif JP', serif",

        colors: {
            title: '#000000',
            subtitle: '#000000',
            paragraph: '#1d1d1d',
            signature: '#1d1d1d',
        },

        lines: {
            titleColor: '#212121',
            titleWidth: 3, // px
            subtitleColor: '#454545',
            subtitleWidth: 2, // px
        },

        spacing: {
            lineHeight: 1.25,
            subtitleSpacing: 6, // mm
            paragraphMargin: 0, // mm
            signatureTopSpacing: 0, // mm
        },

        page: {
            size: 'a5', // 'a5' o 'a4'
            orientation: 'landscape', // 'portrait' o 'landscape'
            bgColor: '#ffffff',
            marginTop: 15, // mm
            marginBottom: 15,
            marginLeft: 10,
            marginRight: 10,
        },

        svg1: {
            opacity: 70,
            scale: 125,
            posX: 6,
            posY: 0,
            rotation: 0,
            flipH: false,
        },
        svg2: {
            opacity: 0,
            scale: 100,
            posX: 0,
            posY: 0,
            rotation: 0,
            flipH: false,
        },

        currentGallery: 2,
    },

    ES: {
        // Diseño por defecto por galería
        defaultDesign1: {
            gallery: 1,
            id: 'nami2',
        },
        defaultDesign2: {
            gallery: 2,
            id: 'Pinguino-01',
        },

        sections: [
            {
                type: 'title',
                content: 'Título Principal o Saludo',
                visible: true,
                bold: true,
                fixed: 'top',
                placeholder: 'Ej: Buneary y Lopunny',
            },
            {
                type: 'subtitle',
                content: 'Destacado 1 (ej. Fecha)',
                visible: true,
                bold: true,
                placeholder: 'Ej: Lo que vemos en el dibujo',
            },
            {
                type: 'paragraph',
                content:
                    'Escribe aquí la introducción de tu carta. Es el lugar ideal para saludar al destinatario ("¡Hola a todos!") y contarles brevemente dónde estás o el motivo de tu mensaje.',
                visible: true,
                bold: false,
                placeholder: 'Texto del párrafo...',
            },
            {
                type: 'subtitle',
                content: 'Destacado 2 (ej. Lugar)',
                visible: true,
                bold: true,
                placeholder: 'Ej: Mundo Real: Hokkaido',
            },
            {
                type: 'paragraph',
                content:
                    'Utiliza este espacio central para desarrollar tu historia. Al ser el párrafo más visual, aquí puedes contar los detalles de tu viaje, la anécdota principal del evento o tus sentimientos más importantes.',
                visible: true,
                bold: false,
                placeholder: 'Texto del párrafo...',
            },
            {
                type: 'subtitle',
                content: 'Destacado 3 (ej. Tema)',
                visible: true,
                bold: true,
                placeholder: 'Subtítulo opcional',
            },
            {
                type: 'paragraph',
                content:
                    'Reserva estas últimas líneas para la conclusión. Puedes añadir una posdata, expresar tus deseos de volver a verles pronto o simplemente cerrar el mensaje con una frase emotiva.',
                visible: true,
                bold: false,
                placeholder: 'Texto del párrafo...',
            },
            {
                type: 'signature',
                content: ['Despedida (ej. Un abrazo),', 'Tu Nombre o Firma'],
                visible: true,
                bold: false,
                placeholder: ['Ej: Con cariño,', 'Ej: Tu nombre'],
            },
        ],

        fontSize: {
            title: 20,
            subtitle: 12,
            paragraph: 11,
            signature: 11,
        },

        fontFamily: "'Noto Serif', serif",

        colors: {
            title: '#1d1d1d',
            subtitle: '#1d1d1d',
            paragraph: '#2d2d2d',
            signature: '#444444',
        },

        lines: {
            titleColor: '#333333',
            titleWidth: 2,
            subtitleColor: '#454545',
            subtitleWidth: 0,
        },

        spacing: {
            lineHeight: 1.25,
            subtitleSpacing: 6,
            paragraphMargin: 0,
            signatureTopSpacing: 6,
        },

        page: {
            size: 'a5',
            orientation: 'landscape',
            bgColor: '#ffffff',
            marginTop: 10,
            marginBottom: 10,
            marginLeft: 52,
            marginRight: 12,
        },

        // Alias legacy (apunta a la galería activa por defecto)
        defaultDesign: {
            gallery: 2,
            id: 'Pinguino-01',
        },

        svg1: {
            opacity: 70,
            scale: 125,
            posX: 8,
            posY: 0,
            rotation: 0,
            flipH: false,
        },
        svg2: {
            opacity: 0,
            scale: 100,
            posX: 0,
            posY: 0,
            rotation: 0,
            flipH: false,
        },

        currentGallery: 2,
    },
};

// Nunca se persisten ni rehidratan: el porqué, en el README de js/ («Anti-regresión — la persistencia de CONFIG»)
// Declarado ANTES del wrap reactivo: son también las claves que el proxy deja en passthrough crudo
export const POSTAL_STATIC_KEYS = ['designGroups', 'designGroups2', 'designs', '_defaults'];

// Proxy reactivo profundo: sus garantías (snapshots planos, catálogo sin espiar) en el README de js/
export const CONFIG = createDeepReactive(_configRaw, POSTAL_STATIC_KEYS);

// Merge y no reemplazo: un campo nuevo del código sobrevive con su default; los arrays (sections) son del usuario
export function _mergeStoredConfig(base: unknown, stored: unknown): unknown {
    if (Array.isArray(stored) || Array.isArray(base)) return stored;
    if (stored && typeof stored === 'object' && base && typeof base === 'object') {
        const b = base as Record<string, unknown>;
        const s = stored as Record<string, unknown>;
        for (const k of Object.keys(s)) {
            b[k] = _mergeStoredConfig(b[k], s[k]);
        }
        return b;
    }
    return stored === undefined ? base : stored;
}

// Snapshot INMUTABLE de los defaults del código (solo estado editable), tomado ANTES de
// rehidratar desde localStorage. Es la línea base del códec de compartir "delta vs defaults"
// (postal-share-code.ts): encode manda solo lo que difiere de aquí; decode rellena el resto.
// Debe capturarse aquí (no en getPersistableConfig) porque la IIFE de abajo muta CONFIG.
export const POSTAL_DEFAULTS = (function () {
    const d: Record<string, unknown> = {};
    for (const key of Object.keys(CONFIG)) {
        if (!POSTAL_STATIC_KEYS.includes(key)) d[key] = JSON.parse(JSON.stringify(CONFIG[key]));
    }
    return Object.freeze(d);
})();

(function () {
    const stored = localStorage.getItem('postalAppConfig');
    const storedVersion = localStorage.getItem('postalAppConfigVersion');

    if (stored && storedVersion === POSTAL_CONFIG_VERSION) {
        try {
            const parsed = JSON.parse(stored);
            // Rehidratar solo el estado editable. El catálogo estático se ignora SIEMPRE,
            // incluso si un guardado antiguo lo dejó serializado en localStorage.
            for (const key in parsed) {
                if (Object.prototype.hasOwnProperty.call(parsed, key) && !POSTAL_STATIC_KEYS.includes(key)) {
                    CONFIG[key] = _mergeStoredConfig(CONFIG[key], parsed[key]);
                }
            }
        } catch (e) {
            console.error('Error parsing stored postalAppConfig', e);
        }
    } else {
        // Versión distinta o sin datos: se limpia el caché
        localStorage.removeItem('postalAppConfig');
        localStorage.removeItem('postalAppConfigVersion');

        // Plantilla por defecto para MÓVIL: en la PRIMERA entrada (sin config guardada válida) desde
        // móvil (≤728px) ajustamos el default para que luzca mejor en pantalla pequeña. Quien vuelva
        // con trabajo guardado entra por el `if` de arriba y conserva lo suyo.
        try {
            if (typeof PostalBp !== 'undefined' && PostalBp.isMobile()) {
                for (const lang of ['ES', 'JA'] as const) {
                    const c = CONFIG[lang];
                    if (!c) continue;
                    c.page.orientation = 'portrait'; // vertical
                    c.page.marginLeft = 64; // mm
                    c.svg1.scale = 115; // % (capa 1)
                    c.svg1.posX = 4; // mm (capa 1)
                    c.defaultDesign2.id = 'Ola-Kanagawa-01'; // capa 2 (imagen) — "234" = Ola Kanagawa
                }
            }
        } catch (_e) {
            /* PostalBp no disponible: sin default móvil */
        }
    }
})();

// Solo en memoria (disparan la traducción ES→JA): el Set se serializa a {} y _edited quedaría pegado al recargar
function _stripTransientEditFlags(langConfig: unknown): void {
    const lc = langConfig as { sections?: unknown } | null;
    if (!lc || !Array.isArray(lc.sections)) return;
    const sections = lc.sections as Array<Record<string, unknown>>;
    sections.forEach((section) => {
        if (section && typeof section === 'object') {
            delete section._edited;
            delete section._editedLines;
        }
    });
}

// Fuente ÚNICA del payload editable: la comparten la persistencia y el código de compartir (postal-share-code.ts)
export function getPersistableConfig(): Record<string, unknown> {
    const persistable: Record<string, unknown> = {};
    for (const key of Object.keys(CONFIG)) {
        if (!POSTAL_STATIC_KEYS.includes(key)) persistable[key] = CONFIG[key];
    }
    // Clon SOLO de los idiomas: limpiar sus banderas transitorias no puede tocar el CONFIG vivo
    ['ES', 'JA'].forEach((l) => {
        if (persistable[l]) {
            persistable[l] = JSON.parse(JSON.stringify(persistable[l]));
            _stripTransientEditFlags(persistable[l]);
        }
    });
    return persistable;
}

// Lo rellena postal-history al evaluarse: importarlo desde aquí cerraría el ciclo que da TDZ (ver los imports)
interface PostalHistoryHooks {
    record: () => void;
    absorb: () => void;
}
let _historyHooks: PostalHistoryHooks | null = null;
export function registerHistoryHooks(hooks: PostalHistoryHooks): void {
    _historyHooks = hooks;
}

// absorbHistory: sin entrada propia de deshacer, para persistencias DERIVADAS (la auto-traducción ES→JA)
export function savePostalConfigToStorage(opts?: { absorbHistory?: boolean }): void {
    setItemDebounced('postalAppConfig', JSON.stringify(getPersistableConfig()));
    setItemDebounced('postalAppConfigVersion', POSTAL_CONFIG_VERSION);
    // Punto de commit del historial: record() deduplica y se ignora a sí mismo durante un undo/redo
    if (_historyHooks) {
        if (opts && opts.absorbHistory) _historyHooks.absorb();
        else _historyHooks.record();
    }
}

export function resetPostalConfig() {
    // Sin cancelar, el flush del `pagehide` del reload re-escribiría lo recién borrado.
    cancelPendingWrite('postalAppConfig');
    cancelPendingWrite('postalAppConfigVersion');
    localStorage.removeItem('postalAppConfig');
    localStorage.removeItem('postalAppConfigVersion');
    window.location.reload();
}
