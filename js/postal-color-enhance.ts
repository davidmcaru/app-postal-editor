(function () {
    'use strict';

    // El <input type="color"> mejorado guarda una referencia al campo Hex asociado
    type PCColorInput = HTMLInputElement & { _pcHex?: HTMLInputElement };

    const isHex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);
    const norm = (v: string) => {
        v = (v || '').trim();
        if (v && v[0] !== '#') v = '#' + v;
        return v.toLowerCase();
    };

    function enhance(input: HTMLInputElement) {
        if (input.dataset.pcEnhanced) return;
        input.dataset.pcEnhanced = '1';

        const field = document.createElement('span');
        field.className = 'postal-color-field';
        input.parentNode!.insertBefore(field, input);

        // Campo Hex PRIMERO (editable), luego el swatch nativo (abre el picker del navegador).
        const hex = document.createElement('input');
        hex.type = 'text';
        hex.className = 'pc-hex';
        hex.maxLength = 7;
        hex.spellcheck = false;
        hex.setAttribute('aria-label', 'Color hexadecimal');
        hex.value = input.value;
        field.appendChild(hex);

        field.appendChild(input);
        input.classList.add('pc-swatch');

        function setColor(v: string) {
            v = norm(v);
            if (!isHex(v)) return;
            if (input.value.toLowerCase() !== v) {
                input.value = v;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
            }
            hex.value = v;
        }

        input.addEventListener('input', () => {
            hex.value = input.value;
        });
        input.addEventListener('change', () => {
            hex.value = input.value;
        });
        hex.addEventListener('input', () => {
            const v = norm(hex.value);
            if (isHex(v)) setColor(v);
        });
        hex.addEventListener('blur', () => {
            hex.value = input.value;
        });
        hex.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') hex.blur();
        });

        (input as PCColorInput)._pcHex = hex; // referencia para el sync periódico
    }

    function enhanceAll() {
        document.querySelectorAll<HTMLInputElement>('input[type="color"]:not([data-pc-enhanced])').forEach(enhance);
    }

    // Sync ligero: la app cambia input.value SIN disparar eventos (aplicar plantilla, cambiar de
    // capa, cancelar…). Mantiene el campo Hex al día sin acoplarse al código de la app.
    function syncLoop() {
        document.querySelectorAll('input[type="color"][data-pc-enhanced]').forEach((input) => {
            const el = input as PCColorInput;
            const h = el._pcHex;
            if (h && h.value !== el.value && document.activeElement !== h) h.value = el.value;
        });
    }

    function init() {
        enhanceAll();
        setInterval(syncLoop, 350);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
