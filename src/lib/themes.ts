export type ThemeId =
  | 'emerald-dark'
  | 'midnight-amoled'
  | 'warm-sand'
  | 'sage-light'

export interface ThemeOption {
  id: ThemeId
  label: string
  swatch: string
  isDark: boolean
}

export const THEMES: ThemeOption[] = [
  { id: 'emerald-dark', label: 'Emerald Dark', swatch: '#10B981', isDark: true },
  { id: 'midnight-amoled', label: 'Midnight AMOLED', swatch: '#38BDF8', isDark: true },
  { id: 'warm-sand', label: 'Warm Sand', swatch: '#0F766E', isDark: false },
  { id: 'sage-light', label: 'Sage Light', swatch: '#15803D', isDark: false },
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
  localStorage.setItem(THEME_KEY, theme)
}

export function applyThemeToDocument(theme: ThemeId): void {
  document.documentElement.setAttribute('data-theme', theme)
}
