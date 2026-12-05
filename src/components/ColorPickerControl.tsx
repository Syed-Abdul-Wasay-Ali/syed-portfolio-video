import { useCallback, useEffect, useRef, useState } from 'react'
import { Palette, Pipette, RotateCcw, X } from 'lucide-react'
import {
  ACCENT_PRESETS,
  BG_PRESETS,
  DEFAULT_SITE_COLOR,
  SITE_COLOR_EVENT,
  applySiteColor,
  getStoredSiteColor,
  hexToHsv,
  hsvToHex,
  normalizeHex,
  resetSiteColor,
  type SiteColorConfig,
} from '../lib/siteColor'

type PickerTab = 'accent' | 'bg'

interface ColorPickerControlProps {
  compact?: boolean
  onOpenChange?: (open: boolean) => void
}

export default function ColorPickerControl({ compact = false, onOpenChange }: ColorPickerControlProps) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<PickerTab>('accent')
  const [config, setConfig] = useState<SiteColorConfig>(() => getStoredSiteColor())
  const activeHex = tab === 'accent' ? config.accent : config.bg
  const [hsv, setHsv] = useState<[number, number, number]>(() => hexToHsv(activeHex))
  const [hexDraft, setHexDraft] = useState<string>(activeHex)

  const wrapperRef = useRef<HTMLDivElement>(null)
  const svPadRef = useRef<HTMLDivElement>(null)
  const hueBarRef = useRef<HTMLDivElement>(null)
  const nativeInputRef = useRef<HTMLInputElement>(null)

  const setOpenState = useCallback(
    (next: boolean) => {
      setOpen(next)
      onOpenChange?.(next)
    },
    [onOpenChange],
  )

  // Keep HSV + hex draft synced when tab or external color changes
  useEffect(() => {
    const targetHex = tab === 'accent' ? config.accent : config.bg
    setHsv(hexToHsv(targetHex))
    setHexDraft(targetHex)
  }, [tab, config.accent, config.bg])

  // Listen for cross-component / cross-tab color updates
  useEffect(() => {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<{ config: SiteColorConfig }>).detail
      if (detail?.config) {
        setConfig(detail.config)
      }
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'sp-site-color') {
        const next = getStoredSiteColor()
        setConfig(next)
        applySiteColor(next, false)
      }
    }
    window.addEventListener(SITE_COLOR_EVENT, onCustom)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(SITE_COLOR_EVENT, onCustom)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  // Close on Escape or outside pointerdown
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenState(false)
    }
    const onDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpenState(false)
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onDown)
    }
  }, [open, setOpenState])

  const commitColor = useCallback(
    (next: SiteColorConfig) => {
      setConfig(next)
      applySiteColor(next, true)
    },
    [],
  )

  const applyHsv = useCallback(
    (h: number, s: number, v: number) => {
      const clampedH = ((h % 360) + 360) % 360
      const clampedS = Math.max(0, Math.min(100, s))
      const clampedV = Math.max(0, Math.min(100, v))
      const hex = hsvToHex(clampedH, clampedS, clampedV)
      setHsv([clampedH, clampedS, clampedV])
      setHexDraft(hex)
      if (tab === 'accent') {
        commitColor({ ...config, accent: hex })
      } else {
        commitColor({ ...config, customBg: true, bg: hex })
      }
    },
    [tab, config, commitColor],
  )

  const updateFromSvPointer = useCallback(
    (clientX: number, clientY: number) => {
      const el = svPadRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const s = ((clientX - rect.left) / Math.max(rect.width, 1)) * 100
      const v = (1 - (clientY - rect.top) / Math.max(rect.height, 1)) * 100
      applyHsv(hsv[0], s, v)
    },
    [hsv, applyHsv],
  )

  const updateFromHuePointer = useCallback(
    (clientX: number) => {
      const el = hueBarRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(rect.width, 1)))
      applyHsv(ratio * 359.5, hsv[1], hsv[2])
    },
    [hsv, applyHsv],
  )

  const handleSvPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    updateFromSvPointer(e.clientX, e.clientY)
  }

  const handleSvPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons === 0) return
    e.stopPropagation()
    updateFromSvPointer(e.clientX, e.clientY)
  }

  const handleHuePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    updateFromHuePointer(e.clientX)
  }

  const handleHuePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons === 0) return
    e.stopPropagation()
    updateFromHuePointer(e.clientX)
  }

  const handleHexInput = (val: string) => {
    setHexDraft(val)
    const trimmed = val.trim().replace(/^#/, '')
    if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
      const norm = `#${trimmed.toUpperCase()}`
      setHsv(hexToHsv(norm))
      if (tab === 'accent') {
        commitColor({ ...config, accent: norm })
      } else {
        commitColor({ ...config, customBg: true, bg: norm })
      }
    }
  }

  const handleHexBlur = () => {
    const fallback = tab === 'accent' ? config.accent : config.bg
    const norm = normalizeHex(hexDraft, fallback)
    setHexDraft(norm)
    setHsv(hexToHsv(norm))
    if (tab === 'accent') {
      commitColor({ ...config, accent: norm })
    } else if (config.customBg) {
      commitColor({ ...config, bg: norm })
    }
  }

  const handleReset = () => {
    resetSiteColor()
    setConfig({ ...DEFAULT_SITE_COLOR })
    setTab('accent')
  }

  const isCustomized =
    config.accent !== DEFAULT_SITE_COLOR.accent || config.customBg

  const pureHueHex = hsvToHex(hsv[0], 100, 100)

  return (
    <div
      ref={wrapperRef}
      className="relative"
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => setOpenState(!open)}
        aria-expanded={open}
        aria-label="Select website color"
        title="Select any website color"
        className={
          compact
            ? 'inline-flex items-center gap-1.5 rounded-full border border-ink-500/70 bg-ink-700/75 px-2.5 py-[5px] font-mono text-[10px] tracking-[0.14em] text-paper uppercase transition-colors hover:border-green'
            : `inline-flex items-center gap-2 border px-3 py-1.5 font-mono text-[11px] tracking-[0.16em] uppercase backdrop-blur-md transition-colors ${
                open
                  ? 'border-studioAccent bg-studioAccent/15 text-studioAccent'
                  : 'border-studioInk/20 bg-studioSurface/80 text-studioInk hover:border-studioAccent/70 hover:text-studioAccent'
              }`
        }
      >
        <span
          aria-hidden="true"
          className="inline-block h-2.5 w-2.5 rounded-full border border-white/40"
          style={{
            backgroundColor: config.accent,
            boxShadow: `0 0 10px ${config.accent}`,
          }}
        />
        <span className={compact ? 'hidden sm:inline' : ''}>COLOR</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Website color customizer"
          className={`fixed right-4 top-16 z-50 w-[292px] border border-studioInk/20 bg-studioSurface/95 p-3.5 text-studioInk shadow-2xl backdrop-blur-xl sm:absolute sm:right-0 sm:top-full sm:mt-2 ${
            compact ? 'rounded-md' : ''
          }`}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-studioInk/12 pb-2.5">
            <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.18em] text-studioAccent uppercase">
              <Palette className="h-3.5 w-3.5" />
              <span>SITE COLOR</span>
            </div>
            <div className="flex items-center gap-1.5">
              {isCustomized && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 border border-studioInk/18 px-1.5 py-0.5 font-mono text-[9px] tracking-[0.14em] text-studioMuted uppercase transition-colors hover:border-studioAccent/60 hover:text-studioAccent"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  <span>RESET</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpenState(false)}
                aria-label="Close color selector"
                className="inline-flex h-5 w-5 items-center justify-center border border-studioInk/15 text-studioMuted transition-colors hover:border-studioAccent hover:text-studioAccent"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>

          {/* Target Tabs: Accent vs Background */}
          <div className="mt-2.5 grid grid-cols-2 gap-1 border border-studioInk/15 bg-studioVoid/60 p-0.5">
            <button
              type="button"
              onClick={() => setTab('accent')}
              className={`py-1 font-mono text-[9px] tracking-[0.15em] uppercase transition-colors ${
                tab === 'accent'
                  ? 'bg-studioAccent/22 text-studioAccent'
                  : 'text-studioMuted hover:text-studioInk'
              }`}
            >
              ACCENT &amp; GLOW
            </button>
            <button
              type="button"
              onClick={() => setTab('bg')}
              className={`py-1 font-mono text-[9px] tracking-[0.15em] uppercase transition-colors ${
                tab === 'bg'
                  ? 'bg-studioAccent/22 text-studioAccent'
                  : 'text-studioMuted hover:text-studioInk'
              }`}
            >
              BACKGROUND
            </button>
          </div>

          {/* Auto Dark Tint vs Custom Background Toggle when on BG tab */}
          {tab === 'bg' && (
            <div className="mt-2 flex items-center justify-between gap-2 font-mono text-[9px] tracking-[0.12em] uppercase">
              <span className="text-studioMuted">SKY &amp; CANVAS MODE</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => commitColor({ ...config, customBg: false })}
                  className={`border px-2 py-0.5 transition-colors ${
                    !config.customBg
                      ? 'border-studioAccent/70 bg-studioAccent/18 text-studioAccent'
                      : 'border-studioInk/15 text-studioMuted hover:text-studioInk'
                  }`}
                >
                  AUTO
                </button>
                <button
                  type="button"
                  onClick={() => commitColor({ ...config, customBg: true })}
                  className={`border px-2 py-0.5 transition-colors ${
                    config.customBg
                      ? 'border-studioAccent/70 bg-studioAccent/18 text-studioAccent'
                      : 'border-studioInk/15 text-studioMuted hover:text-studioInk'
                  }`}
                >
                  CUSTOM
                </button>
              </div>
            </div>
          )}

          {/* 2D Saturation / Value Color Spectrum Pad */}
          <div
            ref={svPadRef}
            role="slider"
            aria-label={tab === 'accent' ? 'Accent saturation and brightness' : 'Background saturation and brightness'}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(hsv[1])}
            tabIndex={0}
            onPointerDown={handleSvPointerDown}
            onPointerMove={handleSvPointerMove}
            className="relative mt-2.5 h-32 w-full cursor-crosshair select-none overflow-hidden border border-studioInk/20 touch-none"
            style={{
              backgroundColor: pureHueHex,
              backgroundImage:
                'linear-gradient(to top, #000000, transparent), linear-gradient(to right, #ffffff, transparent)',
            }}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.85)]"
              style={{
                left: `${hsv[1]}%`,
                top: `${100 - hsv[2]}%`,
                backgroundColor: activeHex,
              }}
            />
          </div>

          {/* 360° Continuous Hue Spectrum Bar */}
          <div
            ref={hueBarRef}
            role="slider"
            aria-label="Color hue"
            aria-valuemin={0}
            aria-valuemax={360}
            aria-valuenow={Math.round(hsv[0])}
            tabIndex={0}
            onPointerDown={handleHuePointerDown}
            onPointerMove={handleHuePointerMove}
            className="relative mt-2.5 h-3.5 w-full cursor-ew-resize select-none border border-studioInk/20 touch-none"
            style={{
              background:
                'linear-gradient(90deg, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
            }}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 h-4 w-2 -translate-x-1/2 -translate-y-1/2 border border-white bg-black/75 shadow"
              style={{ left: `${(hsv[0] / 360) * 100}%` }}
            />
          </div>

          {/* Direct HEX Input + Native OS Picker / Eyedropper */}
          <div className="mt-2.5 flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-7 w-7 shrink-0 border border-studioInk/25"
              style={{ backgroundColor: activeHex }}
            />
            <input
              type="text"
              value={hexDraft}
              onChange={(e) => handleHexInput(e.target.value)}
              onBlur={handleHexBlur}
              maxLength={7}
              aria-label="Hex color code"
              spellCheck={false}
              className="h-7 min-w-0 flex-1 border border-studioInk/20 bg-studioVoid/80 px-2 font-mono text-[11px] tracking-[0.12em] text-studioInk uppercase focus:border-studioAccent focus:outline-none"
            />
            <label
              title="Open system color picker"
              className="relative inline-flex h-7 cursor-pointer items-center gap-1 border border-studioInk/20 bg-studioSurfaceAlt/80 px-2 font-mono text-[9px] tracking-[0.12em] text-studioInk uppercase transition-colors hover:border-studioAccent hover:text-studioAccent"
            >
              <Pipette className="h-3 w-3" />
              <span>PICK</span>
              <input
                ref={nativeInputRef}
                type="color"
                value={activeHex}
                onChange={(e) => {
                  const hex = e.target.value.toUpperCase()
                  setHsv(hexToHsv(hex))
                  setHexDraft(hex)
                  if (tab === 'accent') {
                    commitColor({ ...config, accent: hex })
                  } else {
                    commitColor({ ...config, customBg: true, bg: hex })
                  }
                }}
                aria-label="System color picker"
                className="sr-only"
              />
            </label>
          </div>

          {/* Curated Studio Swatches */}
          <div className="mt-3 border-t border-studioInk/12 pt-2.5">
            <div className="font-mono text-[9px] tracking-[0.16em] text-studioMuted uppercase">
              {tab === 'accent' ? 'STUDIO PRESETS' : 'SURFACE PRESETS'}
            </div>
            {tab === 'accent' ? (
              <div className="mt-2 grid grid-cols-8 gap-1.5">
                {ACCENT_PRESETS.map((preset) => {
                  const selected = config.accent.toUpperCase() === preset.hex
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      title={preset.name}
                      aria-label={`Select ${preset.name} accent`}
                      onClick={() => commitColor({ ...config, accent: preset.hex })}
                      className={`h-6 w-full border transition-transform hover:scale-110 ${
                        selected ? 'scale-110 border-white ring-1 ring-studioAccent' : 'border-studioInk/25'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    />
                  )
                })}
              </div>
            ) : (
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {BG_PRESETS.map((preset) => {
                  const selected =
                    preset.customBg === config.customBg &&
                    (!preset.customBg || config.bg.toUpperCase() === preset.hex)
                  return (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() =>
                        commitColor({
                          ...config,
                          customBg: preset.customBg,
                          bg: preset.hex,
                        })
                      }
                      className={`flex items-center gap-1.5 border px-1.5 py-1 text-left font-mono text-[9px] tracking-[0.08em] uppercase transition-colors ${
                        selected
                          ? 'border-studioAccent bg-studioAccent/15 text-studioAccent'
                          : 'border-studioInk/15 bg-studioVoid/50 text-studioMuted hover:border-studioInk/40 hover:text-studioInk'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 border border-white/30"
                        style={{ backgroundColor: preset.hex }}
                      />
                      <span className="truncate">{preset.name}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
