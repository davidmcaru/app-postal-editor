// @ts-check
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

// Lo que rodea al editor en este repositorio: la cabecera con el enlace al código, el permiso de traducción y el
// tema; la promesa de que la app no llama a nadie más que a su propio origen; y que los dibujos, los catálogos y
// las plantillas van a la par.

const PERMISO = 'postal-translation-consent';
const TAMANOS = ['th', 'web', 'full'];

async function abrir(/** @type {import('@playwright/test').Page} */ page) {
    await page.goto('/');
    await expect(page.locator('body')).toHaveClass(/page-ready/);
    await expect(page.locator('#header-placeholder .app-header')).toBeVisible();
}

/** Los dibujos de un catálogo, con la ruta que les toca dentro de cada tamaño. */
function dibujosDe(/** @type {1 | 2} */ galeria) {
    const grupos = JSON.parse(readFileSync(`js/postal-config-gallery${galeria}.json`, 'utf8'));
    /** @type {{ id: string, ruta: string }[]} */
    const out = [];
    for (const grupo of grupos) {
        for (const d of grupo.designs || [])
            out.push({ id: d.id, ruta: `Galeria-0${galeria}/${grupo.folder}/${d.id}.webp` });
        for (const sub of grupo.subgroups || []) {
            for (const d of sub.designs || []) {
                out.push({ id: d.id, ruta: `Galeria-0${galeria}/${grupo.folder}/${sub.folder}/${d.id}.webp` });
            }
        }
    }
    return out;
}

test.describe('App — cabecera y pie', () => {
    test('la cabecera y el pie enlazan al código, en una pestaña nueva', async ({ page }) => {
        await abrir(page);
        const enlaces = page.locator('[data-repo-link]');
        await expect(enlaces).toHaveCount(2);
        for (const enlace of await enlaces.all()) {
            await expect(enlace).toHaveAttribute('href', /^https:\/\/github\.com\/[^/]+\/[^/]+$/);
            await expect(enlace).toHaveAttribute('target', '_blank');
            await expect(enlace).toHaveAttribute('rel', /noopener/);
        }
    });

    test('lleva el botón Traducir y, en el menú «Más», Textos y Diseño abren su panel', async ({ page }) => {
        await abrir(page);
        await expect(page.locator('.edt-action--translate')).toHaveCount(1);
        await expect(page.locator('.postal-mas__row--desktop-only')).toHaveCount(0);
        await expect(page.locator('.postal-mas__row[data-action="open-text-edit"]')).toHaveCount(1);
        await expect(page.locator('.postal-mas__row[data-action="open-image-design"]')).toHaveCount(1);
    });

    test('el botón del tema cambia entre claro y oscuro y lo recuerda al recargar', async ({ page }) => {
        await page.emulateMedia({ colorScheme: 'light' });
        await abrir(page);
        const html = page.locator('html');
        await expect(html).not.toHaveClass(/dark-mode/);
        await page.locator('#theme-toggle').click();
        await expect(html).toHaveClass(/dark-mode/);
        await page.reload();
        await expect(page.locator('body')).toHaveClass(/page-ready/);
        await expect(html).toHaveClass(/dark-mode/);
    });
});

test.describe('App — el permiso de traducción en el engranaje', () => {
    test('el menú abre con «Preguntar antes» y se cierra con Escape', async ({ page }) => {
        await abrir(page);
        const boton = page.locator('#settingsToggle');
        const menu = page.locator('#settingsMenu');
        await expect(menu).toBeHidden();

        await boton.click();
        await expect(menu).toBeVisible();
        await expect(boton).toHaveAttribute('aria-expanded', 'true');
        await expect(menu.locator('input[value="ask"]')).toBeChecked();

        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();
        await expect(boton).toBeFocused();
    });

    test('con el teclado, el foco entra en la opción marcada y al salir con Tab el menú se cierra', async ({
        page,
    }, testInfo) => {
        test.skip(testInfo.project.name === 'Mobile Safari', 'teclado físico: solo escritorio');
        await abrir(page);
        const boton = page.locator('#settingsToggle');
        const menu = page.locator('#settingsMenu');
        await boton.focus();
        await page.keyboard.press('Enter');
        await expect(menu).toBeVisible();
        await expect(menu.locator('input[value="ask"]')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(menu).toBeHidden();
        await expect(boton).toHaveAttribute('aria-expanded', 'false');
    });

    test('lo elegido se guarda, sobrevive a la recarga y avisa a la app', async ({ page }) => {
        await abrir(page);
        await page.evaluate(() => {
            /** @type {any} */ (window).__cambios = [];
            window.addEventListener('ajustes:cambio', (ev) =>
                /** @type {any} */ (window).__cambios.push(/** @type {CustomEvent} */ (ev).detail)
            );
        });
        await page.locator('#settingsToggle').click();
        await page.locator('#settingsMenu input[value="denied"]').check();
        await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), PERMISO)).toBe('denied');
        expect(await page.evaluate(() => /** @type {any} */ (window).__cambios)).toEqual([
            { clave: PERMISO, valor: 'denied' },
        ]);

        await page.reload();
        await expect(page.locator('body')).toHaveClass(/page-ready/);
        await page.locator('#settingsToggle').click();
        await expect(page.locator('#settingsMenu input[value="denied"]')).toBeChecked();
    });
});

test.describe('App — no llama a nadie más', () => {
    test('al abrir solo pide a su propio origen', async ({ page, baseURL }) => {
        /** @type {string[]} */
        const fuera = [];
        const propio = new URL(baseURL || 'http://localhost:5173').origin;
        page.on('request', (request) => {
            const url = request.url();
            if (url.startsWith('data:') || url.startsWith('blob:')) return;
            const origen = new URL(url).origin;
            if (origen !== propio) fuera.push(url);
        });
        await abrir(page);
        await page.evaluate(() => document.fonts.ready);
        expect(fuera).toEqual([]);
    });
});

test.describe('App — dibujos, catálogos y plantillas van a la par', () => {
    test('cada dibujo de los catálogos está en el disco en sus tres tamaños', async ({ request }) => {
        const dibujos = [...dibujosDe(1), ...dibujosDe(2)];
        expect(dibujos.length).toBeGreaterThan(0);
        /** @type {string[]} */
        const faltan = [];
        for (const { ruta } of dibujos) {
            for (const tam of TAMANOS) {
                const r = await request.get(`/gallery/${tam}/${ruta}`);
                if (!r.ok() || !(r.headers()['content-type'] || '').includes('image/webp'))
                    faltan.push(`${tam}/${ruta}`);
            }
        }
        expect(faltan).toEqual([]);
    });

    test('cada plantilla nombra dibujos que existen', async ({ page }) => {
        await abrir(page);
        const ids = { 1: new Set(dibujosDe(1).map((d) => d.id)), 2: new Set(dibujosDe(2).map((d) => d.id)) };
        const plantillas = await page.evaluate(() => {
            const T = /** @type {any} */ (window).POSTAL_TEMPLATES || { ES: {}, JA: {} };
            /** @type {{ id: string, lang: string, g1: string, g2: string }[]} */
            const out = [];
            for (const lang of ['ES', 'JA']) {
                for (const [id, t] of Object.entries(T[lang] || {})) {
                    const tpl = /** @type {any} */ (t);
                    out.push({ id, lang, g1: tpl.gallery1, g2: tpl.gallery2 });
                }
            }
            return out;
        });
        expect(plantillas.length).toBeGreaterThan(0);
        const real = (/** @type {string} */ v) => v && v !== 'blank';
        const rotas = plantillas.filter((p) => (real(p.g1) && !ids[1].has(p.g1)) || (real(p.g2) && !ids[2].has(p.g2)));
        expect(rotas).toEqual([]);
    });
});
