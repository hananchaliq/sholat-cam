export type ThemeId =
  | 'emerald-dark'
  | 'midnight-amoled'
  | 'warm-sand'
  | 'sage-light'

export interface ThemeOption {
  id: ThemeId
  label: string
  subtitle: string
  swatch: string
  bgPreview: string
  surfacePreview: string
  themeColor: string
  isDark: boolean
}

export const THEMES: ThemeOption[] = [
  {
    id: 'emerald-dark',
    label: 'Obsidian Dark',
    subtitle: 'Gelap elegan khas iOS',
    swatch: '#10B981',
    bgPreview: '#070A09',
    surfacePreview: '#121816',
    themeColor: '#070A09',
    isDark: true,
  },
  {
    id: 'midnight-amoled',
    label: 'Pure OLED',
    subtitle: 'Hitam pekat hemat baterai',
    swatch: '#34D399',
    bgPreview: '#000000',
    surfacePreview: '#0C110F',
    themeColor: '#000000',
    isDark: true,
  },
  {
    id: 'warm-sand',
    label: 'Alabaster Light',
    subtitle: 'Putih bersih profesional',
    swatch: '#047857',
    bgPreview: '#F2F4F3',
    surfacePreview: '#FFFFFF',
    themeColor: '#F2F4F3',
    isDark: false,
  },
  {
    id: 'sage-light',
    label: 'Mist Sage',
    subtitle: 'Hijau lembut siang hari',
    swatch: '#047857',
    bgPreview: '#E8F0EC',
    surfacePreview: '#FFFFFF',
    themeColor: '#E8F0EC',
    isDark: false,
  },
]

const THEME_KEY = 'sholatcam_theme_v1'

export function loadTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(THEME_KEY) as ThemeId | null
    if (saved && THEMES.some((t) => t.id === saved)) return saved
    return 'emerald-dark'
  } catch {
    return 'emerald-dark'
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
