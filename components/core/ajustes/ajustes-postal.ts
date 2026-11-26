import type { CampoAjuste, DatosApp, SeccionAjustes } from './ajustes-contrato.ts';

const PERMISOS = ['ask', 'granted', 'denied'] as const;
type Permiso = (typeof PERMISOS)[number];

const GLIFO_PERMISO: Record<Permiso, string> = {
    ask: 'fa-solid fa-circle-question',
    granted: 'fa-solid fa-check',
    denied: 'fa-solid fa-ban',
};

export const AJUSTE_TRADUCCION_POSTAL: CampoAjuste<Permiso> = {
    id: 'traduccion',
    clave: 'postal-translation-consent',
    texto: 'ajustes.postal.traduccion',
    corto: 'ajustes.postal.traduccionCorto',
    icono: 'fa-solid fa-language',
    ayuda: 'ajustes.postal.traduccionAyuda',
    resumen: 'ajustes.postal.traduccionResumen',
    defecto: 'ask',
    opciones: PERMISOS.map((valor) => ({
        valor,
        texto: `ajustes.postal.traduccion.${valor}`,
        glifo: GLIFO_PERMISO[valor],
        ayuda: `ajustes.postal.traduccion.${valor}Ayuda`,
    })),
};

// El orden es el de los botones del modal Exportar; cada valor casa con su data-quality en postal-export.ts
const CALIDADES = ['baja', 'media', 'alta'] as const;
export type CalidadPostal = (typeof CALIDADES)[number];

const GLIFO_CALIDAD: Record<CalidadPostal, string> = {
    baja: 'fa-solid fa-feather',
    media: 'fa-solid fa-image',
    alta: 'fa-solid fa-gem',
};

export const AJUSTE_CALIDAD_POSTAL: CampoAjuste<CalidadPostal> = {
    id: 'calidad',
    clave: 'postal-export-quality',
    texto: 'ajustes.postal.calidad',
    corto: 'ajustes.postal.calidadCorto',
    icono: 'fa-solid fa-image',
    ayuda: 'ajustes.postal.calidadAyuda',
    defecto: 'media',
    opciones: CALIDADES.map((valor) => ({
        valor,
        texto: `ajustes.postal.calidad.${valor}`,
        glifo: GLIFO_CALIDAD[valor],
        ayuda: `ajustes.postal.calidad.${valor}Ayuda`,
    })),
};

// ⚠️ Claves exactas: sus claves de siempre no llevan guion (postalAppConfig), y el prefijo `postal` se llevaría los ajustes
const DATOS_POSTAL: DatosApp = {
    ayuda: 'ajustes.datos.postal.ayuda',
    grupos: [
        { texto: 'ajustes.datos.postal.abierta', claves: ['postalAppConfig', 'postalAppConfigVersion'] },
        { texto: 'ajustes.datos.postal.guardadas', claves: ['postal-saved-v1'] },
        { texto: 'ajustes.datos.postal.galeria', claves: ['postal-favorites-v1', 'postal-hidden-v1'] },
        {
            texto: 'ajustes.datos.postal.preferencias',
            claves: [
                'postalEditSubMode',
                'postalTemplateApplyMode:v1',
                'postalTemplateOrientation:v1',
                'postalTemplateApplyMask:v1',
            ],
        },
    ],
};

export const AJUSTES_POSTAL: SeccionAjustes = {
    id: 'postal',
    icono: 'fa-envelope-open-text',
    texto: 'ajustes.postal.titulo',
    subtitulo: 'ajustes.postal.subtitulo',
    lema: 'ajustes.postal.lema',
    rutas: ['/'],
    campos: [AJUSTE_TRADUCCION_POSTAL, AJUSTE_CALIDAD_POSTAL],
    datos: DATOS_POSTAL,
};
