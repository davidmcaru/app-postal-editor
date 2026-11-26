export const FONT_BASE = `${import.meta.env.BASE_URL}fonts/`;

export type FontFace = { weight: number; style?: string; file: string };

// Familia CSS → caras que EXISTEN en `public/fonts/`.
// ⚠️ Declarar una cara cuyo archivo no está ROMPE la negrita: el navegador se queda con la cara rota en
// vez de sintetizarla. Las mismas caras tienen que estar en `css/fonts-default.css` o en `css/fonts.css`:
// si una está en pantalla y no aquí, lo exportado sale con otra letra.
export const FONT_FACES: Record<string, FontFace[]> = {
    'Noto Serif': [
        { weight: 400, file: 'NotoSerif-Regular.woff2' },
        { weight: 700, file: 'NotoSerif-Bold.woff2' },
    ],
    'Noto Serif JP': [
        { weight: 400, file: 'NotoSerifJP-Regular.woff2' },
        { weight: 700, file: 'NotoSerifJP-Bold.woff2' },
    ],
    'Yuji Syuku': [{ weight: 400, file: 'YujiSyuku-Regular.woff2' }],
    'Shippori Mincho': [
        { weight: 400, file: 'ShipporiMincho-Regular.woff2' },
        { weight: 700, file: 'ShipporiMincho-Bold.woff2' },
    ],
    'Zen Kaku Gothic New': [
        { weight: 400, file: 'ZenKakuGothicNew-Regular.woff2' },
        { weight: 700, file: 'ZenKakuGothicNew-Bold.woff2' },
    ],
    'Kaisei Decol': [
        { weight: 400, file: 'KaiseiDecol-Regular.woff2' },
        { weight: 700, file: 'KaiseiDecol-Bold.woff2' },
    ],
    DotGothic16: [{ weight: 400, file: 'DotGothic16-Regular.woff2' }],
    Merriweather: [
        { weight: 400, file: 'Merriweather-Regular.woff2' },
        { weight: 700, file: 'Merriweather-Bold.woff2' },
    ],
    // Fuente variable: el mismo archivo sirve las dos caras.
    'Playfair Display': [
        { weight: 400, file: 'PlayfairDisplay-Variable.woff2' },
        { weight: 700, file: 'PlayfairDisplay-Variable.woff2' },
    ],
    Roboto: [
        { weight: 400, file: 'Roboto-Regular.woff2' },
        { weight: 700, file: 'Roboto-Bold.woff2' },
    ],
    Lato: [
        { weight: 400, file: 'Lato-Regular.woff2' },
        { weight: 700, file: 'Lato-Bold.woff2' },
    ],
    'Open Sans': [
        { weight: 400, file: 'OpenSans-Regular.woff2' },
        { weight: 700, file: 'OpenSans-Bold.woff2' },
    ],
    // Fuente variable: el mismo archivo sirve las dos caras.
    'Dancing Script': [
        { weight: 400, file: 'DancingScript-Variable.woff2' },
        { weight: 700, file: 'DancingScript-Variable.woff2' },
    ],
    // Sin cara 700: su negrita la sintetiza el navegador.
    'Indie Flower': [{ weight: 400, file: 'IndieFlower-Regular.woff2' }],
    // Sin cara 700: su negrita la sintetiza el navegador.
    Pacifico: [{ weight: 400, file: 'Pacifico-Regular.woff2' }],
    'Courier Prime': [
        { weight: 400, file: 'CourierPrime-Regular.woff2' },
        { weight: 700, file: 'CourierPrime-Bold.woff2' },
    ],
    // Sin cara 700: su negrita la sintetiza el navegador.
    'Henny Penny': [{ weight: 400, file: 'HennyPenny-Regular.woff2' }],
    // Sin cara 700: su negrita la sintetiza el navegador.
    Creepster: [{ weight: 400, file: 'Creepster-Regular.woff2' }],
};

export function facesFor(family: string): FontFace[] {
    return FONT_FACES[family] || [];
}

export function fontUrl(file: string): string {
    return FONT_BASE + file;
}

// Primer family-name de una declaración CSS ("'Caveat', cursive" → "Caveat"), o null si esa
// familia no está en el registro (una genérica como serif no tiene archivo que embeber).
export function familyFromCss(value: string | null | undefined): string | null {
    if (!value) return null;
    const m = String(value).match(/^s*['"]?([^'",]+)['"]?/);
    if (!m) return null;
    const name = (m[1] || '').trim();
    return name in FONT_FACES ? name : null;
}
