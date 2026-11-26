// @ts-check
// Entry ESM único del editor: todo se importa por SIDE-EFFECT y el arranque lo dispara el
// DOMContentLoaded de postal-init. Aquí no se orquesta nada.
// ⚠️ INVARIANTE DURA DE ORDEN: los tpl-*.js escriben window.POSTAL_TEMPLATES al cargarse, así que
// van ANTES de postal-ui-templates, que los lee en su evaluación top-level

import './postal-logger.ts';
import './postal-bp.ts';
import './postal-toasts.ts';
import './postal-config-gallery1.ts';
import './postal-config-gallery2.ts';

import './postal-config.ts';
import './postal-sections.ts';
import './postal-sections-edit.ts';
import './postal-sections-inline.ts';
import './postal-core.ts';
import './postal-favorites.ts';
import './postal-saved.ts';
import './postal-share-code.ts';
import './postal-history.ts';
import './postal-saved-ui.ts';
import './postal-i18n.ts';
import './postal-ui.ts';
import './postal-panel-drag.ts';
import './postal-ui-language.ts';

// ⚠️ ANTES de ui-templates: escriben window.POSTAL_TEMPLATES al cargarse y aquél los lee arriba
import './templates/tpl-nat-h.js';
import './templates/tpl-via-h.js';
import './templates/tpl-est-h.js';
import './templates/tpl-nat-v.js';
import './templates/tpl-art-v.js';
import './templates/tpl-jap-v.js';
import './templates/tpl-jap-h.js';

import './postal-ui-templates.ts';
import './postal-search.ts';
import './postal-svg.ts';
import './postal-translation.ts';
import './postal-export.ts';
import './postal-searchable-select.ts';
import './postal-color-enhance.ts';
import './postal-components.ts';
// postal-chrome: arranque del chrome de la app (tema, cabecera y pie, toggles delegados).
import './postal-chrome.ts';
// postal-mode ANTES de postal-init: su DOMContentLoaded (las filas del menú «Más» y el
// paso del párrafo japonés) debe correr antes que el arranque del editor.
import './postal-mode.ts';
import './postal-init.ts';
