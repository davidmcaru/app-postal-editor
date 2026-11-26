export const PostalFavorites = (() => {
    const LS_FAV = 'postal-favorites-v1';
    const LS_HIDE = 'postal-hidden-v1';

    function _load(key: string): Set<string> {
        try {
            return new Set(JSON.parse(localStorage.getItem(key) || '[]'));
        } catch {
            return new Set();
        }
    }
    function _save(key: string, set: Set<string>) {
        try {
            localStorage.setItem(key, JSON.stringify([...set]));
        } catch {}
    }

    const _favs = _load(LS_FAV);
    const _hidden = _load(LS_HIDE);

    function isFavorite(id: string | number) {
        return _favs.has(String(id));
    }
    function isHidden(id: string | number) {
        return _hidden.has(String(id));
    }
    function getFavorites() {
        return [..._favs];
    }
    function getHidden() {
        return [..._hidden];
    }

    // ⚠️ Favorito y oculto son mutuamente excluyentes
    function toggleFavorite(id: string | number) {
        id = String(id);
        if (_favs.has(id)) {
            _favs.delete(id);
        } else {
            _favs.add(id);
            if (_hidden.has(id)) {
                _hidden.delete(id);
                _save(LS_HIDE, _hidden);
            }
        }
        _save(LS_FAV, _favs);
    }

    function toggleHidden(id: string | number) {
        id = String(id);
        if (_hidden.has(id)) {
            _hidden.delete(id);
        } else {
            _hidden.add(id);
            if (_favs.has(id)) {
                _favs.delete(id);
                _save(LS_FAV, _favs);
            }
        }
        _save(LS_HIDE, _hidden);
    }

    return { isFavorite, isHidden, getFavorites, getHidden, toggleFavorite, toggleHidden };
})();
