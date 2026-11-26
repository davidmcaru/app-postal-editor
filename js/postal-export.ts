import {
    createExportGuard,
    excludeNonVisualNodes,
    TRANSPARENT_PIXEL,
} from '../components/features/export/export-guard.ts';
import { familyFromCss } from '../components/features/fonts/font-registry.ts';
import {
    buildFontEmbedCSS,
    ensureFontsLoaded as ensureFontsLoadedShared,
} from '../components/features/fonts/font-embed.ts';
import { toJpeg } from 'html-to-image';
import { dataUrlToBlob, shareOrDownload } from '../components/features/export/download-file.ts';
import {
    preEmbedImages,
    restorePreEmbedded,
    type PreEmbeddedImage,
} from '../components/features/export/pre-embed-images.ts';
import { postalLogger } from './postal-logger.ts';
import { CONFIG } from './postal-config.ts';
import { currentLanguage } from './postal-core.ts';
import { _closeAllPanels, updateTopbarButtonStates } from './postal-ui.ts';
import { showToast } from './postal-toasts.ts';
import { t } from './postal-i18n.ts';
import { PostalPanelStore } from './postal-panel-store.ts';
import { createFocusTrap } from '../components/core/focus-trap/focus-trap.ts';
import { AJUSTE_CALIDAD_POSTAL } from '../components/core/ajustes/ajustes-postal.ts';
import { leerAjuste, escribirAjuste, observarAjuste } from '../components/core/ajustes/ajustes-sync.ts';
import type { PostalPage, PostalLangConfig } from './postal-types.ts';

interface SwapEntry {
    el: HTMLImageElement;
    originalSrc: string;
}
type ImgOriginal = PreEmbeddedImage;

// Solo las familias activas, en base64: si no, html-to-image pide cada @font-face (frágil en móvil) y pierde la negrita
function getActiveFamilies(element: HTMLElement | null) {
    const families = new Set<string>();
    const add = (v: string | null | undefined) => {
        const f = familyFromCss(v);
        if (f) families.add(f);
    };
    if (element) {
        add(getComputedStyle(element).fontFamily);
        element
            .querySelectorAll('.postal-title, .postal-subtitle, .postal-paragraph, .postal-signature')
            .forEach((el) => {
                add(getComputedStyle(el).fontFamily);
            });
    }
    try {
        const lang = (typeof currentLanguage !== 'undefined' ? currentLanguage : 'es').toUpperCase();
        const c = (typeof CONFIG !== 'undefined' ? CONFIG[lang] : undefined) as PostalLangConfig | undefined;
        if (c) add(c.fontFamily);
    } catch (_e) {}
    if (families.size === 0) families.add('Noto Serif');
    return [...families];
}

// Reexportadas con esta firma: las consume también la captura de miniaturas (postal-saved-ui).
export async function generateFontEmbedCSS(element: HTMLElement | null) {
    return (await buildFontEmbedCSS(getActiveFamilies(element), postalLogger)) || null;
}

export async function ensureFontsLoaded(element: HTMLElement | null) {
    // 250 ms de margen tras el load: sin ellos la captura salía con la fallback aún visible.
    await ensureFontsLoadedShared(getActiveFamilies(element), { element, settleMs: 250, logger: postalLogger });
}

// PRE-CONVERSIÓN DE IMÁGENES CROSS-ORIGIN A BASE64 (evita errores CORS)

/**
 * Intercambia temporalmente las imágenes "Web" por las versiones "Full"
 * para garantizar máxima calidad en la exportación.
 */
async function swapToFullResolution(element: HTMLElement) {
    const images = element.querySelectorAll('img');
    const swapped: SwapEntry[] = [];
    const loadPromises: Promise<void>[] = [];

    postalLogger.debug('🔍 Buscando imágenes optimizadas para elevar calidad...');

    let windowOpen = true; // tras el timeout/captura ya no swapeamos (evita pisar la imagen tras restaurar)

    for (const img of images) {
        if (!img.src) continue;

        let newSrc = null;

        // La imagen de pantalla (gallery/web) se cambia por la de exportación (gallery/full); la de por defecto, no
        if (img.src.includes('/defaults/defaults-img.webp')) {
            continue;
        } else if (img.src.includes('/gallery/web/')) {
            newSrc = img.src.replace('/gallery/web/', '/gallery/full/');
        }
        if (!newSrc) continue;

        // El src del DOM cambia SOLO si la Full cargó: cambiarlo antes capturaba rotas con la red caída o el timeout.
        const originalSrc = img.src;
        loadPromises.push(
            new Promise<void>((resolve) => {
                const tempImg = new Image();
                tempImg.crossOrigin = 'anonymous';
                const finish = (ok: boolean) => {
                    if (ok && windowOpen) {
                        swapped.push({ el: img, originalSrc });
                        img.src = newSrc;
                    } else if (!ok) {
                        postalLogger.warn('⚠️ No se pudo cargar versión Full (se mantiene Web):', newSrc);
                    }
                    resolve();
                };
                tempImg.onload = () => finish(true);
                tempImg.onerror = () => finish(false);
                tempImg.src = newSrc;
            })
        );
    }

    if (loadPromises.length > 0) {
        postalLogger.debug(`🔄 Elevando resolución de ${loadPromises.length} imágenes...`);
        // Timeout global de 8s: las que no carguen a tiempo se quedan en Web (no rotas).
        await Promise.race([Promise.all(loadPromises), new Promise((r) => setTimeout(r, 8000))]);
        windowOpen = false; // cerrar la ventana de swap
        postalLogger.debug('✅ Swap a Full Resolution completado.');
    }

    return swapped;
}

function restoreResolution(swapped: SwapEntry[]) {
    if (!swapped || swapped.length === 0) return;

    postalLogger.debug('🔙 Restaurando versiones Web...');
    for (const item of swapped) {
        item.el.src = item.originalSrc;
    }
}

// Pre-embed compartido: nunca canvas + toDataURL('image/webp'), que recomprime con pérdida el JPEG original.
// `skipSameOrigin`: los overlays SVG locales no necesitan embeberse, html-to-image los alcanza.
export async function convertImagesToDataURIs(element: HTMLElement) {
    return await preEmbedImages(element, {
        skipSameOrigin: true,
        onWarn: (src) => postalLogger.warn('⚠️ CORS no configurado para:', src.substring(src.lastIndexOf('/') + 1)),
    });
}

export function restoreOriginalImages(originals: ImgOriginal[]) {
    restorePreEmbedded(originals);
}

let _exportTrap: ReturnType<typeof createFocusTrap> | null = null;
// Sube en cada apertura: un export solo cierra el modal si es la misma apertura en la que empezó.
let _exportModalOpenings = 0;

function _exportModalOpening() {
    return document.getElementById('exportModal')?.classList.contains('active') ? _exportModalOpenings : -1;
}

export function toggleExportModal() {
    const modal = document.getElementById('exportModal');
    if (!modal) return;
    if (modal.classList.contains('active')) {
        closeExportModal();
        return;
    }
    // Al abrir, cerrar los paneles draft (misma política que el click-fuera: config/
    // galería/plantillas se cancelan; texto/imagen/guardadas se respetan y quedan bajo
    // el overlay). En móvil el panel es fullscreen y el modal se abría detrás (z-index).
    const activePanel = PostalPanelStore.get();
    if (activePanel && ['texto', 'imagen', 'guardados'].indexOf(activePanel) === -1) {
        if (typeof _closeAllPanels === 'function') _closeAllPanels();
        if (typeof updateTopbarButtonStates === 'function') updateTopbarButtonStates();
    }
    modal.classList.add('active');
    _exportModalOpenings++;
    modal.setAttribute('aria-hidden', 'false');
    if (!_exportTrap) _exportTrap = createFocusTrap(modal);
    _exportTrap.activate();
}

// Toda vía de cierre pasa por aquí: quitar solo `.active` deja el focus-trap tragándose el Tab de todo el editor.
function closeExportModal() {
    const modal = document.getElementById('exportModal');
    if (!modal || !modal.classList.contains('active')) return;
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    _exportTrap?.deactivate();
}

function _marcarCalidad(calidad: string) {
    const btn = document.querySelector<HTMLElement>(`.quality-btn[data-calidad="${calidad}"]`);
    if (!btn) return;
    document.querySelectorAll('.quality-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
}

// La que eliges al descargar pasa a ser la de Ajustes › Postal Editor, y al revés: gana la última elección
export function selectQuality(btn: HTMLElement) {
    _marcarCalidad(btn.dataset.calidad ?? '');
    if (btn.dataset.calidad) escribirAjuste(AJUSTE_CALIDAD_POSTAL, btn.dataset.calidad);
}

function getSelectedQuality() {
    const activeBtn = document.querySelector<HTMLElement>('.quality-btn.active');
    return activeBtn ? parseFloat(activeBtn.dataset.quality ?? '') : 4.473;
}

// La opción de MENOR resolución usa la imagen "Web" ya cargada (no descarga la "Full")
// → export mucho más rápido. Media/Alta sí elevan a Full para máxima calidad.
// Se compara contra el mínimo real de los botones (robusto si cambian los valores).
function shouldSwapToFull() {
    const active = document.querySelector<HTMLElement>('.quality-btn.active');
    if (!active) return true;
    const activeQ = parseFloat(active.dataset.quality ?? '');
    const all = [...document.querySelectorAll<HTMLElement>('.quality-btn')]
        .map((b) => parseFloat(b.dataset.quality ?? ''))
        .filter((n) => !Number.isNaN(n));
    const minQ = all.length ? Math.min(...all) : activeQ;
    return activeQ > minQ;
}

document.addEventListener('DOMContentLoaded', () => {
    document.addEventListener('click', function (e) {
        const modal = document.getElementById('exportModal');
        if (modal && e.target === modal) closeExportModal();
    });
    _marcarCalidad(leerAjuste(AJUSTE_CALIDAD_POSTAL));
    observarAjuste(AJUSTE_CALIDAD_POSTAL, _marcarCalidad);
});

// IMPRESIÓN NATIVA (Ctrl+P): ajustar el papel al tamaño/orientación del folio.
// Con @page { size: auto } el navegador usa A4 vertical por defecto, así que un
// diseño A4/A5 landscape salía pequeño en una esquina con medio folio en blanco.
// Antes de imprimir, fijamos @page con el size+orientation reales del idioma activo.
function applyPrintPageSize() {
    let style = document.getElementById('postal-print-page-size');
    if (!style) {
        style = document.createElement('style');
        style.id = 'postal-print-page-size';
        document.head.appendChild(style);
    }
    let size = 'a5';
    let orientation = 'portrait';
    try {
        const lang = (typeof currentLanguage !== 'undefined' ? currentLanguage : 'es').toUpperCase();
        const c = (typeof CONFIG !== 'undefined' ? CONFIG[lang] : undefined) as PostalLangConfig | undefined;
        const page: Partial<PostalPage> = (c && c.page) || {};
        if (page.size) size = page.size;
        if (page.orientation) orientation = page.orientation;
    } catch (_e) {
        /* noop: usamos A5 vertical por defecto */
    }
    const sizeKw = String(size).toLowerCase() === 'a4' ? 'A4' : 'A5';
    const orientKw = orientation === 'landscape' ? 'landscape' : 'portrait';
    // El <style> se inserta después de postal-print.css, así que su @page gana al `size: auto`.
    style.textContent = `@media print { @page { size: ${sizeKw} ${orientKw}; margin: 0; } }`;
}

if (typeof window !== 'undefined') {
    window.addEventListener('beforeprint', applyPrintPageSize);
}

// Sin watchdog, un toJpeg que no resuelve deja is-exporting pegado y el editor sin repintar hasta recargar.
const EXPORT_WATCHDOG_MS = 60_000;
const exportGuard = createExportGuard({
    timeoutMs: EXPORT_WATCHDOG_MS,
    onTimeout: () => {
        postalLogger.warn(
            `Export watchdog: UI desbloqueada tras ${EXPORT_WATCHDOG_MS / 1000} s; la captura sigue en curso.`
        );
        _clearExportButtons();
        showToast(t('exportErrorTimeout'), 'warning', 8000);
    },
});

// Solo el export más reciente devuelve la UI: si no, uno que acaba tarde apagaría el watchdog del siguiente.
let _exportRun = 0;
let _latestExportLive = false;
// Un export relevado no devuelve sus <img> hasta que acabe el vigente: este se saltó las que ya eran data:.
const _pendingRestores: { run: number; restore: () => void }[] = [];

function _beginExport() {
    _latestExportLive = true;
    exportGuard.start();
    return { run: ++_exportRun, opening: _exportModalOpening() };
}

function _finishExport(run: number, originals: ImgOriginal[], swapped: SwapEntry[]) {
    _pendingRestores.push({
        run,
        restore: () => {
            restoreOriginalImages(originals);
            restoreResolution(swapped);
        },
    });
    if (run !== _exportRun && _latestExportLive) return;
    if (run === _exportRun) _latestExportLive = false;
    // Del más nuevo al más viejo: cada uno guardó como original lo que le había dejado el anterior.
    _pendingRestores
        .sort((a, b) => b.run - a.run)
        .splice(0)
        .forEach((p) => p.restore());
    _endExport(run);
}

function _endExport(run: number) {
    if (run !== _exportRun) return;
    exportGuard.end();
    _clearExportButtons();
}

function _closeModalAfterExport(run: number, opening: number) {
    if (run === _exportRun && opening !== -1 && _exportModalOpening() === opening) closeExportModal();
}

function _busySpan(className: string, text: string) {
    const span = document.createElement('span');
    span.className = className;
    span.dataset.exportBusy = '';
    span.textContent = text;
    return span;
}

// Se oculta el rótulo en vez de guardar su innerHTML: relanzar tras el watchdog guardaba «Generando…» como original.
function _markExportButtonBusy(btn: HTMLElement | null) {
    if (!btn || btn.hasAttribute('aria-busy')) return;
    for (const child of Array.from(btn.children) as HTMLElement[]) {
        if (child.hidden) continue;
        child.hidden = true;
        child.dataset.exportHid = '';
    }
    btn.append(_busySpan('icon', '⏳'), _busySpan('text', t('exportBusy')), _busySpan('subtext', t('exportBusySub')));
    btn.setAttribute('aria-busy', 'true');
}

function _clearExportButtons() {
    document.querySelectorAll<HTMLElement>('.export-option-btn[aria-busy]').forEach((btn) => {
        btn.querySelectorAll('[data-export-busy]').forEach((node) => node.remove());
        btn.querySelectorAll<HTMLElement>(':scope > [data-export-hid]').forEach((child) => {
            child.hidden = false;
            delete child.dataset.exportHid;
        });
        btn.removeAttribute('aria-busy');
    });
}

export async function exportToImage() {
    const { run, opening } = _beginExport();
    // currentLanguage debe venir de postal-core.js (variable global)
    const langUpper = currentLanguage.toUpperCase();
    const element = document.getElementById('page' + langUpper);

    if (!element) {
        _finishExport(run, [], []);
        return;
    }

    _markExportButtonBusy(document.querySelector<HTMLElement>('.export-option-btn[data-action="export-image"]'));

    const pixelRatio = getSelectedQuality();

    // ⚠️ Solo al clon (`style`), nunca al folio en pantalla: sin el reset, su scale() deja banda blanca en la captura
    const captureCloneStyle = {
        transform: 'none',
        transformOrigin: 'top left',
        margin: '0',
        marginBottom: '0',
        boxShadow: 'none',
    };

    const computedBg = window.getComputedStyle(element).backgroundColor;
    const bgColor = computedBg && computedBg !== 'rgba(0, 0, 0, 0)' ? computedBg : '#ffffff';

    // ⚠️ offsetWidth/Height ignoran el transform: scale, así que esto es el tamaño completo
    const exactWidth = element.offsetWidth;
    const exactHeight = element.offsetHeight;

    // Pre-convertir imágenes cross-origin a base64 (evita CORS)
    let originalImages: ImgOriginal[] = [];
    let swappedImages: SwapEntry[] = [];

    try {
        // Asegurar que TODAS las fuentes estén cargadas antes de capturar
        await ensureFontsLoaded(element);

        // 1. ELEVAR RESOLUCIÓN: Cambiar Web -> Full temporalmente (solo Media/Alta).
        //    En la opción más baja usamos la imagen Web ya cargada → export rápido.
        swappedImages = shouldSwapToFull() ? await swapToFullResolution(element) : [];

        // Convertir imágenes a data URIs antes de la captura
        const result = await convertImagesToDataURIs(element);
        originalImages = result.originals;

        if (!result.corsOk) {
            showToast(t('exportErrorCors'), 'error', 8000);
            postalLogger.error(
                '🔧 Una imagen viene de otro servidor y no deja leerla (CORS):\n' +
                    'ese servidor tiene que permitir GET desde esta app, por ejemplo con esta política:\n\n' +
                    JSON.stringify(
                        [
                            {
                                AllowedOrigins: ['*'],
                                AllowedMethods: ['GET', 'HEAD'],
                                AllowedHeaders: ['*'],
                                MaxAgeSeconds: 86400,
                            },
                        ],
                        null,
                        2
                    )
            );
            return;
        }

        const fontEmbedCSS = await generateFontEmbedCSS(element);

        const captureOptions: Record<string, unknown> = {
            quality: 1.0,
            backgroundColor: bgColor,
            pixelRatio: pixelRatio,
            width: exactWidth,
            height: exactHeight,
            style: captureCloneStyle, // reset de escala SOLO en el clon (no mueve la pantalla)
            skipFonts: false,
            preferredFontFormat: 'woff2',
            imagePlaceholder: TRANSPARENT_PIXEL,
            filter: excludeNonVisualNodes(element),
        };

        if (fontEmbedCSS) {
            captureOptions.fontEmbedCSS = fontEmbedCSS;
        }

        const dataUrl = await toJpeg(element, captureOptions);

        // Blob URL y nunca `link.href = dataUrl`: un data: de varios MB falla a ratos en Chromium (anti-regresión 10).
        const blob = dataUrlToBlob(dataUrl);
        await shareOrDownload(blob, `postal-${currentLanguage}-${Date.now()}.jpg`, 'image/jpeg', {
            logger: postalLogger,
        });

        _closeModalAfterExport(run, opening);
    } catch (err) {
        postalLogger.error('Error exportando imagen:', err);
        showToast(t('exportErrorImage'), 'error', 5000);
    } finally {
        _finishExport(run, originalImages, swappedImages);
    }
}

export async function exportToPDF() {
    const { run, opening } = _beginExport();
    const langUpper = currentLanguage.toUpperCase();
    const element = document.getElementById('page' + langUpper);

    if (!element) {
        _finishExport(run, [], []);
        return;
    }

    _markExportButtonBusy(document.querySelector<HTMLElement>('.export-option-btn[data-action="export-pdf"]'));

    const pixelRatio = getSelectedQuality();

    const isA4 = element.classList.contains('a4');
    const isLandscape = element.classList.contains('landscape');

    // ⚠️ Solo al clon (`style`), nunca al folio en pantalla: sin el reset, su scale() deja banda blanca en la captura
    const captureCloneStyle = {
        transform: 'none',
        transformOrigin: 'top left',
        margin: '0',
        marginBottom: '0',
        boxShadow: 'none',
    };

    const computedBg = window.getComputedStyle(element).backgroundColor;
    const bgColor = computedBg && computedBg !== 'rgba(0, 0, 0, 0)' ? computedBg : '#ffffff';

    // ⚠️ offsetWidth/Height ignoran el transform: scale, así que esto es el tamaño completo
    const exactWidth = element.offsetWidth;
    const exactHeight = element.offsetHeight;

    // Pre-convertir imágenes cross-origin a base64 (evita CORS)
    let originalImages: ImgOriginal[] = [];
    let swappedImages: SwapEntry[] = [];

    try {
        await ensureFontsLoaded(element);

        // 1. ELEVAR RESOLUCIÓN: Cambiar Web -> Full temporalmente (solo Media/Alta).
        //    En la opción más baja usamos la imagen Web ya cargada → export rápido.
        swappedImages = shouldSwapToFull() ? await swapToFullResolution(element) : [];

        // Convertir imágenes a data URIs antes de la captura
        const result = await convertImagesToDataURIs(element);
        originalImages = result.originals;

        if (!result.corsOk) {
            showToast(t('exportErrorCors'), 'error', 8000);
            postalLogger.error(
                '🔧 Una imagen viene de otro servidor y no deja leerla (CORS):\n' +
                    'ese servidor tiene que permitir GET desde esta app, por ejemplo con esta política:\n\n' +
                    JSON.stringify(
                        [
                            {
                                AllowedOrigins: ['*'],
                                AllowedMethods: ['GET', 'HEAD'],
                                AllowedHeaders: ['*'],
                                MaxAgeSeconds: 86400,
                            },
                        ],
                        null,
                        2
                    )
            );
            return;
        }

        const fontEmbedCSS = await generateFontEmbedCSS(element);

        const captureOptions: Record<string, unknown> = {
            quality: 1.0, // Calidad JPG 100%
            backgroundColor: bgColor,
            pixelRatio: pixelRatio,
            width: exactWidth,
            height: exactHeight,
            style: captureCloneStyle, // reset de escala SOLO en el clon (no mueve la pantalla)
            skipFonts: false,
            preferredFontFormat: 'woff2',
            imagePlaceholder: TRANSPARENT_PIXEL,
            filter: excludeNonVisualNodes(element),
        };

        if (fontEmbedCSS) {
            captureOptions.fontEmbedCSS = fontEmbedCSS;
        }

        const dataUrl = await toJpeg(element, captureOptions);

        const format = isA4 ? 'a4' : 'a5';
        const orientation = isLandscape ? 'l' : 'p';

        if (!window.jspdf) {
            postalLogger.error('jsPDF no cargado');
            showToast(t('exportErrorPdfLib'), 'error', 5000);
            return;
        }

        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF({
            orientation: orientation,
            unit: 'mm',
            format: format,
            compress: true,
        });

        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = pdf.internal.pageSize.getHeight();

        pdf.addImage(dataUrl, 'JPEG', 0, 0, pdfWidth, pdfHeight, undefined, 'FAST');
        pdf.save(`postal-${currentLanguage}-${Date.now()}.pdf`);

        _closeModalAfterExport(run, opening);
    } catch (err) {
        postalLogger.error('Error exportando PDF:', err);
        showToast(t('exportErrorPdf'), 'error', 5000);
    } finally {
        _finishExport(run, originalImages, swappedImages);
    }
}
