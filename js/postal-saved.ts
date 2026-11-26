import { createSavedStore, type SavedAddResult } from '../components/features/utils/saved-store.ts';
import type { PostalSavedEntry } from './postal-types.ts';

export const PostalSaved = (() => {
    'use strict';

    function _dropThumbs(x: PostalSavedEntry | null | undefined) {
        if (x) {
            x.thumb = null;
            x.thumbEs = null;
            x.thumbJa = null;
        }
    }

    const store = createSavedStore<PostalSavedEntry>({
        lsKey: 'postal-saved-v1',
        idPrefix: 'p',
        max: 25,
        // Por `key` si las dos la traen: el lado JA es derivado y cambia el código solo (README, anti-regresión 21).
        matchDup: (x, inc) => (x.key && inc.key ? x.key === inc.key : !!inc.code && x.code === inc.code),
        refreshDup: (ex, inc) => {
            if (inc.code) ex.code = inc.code; // guardar SIEMPRE el código más reciente (JA ya derivado)
            if (inc.key) ex.key = inc.key;
            if (inc.thumb) ex.thumb = inc.thumb;
        },
        // Anti-cuota: solo suelta miniaturas, de la cola a la recién guardada; nunca borra una entrada ni su código.
        quotaFallback: (list, keepId, persist) => {
            for (let i = list.length - 1; i >= 0; i--) {
                const x = list[i];
                if (x && x.id !== keepId && (x.thumb || x.thumbEs || x.thumbJa)) {
                    _dropThumbs(x);
                    if (persist(list)) return true;
                }
            }
            _dropThumbs(list.find((x) => x && x.id === keepId));
            return persist(list);
        },
    });

    function _normalize(entry: Partial<PostalSavedEntry>): Omit<PostalSavedEntry, 'id' | 'createdAt'> {
        const bg = entry.bgSwatch || '';
        return {
            name: String(entry.name || 'Postal').slice(0, 60),
            lang: entry.lang === 'ja' ? 'ja' : 'es',
            bgSwatch: /^#[0-9a-fA-F]{6}$/.test(bg) ? bg : '#ffffff',
            thumb: typeof entry.thumb === 'string' && entry.thumb.startsWith('data:') ? entry.thumb : null,
            code: String(entry.code || ''),
            key: String(entry.key || ''),
        };
    }

    function add(entry: Partial<PostalSavedEntry>): SavedAddResult<PostalSavedEntry> {
        return store.add(_normalize(entry || {}));
    }

    function canAdd(entry: Partial<PostalSavedEntry>): boolean {
        return store.canAdd(_normalize(entry || {}));
    }

    return {
        max: store.max,
        list: store.list,
        get: store.get,
        add,
        canAdd,
        remove: store.remove,
        rename: store.rename,
        reorder: store.reorder,
    };
})();
