// @ts-check
import { test, expect } from '@playwright/test';

/**
 * Tests E2E — Postal Editor
 *
 * Red de seguridad previa a la Fase B de TypeScript (Roadmap #5). Cubre los
 * specs prioritarios del ROADMAP:
 *   - Carga sin errores de consola ni de red
 *   - Guardar / Cancelar de paneles (Config) + persistencia tras recarga
 *   - Aplicar plantilla y guardar (persiste, no rompe)
 *   - Guardar / cargar / compartir postal por código (#3): roundtrip,
 *     códigos manipulados, saneado XSS y __proto__, store "Mis postales"
 *   - Deshacer / Rehacer (#4): Ctrl+Z / Ctrl+Y y botones ↶/↷
 *   - Saneado de pegado (#1): sanitizeRichText endurecido
 *   - i18n de los botones nuevos (tooltips ES/JA)
 */

const POSTAL_URL = '/';
const LS_CONFIG_KEY = 'postalAppConfig';

// «No, nunca» de fábrica en la suite: ningún test manda textos a MyMemory sin quererlo, ni se topa
// con el diálogo del permiso. Los de traducción lo cambian con su propio addInitScript, que corre después.
test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
        try {
            localStorage.setItem('postal-translation-consent', 'denied');
        } catch {
            /* sin almacenamiento, la app pregunta */
        }
    });
});

// ─── Helpers

/** Captura errores de consola y requests fallidas. */
function setupGuards(/** @type {import('@playwright/test').Page} */ page) {
    /** @type {string[]} */
    const consoleErrors = [];
    /** @type {string[]} */
    const failedRequests = [];

    page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('requestfailed', (request) => {
        if (request.failure()?.errorText?.includes('aborted')) return;
        failedRequests.push(request.url());
    });

    return { consoleErrors, failedRequests };
}

/** Skip helper para tests que requieren teclado físico. */
function skipMobile(/** @type {import('@playwright/test').TestInfo} */ testInfo, reason = 'desktop only') {
    test.skip(testInfo.project.name === 'Mobile Safari', reason);
}

/** Espera a que el editor esté listo (init completado → body.page-ready + página ES). */
async function waitForPostalReady(/** @type {import('@playwright/test').Page} */ page) {
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('body')).toHaveClass(/ready/);
    await expect(page.locator('#pageES')).toBeVisible();
}

// Acceso a los módulos ESM VIVOS del editor (postal ya no expone mirrors en window.*):
// dentro de page.evaluate se importa la URL EXACTA que cargó la app, leída de
// performance.getEntriesByType('resource'). OJO: no vale la ruta a pelo — si el dev server
// lleva HMR acumulado, Vite sirve los módulos de la app con `?t=<timestamp>` y un import
// sin query crearía una SEGUNDA instancia del módulo (CONFIG virgen, estado desincronizado).

/** Lee el marginTop ES persistido en localStorage (null si aún no se ha guardado). */
async function storedMarginTop(/** @type {import('@playwright/test').Page} */ page) {
    return page.evaluate((key) => {
        const s = localStorage.getItem(key);
        if (!s) return null;
        try {
            return Number(JSON.parse(s).ES.page.marginTop);
        } catch {
            return null;
        }
    }, LS_CONFIG_KEY);
}

/** Textos del `t` vivo del editor en el idioma activo: los tests no dependen de la redacción. */
async function postalTexts(/** @type {import('@playwright/test').Page} */ page, /** @type {string[]} */ keys) {
    return page.evaluate(async (claves) => {
        const { t } = await import(
            performance
                .getEntriesByType('resource')
                .map((r) => r.name)
                .find((u) => u.includes('/js/postal-i18n.ts')) || '/js/postal-i18n.ts'
        );
        return /** @type {Record<string, string>} */ (Object.fromEntries(claves.map((k) => [k, t(k)])));
    }, keys);
}

async function removeRemoteImages(/** @type {import('@playwright/test').Page} */ page, folioId = 'pageES') {
    await page.evaluate((id) => {
        const folio = document.getElementById(id);
        folio?.querySelectorAll('img').forEach((img) => {
            const src = img.getAttribute('src') || '';
            if (src && !src.startsWith('data:') && !src.startsWith(location.origin)) img.remove();
        });
    }, folioId);
}

/**
 * Pulsa un botón de la toolbar. En móvil (≤728px) Config/Textos/Mis Postales/Descargar
 * viven agrupados en el sheet "⋯ Más". Con un sheet abierto la bottom bar
 * ENTERA está oculta (T2, body.edt-sheet-open — panel-sheet.css): hay que cerrar el
 * sheet actual (Escape ≡ cambiar de panel: cierra con restore del draft) para recuperar
 * la barra antes de pulsar o de abrir "Más".
 */
async function clickToolbarAction(
    /** @type {import('@playwright/test').Page} */ page,
    /** @type {string} */ btnId,
    /** @type {string} */ masSelector
) {
    // Decidir por BREAKPOINT, no por visibilidad instantánea: en desktop la toolbar se
    // oculta mientras hay un panel abierto (body.postal-panel-open) y un isVisible()
    // durante esa transición desviaba al camino "Más", que en desktop no existe.
    const isMobile = await page.evaluate(() => window.matchMedia('(max-width: 728px)').matches);
    const btn = page.locator(btnId);
    if (!isMobile) {
        await btn.click(); // auto-wait de Playwright: espera a que la toolbar reaparezca
        return;
    }
    // T2: si hay un sheet abierto y el botón no se ve, cerrar el sheet para recuperar la barra.
    const sheetOpen = await page.evaluate(() => document.body.classList.contains('edt-sheet-open'));
    if (sheetOpen) {
        await page.keyboard.press('Escape');
        await expect(page.locator('body')).not.toHaveClass(/edt-sheet-open/);
    }
    // La barra tiene que estar PINTADA antes de decidir (asegura que el DOM del toolbar y del
    // sheet "Más" ya están renderizados).
    await expect(page.locator('#postalToolbar')).toBeVisible();

    // Decidir barra-vs-Más por una señal ESTABLE, no por `isVisible()`.
    //
    // ⚠️ Historia: el `if (await
    // btn.isVisible())` de antes era un chequeo INSTANTÁNEO. En el DOM, un botón de la barra
    // (#btnLang, display:flex) y uno desbordado al "Más" (display:none) son indistinguibles
    // para isVisible() salvo por el TIEMPO. Al cerrar un panel bajo carga, la barra re-renderiza
    // y #btnLang parpadea a display:none unos ms; si el isVisible() caía en esa ventana, devolvía
    // false → rama "Más" → busca una fila `toggle-language` que NO existe (el idioma vive en la
    // barra) → timeout intermitente. Reproducido de forma determinista ocultando #btnLang 150ms.
    //
    // La señal fiable son las FILAS del sheet "Más", que están en el DOM aunque esté cerrado: si
    // el `masSelector` tiene fila ahí, el botón está desbordado; si no, está en la barra. Es
    // estructural (no depende del instante), y para la rama de barra el `click()` ya auto-espera,
    // así que sobrevive al re-render sin coste alguno para los botones desbordados.
    const inMasSheet = (await page.locator(`#postal-panel-mas ${masSelector}`).count()) > 0;
    if (!inMasSheet) {
        await btn.click(); // en la barra; el auto-wait del click absorbe el re-render transitorio
        return;
    }
    // Botón agrupado: abrir el sheet "Más" y pulsar la fila equivalente.
    const sheet = page.locator('#postal-panel-mas');
    await page.locator('#btnMas').click();
    await expect(sheet).toHaveClass(/is-active/);
    await page.locator(`#postal-panel-mas ${masSelector}`).click();
}

/**
 * Espera a que el sheet termine su transición de entrada (translateY(18px)→0, 0.2s):
 * medir boundingBox en mitad de la transición desvía el borde inferior unos px.
 */
async function waitSheetSettled(/** @type {import('@playwright/test').Locator} */ panel) {
    await expect
        .poll(() => panel.evaluate((el) => getComputedStyle(el).transform))
        .toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
}

/**
 * Abre el panel Config y devuelve el input de margen superior ES visible
 * (expande el acordeón de Márgenes si está colapsado).
 */
async function openConfigMarginInput(/** @type {import('@playwright/test').Page} */ page) {
    await clickToolbarAction(page, '#btnConfig', '[data-action="toggle-panel"][data-panel="config"]');
    await expect(page.locator('#postal-panel-config')).toHaveClass(/is-active/);
    const marginsSection = page.locator('#designMarginsES');
    if (await marginsSection.evaluate((el) => el.classList.contains('is-collapsed'))) {
        await marginsSection.locator('.postal-panel-header').click();
    }
    const input = page.locator('#marginTopInputES');
    await expect(input).toBeVisible();
    return input;
}

/**
 * Abre el panel Plantillas y fija una orientación EXPLÍCITA (el default difiere por
 * dispositivo: móvil=vertical, escritorio=horizontal — postal-ui.js).
 */
async function openTemplatesPanel(/** @type {import('@playwright/test').Page} */ page, orientation = 'horizontal') {
    await page.locator('#btnPlantillas').click(); // en la barra tanto en desktop como en móvil
    await expect(page.locator('#postal-panel-plantillas')).toHaveClass(/is-active/);
    // Orientación = flip-toggle (is-active ⇔ vertical). Clic solo si hay que cambiar de estado.
    const toggle = page.locator('#tplOrientToggle');
    const wantVertical = orientation === 'vertical';
    const isVertical = await toggle.evaluate((el) => el.classList.contains('is-active'));
    if (isVertical !== wantVertical) await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', wantVertical ? 'true' : 'false');
}

/** Lee de la definición REAL de una plantilla los valores que los tests esperan (anti-drift:
 *  las plantillas se editan a mano — no hardcodear datos del catálogo). */
async function readTemplateDef(/** @type {import('@playwright/test').Page} */ page, /** @type {string} */ tplId) {
    return page.evaluate((id) => {
        const tpl = /** @type {any} */ (window).POSTAL_TEMPLATES?.ES?.[id];
        if (!tpl) return null;
        const title = (tpl.sections || []).find((s) => s && s.type === 'title');
        return {
            marginLeft: tpl.page?.marginLeft,
            titleColor: tpl.colors?.title,
            titleText: title ? String(title.content) : null,
        };
    }, tplId);
}

// ── Utilidades para FORJAR códigos PCU2 hostiles desde el test (sin navegador):
//    mismo formato que postal-share-code.js (base64url + checksum djb2/base36).
function djb2base36(/** @type {string} */ str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
    return h.toString(36);
}
function b64url(/** @type {string} */ str) {
    return Buffer.from(str, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function craftCode(/** @type {string} */ json) {
    const b = b64url(json);
    return 'PCU2.' + b + '.' + djb2base36(b);
}

// ─── Carga inicial

test.describe('Postal — Carga inicial', () => {
    test('carga sin errores de consola ni requests fallidas', async ({ page }) => {
        const guards = setupGuards(page);
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        await expect(page.locator('#postalToolbar')).toBeVisible();
        expect(guards.consoleErrors).toEqual([]);
        expect(guards.failedRequests).toEqual([]);
    });

    test('la toolbar incluye Deshacer/Rehacer deshabilitados al arrancar', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        await expect(page.locator('#btnUndo')).toBeDisabled();
        await expect(page.locator('#btnRedo')).toBeDisabled();
    });

    test('el chevron de los acordeones rota al plegar (collapsible-section.css linkado)', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        await page.locator('#btnGallery').click();
        await expect(page.locator('#designGalleryPanel')).toHaveClass(/active|is-active/);

        // La rotación vive en el SVG de dentro (collapsible-section.css). Sin el CSS
        // compartido, el computed transform es 'none'. Esta aserción es la que ancla
        // el <link> y vale en cualquier viewport.
        const svg = page.locator('#designGalleryCapasSection .postal-acc__chevron svg');
        const desplegado = await svg.evaluate((el) => getComputedStyle(el).transform);
        expect(desplegado, 'transform=none ⇒ collapsible-section.css no está linkado').not.toBe('none');

        // El plegado por clic se comprueba solo en escritorio: en el bottom-sheet móvil
        // el asa de arrastre se lleva el gesto sobre la cabecera de sección.
        if (test.info().project.name === 'Mobile Safari') return;
        await page.locator('#designGalleryCapasSection .postal-acc__header').click();
        await expect(page.locator('#designGalleryCapasSection')).toHaveClass(/is-collapsed/);
        await expect.poll(async () => svg.evaluate((el) => getComputedStyle(el).transform)).not.toBe(desplegado);
    });
});

// ─── Guardar / Cancelar de panel + persistencia (base del undo) ─

test.describe('Postal — Panel Config: Guardar / Cancelar / persistencia', () => {
    test('Guardar persiste el cambio en localStorage y sobrevive a la recarga', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        const input = await openConfigMarginInput(page);
        const initial = Number(await input.inputValue());
        const target = initial + 5;

        await input.fill(String(target));
        await page.locator('#postal-panel-config [data-action="save-config"]').click();
        await expect(page.locator('#postal-panel-config')).not.toHaveClass(/is-active/);

        await expect.poll(() => storedMarginTop(page)).toBe(target);

        // Recarga: el estado rehidratado mantiene el valor y el input lo refleja
        await page.reload();
        await waitForPostalReady(page);
        const inputAfter = await openConfigMarginInput(page);
        expect(Number(await inputAfter.inputValue())).toBe(target);
    });

    test('Cancelar revierte el draft (el input vuelve al valor de apertura)', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        const input = await openConfigMarginInput(page);
        const initial = Number(await input.inputValue());

        await input.fill(String(initial + 7));
        await page.locator('#postal-panel-config [data-action="cancel-config"]').click();
        await expect(page.locator('#postal-panel-config')).not.toHaveClass(/is-active/);

        // Reabrir: el snapshot global restauró el valor de apertura
        const inputAfter = await openConfigMarginInput(page);
        expect(Number(await inputAfter.inputValue())).toBe(initial);
    });

    test('click-fuera NO cierra el panel; Escape sí, restaurando el draft', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        // Cerrar revierte el draft: un clic accidental fuera no debe perder los
        // cambios en silencio.
        const input = await openConfigMarginInput(page);
        const initial = Number(await input.inputValue());
        await input.fill(String(initial + 7));

        // Click sobre la postal visible (fuera del panel) → el panel SIGUE abierto
        // (#pageES: .page.first() era #pageJA, oculto en modo ES)
        await page.locator('#pageES').click({ position: { x: 10, y: 10 } });
        await expect(page.locator('#postal-panel-config')).toHaveClass(/is-active/);

        // Escape → cierra Y restaura el snapshot (≡ Cancelar)
        await page.keyboard.press('Escape');
        await expect(page.locator('#postal-panel-config')).not.toHaveClass(/is-active/);
        const inputAfter = await openConfigMarginInput(page);
        expect(Number(await inputAfter.inputValue())).toBe(initial);
    });
});

// ─── Roadmap #4 — Deshacer / Rehacer

test.describe('Postal — Deshacer/Rehacer (Roadmap #4)', () => {
    test('Ctrl+Z revierte un cambio guardado y Ctrl+Y lo rehace', async ({ page }, testInfo) => {
        skipMobile(testInfo, 'Sin teclado físico en mobile');
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        const input = await openConfigMarginInput(page);
        const initial = Number(await input.inputValue());
        const target = initial + 5;

        await input.fill(String(target));
        await page.locator('#postal-panel-config [data-action="save-config"]').click();
        await expect(page.locator('#postal-panel-config')).not.toHaveClass(/is-active/);
        await expect.poll(() => storedMarginTop(page)).toBe(target);
        await expect(page.locator('#btnUndo')).toBeEnabled();

        await page.keyboard.press('Control+z');
        await expect.poll(() => storedMarginTop(page)).toBe(initial);
        await expect(page.locator('#btnRedo')).toBeEnabled();

        await page.keyboard.press('Control+y');
        await expect.poll(() => storedMarginTop(page)).toBe(target);
    });

    test('Ctrl+Shift+Z también rehace', async ({ page }, testInfo) => {
        skipMobile(testInfo, 'Sin teclado físico en mobile');
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        const input = await openConfigMarginInput(page);
        const initial = Number(await input.inputValue());
        const target = initial + 3;

        await input.fill(String(target));
        await page.locator('#postal-panel-config [data-action="save-config"]').click();
        await expect(page.locator('#postal-panel-config')).not.toHaveClass(/is-active/);

        await page.keyboard.press('Control+z');
        await expect.poll(() => storedMarginTop(page)).toBe(initial);
        await page.keyboard.press('Control+Shift+z');
        await expect.poll(() => storedMarginTop(page)).toBe(target);
    });

    test('los botones ↶/↷ de la toolbar deshacen y rehacen (funciona también en mobile)', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        const input = await openConfigMarginInput(page);
        const initial = Number(await input.inputValue());
        const target = initial + 4;

        await input.fill(String(target));
        await page.locator('#postal-panel-config [data-action="save-config"]').click();
        await expect(page.locator('#postal-panel-config')).not.toHaveClass(/is-active/);

        const btnUndo = page.locator('#btnUndo');
        const btnRedo = page.locator('#btnRedo');

        await expect(btnUndo).toBeEnabled();
        await btnUndo.click();
        await expect.poll(() => storedMarginTop(page)).toBe(initial);
        await expect(btnUndo).toBeDisabled();

        await expect(btnRedo).toBeEnabled();
        await btnRedo.click();
        await expect.poll(() => storedMarginTop(page)).toBe(target);
        await expect(btnRedo).toBeDisabled();
    });

    test('deshacer una edición de texto guardada repinta el contenido de la postal', async ({ page }, testInfo) => {
        skipMobile(testInfo, 'Sin teclado físico en mobile');
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        // Entrar en edición de texto (panel Textos + contenteditable)
        await page.locator('#btnTextos').click();
        await expect(page.locator('#postal-panel-texto')).toHaveClass(/is-active/);
        const title = page.locator('#pageES [contenteditable="true"]').first();
        await expect(title).toBeVisible();
        const originalText = (await title.innerText()).trim();

        await title.fill('TEXTO-UNDO-E2E');
        await page.locator('#postal-panel-texto [data-action="save-direct-edit"]').click();
        await expect(page.locator('#pageES')).toContainText('TEXTO-UNDO-E2E');

        // Ctrl+Z (fuera de edición): el texto en PANTALLA debe revertirse, no solo CONFIG
        await page.keyboard.press('Control+z');
        await expect(page.locator('#pageES')).not.toContainText('TEXTO-UNDO-E2E');
        await expect(page.locator('#pageES')).toContainText(originalText);

        // Ctrl+Y lo rehace también en pantalla
        await page.keyboard.press('Control+y');
        await expect(page.locator('#pageES')).toContainText('TEXTO-UNDO-E2E');
    });

    test('tras deshacer, la edición de texto sigue funcionando (regresión re-render)', async ({ page }, testInfo) => {
        // La edición de texto inline es DESKTOP-ONLY en móvil: la fila Textos del sheet Más es
        // "solo escritorio" (data-action="desktop-only", index.html) y no abre el panel Textos.
        skipMobile(testInfo, 'edición de texto inline desktop-only en móvil');
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        // Provocar un re-render completo: cambio guardado + deshacer (botón ↶)
        const input = await openConfigMarginInput(page);
        const initial = Number(await input.inputValue());
        await input.fill(String(initial + 6));
        await page.locator('#postal-panel-config [data-action="save-config"]').click();
        await expect(page.locator('#postal-panel-config')).not.toHaveClass(/is-active/);
        await page.locator('#btnUndo').click();
        await expect.poll(() => storedMarginTop(page)).toBe(initial);

        // Entrar a Textos: las secciones deben seguir siendo editables (bug: los nodos
        // reconstruidos por renderPostalContent quedaban sin [contenteditable] si no se
        // re-llamaba a initDirectTextEditing)
        await clickToolbarAction(page, '#btnTextos', '[data-action="open-text-edit"]');
        await expect(page.locator('#postal-panel-texto')).toHaveClass(/is-active/);
        const title = page.locator('#pageES [contenteditable="true"]').first();
        await expect(title).toBeVisible();
        await title.fill('EDITABLE-TRAS-UNDO');
        await expect(page.locator('#pageES')).toContainText('EDITABLE-TRAS-UNDO');
    });

    test('un guardado derivado (absorbHistory, como la auto-traducción) no crea entrada extra de deshacer', async ({
        page,
    }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        // Commit normal del usuario (crea la única entrada de undo)
        const input = await openConfigMarginInput(page);
        const initial = Number(await input.inputValue());
        await input.fill(String(initial + 5));
        await page.locator('#postal-panel-config [data-action="save-config"]').click();
        await expect(page.locator('#postal-panel-config')).not.toHaveClass(/is-active/);

        // Commit DERIVADO (mismo mecanismo que usa postal-translation.js tras traducir):
        // muta el CONFIG vivo y persiste con absorbHistory → debe absorberse en el commit
        // anterior. OJO: getPersistableConfig() DEEP-CLONA ES/JA (postal-config.js), NO
        // devuelve referencias → hay que empujar el cambio al CONFIG vivo con applyFullConfig
        // antes de guardar (postal-translation.js muta el CONFIG vivo directamente).
        await page.evaluate(async () => {
            // Los módulos ESM vivos de la app (misma instancia en Vite dev — sin mirrors window.*)
            const config = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-config.ts')) || '/js/postal-config.ts'
            );
            const ui = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-ui.ts')) || '/js/postal-ui.ts'
            );
            const cfg = /** @type {any} */ (config.getPersistableConfig()); // clon serializable (ES/JA deep-clone)
            cfg.ES.page.marginTop = Number(cfg.ES.page.marginTop) + 4;
            ui.applyFullConfig(cfg); // empuja al CONFIG VIVO + re-render, sin registrar historial
            config.savePostalConfigToStorage({ absorbHistory: true });
        });
        await expect.poll(() => storedMarginTop(page)).toBe(initial + 9);

        // UN solo deshacer vuelve al estado inicial (la absorción no añadió paso)…
        await page.locator('#btnUndo').click();
        await expect.poll(() => storedMarginTop(page)).toBe(initial);
        await expect(page.locator('#btnUndo')).toBeDisabled();

        // …y rehacer restaura el estado absorbido completo
        await page.locator('#btnRedo').click();
        await expect.poll(() => storedMarginTop(page)).toBe(initial + 9);
    });

    test('varios guardados → varios pasos de undo (paso a paso)', async ({ page }, testInfo) => {
        skipMobile(testInfo, 'Sin teclado físico en mobile');
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        const input = await openConfigMarginInput(page);
        const initial = Number(await input.inputValue());

        // Dos commits consecutivos (reabriendo el panel entre ambos)
        await input.fill(String(initial + 2));
        await page.locator('#postal-panel-config [data-action="save-config"]').click();
        await expect(page.locator('#postal-panel-config')).not.toHaveClass(/is-active/);

        const input2 = await openConfigMarginInput(page);
        await input2.fill(String(initial + 9));
        await page.locator('#postal-panel-config [data-action="save-config"]').click();
        await expect(page.locator('#postal-panel-config')).not.toHaveClass(/is-active/);
        await expect.poll(() => storedMarginTop(page)).toBe(initial + 9);

        await page.keyboard.press('Control+z');
        await expect.poll(() => storedMarginTop(page)).toBe(initial + 2);
        await page.keyboard.press('Control+z');
        await expect.poll(() => storedMarginTop(page)).toBe(initial);
    });
});

// ─── Plantillas: aplicar + guardar (con capas sincronizadas) ────

test.describe('Postal — Plantillas', () => {
    test('aplicar una plantilla y Guardar persiste sin errores de consola', async ({ page }) => {
        const guards = setupGuards(page);
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        // openTemplatesPanel fija orientación horizontal explícita: el default difiere por
        // dispositivo (móvil=vertical) y .first() del DOM (grupo horizontal) quedaría oculto.
        await openTemplatesPanel(page);

        // Primera card VISIBLE (respeta el filtro de orientación; :visible es cinturón-y-tirantes)
        const card = page.locator('[data-action="apply-template"]:visible').first();
        await expect(card).toBeVisible();
        await card.click();

        await page.locator('[data-action="save-templates"]').click();
        await expect(page.locator('#postal-panel-plantillas')).not.toHaveClass(/is-active/);

        // Persistido (incluida la capa activa, que la plantilla puede cambiar)
        await expect
            .poll(() =>
                page.evaluate((key) => {
                    const s = localStorage.getItem(key);
                    if (!s) return null;
                    try {
                        return JSON.parse(s).currentGallery;
                    } catch {
                        return null;
                    }
                }, LS_CONFIG_KEY)
            )
            .not.toBeNull();

        await expect(page.locator('#pageES')).toBeVisible();
        expect(guards.consoleErrors).toEqual([]);
    });
});

test.describe('Postal — Plantillas', () => {
    test('cancelar el preview restaura el DOM ES y el CONFIG JA (reversión bilingüe)', async ({ page }) => {
        const guards = setupGuards(page);
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        const readState = () =>
            page.evaluate(async () => {
                const config = await import(
                    performance
                        .getEntriesByType('resource')
                        .map((r) => r.name)
                        .find((u) => u.includes('/js/postal-config.ts')) || '/js/postal-config.ts'
                );
                const cfg = /** @type {any} */ (config.getPersistableConfig());
                return {
                    esText: (document.getElementById('pageES')?.innerText || '').trim(),
                    jaColors: JSON.stringify(cfg.JA.colors),
                    jaFont: cfg.JA.fontFamily,
                    jaMarginLeft: cfg.JA.page.marginLeft,
                    jaFirstSection: cfg.JA.sections[0] && String(cfg.JA.sections[0].content),
                };
            });
        const before = await readState();
        const def = await readTemplateDef(page, 'h-jap-osaka');
        expect(def).not.toBeNull();
        // Blindaje del sentinel: el contenido por defecto no contiene el título de la plantilla
        await expect(page.locator('#pageES')).not.toContainText(String(def?.titleText));

        await openTemplatesPanel(page); // horizontal (h-jap-osaka vive en jap-h)
        const card = page.locator('#postal-panel-plantillas .template-btn[data-tpl="h-jap-osaka"]');
        await expect(card).toBeVisible();
        await card.click();

        // Preview activo: el título de la plantilla está en el DOM ES…
        await expect(page.locator('#pageES')).toContainText(String(def?.titleText));
        // …y la CONFIG JA quedó sembrada desde ES (plantilla solo-ES → márgenes copiados)
        await expect.poll(async () => (await readState()).jaMarginLeft).toBe(def?.marginLeft);

        await page.locator('#postal-panel-plantillas [data-action="cancel-templates"]').click();
        await expect(page.locator('#postal-panel-plantillas')).not.toHaveClass(/is-active/);

        // Reversión BILINGÜE: DOM ES restaurado y CONFIG.JA campo a campo
        await expect(page.locator('#pageES')).not.toContainText(String(def?.titleText));
        const after = await readState();
        expect(after.esText).toBe(before.esText);
        expect(after.jaColors).toBe(before.jaColors);
        expect(after.jaFont).toBe(before.jaFont);
        expect(after.jaMarginLeft).toBe(before.jaMarginLeft);
        expect(after.jaFirstSection).toBe(before.jaFirstSection);
        expect(guards.consoleErrors).toEqual([]);
    });

    test('←/→ con Plantillas abierto navega en preview, resalta y ENFOCA el botón', async ({ page }, testInfo) => {
        skipMobile(testInfo, 'Sin teclado físico en mobile');
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        await openTemplatesPanel(page);

        await page.keyboard.press('ArrowRight');
        const current = page.locator('#postal-panel-plantillas .template-btn.is-current');
        await expect(current).toHaveCount(1);
        await expect(current).toHaveAttribute('aria-current', 'true');
        const firstId = await current.getAttribute('data-tpl');

        // La plantilla quedó APLICADA en preview (global léxico de script clásico)
        await expect
            .poll(() =>
                page.evaluate(
                    async () =>
                        (
                            await import(
                                performance
                                    .getEntriesByType('resource')
                                    .map((r) => r.name)
                                    .find((u) => u.includes('/js/postal-ui.ts')) || '/js/postal-ui.ts'
                            )
                        )._templatePreviewId
                )
            )
            .toBe(firstId);

        // Foco REAL en el botón resaltado (feature a11y: el lector anuncia la plantilla)
        await expect
            .poll(() =>
                page.evaluate(() => {
                    const ae = /** @type {HTMLElement|null} */ (document.activeElement);
                    return ae && ae.dataset ? ae.dataset.tpl || null : null;
                })
            )
            .toBe(firstId);

        // → avanza; ← vuelve (circular)
        await page.keyboard.press('ArrowRight');
        await expect(page.locator('#postal-panel-plantillas .template-btn.is-current')).not.toHaveAttribute(
            'data-tpl',
            String(firstId)
        );
        await page.keyboard.press('ArrowLeft');
        await expect(page.locator('#postal-panel-plantillas .template-btn.is-current')).toHaveAttribute(
            'data-tpl',
            String(firstId)
        );

        // Cierre limpio: cancelar para no dejar preview colgado
        await page.locator('#postal-panel-plantillas [data-action="cancel-templates"]').click();
        await expect(page.locator('#postal-panel-plantillas')).not.toHaveClass(/is-active/);
    });

    test('el toggle de orientación alterna los grupos horizontal/vertical y persiste', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        await page.locator('#btnPlantillas').click();
        await expect(page.locator('#postal-panel-plantillas')).toHaveClass(/is-active/);

        const horiz = page.locator('#postal-panel-plantillas .gallery-group[data-orientation="horizontal"]');
        const vert = page.locator('#postal-panel-plantillas .gallery-group[data-orientation="vertical"]');
        const toggle = page.locator('#tplOrientToggle');

        // Ir a VERTICAL (independiente del default por dispositivo): flip-toggle → is-active
        if (!(await toggle.evaluate((el) => el.classList.contains('is-active')))) await toggle.click();
        await expect(toggle).toHaveAttribute('aria-pressed', 'true');
        for (const el of await horiz.all()) await expect(el).toBeHidden();
        for (const el of await vert.all()) await expect(el).toBeVisible();

        // Volver a HORIZONTAL: el mismo botón conmuta + persistencia de la preferencia
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-pressed', 'false');
        for (const el of await vert.all()) await expect(el).toBeHidden();
        for (const el of await horiz.all()) await expect(el).toBeVisible();
        expect(await page.evaluate(() => localStorage.getItem('postalTemplateOrientation:v1'))).toBe('horizontal');
    });

    test('«qué aplicar» persiste solo el modo: la máscara ya no se escribe en postalTemplateApplyMask:v1', async ({
        page,
    }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        await openTemplatesPanel(page);
        const modeToggle = page.locator('#tplApplyToggle');
        const claves = () =>
            page.evaluate(() => ({
                modo: localStorage.getItem('postalTemplateApplyMode:v1'),
                mascara: localStorage.getItem('postalTemplateApplyMask:v1'),
            }));

        // Contexto limpio: arranca en «Todo». Ida y vuelta, las dos pasan por setTemplateApplyMode.
        await expect(modeToggle).toHaveAttribute('aria-pressed', 'false');
        await modeToggle.click();
        await expect(modeToggle).toHaveAttribute('aria-pressed', 'true');
        expect(await claves()).toEqual({ modo: 'diseno', mascara: null });
        await modeToggle.click();
        await expect(modeToggle).toHaveAttribute('aria-pressed', 'false');
        expect(await claves()).toEqual({ modo: 'todo', mascara: null });

        await page.locator('#postal-panel-plantillas [data-action="cancel-templates"]').click();
        await expect(page.locator('#postal-panel-plantillas')).not.toHaveClass(/is-active/);
    });

    test('la clave huérfana postalTemplateApplyMask:v1 de una visita anterior se borra al arrancar', async ({
        page,
    }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        // La que dejaba un navegador que ya usó el editor: nada la lee, solo se escribía
        await page.evaluate(() =>
            localStorage.setItem(
                'postalTemplateApplyMask:v1',
                JSON.stringify({ config: true, textos: false, diseno: true, galeria: true, editar: false })
            )
        );
        await page.reload();
        await waitForPostalReady(page);
        expect(await page.evaluate(() => localStorage.getItem('postalTemplateApplyMask:v1'))).toBeNull();
    });

    test('el modo "Solo diseño" aplica diseño/config pero conserva el texto del usuario', async ({
        page,
    }, testInfo) => {
        // El panel Textos es desktop-only (la fila del sheet Más lo deshabilita en móvil)
        skipMobile(testInfo, 'panel Textos desktop-only en móvil');
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        const def = await readTemplateDef(page, 'h-jap-osaka');
        expect(def).not.toBeNull();

        // 1) Texto propio guardado (mismo patrón que el test de undo de texto)
        await clickToolbarAction(page, '#btnTextos', '[data-action="open-text-edit"]');
        await expect(page.locator('#postal-panel-texto')).toHaveClass(/is-active/);
        const title = page.locator('#pageES [contenteditable="true"]').first();
        await expect(title).toBeVisible();
        await title.fill('MI-TITULO-E2E');
        await page.locator('#postal-panel-texto [data-action="save-direct-edit"]').click();
        await expect(page.locator('#pageES')).toContainText('MI-TITULO-E2E');

        // 2) Plantillas → modo "Solo diseño" → aplicar h-jap-osaka
        await openTemplatesPanel(page); // horizontal
        // Qué aplicar = flip-toggle (is-active ⇔ "Solo diseño"). Activarlo si no lo está.
        const modeToggle = page.locator('#tplApplyToggle');
        if (!(await modeToggle.evaluate((el) => el.classList.contains('is-active')))) await modeToggle.click();
        await expect(modeToggle).toHaveAttribute('aria-pressed', 'true');
        await page.locator('#postal-panel-plantillas .template-btn[data-tpl="h-jap-osaka"]').click();

        // El TEXTO sobrevive (máscara editar:false y textos:false)…
        await expect(page.locator('#pageES')).toContainText('MI-TITULO-E2E');
        await expect(page.locator('#pageES')).not.toContainText(String(def?.titleText));
        // …pero config y diseño SÍ se aplicaron (valores leídos de la definición real)
        await expect
            .poll(() =>
                page.evaluate(
                    async () =>
                        /** @type {any} */ (
                            (
                                await import(
                                    performance
                                        .getEntriesByType('resource')
                                        .map((r) => r.name)
                                        .find((u) => u.includes('/js/postal-config.ts')) || '/js/postal-config.ts'
                                )
                            ).getPersistableConfig()
                        ).ES.page.marginLeft
                )
            )
            .toBe(def?.marginLeft);
        // Case-insensitive: el editor normaliza los hex a minúsculas al aplicarlos
        await expect
            .poll(() =>
                page.evaluate(async () => {
                    const config = await import(
                        performance
                            .getEntriesByType('resource')
                            .map((r) => r.name)
                            .find((u) => u.includes('/js/postal-config.ts')) || '/js/postal-config.ts'
                    );
                    return String(/** @type {any} */ (config.getPersistableConfig()).ES.colors.title).toLowerCase();
                })
            )
            .toBe(String(def?.titleColor).toLowerCase());

        // 3) Guardar: persiste con el texto intacto
        await page.locator('#postal-panel-plantillas [data-action="save-templates"]').click();
        await expect(page.locator('#postal-panel-plantillas')).not.toHaveClass(/is-active/);
        await expect(page.locator('#pageES')).toContainText('MI-TITULO-E2E');
        await expect
            .poll(() =>
                page.evaluate((key) => {
                    const s = localStorage.getItem(key);
                    return s ? JSON.parse(s).ES.page.marginLeft : null;
                }, LS_CONFIG_KEY)
            )
            .toBe(def?.marginLeft);
    });

    test('al cambiar a japonés las etiquetas del panel Plantillas se traducen (claves tpl_*)', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        // Cambiar a JA con config PRÍSTINA (sin ediciones → sin traducción por red).
        // En móvil "Idioma" vive en el sheet Más; clickToolbarAction lo resuelve.
        await clickToolbarAction(page, '#btnLang', '[data-action="toggle-language"]');
        await expect(page.locator('#pageJA')).toBeVisible();
        // Cerrar el sheet Más si quedó abierto (Escape NO revierte el idioma — B2)
        await page.keyboard.press('Escape');

        await page.locator('#btnPlantillas').click();
        await expect(page.locator('#postal-panel-plantillas')).toHaveClass(/is-active/);

        // Ya traducido: cabecera de grupo (referencia de que translateEditorUI corrió)
        await expect(page.locator('#postal-panel-plantillas [data-i18n="tplGrpNat"]').first()).toHaveText('自然');

        // FEATURE i18n: etiqueta por plantilla en japonés (CJK: puntuación + kana + kanji).
        // El rango empieza en U+3001 (、) para excluir el espacio ideográfico U+3000,
        // que la regla no-irregular-whitespace prohíbe incluso dentro de un regex.
        const CJK = /[、-〿぀-ヿ一-鿿]/;
        await expect(page.locator('#postal-panel-plantillas span[data-i18n="tpl_h-jap-osaka"]')).toHaveText(CJK);
        await expect(page.locator('#postal-panel-plantillas span[data-i18n="tpl_v-jardin"]')).toHaveText('庭園');
        await expect(page.locator('#postal-panel-plantillas span[data-i18n="tpl_h-bosque"]')).toHaveText('森');

        // Cerrar el panel Plantillas ANTES del toggle: en desktop la toolbar se oculta
        // mientras hay un panel abierto (#btnLang no sería clicable)
        await page.keyboard.press('Escape');
        await expect(page.locator('#postal-panel-plantillas')).not.toHaveClass(/is-active/);

        // Volver a ES: las labels vuelven al castellano (setLanguage regenera el panel)
        await clickToolbarAction(page, '#btnLang', '[data-action="toggle-language"]');
        await expect(page.locator('#postal-panel-plantillas span[data-i18n="tpl_h-jap-osaka"]')).toHaveText(/Osaka/);
    });

    test('sección añadida en modo JA sobrevive a reconcileJaFromEs (espejo JA→ES; bug "Guardar diseño" ocultaba subtítulos)', async ({
        page,
    }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        // Cambiar a JA con config PRÍSTINA (sin ediciones → el reconcile del toggle no usa red)
        await clickToolbarAction(page, '#btnLang', '[data-action="toggle-language"]');
        await expect(page.locator('#pageJA')).toBeVisible();
        await page.keyboard.press('Escape');

        // Añadir un subtítulo EN MODO EDICIÓN JA (el flujo del bug: diseñar en japonés).
        // El espejo JA→ES debe crear la gemela española AL MOMENTO y emparejarla (_srcEs).
        const counts = await page.evaluate(async () => {
            const live = (m) =>
                import(
                    performance
                        .getEntriesByType('resource')
                        .map((r) => r.name)
                        .find((u) => u.includes('/js/' + m)) || '/js/' + m
                );
            const edit = await live('postal-sections-edit.ts');
            const { CONFIG } = await live('postal-config.ts');
            edit.enterEditMode('JA');
            const antes = CONFIG.JA.sections.filter((s) => s.type === 'subtitle').length;
            // El «+ Subtítulo» de la barra de edición: el mismo camino que usa quien edita
            const add = document.querySelector('#pageJA .inline-add-btn[data-add-type="subtitle"]');
            if (!(add instanceof HTMLElement)) throw new Error('falta «+ Subtítulo» en la barra de edición JA');
            add.click();
            edit.saveEdits('JA');
            return {
                antes,
                ja: CONFIG.JA.sections.filter((s) => s.type === 'subtitle').length,
                es: CONFIG.ES.sections.filter((s) => s.type === 'subtitle').length,
            };
        });
        expect(counts.ja).toBe(counts.antes + 1);
        expect(counts.es).toBe(counts.ja);

        // Reconciliar como hacen "Guardar diseño"/compartir/cambio de idioma: la sección
        // añadida en JA debe SOBREVIVIR (reutilizada del pool por _srcEs, sin red) y las
        // estructuras de ambos idiomas quedar alineadas 1:1.
        const after = await page.evaluate(async () => {
            const live = (m) =>
                import(
                    performance
                        .getEntriesByType('resource')
                        .map((r) => r.name)
                        .find((u) => u.includes('/js/' + m)) || '/js/' + m
                );
            const tr = await live('postal-translation.ts');
            await tr.reconcileJaFromEs({ force: false });
            const { CONFIG } = await live('postal-config.ts');
            return {
                jaSubtitles: CONFIG.JA.sections.filter((s) => s.type === 'subtitle').length,
                jaTotal: CONFIG.JA.sections.length,
                esTotal: CONFIG.ES.sections.length,
            };
        });
        expect(after.jaSubtitles).toBe(counts.ja);
        expect(after.jaTotal).toBe(after.esTotal);
    });

    test('reordenar arrastrando en modo JA se espeja al ES y sobrevive al reconcile (asa de drag)', async ({
        page,
    }, testInfo) => {
        skipMobile(testInfo, 'drag con ratón (desktop)');
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        await clickToolbarAction(page, '#btnLang', '[data-action="toggle-language"]');
        await expect(page.locator('#pageJA')).toBeVisible();
        await page.keyboard.press('Escape');

        // Modo edición JA + subtítulo nuevo (queda al FINAL en ambos idiomas, ya emparejado)
        const before = await page.evaluate(async () => {
            const live = (m) =>
                import(
                    performance
                        .getEntriesByType('resource')
                        .map((r) => r.name)
                        .find((u) => u.includes('/js/' + m)) || '/js/' + m
                );
            const edit = await live('postal-sections-edit.ts');
            const { CONFIG } = await live('postal-config.ts');
            edit.enterEditMode('JA');
            const add = document.querySelector('#pageJA .inline-add-btn[data-add-type="subtitle"]');
            if (!(add instanceof HTMLElement)) throw new Error('falta «+ Subtítulo» en la barra de edición JA');
            add.click();
            return { ja: CONFIG.JA.sections.map((s) => s.type) };
        });
        expect(before.ja.at(-1)).toBe('subtitle');

        // Arrastrar el subtítulo (última sección) por su asa hasta la 2ª sección (un párrafo)
        const lastIdx = before.ja.length - 1;
        const handle = page.locator(`#pageJA [data-section-index="${lastIdx}"] .crud-drag-handle`);
        await expect(handle).toBeVisible();
        const from = await handle.boundingBox();
        const target = await page.locator('#pageJA [data-section-index="1"]').boundingBox();
        await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
        await page.mouse.down();
        await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 });
        await page.mouse.up();

        // Guardar y reconciliar como "Guardar diseño": el reorden hecho en JA debe
        // espejarse al ES en el momento del drag y por tanto SOBREVIVIR al reconcile
        // .
        const after = await page.evaluate(async () => {
            const live = (m) =>
                import(
                    performance
                        .getEntriesByType('resource')
                        .map((r) => r.name)
                        .find((u) => u.includes('/js/' + m)) || '/js/' + m
                );
            const edit = await live('postal-sections-edit.ts');
            edit.saveEdits('JA');
            const tr = await live('postal-translation.ts');
            await tr.reconcileJaFromEs({ force: false });
            const { CONFIG } = await live('postal-config.ts');
            return {
                ja: CONFIG.JA.sections.map((s) => s.type),
                es: CONFIG.ES.sections.map((s) => s.type),
            };
        });
        expect(after.ja[after.ja.length - 1]).not.toBe('subtitle');
        expect(after.ja).toEqual(after.es);
        expect(after.ja.filter((t) => t === 'subtitle').length).toBe(before.ja.filter((t) => t === 'subtitle').length);
    });

    test('móvil: aplicar y guardar plantilla desde el bottom-sheet persiste tras recargar', async ({
        page,
    }, testInfo) => {
        test.skip(testInfo.project.name !== 'Mobile Safari', 'flujo específico móvil');
        const guards = setupGuards(page);
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        await page.locator('#btnPlantillas').click();
        await expect(page.locator('#postal-panel-plantillas')).toHaveClass(/is-active/);

        // Default móvil = VERTICAL: usar la primera card visible de esa orientación
        const card = page
            .locator('#postal-panel-plantillas .gallery-group[data-orientation="vertical"] .template-btn[data-tpl]')
            .first();
        await expect(card).toBeVisible();
        const tplId = await card.getAttribute('data-tpl');
        await card.click();
        await expect
            .poll(() =>
                page.evaluate(
                    async () =>
                        (
                            await import(
                                performance
                                    .getEntriesByType('resource')
                                    .map((r) => r.name)
                                    .find((u) => u.includes('/js/postal-ui.ts')) || '/js/postal-ui.ts'
                            )
                        )._templatePreviewId
                )
            )
            .toBe(tplId);

        // El footer Guardar es sticky y clicable sobre la bottom bar
        const save = page.locator('#postal-panel-plantillas [data-action="save-templates"]');
        await expect(save).toBeVisible();
        await save.click();
        await expect(page.locator('#postal-panel-plantillas')).not.toHaveClass(/is-active/);

        // Persistencia real: el marginLeft guardado sobrevive a la recarga
        const leerMarginLeft = () =>
            page.evaluate((key) => {
                const s = localStorage.getItem(key);
                return s ? JSON.parse(s).ES.page.marginLeft : null;
            }, LS_CONFIG_KEY);
        await expect.poll(leerMarginLeft).not.toBeNull();
        const savedMarginLeft = await leerMarginLeft();
        await page.reload();
        await waitForPostalReady(page);
        expect(
            await page.evaluate(
                (key) => JSON.parse(localStorage.getItem(key) || '{}').ES?.page?.marginLeft,
                LS_CONFIG_KEY
            )
        ).toBe(savedMarginLeft);
        expect(guards.consoleErrors).toEqual([]);
    });
});

// ─── Roadmap #3 — Compartir por código (encode/decode/saneado) ──

test.describe('Postal — Compartir por código (Roadmap #3)', () => {
    test('roundtrip: encodeCurrent → decodeAndSanitize devuelve ES+JA sin catálogo', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        const res = await page.evaluate(async () => {
            const { PostalShareCode } = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-share-code.ts')) || '/js/postal-share-code.ts'
            );
            const code = await PostalShareCode.encodeCurrent();
            const dec = /** @type {any} */ (await PostalShareCode.decodeAndSanitize(code));
            return {
                code,
                ok: dec.ok,
                hasES: !!(dec.payload && dec.payload.ES),
                hasJA: !!(dec.payload && dec.payload.JA),
                hasCatalog: !!(dec.payload && dec.payload.designGroups),
            };
        });

        expect(res.code).toMatch(/^PC[DU]2\.[A-Za-z0-9_-]*\.[a-z0-9]+$/);
        expect(res.ok).toBe(true);
        expect(res.hasES).toBe(true);
        expect(res.hasJA).toBe(true);
        expect(res.hasCatalog).toBe(false);
    });

    test('códigos manipulados o basura se rechazan sin romper', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        const res = await page.evaluate(async () => {
            const { PostalShareCode } = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-share-code.ts')) || '/js/postal-share-code.ts'
            );
            const code = await PostalShareCode.encodeCurrent();
            // Manipular el checksum (último carácter distinto)
            const tampered = code.slice(0, -1) + (code.endsWith('a') ? 'b' : 'a');
            const t = await PostalShareCode.decodeAndSanitize(tampered);
            const g = await PostalShareCode.decodeAndSanitize('XXXX.????.zzz');
            const empty = await PostalShareCode.decodeAndSanitize('');
            return { tamperedOk: t.ok, garbageOk: g.ok, emptyOk: empty.ok };
        });

        expect(res.tamperedOk).toBe(false);
        expect(res.garbageOk).toBe(false);
        expect(res.emptyOk).toBe(false);
    });

    test('un código forjado con XSS en el contenido queda saneado al decodificar', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        // Delta PCU2 forjado: sección title con HTML hostil (claves cortas del códec)
        const evil = craftCode(
            JSON.stringify({
                E: { s: [{ t: 'title', c: '<b onmouseover="alert(1)">hola</b><script>alert(2)</script>' }] },
            })
        );

        const res = await page.evaluate(async (code) => {
            const { PostalShareCode } = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-share-code.ts')) || '/js/postal-share-code.ts'
            );
            const dec = /** @type {any} */ (await PostalShareCode.decodeAndSanitize(code));
            const first = dec.ok && dec.payload.ES && dec.payload.ES.sections && dec.payload.ES.sections[0];
            return { ok: dec.ok, content: first ? String(first.content) : null };
        }, evil);

        expect(res.ok).toBe(true);
        expect(res.content).not.toBeNull();
        expect(res.content).not.toContain('onmouseover');
        expect(res.content).not.toContain('<script');
        expect(res.content).toContain('hola');
    });

    test('un código con __proto__ no contamina Object.prototype ni cuela claves raras', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        const evil = craftCode('{"__proto__":{"polluted":true},"dl":"es","E":{"ff":"\'Georgia\', serif"}}');

        const res = await page.evaluate(async (code) => {
            const { PostalShareCode } = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-share-code.ts')) || '/js/postal-share-code.ts'
            );
            const dec = /** @type {any} */ (await PostalShareCode.decodeAndSanitize(code));
            const probe = /** @type {any} */ ({});
            return {
                decodedWithoutCrash: typeof dec.ok === 'boolean',
                prototypePolluted: probe.polluted !== undefined,
                payloadHasPolluted: !!(dec.payload && dec.payload.polluted !== undefined),
            };
        }, evil);

        expect(res.decodedWithoutCrash).toBe(true);
        expect(res.prototypePolluted).toBe(false);
        expect(res.payloadHasPolluted).toBe(false);
    });

    test('un código conserva el giro negativo y los extremos de escala y posición de la capa', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        // Lo que permiten los deslizadores: giro −180…180, escala 1…500 y posición ±500. El 270 de un dato viejo es −90
        const code = craftCode(
            JSON.stringify({ E: { v2: { ro: -45, sl: 480, px: -450, py: 420 } }, J: { v1: { ro: 270, sl: 5 } } })
        );

        const res = await page.evaluate(async (c) => {
            const { PostalShareCode } = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-share-code.ts')) || '/js/postal-share-code.ts'
            );
            const dec = /** @type {any} */ (await PostalShareCode.decodeAndSanitize(c));
            return { ok: dec.ok, es: dec.payload.ES.svg2, ja: dec.payload.JA.svg1 };
        }, code);

        expect(res.ok).toBe(true);
        expect(res.es).toMatchObject({ rotation: -45, scale: 480, posX: -450, posY: 420 });
        expect(res.ja).toMatchObject({ rotation: -90, scale: 5 });
    });
});

// El mismo diálogo confirma borrar una postal guardada: por eso el foco empieza en Cancelar
test.describe('Postal — Confirmación de lo que borra', () => {
    test('«Restaurar todo» pregunta con el foco en Cancelar, e Intro no restaura', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        // Restaurar recarga la página: si la marca sobrevive, no se restauró
        await page.evaluate(() => {
            /** @type {any} */ (window).__sinRestaurar = true;
        });

        // En escritorio «Restaurar» está al pie de Config; en el móvil, en la hoja «Más»
        if (await page.evaluate(() => window.matchMedia('(max-width: 728px)').matches)) {
            await page.locator('#btnMas').click();
            await page.locator('#postal-panel-mas [data-action="restore-all"]').click();
        } else {
            await clickToolbarAction(page, '#btnConfig', '[data-action="toggle-panel"][data-panel="config"]');
            await page.locator('#postal-panel-config [data-action="restore-all"]').click();
        }
        const dlg = page.locator('#cloneConfirmOverlay');
        await expect(dlg).toHaveClass(/active/);
        await expect(page.locator('#cloneConfirmCancel')).toBeFocused();

        await page.keyboard.press('Enter');
        await expect(dlg).not.toHaveClass(/active/);
        expect(await page.evaluate(() => /** @type {any} */ (window).__sinRestaurar)).toBe(true);
    });
});

// ─── Roadmap #3 — Store "Mis postales"

test.describe('Postal — Mis postales (Roadmap #3)', () => {
    test('lista llena (25): add no descarta ninguna y canAdd lo anuncia; un duplicado sí se refresca', async ({
        page,
    }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        const res = await page.evaluate(async () => {
            const { PostalSaved } = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-saved.ts')) || '/js/postal-saved.ts'
            );
            const lista = Array.from({ length: 25 }, (_, i) => ({
                id: 'pE2E' + i,
                name: 'E2E-' + i,
                createdAt: 1,
                lang: 'es',
                bgSwatch: '#ffffff',
                thumb: null,
                code: 'PCU2.e2e' + i + '.zz',
                key: 'kE2E' + i,
            }));
            localStorage.setItem('postal-saved-v1', JSON.stringify(lista));
            const lleno = !PostalSaved.canAdd({ key: 'kNueva' });
            const nueva = PostalSaved.add({ name: 'Nueva', code: 'PCU2.nueva.zz', key: 'kNueva' });
            const dup = PostalSaved.add({ name: 'E2E-24', code: 'PCU2.e2e24.zz', key: 'kE2E24' });
            const ids = PostalSaved.list().map((/** @type {{ id: string }} */ x) => x.id);
            localStorage.removeItem('postal-saved-v1');
            return { lleno, rechazada: !nueva.ok, dup: dup.ok, ids };
        });
        expect(res.lleno).toBe(true);
        expect(res.rechazada).toBe(true);
        expect(res.dup).toBe(true);
        expect(res.ids).toHaveLength(25);
        expect(res.ids[0]).toBe('pE2E24'); // el duplicado sube arriba sin echar a nadie
        expect(res.ids).toContain('pE2E0');
    });

    test('una entrada antigua sin key casa por código; dos keys distintas no, aunque coincida el código', async ({
        page,
    }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        const res = await page.evaluate(async () => {
            const { PostalSaved } = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-saved.ts')) || '/js/postal-saved.ts'
            );
            const entrada = (/** @type {string} */ id, /** @type {string} */ code, /** @type {string} */ key) => ({
                id,
                name: id,
                createdAt: 1,
                lang: 'es',
                bgSwatch: '#ffffff',
                thumb: null,
                code,
                ...(key ? { key } : {}),
            });
            localStorage.setItem(
                'postal-saved-v1',
                JSON.stringify([entrada('pVieja', 'PCU2.vieja.zz', ''), entrada('pConKey', 'PCU2.otra.zz', 'kA')])
            );
            PostalSaved.add({ name: 'Nueva', code: 'PCU2.vieja.zz', key: 'kNueva' });
            PostalSaved.add({ name: 'OtraKey', code: 'PCU2.otra.zz', key: 'kB' });
            const lista = PostalSaved.list().map((/** @type {{ id: string, key?: string }} */ x) => [x.id, x.key]);
            localStorage.removeItem('postal-saved-v1');
            return lista;
        });
        expect(res).toHaveLength(3);
        expect(res).toContainEqual(['pVieja', 'kNueva']); // la antigua se refresca y hereda la key
        expect(res).toContainEqual(['pConKey', 'kA']);
    });

    test('barra Compartir/Añadir código + tarjeta fija "+ Guardar diseño" que guarda al store', async ({ page }) => {
        test.slow(); // guardar captura miniatura (html-to-image) — lento bajo carga de la suite
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        await page.evaluate(() => localStorage.removeItem('postal-saved-v1'));

        await clickToolbarAction(page, '#btnGuardados', '[data-action="toggle-panel"][data-panel="guardados"]');
        await expect(page.locator('#postal-panel-guardados')).toHaveClass(/is-active/);

        // Barra superior: Compartir (izq, primario) + Añadir código (der). Ya NO hay
        // "Guardar diseño" en la barra: vive en la tarjeta "+" anclada de la cuadrícula.
        await expect(page.locator('.edt-saved-topbar [data-action="saved-share-current"]')).toBeVisible();
        await expect(page.locator('.edt-saved-topbar [data-action="saved-open-import"]')).toBeVisible();
        expect(await page.locator('.edt-saved-topbar [data-action="saved-save-current"]').count()).toBe(0);

        // Compartir abre el modal con el código del diseño ACTUAL (readonly) y Cancelar cierra.
        await page.locator('.edt-saved-topbar [data-action="saved-share-current"]').click();
        await expect(page.locator('#postal-saved-share-modal')).toHaveClass(/active/, { timeout: 30000 });
        await expect
            .poll(() => page.locator('#postal-saved-share-code').inputValue())
            .toMatch(/^PC[DU]2\.[A-Za-z0-9_-]+\.[a-z0-9]+$/);
        await page.locator('[data-action="saved-close-share"]').click();
        await expect(page.locator('#postal-saved-share-modal')).not.toHaveClass(/active/);

        // La tarjeta añadir es SIEMPRE la primera, sin acciones hover ni asa de arrastre.
        const first = page.locator('#postal-saved-list .edt-saved-card').first();
        await expect(first).toHaveClass(/edt-saved-card--add/);
        expect(await first.locator('.edt-saved-card__actions').count()).toBe(0);

        // Guardar desde la tarjeta añade la entrada al store (miniatura best-effort).
        await first.locator('[data-action="saved-save-current"]').click();
        const count = () =>
            page.evaluate(async () => {
                const { PostalSaved } = await import(
                    performance
                        .getEntriesByType('resource')
                        .map((r) => r.name)
                        .find((u) => u.includes('/js/postal-saved.ts')) || '/js/postal-saved.ts'
                );
                return PostalSaved.list().length;
            });
        await expect.poll(count, { timeout: 45000 }).toBe(1);
        // La tarjeta añadir sigue anclada la primera; la guardada va detrás.
        await expect(page.locator('#postal-saved-list .edt-saved-card')).toHaveCount(2);
        await expect(page.locator('#postal-saved-list .edt-saved-card').first()).toHaveClass(/edt-saved-card--add/);

        // Limpieza (la lista es localStorage real del navegador de test).
        await page.evaluate(() => localStorage.removeItem('postal-saved-v1'));
    });

    test('una postal guardada sobrevive a borrar postalAppConfig (Restaurar config) y a recargar', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        await page.evaluate(async () => {
            const { PostalSaved } = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-saved.ts')) || '/js/postal-saved.ts'
            );
            PostalSaved.add({ name: 'E2E-guardada', code: 'PCU2.e2e.zz' });
        });

        // Simular "Restaurar config" (resetPostalConfig solo borra postalAppConfig) + F5
        await page.evaluate((key) => {
            localStorage.removeItem(key);
            localStorage.removeItem(key + 'Version');
        }, LS_CONFIG_KEY);
        await page.reload();
        await waitForPostalReady(page);

        const count = await page.evaluate(async () => {
            const { PostalSaved } = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-saved.ts')) || '/js/postal-saved.ts'
            );
            return PostalSaved.list().filter((/** @type {any} */ x) => x && x.name === 'E2E-guardada').length;
        });
        expect(count).toBe(1);

        // La card aparece en el panel "Mis postales" (el nombre va en title/aria-label)
        await clickToolbarAction(page, '#btnGuardados', '[data-action="toggle-panel"][data-panel="guardados"]');
        await expect(page.locator('#postal-panel-guardados')).toHaveClass(/is-active/);
        await expect(page.locator('#postal-panel-guardados .edt-saved-card[title="E2E-guardada"]')).toBeVisible();

        // Limpieza: borrar y comprobar
        await page.evaluate(async () => {
            const { PostalSaved } = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-saved.ts')) || '/js/postal-saved.ts'
            );
            const it = PostalSaved.list().find((/** @type {any} */ x) => x && x.name === 'E2E-guardada');
            if (it) PostalSaved.remove(it.id);
        });
        const countAfter = await page.evaluate(async () => {
            const { PostalSaved } = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-saved.ts')) || '/js/postal-saved.ts'
            );
            return PostalSaved.list().filter((/** @type {any} */ x) => x && x.name === 'E2E-guardada').length;
        });
        expect(countAfter).toBe(0);
    });

    test('un código roto avisa con una frase clara, sin el identificador interno del error', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        await clickToolbarAction(page, '#btnGuardados', '[data-action="toggle-panel"][data-panel="guardados"]');
        await expect(page.locator('#postal-panel-guardados')).toHaveClass(/is-active/);

        await page.locator('#postal-panel-guardados [data-action="saved-open-import"]').click();
        const modal = page.locator('#postal-saved-import-modal');
        await expect(modal).toHaveClass(/active/);

        const vacio = b64url('{}'); // «e30»: un objeto sin ES ni JA
        const roto = b64url('{'); // JSON que no se puede leer
        const toasts = page.locator('#postal-toast-container .edt-toast--error');
        for (const [codigo, frase] of [
            ['PCU2.e30.zzzz', 'El código está incompleto o dañado.'],
            [`XXXX.${vacio}.${djb2base36(vacio)}`, 'Código no reconocido (¿de otra versión o app?).'],
            ['PCU2.e30', 'El código no tiene el formato correcto.'],
            [`PCU1.${vacio}.${djb2base36(vacio)}`, 'El código no contiene una postal válida.'],
            [`PCU1.${roto}.${djb2base36(roto)}`, 'No se pudo leer el código.'],
        ]) {
            // El modal sigue abierto tras un código roto: en móvil los toasts apilados acaban tapando «Añadir».
            await page.evaluate(() =>
                document.querySelectorAll('#postal-toast-container .edt-toast').forEach((n) => n.remove())
            );
            await page.locator('#postal-saved-paste').fill(codigo);
            await modal.locator('[data-action="saved-import-code"]').click();
            // Texto EXACTO y un solo aviso: antes se le concatenaba el código interno, «Código inválido (checksum)».
            await expect(toasts).toHaveText(frase);
            await expect(modal).toHaveClass(/active/);
        }
    });

    test('aplicar una postal guardada con el código roto avisa con la frase de su error', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        await page.evaluate(async () => {
            const { PostalSaved } = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-saved.ts')) || '/js/postal-saved.ts'
            );
            localStorage.removeItem('postal-saved-v1');
            PostalSaved.add({ name: 'E2E-rota', code: 'PCU2.e30.zzzz' });
        });

        await clickToolbarAction(page, '#btnGuardados', '[data-action="toggle-panel"][data-panel="guardados"]');
        await expect(page.locator('#postal-panel-guardados')).toHaveClass(/is-active/);
        await page.locator('#postal-saved-list .edt-saved-card[title="E2E-rota"] [data-action="saved-apply"]').click();
        await expect(page.locator('#postal-toast-container .edt-toast--error')).toHaveText(
            'El código está incompleto o dañado.'
        );
        await page.evaluate(() => localStorage.removeItem('postal-saved-v1'));
    });

    test('un código con un diseño fuera del catálogo avisa en el idioma de la interfaz', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        await clickToolbarAction(page, '#btnLang', '[data-action="toggle-language"]');
        await expect(page.locator('#pageJA')).toBeVisible();
        await page.keyboard.press('Escape');
        const { savedUnknownDesign } = await postalTexts(page, ['savedUnknownDesign']);
        expect(savedUnknownDesign).toContain('{design}');
        expect(savedUnknownDesign).not.toContain('El diseño');

        await clickToolbarAction(page, '#btnGuardados', '[data-action="toggle-panel"][data-panel="guardados"]');
        await expect(page.locator('#postal-panel-guardados')).toHaveClass(/is-active/);
        await page.locator('#postal-panel-guardados [data-action="saved-open-import"]').click();
        const modal = page.locator('#postal-saved-import-modal');
        await expect(modal).toHaveClass(/active/);
        await page.locator('#postal-saved-paste').fill(craftCode(JSON.stringify({ ds: 'E2E-no-existe' })));
        await modal.locator('[data-action="saved-import-code"]').click();
        const aviso = page.locator('#postal-toast-container .edt-toast', { hasText: 'E2E-no-existe' });
        await expect(aviso).toHaveText(savedUnknownDesign.replace('{design}', 'E2E-no-existe'));
    });
});

// ─── Roadmap #1 — Saneado de pegado (sanitizeRichText endurecido) ─

test.describe('Postal — Saneado de rich text (Roadmap #1)', () => {
    test('sanitizeRichText elimina atributos, scripts e imágenes hostiles', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        const res = await page.evaluate(async () => {
            const { sanitizeRichText } = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-sections.ts')) || '/js/postal-sections.ts'
            );
            return {
                boldAttr: sanitizeRichText('<b onmouseover="alert(1)" style="color:red">x</b>'),
                imgOnerror: sanitizeRichText('<img src=x onerror="alert(1)">texto'),
                script: sanitizeRichText('hola<script>alert(1)</script>'),
                keepsAllowed: sanitizeRichText('<b>negrita</b> e <i>itálica</i>'),
                // Anidado: al limpiar «en sitio», la etiqueta de dentro quedaba sin tocar, con su manejador
                anidado2: sanitizeRichText('<div><div><img src=x onerror="alert(1)">dentro</div></div>'),
                anidado3: sanitizeRichText(
                    '<p><span><a href="javascript:alert(1)" onclick="alert(1)"><b onclick="alert(1)">negrita</b></a></span></p>'
                ),
                svgScript: sanitizeRichText('<svg><script>alert(1)</script></svg>fuera'),
                sinCambios: sanitizeRichText('a &amp; b <strong>x</strong>&nbsp;<em>y</em> <u>z</u>'),
            };
        });

        expect(res.boldAttr).not.toContain('onmouseover');
        expect(res.boldAttr).not.toContain('style');
        expect(res.boldAttr).toContain('x');
        expect(res.imgOnerror).not.toContain('<img');
        expect(res.imgOnerror).not.toContain('onerror');
        expect(res.imgOnerror).toContain('texto');
        expect(res.script).not.toContain('<script');
        expect(res.script).toContain('hola');
        expect(res.keepsAllowed).toContain('<b>negrita</b>');
        expect(res.keepsAllowed).toContain('<i>itálica</i>');
        expect(res.anidado2).toBe('dentro');
        expect(res.anidado3).toBe('<b>negrita</b>');
        expect(res.svgScript).toBe('fuera');
        // Lo que ya era válido sale igual, byte a byte: si cambiara, cada postal guardada se vería «editada»
        expect(res.sinCambios).toBe('a &amp; b <strong>x</strong>&nbsp;<em>y</em> <u>z</u>');
    });
});

// ─── Sprints M1+M2 — Regresión móvil (ROADMAP-MOVIL.md)

test.describe('Postal — Responsive móvil (Sprints M1+M2)', () => {
    test('la postal cabe en el viewport a 360px en las 4 variantes de página', async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 740 });
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        // Escala dinámica: ninguna variante debe recortarse lateralmente.
        // Se togglean las clases de variante directamente (solo geometría, sin CONFIG).
        const results = await page.evaluate(() => {
            const el = document.getElementById('pageES');
            if (!el) return null;
            const had = { a4: el.classList.contains('a4'), landscape: el.classList.contains('landscape') };
            const out = {};
            const variants = {
                a5portrait: [],
                a5landscape: ['landscape'],
                a4portrait: ['a4'],
                a4landscape: ['a4', 'landscape'],
            };
            for (const [name, classes] of Object.entries(variants)) {
                el.classList.remove('a4', 'landscape');
                classes.forEach((c) => el.classList.add(c));
                const r = el.getBoundingClientRect();
                out[name] = { left: r.left, right: r.right, width: r.width };
            }
            el.classList.remove('a4', 'landscape');
            if (had.a4) el.classList.add('a4');
            if (had.landscape) el.classList.add('landscape');
            return out;
        });

        expect(results).not.toBeNull();
        for (const [name, r] of Object.entries(results || {})) {
            expect(r.left, `${name}: borde izquierdo recortado`).toBeGreaterThanOrEqual(-1);
            expect(r.right, `${name}: borde derecho recortado`).toBeLessThanOrEqual(361);
        }
    });

    test('los paneles son bottom-sheet: la postal sigue visible con Config abierto', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        await clickToolbarAction(page, '#btnConfig', '[data-action="toggle-panel"][data-panel="config"]');
        await expect(page.locator('#postal-panel-config')).toHaveClass(/is-active/);

        const panel = await page.locator('#postal-panel-config').boundingBox();
        const postal = await page.locator('#pageES').boundingBox();
        if (!panel || !postal) throw new Error('Sin boundingBox de panel o postal');

        // El sheet ocupa como mucho ~55dvh anclado abajo (antes: fullscreen top:0)
        expect(panel.y).toBeGreaterThan(844 * 0.35);
        // …y la parte superior de la postal queda visible por encima del sheet
        expect(postal.y).toBeGreaterThanOrEqual(0);
        expect(postal.y).toBeLessThan(panel.y);

        // El footer Guardar/Cancelar es sticky: visible y clicable sin scrollear
        const save = page.locator('#postal-panel-config [data-action="save-config"]');
        await expect(save).toBeVisible();
        await save.click();
        await expect(page.locator('#postal-panel-config')).not.toHaveClass(/is-active/);
    });

    // ── Bottom-sheet arrastrable (widgets/panel-sheet) — red de regresión. El motor
    //    redimensiona por ALTURA con el borde inferior clavado: el footer Guardar/Cancelar
    //    no se mueve nunca (ni durante el gesto ni al soltar) y no queda transform residual
    //    (el modelo anterior por translateY ocultaba el footer y solapaba la bottom bar).
    test('el bottom-sheet móvil inyecta un asa de arrastre como primer hijo del panel', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        await clickToolbarAction(page, '#btnConfig', '[data-action="toggle-panel"][data-panel="config"]');
        await expect(page.locator('#postal-panel-config')).toHaveClass(/is-active/);

        const handle = page.locator('#postal-panel-config .postal-panel__drag-handle');
        await expect(handle).toHaveCount(1);
        // El asa va la PRIMERA (por encima de la cabecera) para poder re-agarrarla al asomar.
        const isFirst = await page
            .locator('#postal-panel-config')
            .evaluate((p) => p.firstElementChild?.classList.contains('postal-panel__drag-handle') === true);
        expect(isFirst).toBe(true);
    });

    test('arrastrar el asa hacia arriba agranda el bottom-sheet (redimensiona)', async ({ page }, testInfo) => {
        skipMobile(testInfo, 'gesto de ratón (drag)');
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        // Galería: contenido alto (rejilla de miniaturas) que supera el 55dvh por defecto,
        // condición para que "crecer" tenga efecto (un panel corto solo asoma, no crece).
        await page.locator('#btnGallery').click();
        const panel = page.locator('#designGalleryPanel');
        await expect(panel).toHaveClass(/is-active/);
        await waitSheetSettled(panel);

        const before = await panel.boundingBox();
        const handleBox = await panel.locator('.postal-panel__drag-handle').boundingBox();
        if (!before || !handleBox) throw new Error('Sin boundingBox de panel/asa');
        const cx = handleBox.x + handleBox.width / 2;
        const cy = handleBox.y + handleBox.height / 2;

        await page.mouse.move(cx, cy);
        await page.mouse.down();
        await page.mouse.move(cx, cy - 60, { steps: 3 });
        await page.mouse.move(cx, cy - 240, { steps: 10 });
        await page.mouse.up();

        const after = await panel.boundingBox();
        if (!after) throw new Error('Sin boundingBox tras el drag');
        expect(after.height).toBeGreaterThan(before.height + 20); // creció apreciablemente
        // El borde INFERIOR no se mueve (resize por altura anclado abajo, no traslación)
        expect(Math.abs(after.y + after.height - (before.y + before.height))).toBeLessThanOrEqual(2);
    });

    test('arrastrar el asa hacia abajo ENCOGE el sheet: la postal asoma y el footer no se mueve', async ({
        page,
    }, testInfo) => {
        skipMobile(testInfo, 'gesto de ratón (drag)');
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        await clickToolbarAction(page, '#btnConfig', '[data-action="toggle-panel"][data-panel="config"]');
        const panel = page.locator('#postal-panel-config');
        await expect(panel).toHaveClass(/is-active/);
        await waitSheetSettled(panel);

        const before = await panel.boundingBox();
        const handleBox = await panel.locator('.postal-panel__drag-handle').boundingBox();
        if (!before || !handleBox) throw new Error('Sin boundingBox de panel/asa');
        const cx = handleBox.x + handleBox.width / 2;
        const cy = handleBox.y + handleBox.height / 2;
        const footer = panel.locator('.postal-panel__footer');

        await page.mouse.move(cx, cy);
        await page.mouse.down();
        await page.mouse.move(cx, cy + 40, { steps: 3 });
        await page.mouse.move(cx, cy + 160, { steps: 8 });

        // P1: DURANTE el gesto el footer sigue dentro del viewport (el borde inferior
        // está clavado; antes el translateY compensatorio lo echaba fuera de pantalla).
        const footerLive = await footer.boundingBox();
        if (!footerLive) throw new Error('Sin boundingBox del footer durante el gesto');
        expect(footerLive.y + footerLive.height).toBeLessThanOrEqual(845);

        await page.mouse.up();

        const after = await panel.boundingBox();
        if (!after) throw new Error('Sin boundingBox tras el drag');
        expect(after.y).toBeGreaterThan(before.y + 20); // el sheet encogió → la postal asoma
        // El borde inferior no se movió (sin traslación)…
        expect(Math.abs(after.y + after.height - (before.y + before.height))).toBeLessThanOrEqual(2);
        // …el footer sigue visible y dentro del viewport…
        await expect(footer).toBeVisible();
        const footerAfter = await footer.boundingBox();
        if (!footerAfter) throw new Error('Sin boundingBox del footer tras el drag');
        expect(footerAfter.y + footerAfter.height).toBeLessThanOrEqual(845);
        // …y NO queda transform residual (P3: el translateY inline solapaba la bottom bar).
        expect(await panel.evaluate((el) => el.style.transform)).toBe('');
    });

    test('T2: con un sheet abierto la bottom bar se oculta y al cerrarlo vuelve', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        // Barra visible sin paneles abiertos
        await expect(page.locator('#btnLang')).toBeVisible();
        await expect(page.locator('body')).not.toHaveClass(/edt-sheet-open/);

        // Abrir Config → body.edt-sheet-open y barra oculta (el footer ocupa su franja)
        await clickToolbarAction(page, '#btnConfig', '[data-action="toggle-panel"][data-panel="config"]');
        await expect(page.locator('#postal-panel-config')).toHaveClass(/is-active/);
        await expect(page.locator('body')).toHaveClass(/edt-sheet-open/);
        await expect(page.locator('#btnLang')).toBeHidden();
        // El footer del sheet queda pegado al borde inferior del viewport (ancla bottom:0)
        const footerBox = await page.locator('#postal-panel-config .postal-panel__footer').boundingBox();
        if (!footerBox) throw new Error('Sin boundingBox del footer');
        expect(footerBox.y + footerBox.height).toBeGreaterThan(844 - 40);

        // Guardar cierra el sheet → la barra vuelve
        await page.locator('#postal-panel-config [data-action="save-config"]').click();
        await expect(page.locator('#postal-panel-config')).not.toHaveClass(/is-active/);
        await expect(page.locator('body')).not.toHaveClass(/edt-sheet-open/);
        await expect(page.locator('#btnLang')).toBeVisible();
    });

    test('a 360px la barra inferior muestra completos el primer y el último botón', async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 740 });
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        // Distribución Sprint M3: en la barra quedan Idioma, Galería, Plantillas, Deshacer,
        // Rehacer y Más (Config/Textos/Diseño/Mis Postales/Descargar viven en el sheet Más).
        // #btnImagen (Diseño) está display:none en móvil → el primer botón real es #btnLang.
        const first = await page.locator('#btnLang').boundingBox();
        const last = await page.locator('#btnMas').boundingBox();
        if (!first || !last) throw new Error('Botones de la toolbar sin boundingBox');
        // Antes: space-around + overflow recortaba el inicio y el último botón
        // desaparecía a 360px
        expect(first.x).toBeGreaterThanOrEqual(0);
        expect(last.x + last.width).toBeLessThanOrEqual(361);
        // Los agrupados NO deben estar visibles en la barra
        await expect(page.locator('#btnConfig')).toBeHidden();
        await expect(page.locator('#btnExport')).toBeHidden();
    });

    test('el panel Galería se confirma con Guardar en móvil (footer sobre la bottom bar)', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        await page.locator('#btnGallery').click();
        await expect(page.locator('#designGalleryPanel')).toHaveClass(/is-active/);

        // Antes: el bottom-sheet legacy (50vh, z-index 150) dejaba el footer bajo la
        // bottom bar (z 1003) → este click fallaba por intercepción de la barra
        const save = page.locator('#designGalleryPanel [data-action="save-gallery"]');
        await expect(save).toBeVisible();
        await save.click();
        await expect(page.locator('#designGalleryPanel')).not.toHaveClass(/is-active/);
    });

    test('el modal Exportar se abre por encima y cierra el panel draft activo', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        await clickToolbarAction(page, '#btnConfig', '[data-action="toggle-panel"][data-panel="config"]');
        await expect(page.locator('#postal-panel-config')).toHaveClass(/is-active/);

        // Antes: overlay z-index 1000 < panel 1010 → el modal se abría invisible detrás.
        // En móvil "Descargar" vive en el sheet Más (abrirlo ya cierra el panel draft).
        await clickToolbarAction(page, '#btnExport', '[data-action="toggle-export-modal"]');
        await expect(page.locator('#exportModal')).toHaveClass(/active/);
        await expect(page.locator('#postal-panel-config')).not.toHaveClass(/is-active/);

        // Interactuable (no tapado por la barra): seleccionar una calidad
        const quality = page.locator('.quality-btn').first();
        await quality.click();
        await expect(quality).toHaveClass(/active/);

        // Cerrar el modal para dejar el estado limpio
        await page.keyboard.press('Escape');
        await expect(page.locator('#exportModal')).not.toHaveClass(/active/);
    });

    test('sin hueco fantasma: el contenedor no reserva espacio para la topbar legacy', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        const padTop = await page.evaluate(() => {
            const mc = document.querySelector('.main-container');
            return mc ? parseFloat(getComputedStyle(mc).paddingTop) : null;
        });
        expect(padTop).not.toBeNull();
        // El hueco fantasma eran 117px (169px en modo edición) reservados para una topbar que
        // estaba en `display: none`. Hoy el aire de arriba es DELIBERADO: la regla del
        // `<head>` reserva `--header-height + 24px` = 85px para que la postal no quede pegada a la
        // cabecera del sitio en móvil. El umbral vigila que no vuelva el fantasma, no el diseño:
        // por eso 100 y no 80 — si algún día reaparece la reserva de la topbar, pasará de 117 y
        // este test lo cazará igual.
        expect(padTop).toBeLessThan(100);
    });
});

// ─── Galería por delegación (cero onclick inline) ─

test.describe('Postal — Galería por delegación (cero onclick inline)', () => {
    test('la galería no genera onclick= y seleccionar/favorito funcionan por data-action', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        await page.locator('#btnGallery').click();
        await expect(page.locator('#designGalleryPanel')).toHaveClass(/is-active|active/);
        await expect(page.locator('#designGalleryContent .gallery-item').first()).toBeAttached();

        // CSP-ready: cero atributos onclick en TODO el documento (estático + generado ahora).
        expect(await page.locator('[onclick]').count()).toBe(0);

        // Seleccionar un diseño por delegación (gal-select) → item activo.
        const item = page.locator('#designGalleryContent .gallery-item:visible').first();
        const id = await item.getAttribute('data-design');
        await item.click();
        await expect(page.locator(`.gallery-item[data-design="${id}"].active`).first()).toBeAttached();

        // Favorito por delegación (gal-fav): marca el item, lo lista en Favoritos y NO cambia la selección.
        await page.locator(`#designGalleryContent .gallery-item[data-design="${id}"] .gallery-fav-btn`).first().click();
        await expect(page.locator(`#designGalleryContent .gallery-item[data-design="${id}"]`).first()).toHaveClass(
            /is-favorite/
        );
        await expect(page.locator(`#designGalleryFavorites .gallery-item[data-design="${id}"]`)).toHaveCount(1);

        // Quitar favorito (galería re-renderizada → delegación sigue viva sin re-bind).
        await page.locator(`#designGalleryContent .gallery-item[data-design="${id}"] .gallery-fav-btn`).first().click();
        await expect(page.locator(`#designGalleryFavorites .gallery-item[data-design="${id}"]`)).toHaveCount(0);
    });

    test('buscar abre los grupos con resultados y cuenta los que casan; vaciar lo deja como estaba', async ({
        page,
    }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        await page.locator('#btnGallery').click();
        await expect(page.locator('#designGalleryPanel')).toHaveClass(/is-active|active/);

        // En el móvil «Capas», donde vive el buscador, arranca plegada
        const capas = page.locator('#designGalleryCapasSection');
        if (/is-collapsed/.test((await capas.getAttribute('class')) || '')) {
            await capas.locator('.postal-panel-section-title').click();
        }

        const abiertos = () =>
            page.locator('#designGalleryContent :is(.gallery-group, .gallery-subgroup).expanded').count();
        const contadores = () => page.locator('#designGalleryContent .gallery-group-header .count').allTextContents();
        const antes = { abiertos: await abiertos(), contadores: await contadores() };

        // Sin el macrón: «toro» tiene que encontrar el «Tōrō» del catálogo, y a la vista, sin abrir nada
        await page.locator('#designGallerySearch').fill('toro');
        const vistos = page.locator('#designGalleryContent .gallery-item:visible');
        await expect(vistos.first()).toBeVisible();
        for (const nombre of await vistos.evaluateAll((els) => els.map((e) => e.dataset.name || ''))) {
            expect(nombre).toMatch(/t[oō]r[oō]/i);
        }
        const grupo = page.locator('#designGalleryContent .gallery-group:visible').first();
        const contador = await grupo.locator(':scope > .gallery-group-header .count').textContent();
        expect(Number(contador)).toBe(await grupo.locator('.gallery-item:visible').count());

        await page.locator('#designGallerySearchClear').click();
        await expect.poll(abiertos).toBe(antes.abiertos);
        expect(await contadores()).toEqual(antes.contadores);
    });
});

// ─── Sincronía ES↔JA de diseños ─

test.describe('Postal — Sincronía ES↔JA', () => {
    /** Lee diseño y parámetros svg2 de ambos idiomas desde el CONFIG vivo. */
    const readSync = (page) =>
        page.evaluate(async () => {
            const config = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-config.ts')) || '/js/postal-config.ts'
            );
            const cfg = /** @type {any} */ (config.getPersistableConfig());
            return {
                designES: cfg.ES.currentDesign2,
                designJA: cfg.JA.currentDesign2,
                svg2ES: cfg.ES.svg2,
                svg2JA: cfg.JA.svg2,
            };
        });

    test('estado limpio: ajustar escala/posición en ES escribe idéntico en JA', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        await page.evaluate(() => {
            const set = (id, v) => {
                const el = /** @type {HTMLInputElement} */ (document.getElementById(id));
                el.value = String(v);
                el.dispatchEvent(new Event('input', { bubbles: true }));
            };
            set('svgScaleInput', 140);
            set('svgPosXInput', 8);
        });

        const s = await readSync(page);
        expect(s.svg2ES).toEqual(s.svg2JA);
        expect(s.svg2ES.scale).toBe(140);
        expect(s.svg2ES.posX).toBe(8);
        expect(s.designES).toEqual(s.designJA);
    });

    test('estado LEGADO divergente: al arrancar converge al idioma activo y se persiste', async ({ page }) => {
        // localStorage guardado ANTES de la sincronía: ES y JA divergentes
        await page.addInitScript(() => {
            const stored = {
                defaultLanguage: 'es',
                ES: {
                    currentDesign2: { id: 'Pinguino-01', gallery: 2 },
                    svg2: { opacity: 0, scale: 150, posX: 10, posY: 5, rotation: 0 },
                },
                JA: {
                    currentDesign2: { id: 'Beluga-01', gallery: 2 },
                    svg2: { opacity: 0, scale: 80, posX: -5, posY: 0, rotation: 15 },
                },
            };
            try {
                localStorage.setItem('postalAppConfig', JSON.stringify(stored));
                localStorage.setItem('postalAppConfigVersion', 'v1.0');
            } catch (_e) {
                /* noop */
            }
        });
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        // Canónico = idioma activo (es): gana el Pingüino y los parámetros de ES
        const s = await readSync(page);
        expect(s.designES && s.designES.id).toBe('Pinguino-01');
        expect(s.designJA && s.designJA.id).toBe('Pinguino-01');
        expect(s.svg2ES).toEqual(s.svg2JA);
        expect(s.svg2JA.scale).toBe(150);
        expect(s.svg2JA.rotation).toBe(0);

        // La convergencia queda PERSISTIDA (migración one-shot): sobrevive a otra recarga.
        // poll: la config se escribe con debounce de 250 ms.
        const leerPersistido = () =>
            page.evaluate(() => {
                const raw = localStorage.getItem('postalAppConfig');
                const p = raw ? JSON.parse(raw) : null;
                return p && { esScale: p.ES.svg2.scale, jaScale: p.JA.svg2.scale, jaId: p.JA.currentDesign2.id };
            });
        await expect.poll(async () => (await leerPersistido())?.jaScale).toBe(150);
        const persisted = await leerPersistido();
        expect(persisted && persisted.jaId).toBe('Pinguino-01');
    });

    test('cancelar la edición de imagen mantiene ES y JA sincronizados (reversión dual)', async ({
        page,
    }, testInfo) => {
        // El panel Imagen/Diseño es DESKTOP-ONLY en móvil (#btnImagen display:none; la fila del
        // sheet Más solo emite toast) → la edición de imagen no existe en móvil, se salta.
        skipMobile(testInfo, 'panel Imagen/Diseño desktop-only en móvil');
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        const before = await readSync(page);
        expect(before.svg2ES).toEqual(before.svg2JA);

        // Entrar en edición de imagen (Diseño) y modificar la escala (escritura dual)
        await page.locator('#btnImagen').click();
        await expect(page.locator('#postal-panel-imagen')).toHaveClass(/is-active/);
        await page.evaluate(() => {
            const el = /** @type {HTMLInputElement} */ (document.getElementById('svgScaleInput'));
            el.value = '175';
            el.dispatchEvent(new Event('input', { bubbles: true }));
        });
        const during = await readSync(page);
        expect(during.svg2ES.scale).toBe(175);
        expect(during.svg2JA.scale).toBe(175);

        // Cancelar: la reversión también debe ser dual (antes desincronizaba ES/JA)
        await page.locator('#postal-panel-imagen [data-action="cancel-direct-edit"]').click();
        await expect(page.locator('#postal-panel-imagen')).not.toHaveClass(/is-active/);

        const after = await readSync(page);
        expect(after.svg2ES).toEqual(after.svg2JA);
        expect(after.svg2ES.scale).toBe(before.svg2ES.scale);
        expect(after.designES).toEqual(after.designJA);
    });
});

// ─── Sheet "Más" (i18n + acciones inmediatas sin draft) ─

test.describe('Postal — Sheet Más', () => {
    test('se traduce al japonés y cerrarlo con Escape NO revierte el cambio de idioma', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        // B1: el sheet abre con sus claves i18n en castellano.
        await page.locator('#btnMas').click();
        await expect(page.locator('#postal-panel-mas')).toHaveClass(/is-active/);
        await expect(page.locator('#postal-panel-mas .postal-panel__title')).toContainText('Más opciones');

        // T2: con el sheet abierto la bottom bar ENTERA está oculta (body.edt-sheet-open)
        // → Idioma (#btnLang, en la barra) no es alcanzable hasta cerrar el sheet.
        await expect(page.locator('body')).toHaveClass(/edt-sheet-open/);
        await expect(page.locator('#btnLang')).toBeHidden();

        // B2: cerrar con Escape NO ejecuta restoreGlobalSnapshot (el sheet es de acciones
        // inmediatas, sin draft) y la barra vuelve.
        await page.keyboard.press('Escape');
        await expect(page.locator('#postal-panel-mas')).not.toHaveClass(/is-active/);
        await expect(page.locator('body')).not.toHaveClass(/edt-sheet-open/);

        // Cambiar de idioma desde la barra y reabrir el sheet: contenido y botón Más
        // quedan traducidos (claves lblMas/masTitle).
        await page.locator('#btnLang').click();
        await expect(page.locator('#pageJA')).toBeVisible();
        await expect(page.locator('#btnMas .edt-toolbar__label')).toHaveText('その他');
        await page.locator('#btnMas').click();
        await expect(page.locator('#postal-panel-mas')).toHaveClass(/is-active/);
        await expect(page.locator('#postal-panel-mas .postal-panel__title')).toContainText('その他のオプション');

        // Cerrar de nuevo: el cambio de idioma se mantiene en pantalla (sin revert).
        await page.keyboard.press('Escape');
        await expect(page.locator('#postal-panel-mas')).not.toHaveClass(/is-active/);
        await expect(page.locator('#pageJA')).toBeVisible();
        await expect(page.locator('#btnMas .edt-toolbar__label')).toHaveText('その他');
    });

    test('el asa del sheet se anuncia en el idioma de la postal (ES y JA)', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        const mas = page.locator('#postal-panel-mas');
        const asa = page.locator('#postal-panel-mas > .postal-panel__drag-handle');

        await page.locator('#btnMas').click();
        await expect(mas).toHaveClass(/is-active/);
        await expect(asa).toHaveAttribute('aria-label', 'Arrastra para bajar o subir el panel');
        await page.keyboard.press('Escape');
        await expect(mas).not.toHaveClass(/is-active/);

        // Config PRÍSTINA: el cambio a JA no traduce nada por red.
        await page.locator('#btnLang').click();
        await expect(page.locator('#pageJA')).toBeVisible();
        await page.locator('#btnMas').click();
        await expect(mas).toHaveClass(/is-active/);
        await expect(asa).toHaveAttribute('aria-label', 'ドラッグしてパネルを上下に動かす');
    });
});

// ─── Roadmap #2 — i18n de los botones nuevos

test.describe('Postal — i18n de Deshacer/Rehacer', () => {
    test('al cambiar a japonés los tooltips y aria-labels se traducen', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        await expect(page.locator('#btnUndo')).toHaveAttribute('title', /Deshacer/);

        // "Idioma" (#btnLang) vive en la barra en todos los breakpoints
        await clickToolbarAction(page, '#btnLang', '[data-action="toggle-language"]');
        await expect(page.locator('#btnUndo')).toHaveAttribute('title', /元に戻す/);
        await expect(page.locator('#btnUndo')).toHaveAttribute('aria-label', /元に戻す/);
        await expect(page.locator('#btnRedo')).toHaveAttribute('title', /やり直す/);

        // Volver a español (el sheet sigue abierto en móvil: el helper reutiliza la fila)
        await clickToolbarAction(page, '#btnLang', '[data-action="toggle-language"]');
        await expect(page.locator('#btnUndo')).toHaveAttribute('title', /Deshacer/);
    });

    test('el botón Idioma dice en el idioma de la postal adónde lleva', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        const idioma = page.locator('#btnLang');
        await expect(idioma).toHaveAttribute('aria-label', 'Traducir a japonés');

        await clickToolbarAction(page, '#btnLang', '[data-action="toggle-language"]');
        await expect(page.locator('#pageJA')).toBeVisible();
        await expect(idioma).toHaveAttribute('aria-label', 'スペイン語に戻す');
    });

    test('los − + de los campos numéricos y de los deslizadores de Diseño se anuncian en el idioma de la postal', async ({
        page,
    }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        // initNumberInputButtons los crea en todos los campos numéricos de Config y Textos, de los dos idiomas
        const pasos = page.locator('.number-input-wrapper .adjust-btn');
        const menosES = page.locator('#marginTopInputES ~ .adjust-btn').first();
        const masES = page.locator('#marginTopInputES ~ .adjust-btn').last();
        await expect(menosES).toHaveAttribute('aria-label', 'Disminuir');
        await expect(masES).toHaveAttribute('aria-label', 'Aumentar');
        expect(await pasos.count()).toBeGreaterThan(0);
        // Los de los deslizadores de Diseño están escritos en el HTML: ninguno sin nombre
        const disenoMenos = page.locator('[data-action="adjust-svg"][data-delta="-1"]');
        const disenoMas = page.locator('[data-action="adjust-svg"][data-delta="1"]');
        expect(await disenoMenos.count()).toBeGreaterThan(0);
        await expect(page.locator('[data-action="adjust-svg"]:not([aria-label])')).toHaveCount(0);
        await expect(disenoMenos.first()).toHaveAttribute('aria-label', 'Disminuir');
        await expect(disenoMas.first()).toHaveAttribute('aria-label', 'Aumentar');

        await clickToolbarAction(page, '#btnLang', '[data-action="toggle-language"]');
        await expect(page.locator('#pageJA')).toBeVisible();
        await expect(page.locator('#marginTopInputJA ~ .adjust-btn').first()).toHaveAttribute('aria-label', '減らす');
        await expect(page.locator('#marginTopInputJA ~ .adjust-btn').last()).toHaveAttribute('aria-label', '増やす');
        await expect(disenoMenos.last()).toHaveAttribute('aria-label', '減らす');
        await expect(disenoMas.last()).toHaveAttribute('aria-label', '増やす');
        // Ninguno se queda en castellano, tampoco los de los paneles del otro idioma
        await expect(page.locator('.adjust-btn[aria-label="Disminuir"]')).toHaveCount(0);
        await expect(page.locator('.adjust-btn[aria-label="Aumentar"]')).toHaveCount(0);

        // Y vuelven al castellano con la postal
        await clickToolbarAction(page, '#btnLang', '[data-action="toggle-language"]');
        await expect(page.locator('#pageES')).toBeVisible();
        await expect(menosES).toHaveAttribute('aria-label', 'Disminuir');
        await expect(masES).toHaveAttribute('aria-label', 'Aumentar');
        await expect(disenoMenos.first()).toHaveAttribute('aria-label', 'Disminuir');
    });

    test('con la postal en japonés, la galería, la barra de edición y los tiradores no enseñan castellano', async ({
        page,
    }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        const llamar = (/** @type {string} */ mod, /** @type {string} */ fn, /** @type {string} */ arg) =>
            page.evaluate(
                (a) =>
                    import(
                        performance
                            .getEntriesByType('resource')
                            .map((r) => r.name)
                            .find((u) => u.includes('/js/' + a.mod)) || '/js/' + a.mod
                    ).then((x) => x[a.fn](a.arg)),
                { mod, fn, arg }
            );

        // Config PRÍSTINA: el cambio a JA no traduce nada por red
        await clickToolbarAction(page, '#btnLang', '[data-action="toggle-language"]');
        await expect(page.locator('#pageJA')).toBeVisible();
        await page.keyboard.press('Escape');

        // Galería: los ★ y 👁 de cada diseño, grupo y subgrupo
        await page.locator('#btnGallery').click();
        await expect(page.locator('#designGalleryPanel')).toHaveClass(/is-active|active/);
        const favorito = page.locator('#designGalleryContent .gallery-fav-btn').first();
        await expect(favorito).toHaveAttribute('title', /お気に入り/);
        const enCastellano = '[title*="favoritos"], [title^="Mostrar"], [title^="Ocultar"], [title^="Quitar"]';
        await expect(page.locator('#designGalleryPanel').locator(enCastellano)).toHaveCount(0);
        await page.keyboard.press('Escape');

        // Modo edición JA: la barra de «+» y los botones de cada sección
        await llamar('postal-sections-edit.ts', 'enterEditMode', 'JA');
        const barra = page.locator('#pageJA .inline-add-bar');
        await expect(barra.locator('[data-add-type="subtitle"]')).toHaveText('+ サブタイトル');
        await expect(barra.locator('[data-add-type="paragraph"]')).toHaveText('+ 段落');
        await expect(barra.locator('[data-add-type="signature"]')).toHaveText('+ 署名');
        await expect(page.locator('#pageJA .crud-drag-handle').first()).toHaveAttribute(
            'title',
            'ドラッグして並べ替え'
        );
        await expect(page.locator('#pageJA .crud-toggle-vis').first()).toHaveAttribute('title', 'セクションを非表示');
        await expect(page.locator('#pageJA .crud-delete').first()).toHaveAttribute('title', 'セクションを削除');

        // Modo imagen: los tiradores de rotar y redimensionar
        await llamar('postal-ui.ts', 'setEditSubMode', 'image');
        await expect(page.locator('#pageJA .rotate-handle')).toHaveAttribute('title', '回転（ドラッグ）');
        await expect(page.locator('#pageJA .resize-handle')).toHaveCount(4);
        await expect(page.locator('#pageJA .resize-handle[title="サイズ変更（ドラッグ）"]')).toHaveCount(4);
    });

    test('el badge de idioma avisa de la traducción en el idioma de la postal («翻訳中…»)', async ({ page }) => {
        await page.addInitScript(() => localStorage.setItem('postal-translation-consent', 'granted'));
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        await clickToolbarAction(page, '#btnLang', '[data-action="toggle-language"]');
        await expect(page.locator('#pageJA')).toBeVisible();
        await page.keyboard.press('Escape');

        // Los dos traductores esperan hasta que el test los suelta: así se ve el badge a mitad de traducción
        /** @type {(v?: unknown) => void} */
        let soltar = () => {};
        const puerta = new Promise((r) => (soltar = r));
        for (const ruta of ['**/api.mymemory.translated.net/**']) {
            await page.route(ruta, async (route) => {
                await puerta;
                await route.abort();
            });
        }
        await page.evaluate(async () => {
            const tr = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-translation.ts')) || '/js/postal-translation.ts'
            );
            void tr.translateAllToJapanese();
        });
        const badge = page.locator('#btnLangLabel');
        await expect(badge).toHaveText('翻訳中…');
        soltar();
        await expect(badge).toHaveText('JAP');
        // «Traducir» con los dos traductores caídos conserva el japonés de antes y lo dice, sin el «hecho»
        await expect(
            page.locator('#postal-toast-container .edt-toast').filter({ hasText: '元の日本語のまま' })
        ).toBeVisible();
    });
});

// Negrita por sección (contenteditable + _syncSectionBoldFromDom / applySectionBold).
// Regresión histórica: al quitar la negrita base de un título,
// "volvía" en el siguiente re-render (cambio de idioma, cancelar, F5). El estado section.bold
// debe persistir a través del re-render bilingüe y de la recarga.
test.describe('Postal — Negrita por sección (red de seguridad)', () => {
    test('quitar la negrita del título persiste y NO vuelve al cambiar idioma ni recargar', async ({
        page,
    }, testInfo) => {
        skipMobile(testInfo, 'edición de texto inline desktop-only en móvil');
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        const boldOf = (/** @type {string} */ lang, /** @type {number} */ i) =>
            page.evaluate(async ([l, idx]) => {
                const config = await import(
                    performance
                        .getEntriesByType('resource')
                        .map((r) => r.name)
                        .find((u) => u.includes('/js/postal-config.ts')) || '/js/postal-config.ts'
                );
                return /** @type {any} */ (config.getPersistableConfig())[l].sections[idx].bold;
            }, /** @type {[string, number]} */ ([lang, i]));
        const titleWeight = () =>
            page.evaluate(() => {
                const el = document.querySelector(
                    '#pageES [data-section-index="0"] h1, #pageES [data-section-index="0"] h3, #pageES [data-section-index="0"] p'
                );
                return el ? Number(getComputedStyle(el).fontWeight) : null;
            });

        // El título (sección 0) nace en negrita (section.bold = true → font-weight base bold)
        await clickToolbarAction(page, '#btnTextos', '[data-action="open-text-edit"]');
        await expect(page.locator('#postal-panel-texto')).toHaveClass(/is-active/);
        expect(await boldOf('ES', 0)).toBe(true);
        expect(await titleWeight()).toBeGreaterThanOrEqual(600);

        // Reproducir la eliminación de negrita tal como la expresa el navegador: un
        // <span style="font-weight:normal"> dentro del título base-bold. Al perder el foco,
        // commitEdit → _syncSectionBoldFromDom lee el font-weight COMPUTADO y fija
        // section.bold = false.
        const title = page.locator('#pageES [data-section-index="0"] [contenteditable="true"]').first();
        await title.click();
        await title.evaluate((el) => {
            el.innerHTML = '<span style="font-weight:normal">Sin negrita E2E</span>';
        });
        await title.evaluate((el) => /** @type {HTMLElement} */ (el).blur());

        expect(await boldOf('ES', 0)).toBe(false);
        await expect(page.locator('#pageES')).toContainText('Sin negrita E2E');

        // Guardar y forzar un re-render completo cambiando de idioma ES→JA→ES
        await page.locator('#postal-panel-texto [data-action="save-direct-edit"]').click();
        await expect(page.locator('#postal-panel-texto')).not.toHaveClass(/is-active/);
        await clickToolbarAction(page, '#btnLang', '[data-action="toggle-language"]');
        await expect(page.locator('#pageJA')).toBeVisible();
        await clickToolbarAction(page, '#btnLang', '[data-action="toggle-language"]');
        await expect(page.locator('#pageES')).toBeVisible();

        // La negrita NO "volvió": ni en el estado, ni en el font-weight computado del render
        expect(await boldOf('ES', 0)).toBe(false);
        expect(await titleWeight()).toBeLessThan(600);

        // …y quedó persistida (sobrevive a la recarga)
        await page.reload();
        await waitForPostalReady(page);
        expect(await boldOf('ES', 0)).toBe(false);
    });
});

// Export JPG (pipeline html-to-image + embed de fuentes). Se quitan del folio las
// decoraciones, de modo que el pipeline de captura se ejercita de forma determinista, sin
// depender de la red.
test.describe('Postal — Export JPG (red de seguridad)', () => {
    test('exportar a imagen genera una descarga postal-*.jpg sin errores de consola', async ({ page }, testInfo) => {
        skipMobile(testInfo, 'descarga de data-URL no determinista en webkit');
        const guards = setupGuards(page);
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        await page.evaluate(() => {
            document.querySelectorAll('#pageES img').forEach((img) => {
                const src = img.getAttribute('src') || '';
                if (src && !src.startsWith('data:') && !src.startsWith(location.origin)) img.remove();
            });
        });

        // Abrir el modal Exportar y elegir una calidad (getSelectedQuality lee .quality-btn.active)
        await clickToolbarAction(page, '#btnExport', '[data-action="toggle-export-modal"]');
        await expect(page.locator('#exportModal')).toHaveClass(/active/);
        await page.locator('.quality-btn').first().click();

        // Disparar la exportación JPG y capturar la descarga que produce link.click()
        const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
        await page.locator('#exportModal [data-action="export-image"]').click();
        const download = await downloadPromise;

        expect(download.suggestedFilename()).toMatch(/^postal-.*\.jpg$/);
        // El embed de fuentes puede loguear un 404 no fatal de una variante inexistente (se
        // degrada y el JPG se genera igual); lo que NO debe haber es un error JS de wiring
        // (lo que rompería la migración a ESM: p. ej. htmlToImage no definido).
        const jsErrors = guards.consoleErrors.filter((e) => !/Failed to load resource/i.test(e));
        expect(jsErrors).toEqual([]);
    });

    test('un export que acaba bien no reabre el modal que se cerró ni cierra el que se volvió a abrir', async ({
        page,
    }, testInfo) => {
        skipMobile(testInfo, 'descarga de data-URL no determinista en webkit');
        test.slow(); // dos capturas reales
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        // Cada export espera en su primera carga de fuente hasta que el test lo suelta (prototipo: «Export colgado»).
        await page.evaluate(() => {
            const w = /** @type {any} */ (window);
            const proto = Object.getPrototypeOf(document.fonts);
            const load = proto.load;
            w.__e2eFontHolds = [];
            w.__e2eFontsLibres = false;
            proto.load = function (/** @type {any[]} */ ...args) {
                if (w.__e2eFontsLibres) return load.apply(this, args);
                return new Promise((resolve) => w.__e2eFontHolds.push(() => resolve(load.apply(this, args))));
            };
        });
        const retenidos = () => page.evaluate(() => /** @type {any} */ (window).__e2eFontHolds.length);
        const modal = page.locator('#exportModal');
        const exportarYRetener = async () => {
            await page.evaluate(() => {
                /** @type {any} */ (window).__e2eFontsLibres = false;
            });
            await clickToolbarAction(page, '#btnExport', '[data-action="toggle-export-modal"]');
            await expect(modal).toHaveClass(/active/);
            await page.locator('.quality-btn').first().click();
            await removeRemoteImages(page);
            await page.locator('#exportModal [data-action="export-image"]').click();
            await expect.poll(retenidos, { timeout: 15000 }).toBe(1);
        };
        const soltarYDescargar = async () => {
            const descarga = page.waitForEvent('download', { timeout: 20000 });
            await page.evaluate(() => {
                const w = /** @type {any} */ (window);
                w.__e2eFontsLibres = true;
                w.__e2eFontHolds.splice(0).forEach((/** @type {() => void} */ soltar) => soltar());
            });
            expect((await descarga).suggestedFilename()).toMatch(/^postal-.*\.jpg$/);
            await expect(page.locator('body')).not.toHaveClass(/is-exporting/);
        };

        // Cerrado con un clic en el fondo mientras espera: el toggle de antes lo reabría al acabar.
        await exportarYRetener();
        await modal.click({ position: { x: 5, y: 5 } });
        await expect(modal).not.toHaveClass(/active/);
        await soltarYDescargar();
        await expect(modal).not.toHaveClass(/active/);
        await expect(modal).toHaveAttribute('aria-hidden', 'true');

        // Cerrado y vuelto a abrir: es otra apertura, y el export no la cierra.
        await exportarYRetener();
        await page.keyboard.press('Escape');
        await expect(modal).not.toHaveClass(/active/);
        await clickToolbarAction(page, '#btnExport', '[data-action="toggle-export-modal"]');
        await expect(modal).toHaveClass(/active/);
        await removeRemoteImages(page);
        await soltarYDescargar();
        await expect(modal).toHaveClass(/active/);
        await expect(modal).toHaveAttribute('aria-hidden', 'false');
    });
});

// El watchdog de 60 s solo desbloquea el editor: la captura sigue y la descarga aún puede llegar.
test.describe('Postal — Export colgado (watchdog)', () => {
    test('export colgado: el watchdog libera el editor y avisa sin decir que se canceló', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        // Cuelgue sin red: document.fonts.load es lo primero que espera el export y no tiene timeout.
        // En el prototipo: WebKit recolecta el wrapper de document.fonts y pierde lo puesto en la instancia.
        await page.evaluate(() => {
            const w = /** @type {any} */ (window);
            w.__e2eFontLoads = 0;
            Object.getPrototypeOf(document.fonts).load = () => {
                w.__e2eFontLoads++;
                return new Promise(() => {});
            };
        });
        // Tras cargar, no antes: así solo los temporizadores del export van por el reloj falso.
        await page.clock.install();

        await clickToolbarAction(page, '#btnExport', '[data-action="toggle-export-modal"]');
        await expect(page.locator('#exportModal')).toHaveClass(/active/);
        await page.locator('#exportModal [data-action="export-image"]').click();
        await expect(page.locator('body')).toHaveClass(/is-exporting/);
        // Que el export esté ya colgado en las fuentes antes de saltar el reloj (fonts.ready puede tardar en frío).
        await expect
            .poll(() => page.evaluate(() => /** @type {any} */ (window).__e2eFontLoads), { timeout: 15000 })
            .toBeGreaterThan(0);

        await page.clock.fastForward(61_000);
        await expect(page.locator('body')).not.toHaveClass(/is-exporting/);
        // Antes: «La exportación tardó demasiado.», en rojo y fijo en castellano.
        await expect(page.locator('#postal-toast-container .edt-toast--warning')).toHaveText(
            'La exportación está tardando demasiado: el editor vuelve a estar disponible, pero la descarga aún ' +
                'puede llegar. Si no llega, prueba con una calidad de imagen más baja.'
        );
        await expect(page.locator('#postal-toast-container .edt-toast--error')).toHaveCount(0);
    });

    test('export colgado: el botón vuelve a su rótulo y un export que acaba tarde no pisa al siguiente', async ({
        page,
    }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        // En japonés, porque el rótulo «Generando…» estaba fijo en castellano.
        await clickToolbarAction(page, '#btnLang', '[data-action="toggle-language"]');
        await expect(page.locator('#pageJA')).toBeVisible();
        await page.keyboard.press('Escape');
        const txt = await page.evaluate(async () => {
            const { t } = await import(
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/js/postal-i18n.ts')) || '/js/postal-i18n.ts'
            );
            return {
                busy: t('exportBusy'),
                image: t('exportImage'),
                timeout: t('exportErrorTimeout'),
                cors: t('exportErrorCors'),
            };
        });
        expect(txt.busy).not.toContain('Generando');

        // Cada export se queda en su primera carga de fuente hasta que el test la suelta (prototipo: ver arriba).
        await page.evaluate(() => {
            const w = /** @type {any} */ (window);
            w.__e2eFontHolds = [];
            w.__e2eFontsLibres = false;
            Object.getPrototypeOf(document.fonts).load = () =>
                w.__e2eFontsLibres ? Promise.resolve([]) : new Promise((resolve) => w.__e2eFontHolds.push(resolve));
        });
        const retenidos = () => page.evaluate(() => /** @type {any} */ (window).__e2eFontHolds.length);
        await page.clock.install();

        await clickToolbarAction(page, '#btnExport', '[data-action="toggle-export-modal"]');
        await expect(page.locator('#exportModal')).toHaveClass(/active/);
        await page.locator('.quality-btn').first().click(); // «Baja»: sin el paso a Full, que sale a la red
        // Con el modal ya abierto (abrirlo puede repintar el folio): fuera las fotos de red, y una
        // about:blank que el pre-embed no puede leer, para que el primer export aborte sin tocar la red.
        await page.evaluate(() => {
            const folio = document.getElementById('pageJA');
            folio?.querySelectorAll('img').forEach((img) => {
                const src = img.getAttribute('src') || '';
                if (src && !src.startsWith('data:') && !src.startsWith(location.origin)) img.remove();
            });
            const ilegible = document.createElement('img');
            ilegible.setAttribute('src', 'about:blank');
            folio?.appendChild(ilegible);
        });

        const btn = page.locator('#exportModal [data-action="export-image"]');
        const enPantalla = { useInnerText: true };
        await btn.click();
        await expect.poll(retenidos, { timeout: 15000 }).toBe(1);
        await expect(btn).toContainText(txt.busy, enPantalla);
        await expect(btn).not.toContainText(txt.image, enPantalla);

        await page.clock.fastForward(61_000);
        await expect(page.locator('#postal-toast-container .edt-toast--warning')).toHaveText(txt.timeout);
        // Antes se quedaba en «Generando… Por favor espera», y el siguiente export lo guardaba como su rótulo.
        await expect(btn).toContainText(txt.image, enPantalla);
        await expect(btn).not.toContainText(txt.busy, enPantalla);

        await page.evaluate(() =>
            document.querySelectorAll('#postal-toast-container .edt-toast').forEach((n) => n.remove())
        );
        await btn.click();
        await expect.poll(retenidos, { timeout: 15000 }).toBe(2);
        await expect(btn).toContainText(txt.busy, enPantalla);

        // El primero termina tarde (aborta en el pre-embed) mientras el segundo sigue colgado.
        await page.evaluate(() => {
            const w = /** @type {any} */ (window);
            w.fetch = () => Promise.reject(new TypeError('e2e: sin red'));
            w.__e2eFontsLibres = true;
            w.__e2eFontHolds[0]();
        });
        await page.clock.runFor(1000); // los 250 ms de margen que el export deja tras cargar las fuentes
        await expect(page.locator('#postal-toast-container .edt-toast--error')).toHaveText(txt.cors);
        // No puede devolver la UI del segundo: ni su rótulo, ni la clase, ni su watchdog.
        await expect(btn).toContainText(txt.busy, enPantalla);
        await expect(page.locator('body')).toHaveClass(/is-exporting/);

        await page.clock.fastForward(61_000);
        await expect(page.locator('body')).not.toHaveClass(/is-exporting/);
        await expect(page.locator('#postal-toast-container .edt-toast--warning')).toHaveText(txt.timeout);
        await expect(btn).toContainText(txt.image, enPantalla);
        await expect(btn).not.toContainText(txt.busy, enPantalla);
    });

    test('export PDF colgado: el botón PDF vuelve a su rótulo sin destapar lo que ya estaba oculto', async ({
        page,
    }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        const txt = await postalTexts(page, ['exportBusy', 'exportPdf', 'exportErrorTimeout']);
        await page.evaluate(() => {
            const w = /** @type {any} */ (window);
            w.__e2eFontLoads = 0;
            Object.getPrototypeOf(document.fonts).load = () => {
                w.__e2eFontLoads++;
                return new Promise(() => {});
            };
        });
        await page.clock.install();

        await clickToolbarAction(page, '#btnExport', '[data-action="toggle-export-modal"]');
        await expect(page.locator('#exportModal')).toHaveClass(/active/);
        const btn = page.locator('#exportModal [data-action="export-pdf"]');
        // Un hijo que nace oculto (un aviso condicional) tiene que seguir oculto cuando vuelve el rótulo.
        await btn.evaluate((el) => {
            const oculto = document.createElement('span');
            oculto.className = 'e2e-oculto';
            oculto.textContent = 'E2E-OCULTO';
            oculto.hidden = true;
            el.appendChild(oculto);
        });
        const enPantalla = { useInnerText: true };
        await btn.click();
        await expect
            .poll(() => page.evaluate(() => /** @type {any} */ (window).__e2eFontLoads), { timeout: 15000 })
            .toBeGreaterThan(0);
        await expect(btn).toContainText(txt.exportBusy, enPantalla);
        await expect(btn).not.toContainText(txt.exportPdf, enPantalla);

        await page.clock.fastForward(61_000);
        await expect(page.locator('#postal-toast-container .edt-toast--warning')).toHaveText(txt.exportErrorTimeout);
        await expect(btn).toContainText(txt.exportPdf, enPantalla);
        await expect(btn).not.toContainText(txt.exportBusy, enPantalla);
        await expect(btn.locator('.e2e-oculto')).toBeHidden();
    });

    test('un export relevado no devuelve sus fotos a mitad del vigente; vuelven cuando acaba este', async ({
        page,
    }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        await clickToolbarAction(page, '#btnExport', '[data-action="toggle-export-modal"]');
        await expect(page.locator('#exportModal')).toHaveClass(/active/);
        await page.locator('.quality-btn').first().click(); // «Baja»: sin el paso a Full, que sale a la red
        await removeRemoteImages(page);
        // «a» se deja embeber al momento; leer «b» se queda esperando a que el test lo haga fallar.
        await page.evaluate(() => {
            const w = /** @type {any} */ (window);
            const folio = document.getElementById('pageES');
            for (const id of ['a', 'b']) {
                const img = document.createElement('img');
                img.id = 'e2e-img-' + id;
                img.setAttribute('src', 'about:blank#' + id);
                folio?.appendChild(img);
            }
            w.__e2eLecturas = [];
            const fetchReal = window.fetch;
            w.fetch = (/** @type {RequestInfo} */ input, /** @type {RequestInit} */ init) => {
                const url = String(input);
                if (url === 'about:blank#a') return Promise.resolve(new Response(new Blob(['a'])));
                if (url === 'about:blank#b') return new Promise((_ok, falla) => w.__e2eLecturas.push(falla));
                return fetchReal(input, init);
            };
        });
        const lecturas = () => page.evaluate(() => /** @type {any} */ (window).__e2eLecturas.length);
        const fotoA = page.locator('#e2e-img-a');
        const btn = page.locator('#exportModal [data-action="export-image"]');

        await btn.click();
        await expect.poll(lecturas, { timeout: 15000 }).toBe(1);
        await expect(fotoA).toHaveAttribute('src', /^data:/);
        await btn.click(); // el segundo se salta «a», que ya es data:, y no guarda su original
        await expect.poll(lecturas, { timeout: 15000 }).toBe(2);

        // El primero acaba (sin CORS en «b») con el segundo aún capturando.
        await page.evaluate(() => /** @type {any} */ (window).__e2eLecturas[0](new TypeError('e2e: sin CORS')));
        await expect(page.locator('#postal-toast-container .edt-toast--error')).not.toHaveCount(0);
        await expect(page.locator('body')).toHaveClass(/is-exporting/);
        await expect(fotoA).toHaveAttribute('src', /^data:/);

        await page.evaluate(() => /** @type {any} */ (window).__e2eLecturas[1](new TypeError('e2e: sin CORS')));
        await expect(page.locator('body')).not.toHaveClass(/is-exporting/);
        await expect(fotoA).toHaveAttribute('src', 'about:blank#a');
        await expect(page.locator('#e2e-img-b')).toHaveAttribute('src', 'about:blank#b');
    });
});

test.describe('Postal — Modal Exportar accesible (focus-trap)', () => {
    test('el modal es role=dialog, atrapa el foco y lo restaura al cerrar', async ({ page }, testInfo) => {
        skipMobile(testInfo, 'foco de teclado: desktop only');
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);

        // Semántica de diálogo
        await expect(page.locator('#exportModal')).toHaveAttribute('role', 'dialog');
        await expect(page.locator('#exportModal')).toHaveAttribute('aria-modal', 'true');

        // El botón Descargar de la toolbar abre el modal → el foco entra en él
        await page.locator('#btnExport').focus();
        await clickToolbarAction(page, '#btnExport', '[data-action="toggle-export-modal"]');
        await expect(page.locator('#exportModal')).toHaveClass(/active/);
        await expect
            .poll(() => page.evaluate(() => document.getElementById('exportModal')?.contains(document.activeElement)))
            .toBe(true);

        // Esc cierra y el foco vuelve al disparador (#btnExport)
        await page.keyboard.press('Escape');
        await expect(page.locator('#exportModal')).not.toHaveClass(/active/);
        await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('btnExport');
    });

    test('un clic en el fondo cierra el modal, lo marca aria-hidden y suelta el Tab', async ({ page }, testInfo) => {
        skipMobile(testInfo, 'foco de teclado: desktop only');
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        const modal = page.locator('#exportModal');
        const foco = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);

        await page.locator('#btnExport').focus();
        await clickToolbarAction(page, '#btnExport', '[data-action="toggle-export-modal"]');
        await expect(modal).toHaveClass(/active/);
        await expect
            .poll(() => page.evaluate(() => document.getElementById('exportModal')?.contains(document.activeElement)))
            .toBe(true);

        await modal.click({ position: { x: 5, y: 5 } }); // el overlay, fuera de la caja
        await expect(modal).not.toHaveClass(/active/);
        await expect(modal).toHaveAttribute('aria-hidden', 'true');
        await expect.poll(foco).toBe('btnExport');
        // Con el trap vivo y el overlay oculto no le quedaba ningún enfocable: cada Tab se cancelaba.
        await page.keyboard.press('Tab');
        await expect.poll(foco).not.toMatch(/^(btnExport|BODY)$/);
    });

    // El test decide cuándo aparece el objetivo: con un retraso fijo, una máquina cargada da verde sin reintento.
    const focusTrapUrl = (/** @type {import('@playwright/test').Page} */ page) =>
        page.evaluate(
            () =>
                performance
                    .getEntriesByType('resource')
                    .map((r) => r.name)
                    .find((u) => u.includes('/core/focus-trap/focus-trap.ts')) ||
                '/components/core/focus-trap/focus-trap.ts'
        );

    test('el foco inicial entra aunque el contenedor siga oculto en el primer intento', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        const fueraAlPrincipio = await page.evaluate(
            async (url) => {
                const { createFocusTrap } = await import(url);
                const caja = document.createElement('div');
                caja.style.cssText = 'position:fixed;inset:0;z-index:5000;visibility:hidden';
                caja.innerHTML = '<button type="button" id="e2eTrampaOk">OK</button>';
                document.body.appendChild(caja);
                createFocusTrap(caja).activate();
                // Un setTimeout(0) posterior corre detrás del primer intento del trap; y dos fotogramas más, oculta.
                await new Promise((r) => setTimeout(r, 0));
                await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
                const fuera = document.activeElement?.id !== 'e2eTrampaOk';
                caja.style.visibility = 'visible';
                return fuera;
            },
            await focusTrapUrl(page)
        );
        expect(fueraAlPrincipio).toBe(true);
        await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('e2eTrampaOk');
    });

    test('el foco inicial entra aunque su selector aún no case en el primer intento', async ({ page }) => {
        await page.goto(POSTAL_URL);
        await waitForPostalReady(page);
        const fueraAlPrincipio = await page.evaluate(
            async (url) => {
                const { createFocusTrap } = await import(url);
                const caja = document.createElement('div');
                caja.style.cssText = 'position:fixed;inset:0;z-index:5000';
                caja.innerHTML = '<button type="button" id="e2eTrampaOtro">Otro</button>';
                document.body.appendChild(caja);
                createFocusTrap(caja, { initialFocus: '#e2eTrampaTarde' }).activate();
                await new Promise((r) => setTimeout(r, 0));
                await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
                const fuera = !caja.contains(document.activeElement);
                caja.insertAdjacentHTML('beforeend', '<button type="button" id="e2eTrampaTarde">Tarde</button>');
                return fuera;
            },
            await focusTrapUrl(page)
        );
        expect(fueraAlPrincipio).toBe(true);
        await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('e2eTrampaTarde');
    });
});
