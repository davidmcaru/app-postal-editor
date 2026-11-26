import { PostalFavorites } from './postal-favorites.ts';

// Normaliza texto para buscar: minúsculas, SIN diacríticos ni macrones (ō→o, á→a, ñ→n…) y con
// guiones/underscores/espacios unificados a un solo espacio. Así "toro ishi", "toro-ishi" y
// "Tōrō Ishi" se comparan igual. Requiere String.normalize (soportado en todos los navegadores).
function _normalizeSearch(s: unknown): string {
    return String(s == null ? '' : s)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '') // combining marks (incluye el macrón de ō/ā/ē/ī/ū)
        .replace(/[-_\s]+/g, ' ')
        .trim();
}

// Con resultados, el grupo se abre y su contador dice cuántos hay: plegado, «Japón 183» escondía los 4 que casaban
function abrirConResultados(el: HTMLElement, contador: string): void {
    const n = el.querySelectorAll('.gallery-item:not([style*="display: none"])').length;
    const count = el.querySelector<HTMLElement>(contador);
    if (count) {
        if (count.dataset.total === undefined) count.dataset.total = count.textContent || '';
        count.textContent = String(n);
    }
    if (n > 0 && el.style.display !== 'none' && !el.classList.contains('expanded')) {
        el.classList.add('expanded');
        el.dataset.abiertoPorBusqueda = '';
    }
}

// Al vaciar la búsqueda se pliega solo lo que abrió ella, y cada contador vuelve a su total
function deshacerBusqueda(containers: HTMLElement[]): void {
    containers.forEach((c) => {
        c.querySelectorAll<HTMLElement>('[data-abierto-por-busqueda]').forEach((el) => {
            el.classList.remove('expanded');
            delete el.dataset.abiertoPorBusqueda;
        });
        c.querySelectorAll<HTMLElement>('.count[data-total]').forEach((count) => {
            count.textContent = count.dataset.total || '';
            delete count.dataset.total;
        });
    });
}

export function filterDesignGallery(searchTerm: string): void {
    const rawTerm = String(searchTerm || '').trim();
    const normTerm = _normalizeSearch(rawTerm);
    // Búsqueda AND: todas las palabras tienen que aparecer, en cualquier orden
    const tokens = normTerm.split(' ').filter(Boolean);
    const isNumeric = /^\d+$/.test(rawTerm);
    const content = document.getElementById('designGalleryContent');
    const favContainer = document.getElementById('designGalleryFavorites');
    if (!content) return;

    const containers = [favContainer, content].filter((c): c is HTMLElement => c !== null);
    const groups = containers.flatMap((c) => Array.from(c.querySelectorAll<HTMLElement>('.gallery-group')));
    const items = containers.flatMap((c) => Array.from(c.querySelectorAll<HTMLElement>('.gallery-item')));

    if (normTerm === '') {
        deshacerBusqueda(containers);
        groups.forEach((g) => (g.style.display = ''));
        containers.forEach((c) =>
            c.querySelectorAll<HTMLElement>('.gallery-subgroup').forEach((sg) => (sg.style.display = ''))
        );
        items.forEach((i) => {
            const inHiddenSection = i.dataset.group === 'hidden';
            const id = i.dataset.design;
            if (!inHiddenSection && id && typeof PostalFavorites !== 'undefined' && PostalFavorites.isHidden(id)) {
                i.style.display = 'none';
            } else {
                i.style.display = '';
            }
        });
        return;
    }

    items.forEach((item) => {
        const num = item.dataset.number || ''; // índice global mostrado en el item
        // Por NÚMERO: si el término son solo dígitos, casa el item con ese número (Number() ignora
        // ceros a la izquierda). Así "234" filtra directo al diseño nº 234.
        const matchesNumber = isNumeric && num !== '' && Number(num) === Number(rawTerm);
        const hay = _normalizeSearch((item.dataset.name || '') + ' ' + (item.dataset.design || ''));
        const matchesText = tokens.length > 0 && tokens.every((t) => hay.includes(t));
        item.style.display = matchesNumber || matchesText ? '' : 'none';
    });

    groups.forEach((group) => {
        const groupName = _normalizeSearch(group.dataset.groupName || '');
        const groupMatches = tokens.length > 0 && tokens.every((t) => groupName.includes(t));

        if (groupMatches) {
            // El nombre del grupo coincide → mostrar todo dentro
            group.style.display = '';
            group.querySelectorAll<HTMLElement>('.gallery-item').forEach((i) => (i.style.display = ''));
            group.querySelectorAll<HTMLElement>('.gallery-subgroup').forEach((sg) => (sg.style.display = ''));
        } else {
            const subgroups = Array.from(group.querySelectorAll<HTMLElement>('.gallery-subgroup'));
            subgroups.forEach((sg) => {
                const sgName = _normalizeSearch(
                    sg.dataset.subgroupName || sg.dataset.favGroup || sg.dataset.hiddenGroup || ''
                );
                const sgMatches = tokens.length > 0 && tokens.every((t) => sgName.includes(t));
                if (sgMatches) {
                    sg.style.display = '';
                    sg.querySelectorAll<HTMLElement>('.gallery-item').forEach((i) => (i.style.display = ''));
                } else {
                    const visibleInSg = sg.querySelectorAll('.gallery-item:not([style*="display: none"])').length;
                    sg.style.display = visibleInSg > 0 ? '' : 'none';
                }
            });

            const visibleItems = group.querySelectorAll('.gallery-item:not([style*="display: none"])').length;
            const visibleSubgroups = subgroups.filter((sg) => sg.style.display !== 'none').length;
            group.style.display = visibleItems > 0 || visibleSubgroups > 0 ? '' : 'none';
        }
    });

    groups.forEach((group) => {
        abrirConResultados(group, ':scope > .gallery-group-header .count');
        group
            .querySelectorAll<HTMLElement>('.gallery-subgroup')
            .forEach((sg) => abrirConResultados(sg, ':scope > .gallery-subgroup-header .count'));
    });
}
