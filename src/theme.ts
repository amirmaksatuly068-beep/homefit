/**
 * Colors for the dark and light themes.
 *
 * `colors` is one shared object whose values are swapped when the theme changes, so components keep
 * reading `colors.text` during render. Screens re-render through useT() (it also subscribes to the theme),
 * the same way they re-render when the language changes. Every text color passes WCAG AA (4.5:1) on the
 * backgrounds it is used on: see src/__tests__/theme.test.ts.
 */
import { Appearance } from 'react-native';

export type Palette = {
  /** Behind the phone-width column on a wide screen. */
  outer: string;
  bg: string;
  card: string;
  cardAlt: string;
  border: string;
  text: string;
  muted: string;
  primary: string;
  /** Text and icons on top of primary (and danger) backgrounds. */
  primaryText: string;
  accent: string;
  danger: string;
  success: string;
  warning: string;
  info: string;
  /** Dimmed backdrop under bottom sheets. */
  overlay: string;
};

export const darkColors: Palette = {
  outer: '#05060A',
  bg: '#0B0D12',
  card: '#151922',
  cardAlt: '#1C2230',
  border: '#262D3D',
  text: '#F2F4F8',
  muted: '#8A93A6',
  primary: '#C6FF3D',
  primaryText: '#0B0D12',
  accent: '#FF7A45',
  danger: '#FF4D6A',
  success: '#3DDC97',
  warning: '#FFC845',
  info: '#5AB8FF',
  overlay: '#000000AA',
};

export const lightColors: Palette = {
  outer: '#E3E8EF',
  bg: '#F4F6FA',
  card: '#FFFFFF',
  cardAlt: '#E9EDF3',
  border: '#D3DAE4',
  text: '#11151C',
  muted: '#545E6F',
  primary: '#3F6B00',
  primaryText: '#FFFFFF',
  accent: '#A33508',
  danger: '#B3172F',
  success: '#0E6A31',
  warning: '#8A4F00',
  info: '#1B5FBB',
  overlay: '#11151C88',
};

export type ThemeMode = 'system' | 'dark' | 'light';
export const THEME_MODES: ThemeMode[] = ['system', 'light', 'dark'];

export const colors: Palette = { ...darkColors };

let mode: ThemeMode = 'system';
let scheme: 'dark' | 'light' = 'dark';
let version = 0;
const listeners = new Set<() => void>();

function systemScheme(): 'dark' | 'light' {
  try {
    return Appearance.getColorScheme() === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function apply(): void {
  const next = mode === 'system' ? systemScheme() : mode;
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.style.colorScheme = next;
    document.documentElement.style.backgroundColor = (next === 'light' ? lightColors : darkColors).outer;
  }
  if (next === scheme && version > 0) return;
  scheme = next;
  Object.assign(colors, next === 'light' ? lightColors : darkColors);
  version++;
  listeners.forEach((fn) => fn());
}

/** Sets the theme mode (from the profile setting); 'system' follows the phone or browser. */
export function setThemeMode(m: ThemeMode): void {
  mode = m;
  apply();
}

export function getThemeMode(): ThemeMode {
  return mode;
}

/** The theme actually shown right now. */
export function getScheme(): 'dark' | 'light' {
  return scheme;
}

/** Changes every time the colors change (for useSyncExternalStore). */
export function getThemeVersion(): number {
  return version;
}

export function subscribeTheme(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

try {
  Appearance.addChangeListener(() => {
    if (mode === 'system') apply();
  });
} catch {
  /* no Appearance (tests) */
}

/** WCAG contrast ratio of two #RRGGBB colors (1…21). */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export const radius = { sm: 8, md: 14, lg: 20, pill: 999 };
export const space = (n: number) => n * 4;
