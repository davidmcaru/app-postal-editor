import { initPostalSearchableSelects } from './postal-searchable-select.ts';

// Postal lo llama sin opciones: depende de los defaults del util compartido (350 ms de espera, 90 → 30 ms).
export { attachHoldRepeat } from '../components/features/utils/hold-repeat.ts';

// Solo la tipografía (select.postal-ss, con su dropdown y su ↺). Los steppers (− valor +) los crea
// initNumberInputButtons (postal-ui-language.ts): crearlos aquí duplicaría los botones alrededor del número.
export function initPostalComponents() {
    initPostalSearchableSelects();
}
