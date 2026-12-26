/**
 * Registered from JavaScript on purpose: the CSS minifier writes `format(woff2)` unquoted,
 * which Android WebViews older than Chrome 108 reject, silently dropping the font.
 */
import lilita from '@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2?inline';
import poppins500 from '@fontsource/poppins/files/poppins-latin-500-normal.woff2?inline';
import poppins700 from '@fontsource/poppins/files/poppins-latin-700-normal.woff2?inline';

for (const [family, weight, data] of [
  ['Lilita One', '400', lilita],
  ['Poppins', '500', poppins500],
  ['Poppins', '700', poppins700],
] as const) {
  document.fonts.add(new FontFace(family, `url(${data})`, { weight, display: 'swap' }));
}
