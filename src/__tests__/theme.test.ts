import { colors, contrast, darkColors, getScheme, getThemeVersion, lightColors, setThemeMode, subscribeTheme } from '../theme';

/** WCAG AA for normal text. */
const AA = 4.5;

/** fg drawn with opacity `alpha` over bg, as #RRGGBB. */
const blend = (fg: string, bg: string, alpha: number) =>
  '#' +
  [1, 3, 5]
    .map((i) =>
      Math.round(parseInt(fg.slice(i, i + 2), 16) * alpha + parseInt(bg.slice(i, i + 2), 16) * (1 - alpha))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

describe.each([
  ['dark', darkColors],
  ['light', lightColors],
])('%s palette contrast (WCAG AA)', (_name, p) => {
  const surfaces = { bg: p.bg, card: p.card, cardAlt: p.cardAlt };

  it.each(Object.entries(surfaces))('text and muted text are readable on %s', (_s, surface) => {
    expect(contrast(p.text, surface)).toBeGreaterThanOrEqual(AA);
    expect(contrast(p.muted, surface)).toBeGreaterThanOrEqual(AA);
  });

  it.each(['primary', 'accent', 'danger', 'success', 'warning', 'info'] as const)('%s text is readable on bg and card', (k) => {
    expect(contrast(p[k], p.bg)).toBeGreaterThanOrEqual(AA);
    expect(contrast(p[k], p.card)).toBeGreaterThanOrEqual(AA);
  });

  // Badge: colored text on its own color at 0x22 alpha over the card or page background
  it.each(['primary', 'accent', 'danger', 'success', 'warning', 'info'] as const)('%s badge text is readable on its tint', (k) => {
    for (const surface of [p.bg, p.card]) expect(contrast(p[k], blend(p[k], surface, 0x22 / 255))).toBeGreaterThanOrEqual(AA);
  });

  it('button text is readable on primary and danger buttons', () => {
    expect(contrast(p.primaryText, p.primary)).toBeGreaterThanOrEqual(AA);
    expect(contrast(p.primaryText, p.danger)).toBeGreaterThanOrEqual(AA);
    // selected chips use accent too (failed exercises in the feedback screen)
    expect(contrast(p.primaryText, p.accent)).toBeGreaterThanOrEqual(AA);
  });
});

describe('theme switching', () => {
  it('swaps the shared colors object and notifies subscribers', () => {
    const seen: number[] = [];
    const off = subscribeTheme(() => seen.push(getThemeVersion()));
    setThemeMode('light');
    expect(getScheme()).toBe('light');
    expect(colors.bg).toBe(lightColors.bg);
    setThemeMode('light'); // no change, no extra render
    setThemeMode('dark');
    expect(colors.bg).toBe(darkColors.bg);
    expect(seen).toHaveLength(2);
    off();
  });

  it('computes WCAG contrast', () => {
    expect(contrast('#FFFFFF', '#000000')).toBeCloseTo(21, 0);
    expect(contrast('#777777', '#777777')).toBe(1);
  });
});
