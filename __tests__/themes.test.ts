import {
  accents,
  bases,
  customize,
  palettes,
  type Accent,
} from '../companion/themes';

function luminance(hex: string) {
  return [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
    const n = parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
    return (
      sum +
      weight * (n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4))
    );
  }, 0);
}
function ratio(a: string, b: string) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

test.each(bases)('%s has readable foregrounds with all accent colors', base => {
  for (const p of [
    palettes[base],
    ...Object.keys(accents).map(k => customize(base, k as Accent)),
  ]) {
    for (const bg of [p.app, p.sidebar, p.panel, p.warm]) {
      for (const fg of [p.text, p.secondary, p.accent])
        expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
    }
    expect(ratio(p.onAccent, p.accent)).toBeGreaterThanOrEqual(4.5);
  }
});
