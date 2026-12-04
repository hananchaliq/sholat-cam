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

/**
 * Four intentional themes built strictly around SholatCam's 3-color identity:
 * Emerald green accent, crisp white/ivory contrast, and refined dark charcoal.
 */
export const THEMES: ThemeOption[] = [
  {
    id: 'emerald-dark',
    label: 'Obsidian Emerald',
    subtitle: 'Gelap elegan · Kontras tinggi',
    swatch: '#10B981',
    bgPreview: '#080C0A',
    surfacePreview: '#111916',
    themeColor: '#080C0A',
    isDark: true,
  },
  {
    id: 'midnight-amoled',
    label: 'Pure AMOLED',
    subtitle: 'Hitam pekat · Hemat baterai OLED',
    swatch: '#34D399',
    bgPreview: '#020403',
    surfacePreview: '#0B100E',
    themeColor: '#020403',
    isDark: true,
  },
  {
    id: 'warm-sand',
    label: 'Alabaster Crisp',
    subtitle: 'Putih bersih · Profesional terang',
    swatch: '#047857',
    bgPreview: '#F5F7F6',
    surfacePreview: '#FFFFFF',
    themeColor: '#F5F7F6',
    isDark: false,
  },
  {
    id: 'sage-light',
    label: 'Mist Emerald',
    subtitle: 'Hijau lembut · Nyaman di siang hari',
    swatch: '#047857',
    bgPreview: '#EBF2EE',
    surfacePreview: '#FFFFFF',
    themeColor: '#EBF2EE',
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
    // ignore storage quota errors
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
