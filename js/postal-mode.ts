// En el móvil, las filas «Textos» y «Diseño» del menú «Más» abren su panel, y el tamaño del párrafo japonés se afina
// de uno en uno. El cuerpo del editor llega con esas filas marcadas como de escritorio: aquí se les quita la marca.
function applyEditorRows(): void {
    const rows: Array<[string, string]> = [
        ['lblTextos', 'open-text-edit'],
        ['lblDiseno', 'open-image-design'],
    ];
    for (const [i18nKey, action] of rows) {
        const span = document.querySelector(`.postal-mas__row span[data-i18n="${i18nKey}"]`);
        const btn = span ? span.closest('button') : null;
        if (btn) {
            btn.dataset.action = action;
            btn.classList.remove('postal-mas__row--desktop-only');
        }
    }

    const pSize = document.getElementById('pSizeInputJA') as HTMLInputElement | null;
    if (pSize) pSize.step = '1';
}

document.addEventListener('DOMContentLoaded', applyEditorRows);
