import { applyTheme, paintToggleButtons, resolveTheme, setPreference } from '../components/core/theme/theme-core.ts';

// La luna de la cabecera: theme-core pinta la bombilla, la etiqueta y el color de la barra
function initThemeToggle(): void {
    document
        .getElementById('theme-toggle')
        ?.addEventListener('click', () => setPreference(resolveTheme() === 'dark' ? 'light' : 'dark'));
    const theme = resolveTheme();
    applyTheme(theme);
    paintToggleButtons(theme);
}

// Delegación de los toggles de acordeón de paneles y de grupos de galería: el DOM no lleva onclick= (lo vigila un E2E).
// Un único listener a nivel de documento → cubre también contenido re-renderizado.
// Los guards `!target.closest('button')` evitan que los botones internos de una cabecera
// (p.ej. los bulk ★/👁 de la galería generada) disparen además el expandir/contraer.
function initInlineToggles(): void {
    document.addEventListener('click', (e) => {
        const target = e.target as HTMLElement;
        // Acordeón de sección: no colapsar si el click fue en un botón interno.
        const accHeader = target.closest<HTMLElement>('[data-action="acc-collapse"]');
        if (accHeader && !target.closest('button')) {
            accHeader.closest('.postal-panel__section')?.classList.toggle('is-collapsed');
            return;
        }
        const groupHeader = target.closest<HTMLElement>('[data-action="gallery-group-expand"]');
        if (groupHeader && !target.closest('button')) {
            groupHeader.closest('.gallery-group')?.classList.toggle('expanded');
            return;
        }
        const subgroupHeader = target.closest<HTMLElement>('[data-action="gallery-subgroup-expand"]');
        if (subgroupHeader && !target.closest('button')) {
            subgroupHeader.closest('.gallery-subgroup')?.classList.toggle('expanded');
        }
    });
}

document.addEventListener('DOMContentLoaded', () => {
    // El tema lo aplica ya el script del <head> desde `theme-preference` (root + body): aquí solo se engancha
    // el botón. La cabecera y el pie van escritos en index.html.
    initThemeToggle();
    initInlineToggles();
});
