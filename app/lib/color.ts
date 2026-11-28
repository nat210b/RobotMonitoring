/**
 * The installed three.js version (`Color.setStyle`) parses hex, `rgb()`, `hsl()` and named colors, but has
 * no OKLCH parser — unlike the browser's own CSS engine, which every plain DOM/Tailwind color in this app
 * can use directly as a literal `oklch(...)` string. These two functions let three.js-facing code still be
 * *authored* in OKLCH, converting it (via the standard OKLab matrices) to whatever three.js can read.
 */

function linearToSrgb(c: number) {
  c = Math.min(1, Math.max(0, c));
  return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
}

/** OKLCH (lightness 0–1, chroma, hue in degrees) to an sRGB hex number (0xRRGGBB). */
export function oklch(l: number, c: number, h: number): number {
  const hRad = (h * Math.PI) / 180;
  const a = c * Math.cos(hRad);
  const b = c * Math.sin(hRad);

  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;
  const l3 = l_ ** 3;
  const m3 = m_ ** 3;
  const s3 = s_ ** 3;

  const r = linearToSrgb(4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3);
  const g = linearToSrgb(-1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3);
  const bl = linearToSrgb(-0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3);

  const to255 = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 255);
  return (to255(r) << 16) | (to255(g) << 8) | to255(bl);
}

/** Same conversion as {@link oklch}, as a `"#rrggbb"` string — for a three.js slot that also accepts a
 * string (`Color.set`, a material's `color` prop), or a DOM color that must flow into one of those too. */
export function oklchCss(l: number, c: number, h: number): string {
  return `#${oklch(l, c, h).toString(16).padStart(6, "0")}`;
}
