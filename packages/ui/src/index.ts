export type Theme = 'night' | 'day'
export const themeNames = { night: 'Stadium Night', day: 'Modern Scorebook' } as const
export const themeKey = 'krikbuzz.theme'
export function parseTheme(value: unknown): Theme {
  return value === 'day' ? 'day' : 'night'
}
export function savedTheme(): Theme {
  try {
    return parseTheme(localStorage.getItem(themeKey))
  } catch {
    return 'night'
  }
}
export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem(themeKey, theme)
  } catch {
    /* Private browsing can disable storage. */
  }
}
