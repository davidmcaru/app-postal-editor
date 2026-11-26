<div align="center">

<p><picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/header-still-es.webp">
  <img src="docs/images/header.webp" alt="Postcard Editor: el titular se escribe solo en castellano, con una errata que corrige, y después en japonés, como con un teclado japonés, mientras la postal de al lado cambia de idioma" width="100%">
</picture></p>

Un editor de postales en castellano y japonés que funciona entero en el navegador: plantillas, dos capas de imagen con
filtros, 18 tipografías, y un PDF o un JPG.<br>
Sin cuentas ni servidor: lo que haces se queda en tu ordenador.

<br>

[![Funciona en tu navegador](https://img.shields.io/badge/funciona_en-tu_navegador-2570c2?style=for-the-badge&labelColor=151515)](#privacidad)
[![Sin cuentas](https://img.shields.io/badge/cuentas-ninguna-2570c2?style=for-the-badge&labelColor=151515)](#privacidad)
[![Castellano y japonés](https://img.shields.io/badge/idiomas-ES_%C2%B7_JA-2570c2?style=for-the-badge&labelColor=151515)](#castellano-y-japonés-a-la-par)
[![Licencia AGPL-3.0](https://img.shields.io/badge/licencia-AGPL--3.0-2570c2?style=for-the-badge&labelColor=151515)](LICENSE)

<br>

<a href="#qué-hace"><b>Qué hace</b></a> &nbsp;·&nbsp;
<a href="#pruébalo"><b>Pruébalo</b></a> &nbsp;·&nbsp;
<a href="#hazlo-tuyo"><b>Hazlo tuyo</b></a> &nbsp;·&nbsp;
<a href="#cómo-está-hecho"><b>Cómo está hecho</b></a> &nbsp;·&nbsp;
<a href="#privacidad"><b>Privacidad</b></a> &nbsp;·&nbsp;
<a href="README.md"><b>English</b></a>

</div>

## Qué hace

### Escribe sobre la postal

La postal es una hoja A5 exacta y escribes directamente en ella: título, destacados, párrafos y firma, cada uno con su
pequeña barra de formato. Lo que ves es lo que se imprime. La interfaz viene en castellano y en japonés.

### Castellano y japonés, a la par

Cada postal tiene una cara en castellano y otra en japonés, con escritura vertical, como se hace en Japón. Escribe en
castellano y el editor traduce tu texto al japonés con MyMemory, cuando le das permiso; las tipografías van por
parejas, para que un diseño conserve su carácter en los dos.

<p><picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/languages-es-still.webp">
  <img src="docs/images/languages-es.webp" alt="Cuatro postales en fila, Osaka, Sakura, Océano y Bosque, cambiando a la vez del castellano al japonés" width="100%">
</picture></p>

### Plantillas

Una plantilla pone el dibujo, la tipografía, los colores y el texto de un clic. Este repositorio trae 23, y los 24
dibujos de su muestra.

<p><picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/templates-es-still.webp">
  <img src="docs/images/templates-es.webp" alt="Una postal pasa por las 11 plantillas apaisadas de la muestra, con el nombre de cada una y una miniatura de todas" width="100%">
</picture></p>

### Dos capas de imagen, con filtros

Un motivo y una ilustración, cada uno con su opacidad, su tamaño, su posición, su giro y su filtro.

<img src="docs/images/layers.webp" alt="El panel Diseño abierto sobre la postal de Osaka: las dos capas y la opacidad, la escala, la posición, el giro y el filtro de una de ellas" width="100%">

### Todas tus postales, en tu navegador

Guarda hasta 25, con miniatura, y cambia de una a otra. Comparte una con un código corto que otra persona pega en la
suya: no se sube nada.

<img src="docs/images/my-postcards.webp" alt="El panel Mis Postales Guardadas: tres postales guardadas con su miniatura, y los botones para compartir una o añadirla por código" width="100%">

### Un PDF o un JPG

Descárgala en PDF o en JPG, en A5 o en A4, o imprímela desde el navegador.

## Pruébalo

Hay una demo en la web del autor: **[davidmcaru.com/app/postal/editor](https://davidmcaru.com/app/postal/editor/)**.
Es la versión de esa web, con la galería entera del autor y las condiciones de la web; este repositorio lleva el editor
y una muestra de 24 dibujos y 23 plantillas. Lo demás de esta página habla del código de aquí.

## Hazlo tuyo

Necesitas Node 22.13 o posterior, o Node 24.

```bash
git clone https://github.com/davidmcaru/app-postal-editor
cd app-postal-editor
npm ci
npm run dev
```

1. **Tu enlace.** En una copia tuya, pon tu repositorio en `components/core/app-config/app.config.ts`: la cabecera y
   el pie enlazan a él, como pide la licencia.
2. **Tus dibujos.** Un dibujo es una imagen WebP vertical en tres tamaños, con la misma ruta en cada uno (la tabla de
   abajo). En cada tamaño, `Galeria-01` lleva los motivos (la capa de líneas) y `Galeria-02`, las ilustraciones, en
   carpetas `grupo/subgrupo/`. Añade `{ "id": "<id>", "emoji": "…", "name": "…" }` a su subgrupo en el catálogo de su
   galería, `js/postal-config-gallery1.json` o `-gallery2.json`, y su nombre a `i18n/ja.json` si lo quieres traducido.
   Un dibujo que está en un catálogo y no en el disco sale como una imagen rota.
3. **Tus plantillas.** Una plantilla es una entrada en uno de los archivos `js/templates/tpl-*.js`: el dibujo de cada
   capa (`gallery1` y `gallery2`, por su id), la tipografía, los colores, los márgenes y los textos, en castellano y en
   japonés. Copia una que se parezca a lo que quieres; solo puede nombrar dibujos que estén en la galería.
4. **Tus tipografías.** Una tipografía va en cuatro sitios: su archivo en `public/fonts/`, su `@font-face` en
   `css/fonts.css`, su entrada en `components/features/fonts/font-registry.ts`, de donde la toma la exportación, y su
   `<option>` en el menú de tipografías de `index.html`. Las castellanas y las japonesas van emparejadas en
   `FONT_EQUIV`, en `js/postal-ui-templates.ts`.
5. **Publícalo.** `npm run build` deja un sitio estático en `dist/`. Para una subcarpeta, como sirve GitHub Pages un
   proyecto: `VITE_BASE=/nombre-del-repositorio/ npm run build`, o en PowerShell
   `$env:VITE_BASE='/nombre-del-repositorio/'; npm run build`.

| Carpeta                | Para qué                | Alto                                         |
| ---------------------- | ----------------------- | -------------------------------------------- |
| `public/gallery/th/`   | el panel de la galería  | 500 px                                       |
| `public/gallery/web/`  | la postal en pantalla   | 800 px (motivos) · 1600 px (ilustraciones)   |
| `public/gallery/full/` | exportar a PDF y JPG    | 800 px (motivos) · 3000 px (ilustraciones)   |

## Cómo está hecho

TypeScript y CSS, sin ningún framework de interfaz; lo construye Vite. `js/` es el editor, que arranca en
`postal-controller.ts`, con sus plantillas como datos en `js/templates/`; `components/` lleva las piezas compartidas
(diálogos, paneles, almacenamiento, exportación, tipografías) y `css/` sus estilos, también los de imprimir. Los dibujos
están en `public/gallery/` y las tipografías en `public/fonts/`, y los iconos y la librería de PDF vienen de npm, así
que no se carga nada de una CDN. La traducción pasa por `components/features/translate/traducir.ts`, por si prefieres
otro servicio.

Comprobaciones: `npm run typecheck`, `npm run lint` y `npm run format:check`. Los tests son de Playwright, en Chromium
y WebKit: ejecuta una vez `npx playwright install chromium webkit` y después `npm test`.

## Privacidad

Lo que escribes y diseñas se guarda en el almacenamiento local de tu navegador y en ningún otro sitio: sin cuentas, sin
analítica y sin cookies. Lo único que se pide fuera es la traducción automática, a MyMemory, y solo cuando le das
permiso; el engranaje de arriba cambia tu respuesta.

## Licencia

El código tiene licencia [AGPL-3.0](LICENSE), de [davidmcaru](https://github.com/davidmcaru)
([davidmcaru.com](https://davidmcaru.com)). El contenido, los textos de las plantillas y los dibujos de
`public/gallery/` y `public/defaults/`, tiene licencia [CC BY-SA 4.0](LICENSE-CONTENT): puedes reutilizarlo y cambiarlo
si citas al autor y compartes lo que hagas con la misma licencia. Los dibujos se hicieron con un generador de imágenes
con IA (Google Gemini). Lo que haces con la app, tus postales y tus PDF, es tuyo. Las tipografías y las librerías
conservan sus propias licencias: están en [CREDITS.md](CREDITS.md).

Las incidencias son bienvenidas; las pull requests, por ahora, no.
