import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Link2,
  Radio,
  Volume2,
  VolumeX,
} from 'lucide-react'
import {
  SPOTIFY_PRESETS,
  YTMUSIC_PRESETS,
  loadMusicPrefs,
  parseAnyMusicUrl,
  parseSpotifyUrl,
  parseYouTubeMusicUrl,
  saveMusicPrefs,
  type MusicSource,
  type StoredMusicPrefs,
  type StreamingProvider,
} from '../lib/musicPlayer'

interface MusicPlayerControlProps {
  compact?: boolean
  showAmbient?: boolean
  ambientOn?: boolean
  onAmbientChange?: (enabled: boolean) => void
  onOpenChange?: (open: boolean) => void
}

function SpotifyMark({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm4.58 14.42a.75.75 0 0 1-1.03.25c-2.82-1.72-6.37-2.11-10.55-1.15a.75.75 0 1 1-.33-1.46c4.58-1.05 8.51-.6 11.66 1.33a.75.75 0 0 1 .25 1.03Zm1.22-2.72a.94.94 0 0 1-1.29.31c-3.23-1.99-8.15-2.56-11.97-1.4a.94.94 0 1 1-.55-1.8c4.37-1.33 9.79-.68 13.5 1.6a.94.94 0 0 1 .31 1.29Zm.11-2.83C14.04 8.57 7.64 8.36 3.94 9.48a1.12 1.12 0 1 1-.65-2.15c4.25-1.29 11.32-1.04 15.79 1.61a1.12 1.12 0 1 1-1.17 1.93Z" />
    </svg>
  )
}

function YtMusicMark({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="10" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="6.6" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.72" />
      <polygon points="10.2,8.8 16.2,12 10.2,15.2" fill="currentColor" />
    </svg>
  )
}

export default function MusicPlayerControl({
  compact = false,
  showAmbient = false,
  ambientOn = false,
  onAmbientChange,
  onOpenChange,
}: MusicPlayerControlProps) {
  const [open, setOpen] = useState(false)
  const [prefs, setPrefs] = useState<StoredMusicPrefs>(() => loadMusicPrefs())
  const [rawSource, setSource] = useState<MusicSource>(() => (ambientOn ? 'ambient' : 'off'))
  const [activeTab, setActiveTab] = useState<'spotify' | 'ytmusic' | 'ambient'>(() => prefs.preferredProvider)
  const [urlDraft, setUrlDraft] = useState('')
  const [urlError, setUrlError] = useState<string | null>(null)

  const wrapperRef = useRef<HTMLDivElement>(null)

  // Derive effective source without synchronous setState in an effect
  const source: MusicSource =
    ambientOn ? 'ambient' : rawSource === 'ambient' ? 'off' : rawSource

  const setOpenState = useCallback(
    (next: boolean) => {
      setOpen(next)
      onOpenChange?.(next)
    },
    [onOpenChange],
  )

  // Close (collapse) popover on Escape or outside click while preserving active stream playback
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

  const commitPrefs = useCallback((next: StoredMusicPrefs) => {
    setPrefs(next)
    saveMusicPrefs(next)
  }, [])

  const selectProvider = useCallback(
    (provider: StreamingProvider) => {
      setActiveTab(provider)
      setUrlError(null)
      setUrlDraft('')
      if (source === 'ambient') {
        onAmbientChange?.(false)
      }
      setSource(provider)
      commitPrefs({ ...prefs, preferredProvider: provider })
    },
    [source, onAmbientChange, commitPrefs, prefs],
  )

  const selectAmbient = useCallback(() => {
    setActiveTab('ambient')
    setUrlError(null)
    setSource('ambient')
    onAmbientChange?.(true)
  }, [onAmbientChange])

  const stopAllAudio = useCallback(() => {
    if (source === 'ambient') {
      onAmbientChange?.(false)
    }
    setSource('off')
    setUrlError(null)
  }, [source, onAmbientChange])

  const handleToggleOpen = () => {
    const next = !open
    if (next && source === 'off') {
      // Opening the deck from off immediately arms the preferred streaming player so it is 1-click ready
      setActiveTab(prefs.preferredProvider)
      setSource(prefs.preferredProvider)
    }
    setOpenState(next)
  }

  const handlePickPreset = (provider: StreamingProvider, url: string) => {
    setUrlError(null)
    setUrlDraft('')
    if (source === 'ambient') {
      onAmbientChange?.(false)
    }
    setActiveTab(provider)
    setSource(provider)
    if (provider === 'spotify') {
      commitPrefs({ ...prefs, preferredProvider: 'spotify', spotifyUrl: url })
    } else {
      commitPrefs({ ...prefs, preferredProvider: 'ytmusic', ytmusicUrl: url })
    }
  }

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const raw = urlDraft.trim()
    if (!raw) {
      setUrlError('Paste a Spotify or YouTube Music link first.')
      return
    }
    const parsed = parseAnyMusicUrl(raw)
    if (!parsed) {
      setUrlError('Link not recognized. Paste a Spotify track/playlist URL or YouTube Music link.')
      return
    }
    setUrlError(null)
    setUrlDraft('')
    if (source === 'ambient') {
      onAmbientChange?.(false)
    }
    setActiveTab(parsed.provider)
    setSource(parsed.provider)
    if (parsed.provider === 'spotify') {
      commitPrefs({ ...prefs, preferredProvider: 'spotify', spotifyUrl: parsed.rawUrl })
    } else {
      commitPrefs({ ...prefs, preferredProvider: 'ytmusic', ytmusicUrl: parsed.rawUrl })
    }
  }

  const spotifyEmbed = useMemo(
    () => parseSpotifyUrl(prefs.spotifyUrl) ?? parseSpotifyUrl(SPOTIFY_PRESETS[0].url)!,
    [prefs.spotifyUrl],
  )
  const ytEmbed = useMemo(
    () => parseYouTubeMusicUrl(prefs.ytmusicUrl) ?? parseYouTubeMusicUrl(YTMUSIC_PRESETS[0].url)!,
    [prefs.ytmusicUrl],
  )

  const currentProvider: StreamingProvider | null =
    activeTab === 'spotify' ? 'spotify' : activeTab === 'ytmusic' ? 'ytmusic' : null
  const activeEmbed = currentProvider === 'spotify' ? spotifyEmbed : currentProvider === 'ytmusic' ? ytEmbed : null
  const activePresets = currentProvider === 'spotify' ? SPOTIFY_PRESETS : YTMUSIC_PRESETS
  const activeUrl = currentProvider === 'spotify' ? prefs.spotifyUrl : prefs.ytmusicUrl
  const matchedPreset = activePresets.find((p) => p.url === activeUrl) ?? null

  const isStreamingActive = source === 'spotify' || source === 'ytmusic'
  // Keep deck mounted in DOM while streaming so collapsing never interrupts iframe playback
  const shouldKeepMounted = open || isStreamingActive

  const statusLabel =
    source === 'spotify'
      ? 'SPOTIFY'
      : source === 'ytmusic'
        ? 'YT MUSIC'
        : source === 'ambient'
          ? 'AMBIENT: ON'
          : 'MUSIC: OFF'

  const triggerIcon =
    source === 'spotify' ? (
      <SpotifyMark className="h-3.5 w-3.5 text-[#1DB954]" />
    ) : source === 'ytmusic' ? (
      <YtMusicMark className="h-3.5 w-3.5 text-[#FF3B56]" />
    ) : source === 'ambient' ? (
      <Volume2 className="h-3 w-3 text-studioAccent" />
    ) : (
      <VolumeX className={`h-3 w-3 ${compact ? 'text-muted' : 'text-studioMuted'}`} />
    )

  return (
    <div
      ref={wrapperRef}
      className="relative"
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
    >
      {/* Compact Trigger Bar */}
      <div className="inline-flex items-center">
        <button
          type="button"
          onClick={handleToggleOpen}
          aria-expanded={open}
          aria-label="Open music selector for Spotify and YouTube Music"
          title="Select Spotify, YouTube Music, or studio ambient audio"
          className={
            compact
              ? `inline-flex items-center gap-1.5 border border-ink-500/70 bg-ink-700/75 px-2.5 py-[5px] font-mono text-[10px] tracking-[0.14em] text-paper uppercase transition-colors hover:border-green ${
                  source !== 'off' ? 'rounded-l-full border-r-0' : 'rounded-full'
                }`
              : `inline-flex w-fit items-center gap-2 border px-2.5 py-1 font-mono text-[10px] tracking-[0.16em] uppercase backdrop-blur-md transition-colors ${
                  open || source !== 'off'
                    ? 'border-studioAccent/60 bg-studioSurface/85 text-studioInk'
                    : 'border-studioInk/15 bg-studioSurface/70 text-studioInk/90 hover:border-studioAccent/60 hover:text-studioAccent'
                }`
          }
        >
          {triggerIcon}
          {source !== 'off' && (
            <span
              aria-hidden="true"
              className="inline-block h-1.5 w-1.5 rounded-full animate-pulse"
              style={{
                backgroundColor:
                  source === 'spotify'
                    ? '#1DB954'
                    : source === 'ytmusic'
                      ? '#FF3B56'
                      : 'rgb(var(--s-accent))',
              }}
            />
          )}
          <span className={compact ? 'hidden sm:inline' : ''}>{statusLabel}</span>
          {open ? (
            <ChevronUp className="h-3 w-3 opacity-70" />
          ) : (
            <ChevronDown className="h-3 w-3 opacity-70" />
          )}
        </button>

        {source !== 'off' && (
          <button
            type="button"
            onClick={stopAllAudio}
            aria-label="Stop music playback"
            title="Stop audio"
            className={
              compact
                ? 'inline-flex items-center justify-center rounded-r-full border border-ink-500/70 bg-ink-700/75 px-2 py-[5px] text-muted transition-colors hover:border-green hover:text-paper'
                : 'inline-flex items-center justify-center border border-l-0 border-studioAccent/60 bg-studioSurface/85 px-2 py-1 text-studioMuted backdrop-blur-md transition-colors hover:text-studioAccent'
            }
          >
            <VolumeX className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* Expandable Studio Music Deck (stays mounted while Spotify / YT Music is active) */}
      {shouldKeepMounted && (
        <div
          role="dialog"
          aria-label="Portfolio music selector"
          aria-hidden={!open}
          className={`fixed left-4 right-4 top-16 z-50 border border-studioInk/20 bg-studioSurface/96 p-3.5 text-studioInk shadow-2xl backdrop-blur-xl transition-all duration-200 sm:absolute sm:left-0 sm:right-auto sm:top-full sm:mt-2 sm:w-[368px] ${
            compact ? 'rounded-md' : ''
          } ${
            open
              ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
              : 'pointer-events-none -translate-y-2 scale-[0.98] opacity-0'
          }`}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-studioInk/12 pb-2.5">
            <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.18em] text-studioAccent uppercase">
              <Radio className="h-3.5 w-3.5" />
              <span>STUDIO MUSIC DECK</span>
            </div>
            <div className="flex items-center gap-1.5">
              {source !== 'off' && (
                <button
                  type="button"
                  onClick={stopAllAudio}
                  className="inline-flex items-center gap-1 border border-studioInk/18 px-2 py-0.5 font-mono text-[9px] tracking-[0.14em] text-studioMuted uppercase transition-colors hover:border-studioAccent/60 hover:text-studioAccent"
                >
                  <VolumeX className="h-2.5 w-2.5" />
                  <span>STOP</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpenState(false)}
                aria-label="Minimize music deck"
                title={isStreamingActive ? 'Minimize deck and keep music playing' : 'Close music deck'}
                className="inline-flex h-5 items-center gap-1 border border-studioInk/15 px-1.5 font-mono text-[9px] tracking-[0.12em] text-studioMuted uppercase transition-colors hover:border-studioAccent hover:text-studioAccent"
              >
                <ChevronUp className="h-3 w-3" />
                <span>HIDE</span>
              </button>
            </div>
          </div>

          {/* Source Platform Selector */}
          <div
            className={`mt-2.5 grid gap-1 border border-studioInk/15 bg-studioVoid/65 p-0.5 ${
              showAmbient ? 'grid-cols-3' : 'grid-cols-2'
            }`}
          >
            <button
              type="button"
              onClick={() => selectProvider('spotify')}
              className={`flex items-center justify-center gap-1.5 py-1.5 font-mono text-[9.5px] tracking-[0.14em] uppercase transition-colors ${
                activeTab === 'spotify'
                  ? 'bg-[#1DB954]/18 text-[#4BE082] ring-1 ring-inset ring-[#1DB954]/45'
                  : 'text-studioMuted hover:text-studioInk'
              }`}
            >
              <SpotifyMark className="h-3 w-3 shrink-0" />
              <span>SPOTIFY</span>
            </button>

            <button
              type="button"
              onClick={() => selectProvider('ytmusic')}
              className={`flex items-center justify-center gap-1.5 py-1.5 font-mono text-[9.5px] tracking-[0.14em] uppercase transition-colors ${
                activeTab === 'ytmusic'
                  ? 'bg-[#FF2D46]/18 text-[#FF6B7D] ring-1 ring-inset ring-[#FF2D46]/45'
                  : 'text-studioMuted hover:text-studioInk'
              }`}
            >
              <YtMusicMark className="h-3 w-3 shrink-0" />
              <span>YT MUSIC</span>
            </button>

            {showAmbient && (
              <button
                type="button"
                onClick={selectAmbient}
                className={`flex items-center justify-center gap-1.5 py-1.5 font-mono text-[9.5px] tracking-[0.14em] uppercase transition-colors ${
                  activeTab === 'ambient'
                    ? 'bg-studioAccent/20 text-studioAccent ring-1 ring-inset ring-studioAccent/50'
                    : 'text-studioMuted hover:text-studioInk'
                }`}
              >
                <Volume2 className="h-3 w-3 shrink-0" />
                <span>AMBIENT</span>
              </button>
            )}
          </div>

          {/* Streaming Provider Panel (Spotify / YouTube Music) */}
          {currentProvider && activeEmbed && (
            <div className="mt-2.5">
              {/* Curated Studio Presets */}
              <div className="flex items-center justify-between font-mono text-[9px] tracking-[0.16em] text-studioMuted uppercase">
                <span>STUDIO PRESETS</span>
                <span className="text-studioInk/70">
                  {matchedPreset ? matchedPreset.subtitle : `CUSTOM ${activeEmbed.kindLabel}`}
                </span>
              </div>

              <div className="mt-1.5 grid grid-cols-3 gap-1">
                {activePresets.map((preset) => {
                  const selected = activeUrl === preset.url && source === currentProvider
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handlePickPreset(currentProvider, preset.url)}
                      className={`truncate border px-1.5 py-1.5 font-mono text-[9px] tracking-[0.1em] uppercase transition-colors ${
                        selected
                          ? 'border-studioAccent/75 bg-studioAccent/16 text-studioAccent'
                          : 'border-studioInk/15 bg-studioVoid/55 text-studioMuted hover:border-studioInk/40 hover:text-studioInk'
                      }`}
                      title={`${preset.label}: ${preset.subtitle}`}
                    >
                      {preset.label}
                    </button>
                  )
                })}
              </div>

              {/* Embedded Player Surface */}
              <div className="mt-2.5 overflow-hidden border border-studioInk/15 bg-black">
                {source === currentProvider ? (
                  currentProvider === 'spotify' ? (
                    <iframe
                      key={spotifyEmbed.embedUrl}
                      title="Spotify Music Player"
                      src={spotifyEmbed.embedUrl}
                      width="100%"
                      height="152"
                      frameBorder="0"
                      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                      loading="lazy"
                      className="block w-full bg-black"
                    />
                  ) : (
                    <iframe
                      key={ytEmbed.embedUrl}
                      title="YouTube Music Player"
                      src={ytEmbed.embedUrl}
                      width="100%"
                      height="192"
                      frameBorder="0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      referrerPolicy="strict-origin-when-cross-origin"
                      allowFullScreen
                      className="block w-full bg-black"
                    />
                  )
                ) : (
                  <div className="flex flex-col items-center justify-center gap-2.5 bg-studioVoid/85 px-4 py-6 text-center">
                    <div className="font-mono text-[10px] tracking-[0.16em] text-studioMuted uppercase">
                      {currentProvider === 'spotify'
                        ? 'SPOTIFY EMBED READY'
                        : 'YOUTUBE MUSIC PLAYER READY'}
                    </div>
                    <button
                      type="button"
                      onClick={() => selectProvider(currentProvider)}
                      className="inline-flex items-center gap-1.5 border border-studioAccent/70 bg-studioAccent/15 px-3 py-1.5 font-mono text-[10px] tracking-[0.16em] text-studioAccent uppercase transition-colors hover:bg-studioAccent/25"
                    >
                      {currentProvider === 'spotify' ? (
                        <SpotifyMark className="h-3 w-3" />
                      ) : (
                        <YtMusicMark className="h-3 w-3" />
                      )}
                      <span>
                        LOAD {currentProvider === 'spotify' ? 'SPOTIFY' : 'YT MUSIC'} PLAYER
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {/* Custom URL Input */}
              <form onSubmit={handleCustomSubmit} className="mt-2.5">
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <Link2 className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-studioMuted" />
                    <input
                      type="text"
                      value={urlDraft}
                      onChange={(e) => {
                        setUrlDraft(e.target.value)
                        if (urlError) setUrlError(null)
                      }}
                      placeholder={
                        currentProvider === 'spotify'
                          ? 'Paste any Spotify track or playlist URL'
                          : 'Paste any YT Music or YouTube URL'
                      }
                      aria-label={
                        currentProvider === 'spotify'
                          ? 'Custom Spotify URL'
                          : 'Custom YouTube Music URL'
                      }
                      spellCheck={false}
                      className="h-7 w-full border border-studioInk/20 bg-studioVoid/80 pl-7 pr-2 font-mono text-[10px] text-studioInk placeholder:text-studioMuted/70 focus:border-studioAccent focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-7 shrink-0 border border-studioAccent/60 bg-studioAccent/14 px-2.5 font-mono text-[9.5px] tracking-[0.14em] text-studioAccent uppercase transition-colors hover:bg-studioAccent/25"
                  >
                    LOAD
                  </button>
                </div>
                {urlError && (
                  <p className="mt-1.5 font-mono text-[9.5px] leading-snug text-[#FF6B7D]">
                    {urlError}
                  </p>
                )}
              </form>

              {/* Footer Action Row */}
              <div className="mt-2.5 flex items-center justify-between border-t border-studioInk/12 pt-2 font-mono text-[9px] tracking-[0.14em] text-studioMuted uppercase">
                <a
                  href={activeEmbed.openUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-studioInk/85 transition-colors hover:text-studioAccent"
                >
                  <span>
                    OPEN IN {currentProvider === 'spotify' ? 'SPOTIFY' : 'YT MUSIC'}
                  </span>
                  <ArrowUpRight className="h-3 w-3" />
                </a>
                <span>HIDE TO KEEP PLAYING</span>
              </div>
            </div>
          )}

          {/* Built-in Procedural Ambient Synth Panel */}
          {activeTab === 'ambient' && showAmbient && (
            <div className="mt-2.5 border border-studioInk/15 bg-studioVoid/75 p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] tracking-[0.16em] text-studioAccent uppercase">
                  OBSIDIAN WEB AUDIO SYNTH
                </span>
                <span className="font-mono text-[9px] tracking-[0.14em] text-studioMuted uppercase">
                  {source === 'ambient' ? 'ACTIVE' : 'STANDBY'}
                </span>
              </div>
              <p className="mt-1.5 font-mono text-[10px] leading-relaxed text-studioMuted">
                Procedural dark fifth drone and crystalline chimes that breathe with 3D camera speed.
              </p>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (source === 'ambient') {
                      stopAllAudio()
                    } else {
                      selectAmbient()
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 border px-3 py-1.5 font-mono text-[10px] tracking-[0.16em] uppercase transition-colors ${
                    source === 'ambient'
                      ? 'border-studioInk/25 bg-studioSurfaceAlt text-studioInk hover:border-studioAccent hover:text-studioAccent'
                      : 'border-studioAccent/70 bg-studioAccent/15 text-studioAccent hover:bg-studioAccent/25'
                  }`}
                >
                  {source === 'ambient' ? (
                    <>
                      <VolumeX className="h-3 w-3" />
                      <span>MUTE SYNTH</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3 w-3" />
                      <span>ENABLE SYNTH</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
