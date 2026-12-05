// Reader modes: light (default), dark, sepia, night.
// The single source of truth for the palette itself is src/index.css
// (:root + [data-theme='...'] channel blocks); these entries drive the
// header switcher swatches and the <meta name="theme-color"> sync.

export const THEME_MODES = [
  { id: 'dark', label: 'Obsidian', hint: 'default', canvas: '#07090D', accent: '#6CE5F5', meta: '#07090D' },
  { id: 'light', label: 'Light', hint: 'daylight', canvas: '#F5F4EF', accent: '#102A54', meta: '#F5F4EF' },
  { id: 'sepia', label: 'Sepia', hint: 'warm paper', canvas: '#EEE4CF', accent: '#6C4E26', meta: '#EEE4CF' },
  { id: 'night', label: 'Night', hint: 'dim, easy on the eyes', canvas: '#1B1916', accent: '#C29A5B', meta: '#1B1916' },
] as const

export type ThemeId = (typeof THEME_MODES)[number]['id']

const KEY = 'sp-theme'

export function getStoredTheme(): ThemeId {
  try {
    const m = localStorage.getItem(KEY)
    if (m === 'light' || m === 'dark' || m === 'sepia' || m === 'night') return m
  } catch {
    /* storage blocked, fall through to dark */
  }
  return 'dark'
}

import { applySiteColor, getStoredSiteColor } from './siteColor'

export function applyTheme(id: ThemeId) {
  const root = document.documentElement
  root.setAttribute('data-theme', id)
  try {
    localStorage.setItem(KEY, id)
  } catch {
    /* ignore */
  }
  const t = THEME_MODES.find((m) => m.id === id)
  const meta = document.querySelector('meta[name="theme-color"]')
  if (t && meta) meta.setAttribute('content', t.meta)

  // Selecting an explicit reader preset restores preset canvas while keeping user's custom accent
  const current = getStoredSiteColor()
  if (current.customBg) {
    applySiteColor({ ...current, customBg: false }, true)
  } else {
    applySiteColor(current, false)
  }
}
