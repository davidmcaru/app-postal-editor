export interface StateChange {
    /** Ruta completa de la mutación, p.ej. 'ES.page.marginTop'. */
    path: string;
    /** Última clave de la ruta, p.ej. 'marginTop'. */
    key: string;
    value: unknown;
    prev: unknown;
}

export type StateSubscriber = (changes: StateChange[]) => void;

const _subscribers = new Set<StateSubscriber>();
let _pending: StateChange[] = [];
let _flushScheduled = false;

/**
 * Suscribe a los cambios del estado reactivo. Devuelve la función de baja.
 * El subscriber recibe el LOTE de cambios del tick (no un aviso por mutación).
 */
export function subscribeState(fn: StateSubscriber): () => void {
    _subscribers.add(fn);
    return () => {
        _subscribers.delete(fn);
    };
}

function _queueNotify(change: StateChange): void {
    if (_subscribers.size === 0) return; // sin oyentes no se acumula nada
    _pending.push(change);
    if (_flushScheduled) return;
    _flushScheduled = true;
    queueMicrotask(() => {
        _flushScheduled = false;
        const batch = _pending;
        _pending = [];
        if (!batch.length) return;
        _subscribers.forEach((fn) => {
            try {
                fn(batch);
            } catch (err) {
                console.warn('[postal-state] subscriber error:', err);
            }
        });
    });
}

/** Solo objetos planos y arrays son envolvibles (Set/Map/Date/DOM tienen internal slots). */
function _isWrappable(v: unknown): v is object {
    if (v === null || typeof v !== 'object') return false;
    if (Array.isArray(v)) return true;
    const proto = Object.getPrototypeOf(v);
    return proto === Object.prototype || proto === null;
}

// Cache raw → proxy: identidad estable y un solo proxy por objeto.
const _proxyCache = new WeakMap<object, object>();

/**
 * Crea el proxy reactivo profundo sobre `raw`.
 * `skipRootKeys`: claves de PRIMER nivel en passthrough crudo (catálogo estático).
 */
export function createDeepReactive<T extends object>(raw: T, skipRootKeys: readonly string[] = []): T {
    const skip = new Set<string>(skipRootKeys);

    function wrap(target: object, basePath: string): object {
        const cached = _proxyCache.get(target);
        if (cached) return cached;

        const proxy = new Proxy(target, {
            get(t, key, receiver) {
                const value = Reflect.get(t, key, receiver);
                if (typeof key === 'symbol') return value;
                // Catálogo estático (solo raíz) y transitorias _*: crudo, sin envolver.
                if ((basePath === '' && skip.has(key)) || key.startsWith('_')) return value;
                if (_isWrappable(value)) return wrap(value, basePath ? `${basePath}.${key}` : key);
                return value;
            },
            set(t, key, value, receiver) {
                if (typeof key === 'symbol') return Reflect.set(t, key, value, receiver);
                const prev = Reflect.get(t, key, receiver);
                const ok = Reflect.set(t, key, value, receiver);
                if (ok && !key.startsWith('_') && !(basePath === '' && skip.has(key)) && !Object.is(prev, value)) {
                    _queueNotify({ path: basePath ? `${basePath}.${key}` : key, key, value, prev });
                }
                return ok;
            },
            deleteProperty(t, key) {
                if (typeof key === 'symbol') return Reflect.deleteProperty(t, key);
                const prev = (t as Record<string, unknown>)[key];
                const ok = Reflect.deleteProperty(t, key);
                if (ok && !key.startsWith('_') && !(basePath === '' && skip.has(key))) {
                    _queueNotify({ path: basePath ? `${basePath}.${key}` : key, key, value: undefined, prev });
                }
                return ok;
            },
        });

        _proxyCache.set(target, proxy);
        return proxy;
    }

    return wrap(raw, '') as T;
}
