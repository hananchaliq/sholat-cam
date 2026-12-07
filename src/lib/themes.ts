export type ThemeId =
  | 'nocturne-gold'
  | 'porcelain-cobalt'
  | 'obsidian-bronze'
  | 'stone-teal'

export interface ThemeOption {
  id: ThemeId
  label: string
  subtitle: string
  /** 60% dominant base hex */
  base60: string
  /** 30% structural surface hex */
  surface30: string
  /** 10% accent highlight hex */
  accent10: string
  themeColor: string
  isDark: boolean
}

/**
 * Strict 60-30-10 Color Architecture across 4 distinct editorial & iOS-native themes:
 * - 60% Dominant Base (canvas & breathing room)
 * - 30% Secondary Structural Surface (grouped lists, panels, chrome)
 * - 10% High-Contrast Accent (primary CTAs, active pill, live markers)
 */
export const THEMES: ThemeOption[] = [
  {
    id: 'nocturne-gold',
    label: 'Nocturne Gold',
    subtitle: '60% Navy · 30% Slate · 10% Brass Gold',
    base60: '#0B101B',
    surface30: '#141C2E',
    accent10: '#E0B05C',
    themeColor: '#0B101B',
    isDark: true,
  },
  {
    id: 'porcelain-cobalt',
    label: 'Porcelain Cobalt',
    subtitle: '60% Porcelain · 30% White · 10% Cobalt',
    base60: '#F3F6FA',
    surface30: '#FFFFFF',
    accent10: '#1D4ED8',
    themeColor: '#F3F6FA',
    isDark: false,
  },
  {
    id: 'obsidian-bronze',
    label: 'Obsidian Bronze',
    subtitle: '60% Obsidian · 30% Zinc · 10% Champagne',
    base60: '#09090B',
    surface30: '#151519',
    accent10: '#EAB308',
    themeColor: '#09090B',
    isDark: true,
  },
  {
    id: 'stone-teal',
    label: 'Stone Teal',
    subtitle: '60% Stone · 30% White · 10% Deep Teal',
    base60: '#F1F4F5',
    surface30: '#FFFFFF',
    accent10: '#0F766E',
    themeColor: '#F1F4F5',
    isDark: false,
  },
]

const THEME_KEY = 'sholatcam_theme_v2'

export function loadTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(THEME_KEY) as ThemeId | null
    if (saved && THEMES.some((t) => t.id === saved)) return saved
    return 'nocturne-gold'
  } catch {
    return 'nocturne-gold'
  }
}

export function saveTheme(theme: ThemeId): void {
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    // ignore storage errors
  }
}

export function applyThemeToDocument(theme: ThemeId): void {
  document.documentElement.setAttribute('data-theme', theme)
  const meta = document.querySelector('meta[name="theme-color"]')
  const found = THEMES.find((t) => t.id === theme)
  if (meta && found) {
    meta.setAttribute('content', found.themeColor)
  }
}
