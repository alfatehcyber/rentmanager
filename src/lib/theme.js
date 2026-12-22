export const isDark = () => document.documentElement.classList.contains('dark')

export function setDark(dark) {
  document.documentElement.classList.toggle('dark', dark)
  localStorage.setItem('theme', dark ? 'dark' : 'light')
}

// index.html must stay free of inline scripts (CSP), so this runs first in main.jsx.
export function applySavedTheme() {
  const saved = localStorage.getItem('theme')
  const dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches
  document.documentElement.classList.toggle('dark', dark)
}
