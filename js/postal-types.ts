export type PostalSectionType = 'title' | 'subtitle' | 'paragraph' | 'signature';

export interface PostalSection {
    type: PostalSectionType;
    /** La firma usa array de líneas; el resto, string (HTML saneado). */
    content: string | string[];
    visible: boolean;
    bold: boolean;
    /** Secciones ancladas que no se pueden mover. */
    fixed?: 'top' | 'bottom';
    placeholder?: string | string[];
    /** Marcadores TRANSITORIOS de edición (solo en memoria; se limpian antes de persistir).
     *  `_srcEs` guarda el texto ES origen para la auto-traducción ES→JA (postal-translation). */
    _srcEs?: string;
    _edited?: boolean;
    _editedLines?: Set<number>;
    /** Etiqueta legible fijada por posición (assignSectionLabels) para la tarjeta del editor;
     *  transitoria, no se persiste. */
    _label?: string;
}

export interface PostalFontSize {
    title: number;
    subtitle: number;
    paragraph: number;
    signature: number;
}

export interface PostalColors {
    title: string;
    subtitle: string;
    paragraph: string;
    signature: string;
}

export interface PostalLines {
    titleColor: string;
    titleWidth: number;
    subtitleColor: string;
    subtitleWidth: number;
}

export interface PostalSpacing {
    lineHeight: number;
    subtitleSpacing: number;
    paragraphMargin: number;
    signatureTopSpacing: number;
}

export interface PostalPage {
    size: 'a4' | 'a5';
    orientation: 'portrait' | 'landscape';
    bgColor: string;
    marginTop: number;
    marginBottom: number;
    marginLeft: number;
    marginRight: number;
    /** Filtro legacy común a ambas capas (compat. de códigos antiguos). */
    imageFilter?: string;
    imageFilter1?: string;
    imageFilter2?: string;
}

export interface PostalSvgLayer {
    /** 0-100 (0 = opaco, 100 = transparente). */
    opacity: number;
    scale: number;
    posX: number;
    posY: number;
    rotation: number;
    hidden?: boolean;
    /** Invertir horizontalmente la imagen de la capa. */
    flipH?: boolean;
}

export interface PostalDesignRef {
    gallery: number;
    id: string;
}

export interface PostalDesign {
    id: string;
    name?: string;
    emoji?: string;
}

export interface PostalDesignSubgroup {
    name?: string;
    emoji?: string;
    folder?: string;
    designs?: PostalDesign[];
}

export interface PostalDesignGroup {
    name?: string;
    emoji?: string;
    folder?: string;
    designs?: PostalDesign[];
    subgroups?: PostalDesignSubgroup[];
}

export interface PostalLangConfig {
    defaultDesign1: PostalDesignRef;
    defaultDesign2: PostalDesignRef;
    /** Alias legacy (apunta a la galería activa por defecto). */
    defaultDesign?: PostalDesignRef;
    /** Diseño activo por galería — se rellenan en el init / al seleccionar. */
    currentDesign1?: PostalDesignRef;
    currentDesign2?: PostalDesignRef;
    currentDesign?: PostalDesignRef;
    sections: PostalSection[];
    fontSize: PostalFontSize;
    fontFamily: string;
    colors: PostalColors;
    lines: PostalLines;
    spacing: PostalSpacing;
    page: PostalPage;
    svg1: PostalSvgLayer;
    svg2: PostalSvgLayer;
    /** Galería activa para este idioma (1 = Líneas, 2 = Ilustraciones). */
    currentGallery: number;
    /** Acceso dinámico ('svg' + g, 'currentDesign' + g, …). */
    [key: string]: unknown;
}

export interface PostalConfig {
    defaultLanguage: 'es' | 'ja';
    defaultStyle: string;
    svgOpacity: number;
    svgMode: 'overlay' | 'margin';
    layersSwapped: boolean;
    currentGallery: number;
    /** Catálogo ESTÁTICO: nunca se persiste ni se rehidrata (POSTAL_STATIC_KEYS de postal-config.ts). */
    designGroups: PostalDesignGroup[];
    designGroups2: PostalDesignGroup[];
    /** Lista plana derivada (getter de compatibilidad — solo galería 1). */
    readonly designs: PostalDesign[];
    JA: PostalLangConfig;
    ES: PostalLangConfig;
    /** Defaults de secciones capturados en el init (para resets de contenido). */
    _defaults?: { JA: { sections: PostalSection[] }; ES: { sections: PostalSection[] } };
    _initialGallery?: number;
    /** Acceso dinámico (CONFIG[langUpper], rehidratación por clave, …). */
    [key: string]: unknown;
}

/** Entrada del store "Mis postales" (postal-saved.ts, clave postal-saved-v1). */
export interface PostalSavedEntry {
    id: string;
    name: string;
    createdAt: number;
    lang: 'es' | 'ja';
    bgSwatch: string;
    /** dataURI JPEG de la cara ES / JA (o null si falló la captura o se soltó por cuota). */
    thumbEs?: string | null;
    thumbJa?: string | null;
    /** Legado: miniatura única de entradas antiguas (fallback en el render). */
    thumb?: string | null;
    code: string;
    /** Identidad del diseño (hash del lado ES + partes compartidas) para deduplicar sin que el
     *  japonés derivado provoque falsas copias. Ausente en entradas antiguas → dedup por código. */
    key?: string;
}

/** Resultado del pipeline de saneado de códigos (postal-share-code.ts). */
export interface PostalDecodeResult {
    ok: boolean;
    payload?: Record<string, unknown>;
    warnings?: string[];
    error?: string;
    detail?: string;
}
