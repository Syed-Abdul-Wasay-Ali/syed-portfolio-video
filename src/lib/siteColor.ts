// Unified real-time website color engine (3D WebGL Obsidian Studio + Classic Archive)
// Supports any arbitrary hex color for accent and optional custom background,
// with automatic WCAG luminance adaptation so HUD and page copy stay legible on any color.

export interface SiteColorConfig {
  accent: string
  customBg: boolean
  bg: string
}

export interface SitePalette {
  accentHex: string
  accentRgb: [number, number, number]
  accentTextHex: string
  accentTextRgb: [number, number, number]
  accentDeepHex: string
  accentDeepRgb: [number, number, number]
  accentBrightHex: string
  accentBrightRgb: [number, number, number]
  voidHex: string
  voidRgb: [number, number, number]
  surfaceHex: string
  surfaceRgb: [number, number, number]
  surfaceAltHex: string
  surfaceAltRgb: [number, number, number]
  inkHex: string
  inkRgb: [number, number, number]
  mutedHex: string
  mutedRgb: [number, number, number]
  terrainHex: string
  terrainWireHex: string
  isLightBg: boolean
  isCustomAccent: boolean
  customBg: boolean
}

export const DEFAULT_SITE_COLOR: SiteColorConfig = {
  accent: '#6CE5F5',
  customBg: false,
  bg: '#07090D',
}

export const ACCENT_PRESETS = [
  { name: 'Cryo Cyan', hex: '#6CE5F5' },
  { name: 'Crimson', hex: '#FF3B5C' },
  { name: 'Solar Gold', hex: '#FFB830' },
  { name: 'Emerald', hex: '#2EE59D' },
  { name: 'Ultraviolet', hex: '#A855F7' },
  { name: 'Cobalt', hex: '#4D8BFF' },
  { name: 'Rose', hex: '#FF5CA8' },
  { name: 'Glacier', hex: '#E6EEF8' },
] as const

export const BG_PRESETS = [
  { name: 'Auto Obsidian', customBg: false, hex: '#07090D' },
  { name: 'Pitch Void', customBg: true, hex: '#040507' },
  { name: 'Deep Navy', customBg: true, hex: '#0A1324' },
  { name: 'Volcanic', customBg: true, hex: '#14090D' },
  { name: 'Studio Paper', customBg: true, hex: '#F4F2EC' },
  { name: 'Warm Sand', customBg: true, hex: '#EDE4D3' },
] as const

const STORAGE_KEY = 'sp-site-color'
export const SITE_COLOR_EVENT = 'sp-site-color-change'

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

export function normalizeHex(input: string, fallback: string): string {
  const clean = input.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = clean[0] + clean[0]
    const g = clean[1] + clean[1]
    const b = clean[2] + clean[2]
    return `#${(r + g + b).toUpperCase()}`
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toUpperCase()}`
  }
  return fallback
}

export function hexToRgb(hex: string): [number, number, number] {
  const norm = normalizeHex(hex, '#6CE5F5').slice(1)
  return [
    parseInt(norm.slice(0, 2), 16),
    parseInt(norm.slice(2, 4), 16),
    parseInt(norm.slice(4, 6), 16),
  ]
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase()
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0)
        break
      case gn:
        h = (bn - rn) / d + 2
        break
      case bn:
        h = (rn - gn) / d + 4
        break
    }
    h *= 60
  }
  return [h, s * 100, l * 100]
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360 / 360
  const sn = clamp(s, 0, 100) / 100
  const ln = clamp(l, 0, 100) / 100
  if (sn === 0) {
    const v = Math.round(ln * 255)
    return [v, v, v]
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t
    if (tt < 0) tt += 1
    if (tt > 1) tt -= 1
    if (tt < 1 / 6) return p + (q - p) * 6 * tt
    if (tt < 1 / 2) return q
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6
    return p
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn
  const p = 2 * ln - q
  return [
    Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, hn) * 255),
    Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  ]
}

export function hexToHsv(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex)
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const d = max - min
  let h = 0
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  const s = max === 0 ? 0 : (d / max) * 100
  const v = max * 100
  return [h, s, v]
}

export function hsvToHex(h: number, s: number, v: number): string {
  const hn = ((h % 360) + 360) % 360
  const sn = clamp(s, 0, 100) / 100
  const vn = clamp(v, 0, 100) / 100
  const c = vn * sn
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1))
  const m = vn - c
  let r = 0
  let g = 0
  let b = 0
  if (hn < 60) [r, g, b] = [c, x, 0]
  else if (hn < 120) [r, g, b] = [x, c, 0]
  else if (hn < 180) [r, g, b] = [0, c, x]
  else if (hn < 240) [r, g, b] = [0, x, c]
  else if (hn < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255)
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  const k = clamp(t, 0, 1)
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ]
}

export function relativeLuminance(rgb: [number, number, number]): number {
  const lin = rgb.map((c) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
}

function triple(rgb: [number, number, number]): string {
  return `${rgb[0]} ${rgb[1]} ${rgb[2]}`
}

export function buildSitePalette(config: SiteColorConfig): SitePalette {
  const accentHex = normalizeHex(config.accent, DEFAULT_SITE_COLOR.accent)
  const accentRgb = hexToRgb(accentHex)
  const [ah, as, al] = rgbToHsl(accentRgb[0], accentRgb[1], accentRgb[2])
  const isCustomAccent = accentHex !== DEFAULT_SITE_COLOR.accent

  let voidRgb: [number, number, number]
  if (config.customBg) {
    voidRgb = hexToRgb(normalizeHex(config.bg, DEFAULT_SITE_COLOR.bg))
  } else if (!isCustomAccent) {
    voidRgb = [7, 9, 13]
  } else {
    // Deep studio obsidian subtly harmonized to the chosen accent hue
    const darkTint = hslToRgb(ah, clamp(as * 0.45, 8, 42), 5.5)
    voidRgb = mixRgb([7, 9, 13], darkTint, 0.78)
  }

  const voidHex = rgbToHex(voidRgb[0], voidRgb[1], voidRgb[2])
  const lum = relativeLuminance(voidRgb)
  const isLightBg = lum > 0.36

  // Surface cards & secondary panels derived cleanly from void
  const surfaceRgb: [number, number, number] = isLightBg
    ? mixRgb(voidRgb, [255, 255, 255], 0.52)
    : mixRgb(voidRgb, [22, 28, 40], 0.34)
  const surfaceAltRgb: [number, number, number] = isLightBg
    ? mixRgb(voidRgb, [218, 222, 228], 0.36)
    : mixRgb(voidRgb, [36, 46, 64], 0.32)

  // High-contrast ink & muted labels
  const inkRgb: [number, number, number] = isLightBg
    ? [18, 22, 30]
    : mixRgb([216, 226, 238], accentRgb, isCustomAccent ? 0.08 : 0)
  const mutedRgb: [number, number, number] = isLightBg
    ? [86, 94, 108]
    : mixRgb([142, 158, 179], accentRgb, isCustomAccent ? 0.08 : 0)

  // Readable accent text variant (lifts dark accents on dark bg, deepens bright accents on light bg)
  let accentTextRgb: [number, number, number] = accentRgb
  if (isLightBg && relativeLuminance(accentRgb) > 0.32) {
    accentTextRgb = hslToRgb(ah, clamp(as, 25, 92), clamp(al * 0.56, 22, 38))
  } else if (!isLightBg && relativeLuminance(accentRgb) < 0.14) {
    accentTextRgb = hslToRgb(ah, clamp(as, 25, 95), clamp(Math.max(al, 58), 58, 76))
  }

  const accentBrightRgb = hslToRgb(ah, clamp(as, 20, 100), clamp(al + 12, 42, 86))
  const accentDeepRgb = hslToRgb(ah, clamp(as, 20, 95), clamp(al - 16, 18, 52))

  // 3D Terrain basalt tone harmonized to void + accent
  const terrainRgb: [number, number, number] = isLightBg
    ? mixRgb(voidRgb, [186, 194, 208], 0.45)
    : mixRgb(
        [26, 34, 48],
        mixRgb(voidRgb, accentRgb, 0.22),
        config.customBg ? 0.72 : isCustomAccent ? 0.52 : 0,
      )
  const terrainWireRgb: [number, number, number] = isLightBg
    ? mixRgb(accentTextRgb, [90, 102, 120], 0.45)
    : mixRgb([82, 116, 148], accentRgb, isCustomAccent ? 0.65 : 0)

  return {
    accentHex,
    accentRgb,
    accentTextHex: rgbToHex(accentTextRgb[0], accentTextRgb[1], accentTextRgb[2]),
    accentTextRgb,
    accentDeepHex: rgbToHex(accentDeepRgb[0], accentDeepRgb[1], accentDeepRgb[2]),
    accentDeepRgb,
    accentBrightHex: rgbToHex(accentBrightRgb[0], accentBrightRgb[1], accentBrightRgb[2]),
    accentBrightRgb,
    voidHex,
    voidRgb,
    surfaceHex: rgbToHex(surfaceRgb[0], surfaceRgb[1], surfaceRgb[2]),
    surfaceRgb,
    surfaceAltHex: rgbToHex(surfaceAltRgb[0], surfaceAltRgb[1], surfaceAltRgb[2]),
    surfaceAltRgb,
    inkHex: rgbToHex(inkRgb[0], inkRgb[1], inkRgb[2]),
    inkRgb,
    mutedHex: rgbToHex(mutedRgb[0], mutedRgb[1], mutedRgb[2]),
    mutedRgb,
    terrainHex: rgbToHex(terrainRgb[0], terrainRgb[1], terrainRgb[2]),
    terrainWireHex: rgbToHex(terrainWireRgb[0], terrainWireRgb[1], terrainWireRgb[2]),
    isLightBg,
    isCustomAccent,
    customBg: config.customBg,
  }
}

export function getStoredSiteColor(): SiteColorConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_SITE_COLOR }
    const parsed = JSON.parse(raw) as Partial<SiteColorConfig>
    return {
      accent: normalizeHex(parsed.accent || DEFAULT_SITE_COLOR.accent, DEFAULT_SITE_COLOR.accent),
      customBg: Boolean(parsed.customBg),
      bg: normalizeHex(parsed.bg || DEFAULT_SITE_COLOR.bg, DEFAULT_SITE_COLOR.bg),
    }
  } catch {
    return { ...DEFAULT_SITE_COLOR }
  }
}

const CLASSIC_BG_VARS = [
  '--c-canvas',
  '--c-mist',
  '--c-paper',
  '--c-muted',
  '--c-ink-950',
  '--c-ink-900',
  '--c-ink-800',
  '--c-ink-700',
  '--c-ink-600',
  '--c-ink-500',
  '--c-ink-400',
] as const

const CLASSIC_ACCENT_VARS = [
  '--c-green',
  '--c-green-bright',
  '--c-green-deep',
  '--c-green-readable',
  '--c-sky',
  '--c-acid',
  '--c-hoverline',
  '--c-glow',
] as const

export function applySiteColor(config: SiteColorConfig, persist = true): SitePalette {
  const clean: SiteColorConfig = {
    accent: normalizeHex(config.accent, DEFAULT_SITE_COLOR.accent),
    customBg: Boolean(config.customBg),
    bg: normalizeHex(config.bg, DEFAULT_SITE_COLOR.bg),
  }
  const palette = buildSitePalette(clean)
  const root = document.documentElement

  // 3D Studio HUD semantic CSS vars
  root.style.setProperty('--s-accent', triple(palette.accentTextRgb))
  root.style.setProperty('--s-accent-raw', triple(palette.accentRgb))
  root.style.setProperty('--s-void', triple(palette.voidRgb))
  root.style.setProperty('--s-surface', triple(palette.surfaceRgb))
  root.style.setProperty('--s-surface-alt', triple(palette.surfaceAltRgb))
  root.style.setProperty('--s-ink', triple(palette.inkRgb))
  root.style.setProperty('--s-muted', triple(palette.mutedRgb))

  // Sync Classic / Project / Brand / Admin CSS vars as well
  if (palette.isCustomAccent || clean.customBg) {
    root.style.setProperty('--c-green', triple(palette.accentTextRgb))
    root.style.setProperty('--c-green-bright', triple(palette.accentBrightRgb))
    root.style.setProperty('--c-green-deep', triple(palette.accentDeepRgb))
    root.style.setProperty('--c-green-readable', triple(palette.accentTextRgb))
    root.style.setProperty('--c-sky', triple(palette.accentRgb))
    root.style.setProperty('--c-acid', triple(palette.accentTextRgb))
    root.style.setProperty('--c-hoverline', triple(palette.accentTextRgb))
    root.style.setProperty('--c-glow', triple(palette.accentRgb))
  } else {
    CLASSIC_ACCENT_VARS.forEach((v) => root.style.removeProperty(v))
  }

  if (clean.customBg) {
    root.style.setProperty('--c-canvas', triple(palette.voidRgb))
    root.style.setProperty('--c-mist', triple(palette.surfaceRgb))
    root.style.setProperty('--c-paper', triple(palette.inkRgb))
    root.style.setProperty('--c-muted', triple(palette.mutedRgb))
    root.style.setProperty('--c-ink-950', triple(palette.surfaceRgb))
    root.style.setProperty('--c-ink-900', triple(palette.surfaceRgb))
    root.style.setProperty('--c-ink-800', triple(palette.surfaceAltRgb))
    root.style.setProperty('--c-ink-700', triple(palette.surfaceAltRgb))
    const borderRgb = mixRgb(palette.voidRgb, palette.inkRgb, 0.22)
    const borderStrongRgb = mixRgb(palette.voidRgb, palette.inkRgb, 0.34)
    root.style.setProperty('--c-ink-600', triple(borderRgb))
    root.style.setProperty('--c-ink-500', triple(borderStrongRgb))
    root.style.setProperty('--c-ink-400', triple(borderRgb))
  } else {
    CLASSIC_BG_VARS.forEach((v) => root.style.removeProperty(v))
  }

  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', palette.voidHex)

  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(clean))
    } catch {
      /* ignore storage errors */
    }
  }

  window.dispatchEvent(
    new CustomEvent(SITE_COLOR_EVENT, {
      detail: { config: clean, palette },
    }),
  )

  return palette
}

export function resetSiteColor(): SitePalette {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
  return applySiteColor({ ...DEFAULT_SITE_COLOR }, false)
}

export function initSiteColor(): SitePalette {
  return applySiteColor(getStoredSiteColor(), false)
}
