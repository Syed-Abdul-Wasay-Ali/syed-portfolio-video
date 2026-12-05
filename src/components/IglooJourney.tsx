import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Volume2,
  VolumeX,
  ArrowUpRight,
  X,
  Menu,
  Play,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Layers,
  Sparkles,
  Film,
  Users,
  Grid,
} from 'lucide-react'
import {
  ObsidianWorld,
  type MonolithConfig,
  type MonolithProjection,
  type SculptureMode,
  type SphereDisplayMode,
  type SphereReelConfig,
} from '../webgl/ObsidianWorld'
import { ObsidianAudio } from '../webgl/ambientAudio'
import { type Project } from '../data/projects'
import {
  useProjectsOV,
  useWorkflowsOV,
  useDisplayBrandsOV,
  useShowcaseOV,
} from '../data/overrides'
import { CHARACTER } from '../data/character'
import { useT } from '../data/runtime'
import { EMAIL, GITHUB_URL, LINKEDIN_URL, RESUME_URL } from '../data/social'
import {
  SITE_COLOR_EVENT,
  buildSitePalette,
  getStoredSiteColor,
  type SitePalette,
} from '../lib/siteColor'
import ColorPickerControl from './ColorPickerControl'
import MusicPlayerControl from './MusicPlayerControl'
import HomePage from '../pages/HomePage'

const CHAPTERS = [
  { id: 'summit', code: '01', label: 'SUMMIT', progress: 0.0 },
  { id: 'monoliths', code: '02', label: 'MONOLITHS', progress: 0.24 },
  { id: 'pipeline', code: '03', label: 'PIPELINE', progress: 0.68 },
  { id: 'brands', code: '04', label: 'BRANDS', progress: 0.84 },
  { id: 'contact', code: '05', label: 'CONTACT', progress: 0.98 },
] as const

// Live portfolio video playlist projected across the full Stage 01 "The Sphere" exosphere
const SPHERE_REELS: SphereReelConfig[] = [
  { id: 'neon', label: '01 NEON', src: 'media/reel/hero-disc-neon.mp4', accent: '#c45cff' },
  { id: '7up', label: '02 7UP', src: 'media/reel/hero-disc-7up.mp4', accent: '#3ce882' },
  { id: 'gloss', label: '03 GLOSS', src: 'media/reel/hero-disc-lipgloss.mp4', accent: '#ff5e9e' },
  { id: 'bedroom', label: '04 BEDROOM', src: 'media/reel/hero-disc-bedroom.mp4', accent: '#6ce5f5' },
  { id: 'reel', label: '05 REEL', src: 'media/reel/hero-disc.mp4', accent: '#8ad8ff' },
]

const SPHERE_MODES: {
  id: SphereDisplayMode
  label: string
  meta: string
  freq: number
}[] = [
  { id: 'wrap', label: 'FULL', meta: '360 WRAP', freq: 520 },
  { id: 'mosaic', label: '4X WALL', meta: '4 LIVE BAYS', freq: 585 },
  { id: 'strips', label: '16:9 BANDS', meta: 'MOVING 16:9', freq: 650 },
  { id: 'floating', label: 'FLOATING', meta: '8 ORBIT 3D', freq: 720 },
  { id: 'hex', label: 'HEX DOME', meta: 'HEX CELLS', freq: 785 },
]

// Preferred ordering for the 6 featured floating 3D crystal monoliths
const FEATURED_SLUGS = [
  'futuristic-neon-chase',
  'concept-7up',
  'concept-happydent-white-gum',
  'ogilvy-ifb-christmas-2025',
  'ogilvy-cadbury-silk-story-of-us',
  'ogilvy-vi-5g-fanfest',
]

// Explicit hero looping videos per monolith so each cube plays its strongest motion cut
const MONOLITH_VIDEO_MAP: Record<string, string> = {
  'futuristic-neon-chase': 'media/futuristic-neon-chase/video/seedance-25-neon-chase.mp4',
  'concept-7up': 'media/showcase/ads/7up-concept.mp4',
  'concept-happydent-white-gum': 'media/showcase/ads/happydent-white-gum-concept.mp4',
  'ogilvy-ifb-christmas-2025': 'media/ogilvy-ifb-christmas-2025/video/wan-animate-santa.mp4',
  'ogilvy-cadbury-silk-story-of-us': 'media/brands/cadbury-dairy-milk/film/story-of-us-cadbury-silk.mp4',
}

function pickMonolithVideo(p: Project): string | undefined {
  if (MONOLITH_VIDEO_MAP[p.slug]) return MONOLITH_VIDEO_MAP[p.slug]
  const resVid = p.results.find((r) => r.kind === 'video' && r.src)?.src
  if (resVid) return resVid
  return p.workflow.find((w) => w.kind === 'video' && w.src)?.src
}

function pickMonolithCover(p: Project): string {
  if (p.cover) return p.cover
  const firstImg = p.results.find((r) => r.src && r.kind !== 'video')?.src
  return firstImg || 'media/reel/hero-disc-poster.jpg'
}

export default function IglooJourney() {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const worldRef = useRef<ObsidianWorld | null>(null)
  const audioRef = useRef<ObsidianAudio | null>(null)

  const [webglFailed, setWebglFailed] = useState(false)
  const [progress, setProgress] = useState(0)
  const [stageIndex, setStageIndex] = useState(0)
  const [soundOn, setSoundOn] = useState(false)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [activeMonolithId, setActiveMonolithId] = useState<string | null>(null)
  const [projections, setProjections] = useState<Record<string, MonolithProjection>>({})
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [colorPickerOpen, setColorPickerOpen] = useState(false)
  const [musicDeckOpen, setMusicDeckOpen] = useState(false)
  const [labModal, setLabModal] = useState<'workflows' | 'character' | 'reels' | null>(null)
  const [sculptureMode, setSculptureMode] = useState<SculptureMode>(0)
  const [sphereReelIdx, setSphereReelIdx] = useState(0)
  const [sphereMode, setSphereMode] = useState<SphereDisplayMode>('wrap')
  const [copiedEmail, setCopiedEmail] = useState(false)
  const [inspectorMuted, setInspectorMuted] = useState(true)

  const allProjects = useProjectsOV()
  const workflows = useWorkflowsOV()
  const brands = useDisplayBrandsOV()
  const showcase = useShowcaseOV()

  const t = useT()
  const resumeUrl = t('social.resume', RESUME_URL)
  const linkedinUrl = t('social.linkedin', LINKEDIN_URL)
  const githubUrl = t('social.github', GITHUB_URL)
  const emailAddr = t('social.email', EMAIL)

  // Build the 6 floating 3D crystal monolith configs dynamically from live active projects
  const monolithConfigs: MonolithConfig[] = useMemo(() => {
    const bySlug = new Map(allProjects.map((p) => [p.slug, p]))
    const ordered: Project[] = []
    for (const s of FEATURED_SLUGS) {
      const hit = bySlug.get(s)
      if (hit) ordered.push(hit)
    }
    for (const p of allProjects) {
      if (ordered.length >= 6) break
      if (!ordered.some((o) => o.slug === p.slug)) ordered.push(p)
    }
    return ordered.slice(0, 6).map((p, idx) => ({
      id: p.slug,
      slug: p.slug,
      indexLabel: `PROJECT_0${idx + 1}`,
      title: p.title,
      client: p.company,
      year: p.year,
      role: p.role,
      category: p.company === 'Ogilvy' ? 'COMMERCIAL FILM' : 'CONCEPT AD',
      summary: p.excerpt,
      cover: pickMonolithCover(p),
      videoSrc: pickMonolithVideo(p),
      tags: p.stack.slice(0, 4),
    }))
  }, [allProjects])

  const monolithMap = useMemo(
    () => new Map(monolithConfigs.map((m) => [m.id, m])),
    [monolithConfigs],
  )

  const monolithSignature = useMemo(
    () => monolithConfigs.map((m) => `${m.id}:${m.cover}:${m.videoSrc ?? ''}`).join('|'),
    [monolithConfigs],
  )
  const monolithConfigsRef = useRef<MonolithConfig[]>(monolithConfigs)
  monolithConfigsRef.current = monolithConfigs

  const selectedProject = useMemo(
    () => (selectedSlug ? allProjects.find((p) => p.slug === selectedSlug) ?? null : null),
    [selectedSlug, allProjects],
  )

  const selectedMonolith = useMemo(
    () => (selectedSlug ? monolithMap.get(selectedSlug) ?? null : null),
    [selectedSlug, monolithMap],
  )

  // Mount WebGL world once per distinct project set (never tear down on progress updates!)
  useEffect(() => {
    const el = containerRef.current
    const configs = monolithConfigsRef.current
    if (!el || configs.length === 0) return

    const audio = new ObsidianAudio()
    audioRef.current = audio

    const world = new ObsidianWorld(el, configs, SPHERE_REELS, {
      onProgress: (p, velocity, stage) => {
        setProgress(p)
        setStageIndex(stage)
        audio.setVelocity(velocity, p)
      },
      onHoverChange: (id) => {
        setHoveredId(id)
        if (id) audio.playChime(784, 0.035)
      },
      onSelectMonolith: (id) => {
        audio.playChime(587.33, 0.07)
        setInspectorMuted(true)
        setSelectedSlug(id)
      },
      onActiveMonolithChange: (id) => {
        setActiveMonolithId(id)
      },
      onProjectedUpdate: (proj) => {
        setProjections(proj)
      },
      onSphereReelChange: (idx) => {
        setSphereReelIdx(idx)
      },
      onWebGLUnavailable: () => {
        setWebglFailed(true)
      },
    })
    worldRef.current = world
    world.setSitePalette(buildSitePalette(getStoredSiteColor()))

    const onSiteColor = (e: Event) => {
      const detail = (e as CustomEvent<{ palette: SitePalette }>).detail
      if (detail?.palette) {
        world.setSitePalette(detail.palette)
      }
    }
    window.addEventListener(SITE_COLOR_EVENT, onSiteColor)

    return () => {
      window.removeEventListener(SITE_COLOR_EVENT, onSiteColor)
      world.dispose()
      worldRef.current = null
      audio.dispose()
      audioRef.current = null
    }
  }, [monolithSignature])

  // Lock 3D scroll while any drawer/modal/color picker/music deck is open
  useEffect(() => {
    const locked = menuOpen || colorPickerOpen || musicDeckOpen || !!selectedSlug || !!labModal
    worldRef.current?.setOverlayLocked(locked)
    worldRef.current?.focusMonolith(selectedSlug)
  }, [menuOpen, colorPickerOpen, musicDeckOpen, selectedSlug, labModal])

  // ESC closes open overlays cleanly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedSlug) setSelectedSlug(null)
        else if (labModal) setLabModal(null)
        else if (menuOpen) setMenuOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedSlug, labModal, menuOpen])

  if (webglFailed) {
    return <HomePage />
  }

  const jumpTo = (p: number) => {
    audioRef.current?.playChime(440, 0.045)
    worldRef.current?.setTargetProgress(p)
  }

  const handleSetAmbient = (enabled: boolean) => {
    const next = audioRef.current?.setEnabled(enabled) ?? false
    setSoundOn(next)
  }

  const handleSculptureMode = (mode: SculptureMode) => {
    setSculptureMode(mode)
    worldRef.current?.setSculptureMode(mode)
    audioRef.current?.playChime(523.25 + mode * 110, 0.045)
  }

  const handleSphereReel = (idx: number) => {
    setSphereReelIdx(idx)
    worldRef.current?.setSphereReel(idx)
    audioRef.current?.playChime(460 + idx * 55, 0.04)
  }

  const handleSphereMode = (mode: SphereDisplayMode) => {
    setSphereMode(mode)
    worldRef.current?.setSphereMode(mode)
    const spec = SPHERE_MODES.find((m) => m.id === mode)
    audioRef.current?.playChime(spec?.freq ?? 560, 0.045)
  }

  const handleCopyEmail = () => {
    navigator.clipboard?.writeText(emailAddr).catch(() => {})
    setCopiedEmail(true)
    setTimeout(() => setCopiedEmail(false), 1800)
  }

  const activeMonolith = activeMonolithId ? monolithMap.get(activeMonolithId) ?? null : null
  const hoveredMonolith = hoveredId ? monolithMap.get(hoveredId) ?? null : null
  const hoveredProj = hoveredId ? projections[hoveredId] : null
  const depthMeters = Math.round(progress * 1420)
    .toString()
    .padStart(4, '0')

  return (
    <div className="fixed inset-0 z-10 overflow-hidden bg-studioVoid text-studioInk select-none">
      {/* FULL-BLEED 3D WEBGL STAGE */}
      <div id="webgl" ref={containerRef} className="absolute inset-0 h-full w-full" />

      {/* SUBTLE ATMOSPHERIC VIGNETTE FOR HUD LEGIBILITY */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 45%, transparent 45%, rgb(var(--s-void) / 0.58) 100%)',
        }}
      />

      {/* TOP ARCHITECTURAL HUD BAR */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between px-5 py-5 sm:px-8 sm:py-7">
        {/* Top-Left: Monolith Brand Mark + Sound Toggle */}
        <div className="pointer-events-auto flex flex-col gap-3">
          <button
            type="button"
            onClick={() => jumpTo(0)}
            className="group flex items-center gap-3 text-left focus:outline-none"
            aria-label="Return to summit"
          >
            <svg
              width="28"
              height="28"
              viewBox="0 0 28 28"
              fill="none"
              className="shrink-0 transition-transform duration-300 group-hover:scale-105"
            >
              <polygon
                points="14,2 25,9 25,19 14,26 3,19 3,9"
                stroke="rgb(var(--s-accent))"
                strokeWidth="1.25"
                fill="rgb(var(--s-accent) / 0.1)"
              />
              <polygon
                points="14,6 20,10 14,15 8,10"
                fill="rgb(var(--s-ink))"
                fillOpacity="0.88"
              />
              <line x1="14" y1="15" x2="14" y2="26" stroke="rgb(var(--s-accent))" strokeWidth="1" strokeOpacity="0.65" />
            </svg>
            <div>
              <div className="font-mono text-[12px] font-medium tracking-[0.22em] text-studioInk uppercase">
                SYED ABDUL WASAY ALI
              </div>
              <div className="font-mono text-[10px] tracking-[0.18em] text-studioMuted uppercase">
                AI VIDEO &amp; MOTION DIRECTION
              </div>
            </div>
          </button>

          <MusicPlayerControl
            showAmbient
            ambientOn={soundOn}
            onAmbientChange={handleSetAmbient}
            onOpenChange={setMusicDeckOpen}
          />
        </div>

        {/* Top-Right: Color Picker + Resume + Menu */}
        <div className="pointer-events-auto flex items-center gap-2 sm:gap-2.5">
          <ColorPickerControl onOpenChange={setColorPickerOpen} />
          <a
            href={resumeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-1.5 border border-studioInk/15 bg-studioSurface/70 px-3 py-1.5 font-mono text-[11px] tracking-[0.16em] text-studioInk uppercase backdrop-blur-md transition-colors hover:border-studioAccent/60 hover:text-studioAccent"
          >
            <span>RESUME</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="inline-flex items-center gap-2 border border-studioInk/20 bg-studioSurface/80 px-3.5 py-1.5 font-mono text-[11px] tracking-[0.18em] text-studioInk uppercase backdrop-blur-md transition-colors hover:border-studioAccent hover:text-studioAccent"
          >
            <Menu className="h-3.5 w-3.5" />
            <span>/// MENU</span>
          </button>
        </div>
      </header>

      {/* FLOATING 3D SCREEN-SPACE RETICLE ON HOVERED MONOLITH */}
      {stageIndex === 1 && hoveredMonolith && hoveredProj && hoveredProj.visible && !selectedSlug && !menuOpen && (
        <div
          className="pointer-events-none fixed z-20 -translate-x-1/2 -translate-y-full pb-3 transition-opacity duration-150"
          style={{ left: `${hoveredProj.x}px`, top: `${hoveredProj.y}px` }}
        >
          <div className="border border-studioAccent/60 bg-studioVoid/88 px-3 py-1.5 backdrop-blur-md shadow-[0_0_24px_rgb(var(--s-accent)/0.22)]">
            <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.18em] text-studioAccent uppercase">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-studioAccent animate-pulse" />
              <span>{hoveredMonolith.indexLabel}</span>
              <span className="text-studioMuted">// CLICK TO INSPECT</span>
            </div>
            <div className="mt-0.5 max-w-[260px] truncate font-sans text-[13px] font-medium text-studioInk">
              {hoveredMonolith.title}
            </div>
          </div>
        </div>
      )}

      {/* SCENE 01 HUD: OBSIDIAN SUMMIT MANIFESTO + THE SPHERE EXOSPHERE CONTROLLER */}
      <section
        aria-hidden={stageIndex !== 0}
        className={`pointer-events-none fixed inset-x-0 bottom-0 top-0 flex flex-col justify-end px-4 pb-12 sm:px-8 sm:pb-14 transition-all duration-500 ${
          stageIndex === 0 ? 'z-[25] visible opacity-100 translate-y-0' : 'z-10 invisible opacity-0 translate-y-4'
        }`}
      >
        <div className="flex flex-col items-start justify-between gap-3 md:flex-row md:items-end">
          <div className={`${stageIndex === 0 ? 'pointer-events-auto' : 'pointer-events-none'} max-w-sm lg:max-w-md border-l border-studioAccent/45 pl-3.5 sm:pl-4 backdrop-blur-[2px]`}>
            <div className="font-mono text-[10px] tracking-[0.22em] text-studioAccent uppercase">
              ////// MANIFESTO · 01 / THE SPHERE
            </div>
            <h1 className="mt-1.5 font-sans text-xl font-medium leading-[1.16] tracking-tight text-studioInk sm:text-2xl lg:text-[30px]">
              Directing AI video and real-time motion systems for commercial brands.
            </h1>
            <p className="mt-2 hidden sm:block font-mono text-[12px] leading-relaxed text-studioMuted">
              From Blender geometry and ComfyUI LoRA pipelines to Seedance 2.5 and Wan Animate cuts. Shipped across 21+ brands at Ogilvy.
            </p>
            <div className="mt-3 sm:mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => jumpTo(0.22)}
                className="inline-flex items-center gap-2 border border-studioAccent/65 bg-studioAccent/10 px-3 py-1.5 font-mono text-[10px] sm:text-[11px] tracking-[0.16em] text-studioAccent uppercase transition-colors hover:bg-studioAccent/20"
              >
                <span>ENTER MONOLITHS</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setLabModal('reels')}
                className="inline-flex items-center gap-1.5 border border-studioInk/20 bg-studioSurface/75 px-3 py-1.5 font-mono text-[10px] sm:text-[11px] tracking-[0.16em] text-studioInk uppercase transition-colors hover:border-studioInk/50"
              >
                <Play className="h-3 w-3 text-studioAccent" />
                <span>WATCH REELS</span>
              </button>
            </div>
          </div>

          {/* Right-side Exosphere Live Video Feed & Globe Mode Switcher */}
          <div className={`${stageIndex === 0 ? 'pointer-events-auto' : 'pointer-events-none'} border border-studioInk/15 bg-studioSurface/82 p-2.5 sm:p-3 backdrop-blur-md lg:mr-28 max-w-[430px]`}>
            <div className="flex items-center justify-between gap-3 font-mono text-[10px] tracking-[0.18em] uppercase">
              <span className="inline-flex items-center gap-1.5 text-studioAccent">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-studioAccent animate-pulse" />
                <span>EXOSPHERE LIVE</span>
              </span>
              <span className="text-[9px] tracking-[0.16em] text-studioMuted">
                {SPHERE_MODES.find((m) => m.id === sphereMode)?.meta}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1 border border-studioInk/15 bg-studioSurfaceAlt/90 p-0.5">
              {SPHERE_MODES.map((m) => {
                const active = sphereMode === m.id
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSphereMode(m.id)}
                    className={`px-1.5 sm:px-2 py-1 font-mono text-[8.5px] sm:text-[9px] tracking-[0.12em] sm:tracking-[0.14em] uppercase transition-colors ${
                      active
                        ? 'bg-studioAccent/22 text-studioAccent'
                        : 'text-studioMuted hover:text-studioInk'
                    }`}
                  >
                    {m.label}
                  </button>
                )
              })}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {SPHERE_REELS.map((reel, idx) => {
                const active = idx === sphereReelIdx
                return (
                  <button
                    key={reel.id}
                    type="button"
                    onClick={() => handleSphereReel(idx)}
                    className={`border px-2 py-1 font-mono text-[10px] tracking-[0.14em] uppercase transition-colors ${
                      active
                        ? 'border-studioAccent/75 bg-studioAccent/16 text-studioAccent'
                        : 'border-studioInk/15 bg-studioSurfaceAlt/75 text-studioMuted hover:border-studioInk/45 hover:text-studioInk'
                    }`}
                  >
                    {reel.label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </section>

      {/* SCENE 02 HUD: ACTIVE FLOATING CRYSTAL MONOLITH TELEMETRY */}
      <section
        aria-hidden={stageIndex !== 1}
        className={`pointer-events-none fixed bottom-14 left-5 max-w-sm sm:bottom-12 sm:left-8 transition-all duration-400 ${
          stageIndex === 1 && activeMonolith && !selectedSlug
            ? 'z-[25] visible opacity-100 translate-y-0'
            : 'z-10 invisible opacity-0 translate-y-3'
        }`}
      >
        {activeMonolith && (
          <div className={`${stageIndex === 1 && !selectedSlug ? 'pointer-events-auto' : 'pointer-events-none'} border border-studioInk/15 bg-studioSurface/82 p-4 backdrop-blur-md`}>
            <div className="flex items-center justify-between gap-3 font-mono text-[10px] tracking-[0.2em] uppercase">
              <span className="text-studioAccent">{activeMonolith.indexLabel} / 06</span>
              <span className="text-studioMuted">
                {activeMonolith.client} · {activeMonolith.year}
              </span>
            </div>
            <h2 className="mt-2 font-sans text-lg font-medium leading-snug text-studioInk">
              {activeMonolith.title}
            </h2>
            <p className="mt-1.5 line-clamp-2 font-mono text-[11px] leading-relaxed text-studioMuted">
              {activeMonolith.summary}
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {activeMonolith.tags.map((tag) => (
                <span
                  key={tag}
                  className="border border-studioInk/12 bg-studioSurfaceAlt/80 px-2 py-0.5 font-mono text-[10px] text-studioInk/82"
                >
                  {tag}
                </span>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  audioRef.current?.playChime(587.33, 0.065)
                  setInspectorMuted(true)
                  setSelectedSlug(activeMonolith.slug)
                }}
                className="inline-flex items-center gap-1.5 border border-studioAccent/65 bg-studioAccent/12 px-3 py-1.5 font-mono text-[10px] tracking-[0.16em] text-studioAccent uppercase transition-colors hover:bg-studioAccent/22"
              >
                <Play className="h-3 w-3" />
                <span>INSPECT CRYSTAL</span>
              </button>
              <a
                href={`#/project/${activeMonolith.slug}`}
                className="inline-flex items-center gap-1 border border-studioInk/20 bg-studioSurface/75 px-3 py-1.5 font-mono text-[10px] tracking-[0.16em] text-studioInk uppercase transition-colors hover:border-studioAccent/60 hover:text-studioAccent"
              >
                <span>CASE STUDY</span>
                <ArrowUpRight className="h-3 w-3" />
              </a>
            </div>
          </div>
        )}
      </section>

      {/* SCENE 03 HUD: KINETIC PORTAL TUNNEL (PIPELINE, WORKFLOWS & CHARACTER LAB) */}
      <section
        aria-hidden={stageIndex !== 2}
        className={`pointer-events-none fixed inset-x-0 bottom-14 flex justify-center px-5 sm:bottom-12 transition-all duration-500 ${
          stageIndex === 2 ? 'z-[25] visible opacity-100 translate-y-0' : 'z-10 invisible opacity-0 translate-y-4'
        }`}
      >
        <div className={`${stageIndex === 2 ? 'pointer-events-auto' : 'pointer-events-none'} w-full max-w-2xl border border-studioInk/15 bg-studioSurface/80 p-4 backdrop-blur-md sm:p-5`}>
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] tracking-[0.2em] uppercase">
            <span className="text-studioAccent">////// 03 / PRODUCTION PIPELINE</span>
            <span className="text-studioMuted">LOCAL COMFYUI + BLENDER MCP + SEEDANCE 2.5</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ['01', 'GEOMETRY', 'Blender MCP clay & camera lock'],
              ['02', 'IDENTITY', 'Character LoRA & style sheets'],
              ['03', 'SYNTHESIS', 'ComfyUI Flux, Qwen & Relight'],
              ['04', 'MOTION', 'Seedance 2.5 & Wan Animate'],
            ].map(([n, head, desc]) => (
              <div key={n} className="border border-studioInk/10 bg-studioSurfaceAlt/70 p-2.5">
                <div className="font-mono text-[10px] text-studioAccent">{n} // {head}</div>
                <div className="mt-1 font-mono text-[10px] leading-snug text-studioMuted">{desc}</div>
              </div>
            ))}
          </div>
          <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setLabModal('workflows')}
              className="inline-flex items-center gap-1.5 border border-studioAccent/60 bg-studioAccent/10 px-3 py-1.5 font-mono text-[10px] tracking-[0.16em] text-studioAccent uppercase transition-colors hover:bg-studioAccent/20"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>COMFYUI WORKFLOWS ({workflows.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setLabModal('character')}
              className="inline-flex items-center gap-1.5 border border-studioInk/20 bg-studioSurface/80 px-3 py-1.5 font-mono text-[10px] tracking-[0.16em] text-studioInk uppercase transition-colors hover:border-studioAccent/60 hover:text-studioAccent"
            >
              <Users className="h-3.5 w-3.5" />
              <span>CHARACTER CONSISTENCY ({CHARACTER.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setLabModal('reels')}
              className="inline-flex items-center gap-1.5 border border-studioInk/20 bg-studioSurface/80 px-3 py-1.5 font-mono text-[10px] tracking-[0.16em] text-studioInk uppercase transition-colors hover:border-studioAccent/60 hover:text-studioAccent"
            >
              <Film className="h-3.5 w-3.5" />
              <span>CONCEPT REELS ({showcase.length})</span>
            </button>
          </div>
        </div>
      </section>

      {/* SCENE 04 HUD: PARTICLE EXHIBIT & 21 OGILVY BRANDS */}
      <section
        aria-hidden={stageIndex !== 3}
        className={`pointer-events-none fixed inset-x-0 bottom-14 flex justify-center px-5 sm:bottom-12 transition-all duration-500 ${
          stageIndex === 3 ? 'z-[25] visible opacity-100 translate-y-0' : 'z-10 invisible opacity-0 translate-y-4'
        }`}
      >
        <div className={`${stageIndex === 3 ? 'pointer-events-auto' : 'pointer-events-none'} w-full max-w-3xl border border-studioInk/15 bg-studioSurface/80 p-4 backdrop-blur-md sm:p-5`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono text-[10px] tracking-[0.2em] text-studioAccent uppercase">
                ////// 04 / BRAND ROSTER &amp; PARTICLE EXHIBIT
              </div>
              <div className="mt-1 font-sans text-base font-medium text-studioInk">
                {brands.length} brands shipped across Ogilvy films, stills and AI campaigns
              </div>
            </div>
            {/* Interactive 3D Particle Sculpture Morph Controls */}
            <div className="flex items-center gap-1 border border-studioInk/15 bg-studioSurfaceAlt/90 p-1">
              {(
                [
                  [0, 'CRYSTAL'],
                  [1, 'LENS'],
                  [2, 'WAVE'],
                ] as const
              ).map(([mode, lbl]) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => handleSculptureMode(mode)}
                  className={`px-2 py-1 font-mono text-[10px] tracking-[0.14em] uppercase transition-colors ${
                    sculptureMode === mode
                      ? 'bg-studioAccent/20 text-studioAccent'
                      : 'text-studioMuted hover:text-studioInk'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {brands.slice(0, 14).map((b) => (
              <a
                key={b.slug}
                href={`#/brand/${b.slug}`}
                className="inline-flex items-center gap-1 border border-studioInk/15 bg-studioSurfaceAlt/80 px-2.5 py-1 font-mono text-[10px] tracking-[0.1em] text-studioInk/88 transition-colors hover:border-studioAccent/65 hover:text-studioAccent"
              >
                <span>{b.name}</span>
                <ArrowUpRight className="h-2.5 w-2.5 opacity-60" />
              </a>
            ))}
            {brands.length > 14 && (
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                className="border border-studioAccent/35 bg-studioAccent/10 px-2.5 py-1 font-mono text-[10px] tracking-[0.12em] text-studioAccent uppercase hover:bg-studioAccent/20"
              >
                +{brands.length - 14} ALL BRANDS
              </button>
            )}
          </div>
        </div>
      </section>

      {/* SCENE 05 HUD: SANCTUARY CONTACT & RESUME TERMINAL */}
      <section
        aria-hidden={stageIndex !== 4}
        className={`pointer-events-none fixed inset-x-0 bottom-12 flex justify-center px-5 sm:bottom-11 transition-all duration-500 ${
          stageIndex === 4 ? 'z-[25] visible opacity-100 translate-y-0' : 'z-10 invisible opacity-0 translate-y-4'
        }`}
      >
        <div className={`${stageIndex === 4 ? 'pointer-events-auto' : 'pointer-events-none'} w-full max-w-2xl border border-studioInk/18 bg-studioSurface/94 p-5 backdrop-blur-md`}>
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] tracking-[0.2em] uppercase">
            <span className="text-studioAccent">////// 05 / SIGNAL &amp; CONTACT</span>
            <span className="text-studioMuted">AI CREATIVE MANAGER &amp; MOTION DESIGNER</span>
          </div>
          <h2 className="mt-2 font-sans text-xl font-medium text-studioInk sm:text-2xl">
            Open for senior motion direction and AI production roles.
          </h2>
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <a
              href={`mailto:${emailAddr}`}
              className="inline-flex items-center gap-1.5 border border-studioAccent/70 bg-studioAccent/12 px-3.5 py-2 font-mono text-[11px] tracking-[0.14em] text-studioAccent transition-colors hover:bg-studioAccent/22"
            >
              <span>{emailAddr}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={handleCopyEmail}
              className="inline-flex items-center gap-1.5 border border-studioInk/20 bg-studioSurfaceAlt/80 px-3 py-2 font-mono text-[11px] tracking-[0.14em] text-studioInk uppercase transition-colors hover:border-studioAccent/60"
            >
              {copiedEmail ? <Check className="h-3.5 w-3.5 text-studioAccent" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedEmail ? 'COPIED' : 'COPY EMAIL'}</span>
            </button>
            <a
              href={resumeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 border border-studioInk/20 bg-studioSurfaceAlt/80 px-3 py-2 font-mono text-[11px] tracking-[0.14em] text-studioInk uppercase transition-colors hover:border-studioAccent/60 hover:text-studioAccent"
            >
              <span>RESUME PDF</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
            <a
              href={linkedinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 border border-studioInk/15 px-3 py-2 font-mono text-[11px] tracking-[0.14em] text-studioMuted uppercase hover:border-studioInk/45 hover:text-studioInk"
            >
              <span>LINKEDIN</span>
              <ArrowUpRight className="h-3 w-3" />
            </a>
            <a
              href={githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 border border-studioInk/15 px-3 py-2 font-mono text-[11px] tracking-[0.14em] text-studioMuted uppercase hover:border-studioInk/45 hover:text-studioInk"
            >
              <span>GITHUB</span>
              <ArrowUpRight className="h-3 w-3" />
            </a>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-studioInk/10 pt-3 font-mono text-[10px] tracking-[0.16em] text-studioMuted uppercase">
            <button
              type="button"
              onClick={() => jumpTo(0)}
              className="inline-flex items-center gap-1.5 text-studioInk hover:text-studioAccent"
            >
              <ChevronUp className="h-3.5 w-3.5" />
              <span>BACK TO SUMMIT</span>
            </button>
            <a
              href="#/classic"
              className="inline-flex items-center gap-1.5 text-studioMuted hover:text-studioInk"
            >
              <Grid className="h-3 w-3" />
              <span>CLASSIC ARCHIVE VIEW</span>
            </a>
          </div>
        </div>
      </section>

      {/* RIGHT-EDGE VERTICAL CHAPTER SCRUBBER */}
      <nav
        aria-label="3D journey chapters"
        className="fixed right-4 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-end gap-2.5 border border-studioInk/10 bg-studioVoid/62 px-3 py-3 backdrop-blur-md sm:flex sm:right-6"
      >
        {CHAPTERS.map((c, idx) => {
          const active = idx === stageIndex
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => jumpTo(c.progress)}
              className="group flex items-center gap-2.5 focus:outline-none"
            >
              <span
                className={`font-mono text-[10px] tracking-[0.18em] uppercase transition-colors ${
                  active ? 'text-studioAccent' : 'text-studioMuted/65 group-hover:text-studioInk'
                }`}
              >
                {c.code} {c.label}
              </span>
              <span
                className={`block h-[2px] transition-all duration-300 ${
                  active
                    ? 'w-7 bg-studioAccent shadow-[0_0_10px_rgb(var(--s-accent)/0.8)]'
                    : 'w-3 bg-studioInk/25 group-hover:w-5 group-hover:bg-studioInk/60'
                }`}
              />
            </button>
          )
        })}
      </nav>

      {/* BOTTOM CORNER TELEMETRY BAR */}
      <footer className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-center justify-between px-5 py-3.5 font-mono text-[10px] tracking-[0.18em] text-studioMuted uppercase sm:px-8">
        <div className="flex items-center gap-2">
          {stageIndex < 4 ? (
            <>
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-studioAccent animate-pulse" />
              <span>Scroll down to discover.</span>
            </>
          ) : (
            <span>SYED STUDIO · OBSIDIAN BUILD</span>
          )}
        </div>
        <div className="flex items-center gap-4 tabular-nums">
          <span className="hidden sm:inline">DEPTH -{depthMeters}M</span>
          <span className="text-studioInk">
            {CHAPTERS[stageIndex]?.code ?? '01'} / 05
          </span>
        </div>
      </footer>

      {/* MONOLITH QUICK-INSPECTOR DRAWER */}
      {selectedProject && selectedMonolith && (
        <div className="fixed inset-0 z-40 flex justify-end bg-studioVoid/65 backdrop-blur-sm">
          <div
            className="absolute inset-0"
            onClick={() => setSelectedSlug(null)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-full max-w-xl flex-col overflow-y-auto border-l border-studioInk/18 bg-studioSurface/97 p-6 sm:p-8">
            <div className="flex shrink-0 items-center justify-between border-b border-studioInk/12 pb-4">
              <div className="font-mono text-[11px] tracking-[0.2em] text-studioAccent uppercase">
                {selectedMonolith.indexLabel} // {selectedProject.company} · {selectedProject.year}
              </div>
              <button
                type="button"
                onClick={() => setSelectedSlug(null)}
                className="inline-flex items-center gap-1 border border-studioInk/20 px-2.5 py-1 font-mono text-[10px] tracking-[0.16em] text-studioInk uppercase hover:border-studioAccent hover:text-studioAccent"
              >
                <X className="h-3.5 w-3.5" />
                <span>CLOSE</span>
              </button>
            </div>

            {/* Live HD Video or High-Res Cover */}
            <div className="relative mt-5 aspect-video w-full shrink-0 overflow-hidden border border-studioInk/15 bg-studioVoid">
              {selectedMonolith.videoSrc ? (
                <>
                  <video
                    key={selectedMonolith.videoSrc}
                    src={selectedMonolith.videoSrc}
                    poster={selectedMonolith.cover}
                    autoPlay
                    loop
                    playsInline
                    muted={inspectorMuted}
                    controls
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setInspectorMuted((m) => !m)}
                    className="absolute right-3 top-3 inline-flex items-center gap-1.5 border border-studioInk/25 bg-studioVoid/80 px-2.5 py-1 font-mono text-[10px] tracking-[0.14em] text-studioInk uppercase backdrop-blur-md hover:border-studioAccent hover:text-studioAccent"
                  >
                    {inspectorMuted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3 text-studioAccent" />}
                    <span>{inspectorMuted ? 'UNMUTE' : 'AUDIO ON'}</span>
                  </button>
                </>
              ) : (
                <img
                  src={selectedMonolith.cover}
                  alt={selectedProject.title}
                  className="h-full w-full object-cover"
                />
              )}
            </div>

            <h2 className="mt-5 font-sans text-2xl font-medium leading-tight text-studioInk">
              {selectedProject.title}
            </h2>
            <div className="mt-1.5 font-mono text-[11px] tracking-[0.12em] text-studioMuted">
              ROLE: {selectedProject.role}
            </div>
            <p className="mt-4 font-sans text-[14px] leading-relaxed text-studioInk/86">
              {selectedProject.overview || selectedProject.excerpt}
            </p>

            {/* Key Specs */}
            {selectedProject.spec.length > 0 && (
              <div className="mt-5 grid grid-cols-2 gap-2.5 border-y border-studioInk/10 py-4">
                {selectedProject.spec.slice(0, 4).map((s) => (
                  <div key={s.label}>
                    <div className="font-mono text-[10px] tracking-[0.16em] text-studioMuted uppercase">
                      {s.label}
                    </div>
                    <div className="mt-0.5 font-mono text-[12px] text-studioInk">{s.value}</div>
                  </div>
                ))}
              </div>
            )}

            {/* Stack Tags */}
            <div className="mt-4 flex flex-wrap gap-1.5">
              {selectedProject.stack.map((t) => (
                <span
                  key={t}
                  className="border border-studioInk/14 bg-studioSurfaceAlt px-2.5 py-1 font-mono text-[10px] text-studioInk/86"
                >
                  {t}
                </span>
              ))}
            </div>

            {/* Primary CTA to full case study page */}
            <div className="mt-6 flex flex-wrap items-center gap-3 pt-2">
              <a
                href={`#/project/${selectedProject.slug}`}
                onClick={() => setSelectedSlug(null)}
                className="inline-flex flex-1 items-center justify-center gap-2 border border-studioAccent bg-studioAccent/15 px-4 py-2.5 font-mono text-[11px] font-medium tracking-[0.18em] text-studioAccent uppercase transition-colors hover:bg-studioAccent/25"
              >
                <span>OPEN FULL CASE STUDY</span>
                <ArrowUpRight className="h-4 w-4" />
              </a>
              {selectedProject.campaign && (
                <a
                  href={selectedProject.campaign.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 border border-studioInk/20 px-4 py-2.5 font-mono text-[11px] tracking-[0.16em] text-studioInk uppercase hover:border-studioInk/50"
                >
                  <span>LIVE RELEASE</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* WORKFLOWS / CHARACTER LAB / REELS MODAL */}
      {labModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-studioVoid/80 p-4 backdrop-blur-md sm:p-8">
          <div
            className="absolute inset-0"
            onClick={() => setLabModal(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden border border-studioInk/18 bg-studioSurface">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-studioInk/12 px-5 py-4 sm:px-7">
              <div className="flex items-center gap-2">
                {(
                  [
                    ['workflows', `COMFYUI WORKFLOWS (${workflows.length})`],
                    ['character', `CHARACTER LAB (${CHARACTER.length})`],
                    ['reels', `CONCEPT REELS (${showcase.length})`],
                  ] as const
                ).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setLabModal(tab)}
                    className={`border px-3 py-1.5 font-mono text-[10px] tracking-[0.16em] uppercase transition-colors ${
                      labModal === tab
                        ? 'border-studioAccent/70 bg-studioAccent/14 text-studioAccent'
                        : 'border-studioInk/15 text-studioMuted hover:text-studioInk'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setLabModal(null)}
                className="inline-flex items-center gap-1 border border-studioInk/20 px-2.5 py-1 font-mono text-[10px] tracking-[0.16em] text-studioInk uppercase hover:border-studioAccent hover:text-studioAccent"
              >
                <X className="h-3.5 w-3.5" />
                <span>CLOSE</span>
              </button>
            </div>

            <div className="overflow-y-auto p-5 sm:p-7">
              {labModal === 'workflows' && (
                <div className="space-y-6">
                  {workflows.map((wf) => (
                    <div
                      key={wf.id}
                      className="grid gap-4 border border-studioInk/12 bg-studioSurfaceAlt/80 p-4 md:grid-cols-[1.4fr_1fr]"
                    >
                      <div>
                        <div className="font-mono text-[10px] tracking-[0.18em] text-studioAccent uppercase">
                          WORKFLOW RUN // {wf.id}
                        </div>
                        <h3 className="mt-1 font-sans text-lg font-medium text-studioInk">
                          {wf.title}
                        </h3>
                        {wf.note && (
                          <p className="mt-1 font-mono text-[11px] leading-relaxed text-studioMuted">
                            {wf.note}
                          </p>
                        )}
                        {wf.src && (
                          <div className="mt-3 aspect-video overflow-hidden border border-studioInk/12 bg-black">
                            <video
                              src={wf.src}
                              poster={wf.poster}
                              controls
                              loop
                              muted
                              playsInline
                              className="h-full w-full object-cover"
                            />
                          </div>
                        )}
                      </div>
                      {/* Attached workflow output image stays paired with its workflow video */}
                      <div className="flex flex-col justify-between">
                        {wf.output?.src ? (
                          <div>
                            <div className="font-mono text-[10px] tracking-[0.18em] text-studioMuted uppercase">
                              ATTACHED OUTPUT FRAME
                            </div>
                            <div className="mt-2 overflow-hidden border border-studioInk/12 bg-black">
                              <img
                                src={wf.output.src}
                                alt={wf.output.label || wf.title}
                                className="max-h-[300px] w-full object-cover"
                              />
                            </div>
                            {wf.output.label && (
                              <div className="mt-2 font-mono text-[10px] text-studioMuted">
                                {wf.output.label}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="flex h-full items-center justify-center border border-dashed border-studioInk/12 p-4 font-mono text-[11px] text-studioMuted">
                            Live node graph recording
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {labModal === 'character' && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {CHARACTER.map((item) => (
                    <figure
                      key={item.id}
                      className="overflow-hidden border border-studioInk/12 bg-studioSurfaceAlt/80"
                    >
                      <div className="aspect-[4/3] bg-black">
                        {item.kind === 'video' ? (
                          <video
                            src={item.src}
                            poster={item.poster}
                            controls
                            loop
                            muted
                            playsInline
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <img
                            src={item.src}
                            alt={item.caption}
                            className="h-full w-full object-cover"
                          />
                        )}
                      </div>
                      <figcaption className="p-3 font-mono text-[11px] leading-snug text-studioInk/82">
                        {item.caption}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}

              {labModal === 'reels' && (
                <div className="grid gap-5 md:grid-cols-2">
                  {showcase.map((item, idx) => (
                    <div
                      key={item.src || idx}
                      className="overflow-hidden border border-studioInk/12 bg-studioSurfaceAlt/80"
                    >
                      <div className="aspect-video bg-black">
                        <video
                          src={item.src}
                          poster={item.poster}
                          controls
                          loop
                          muted
                          playsInline
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 p-3 font-mono text-[11px] text-studioInk">
                        <span>{item.label || `Reel 0${idx + 1}`}</span>
                        <Sparkles className="h-3.5 w-3.5 text-studioAccent" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* FULL-SCREEN ARCHITECTURAL MENU OVERLAY */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-studioVoid/95 backdrop-blur-xl">
          <div className="mx-auto max-w-6xl px-6 py-7 sm:px-10 sm:py-10">
            <div className="flex items-center justify-between border-b border-studioInk/12 pb-5">
              <div className="font-mono text-[11px] tracking-[0.22em] text-studioAccent uppercase">
                ////// STUDIO INDEX · SYED ABDUL WASAY ALI
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="inline-flex items-center gap-1.5 border border-studioInk/25 px-3 py-1.5 font-mono text-[11px] tracking-[0.18em] text-studioInk uppercase hover:border-studioAccent hover:text-studioAccent"
              >
                <X className="h-3.5 w-3.5" />
                <span>CLOSE</span>
              </button>
            </div>

            <div className="mt-8 grid gap-10 lg:grid-cols-3">
              {/* Column 1: 3D Chapters & Labs */}
              <div>
                <div className="font-mono text-[10px] tracking-[0.22em] text-studioMuted uppercase">
                  01 // 3D JOURNEY CHAPTERS
                </div>
                <div className="mt-3 space-y-2">
                  {CHAPTERS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        jumpTo(c.progress)
                      }}
                      className="flex w-full items-center justify-between border border-studioInk/12 bg-studioSurfaceAlt/70 px-3.5 py-2.5 text-left font-mono text-[12px] tracking-[0.16em] text-studioInk uppercase transition-colors hover:border-studioAccent/60 hover:text-studioAccent"
                    >
                      <span>{c.code} · {c.label}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
                    </button>
                  ))}
                </div>

                <div className="mt-7 font-mono text-[10px] tracking-[0.22em] text-studioMuted uppercase">
                  INTERACTIVE LABS &amp; VIEWS
                </div>
                <div className="mt-3 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      setLabModal('workflows')
                    }}
                    className="flex items-center justify-between border border-studioInk/12 px-3.5 py-2 font-mono text-[11px] tracking-[0.14em] text-studioInk/88 uppercase hover:border-studioAccent/60 hover:text-studioAccent"
                  >
                    <span>ComfyUI Workflows ({workflows.length})</span>
                    <Layers className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      setLabModal('character')
                    }}
                    className="flex items-center justify-between border border-studioInk/12 px-3.5 py-2 font-mono text-[11px] tracking-[0.14em] text-studioInk/88 uppercase hover:border-studioAccent/60 hover:text-studioAccent"
                  >
                    <span>Character Consistency ({CHARACTER.length})</span>
                    <Users className="h-3.5 w-3.5" />
                  </button>
                  <a
                    href="#/classic"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center justify-between border border-studioInk/12 px-3.5 py-2 font-mono text-[11px] tracking-[0.14em] text-studioInk/88 uppercase hover:border-studioAccent/60 hover:text-studioAccent"
                  >
                    <span>Classic Scrollable Portfolio</span>
                    <Grid className="h-3.5 w-3.5" />
                  </a>
                  <a
                    href="#/admin"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center justify-between border border-studioInk/12 px-3.5 py-2 font-mono text-[11px] tracking-[0.14em] text-studioMuted uppercase hover:border-studioInk/40 hover:text-studioInk"
                  >
                    <span>Studio Admin CMS</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>

              {/* Column 2: All Active Case Studies */}
              <div>
                <div className="font-mono text-[10px] tracking-[0.22em] text-studioMuted uppercase">
                  02 // ACTIVE CASE STUDIES ({allProjects.length})
                </div>
                <div className="mt-3 space-y-2">
                  {allProjects.map((p, idx) => (
                    <a
                      key={p.slug}
                      href={`#/project/${p.slug}`}
                      onClick={() => setMenuOpen(false)}
                      className="group block border border-studioInk/10 bg-studioSurfaceAlt/60 p-3 transition-colors hover:border-studioAccent/60"
                    >
                      <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.16em] text-studioMuted uppercase">
                        <span className="text-studioAccent">0{idx + 1} · {p.company}</span>
                        <span>{p.year}</span>
                      </div>
                      <div className="mt-1 font-sans text-[13px] font-medium text-studioInk group-hover:text-studioAccent">
                        {p.title}
                      </div>
                    </a>
                  ))}
                </div>
              </div>

              {/* Column 3: Brand Roster & Direct Links */}
              <div>
                <div className="font-mono text-[10px] tracking-[0.22em] text-studioMuted uppercase">
                  03 // BRAND ARCHIVE ({brands.length})
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {brands.map((b) => (
                    <a
                      key={b.slug}
                      href={`#/brand/${b.slug}`}
                      onClick={() => setMenuOpen(false)}
                      className="border border-studioInk/12 bg-studioSurfaceAlt/70 px-2.5 py-1 font-mono text-[10px] text-studioInk/88 transition-colors hover:border-studioAccent/60 hover:text-studioAccent"
                    >
                      {b.name}
                    </a>
                  ))}
                </div>

                <div className="mt-7 font-mono text-[10px] tracking-[0.22em] text-studioMuted uppercase">
                  DIRECT CHANNELS
                </div>
                <div className="mt-3 space-y-2 font-mono text-[11px]">
                  <a
                    href={resumeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between border border-studioAccent/45 bg-studioAccent/10 px-3.5 py-2.5 text-studioAccent uppercase hover:bg-studioAccent/20"
                  >
                    <span>Download Resume PDF</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                  <a
                    href={`mailto:${emailAddr}`}
                    className="flex items-center justify-between border border-studioInk/15 px-3.5 py-2 text-studioInk hover:border-studioAccent/50"
                  >
                    <span>{emailAddr}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={linkedinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between border border-studioInk/15 px-3 py-2 text-studioMuted uppercase hover:text-studioInk"
                    >
                      <span>LinkedIn</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </a>
                    <a
                      href={githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between border border-studioInk/15 px-3 py-2 text-studioMuted uppercase hover:text-studioInk"
                    >
                      <span>GitHub</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
