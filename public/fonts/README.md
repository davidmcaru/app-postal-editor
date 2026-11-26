# Typefaces

The fonts the editor offers, plus Inter for the header. All of them are under the SIL Open Font License 1.1: the
licence of each family is in `licenses/`, and their authors are listed in `CREDITS.md`, at the root of the
repository.

The files were compressed to WOFF2 and are otherwise unchanged. Several of them are variable fonts: one file carries
every weight.

To add a typeface, put its file here, declare it in `css/fonts.css`, add it to
`components/features/fonts/font-registry.ts` and give it an `<option>` in the typeface menu of `index.html`. Keep its
licence with it.
