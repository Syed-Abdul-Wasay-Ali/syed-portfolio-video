// Portfolio Music Deck state, URL parsers, and curated presets for Spotify & YouTube Music.

export type MusicSource = 'off' | 'ambient' | 'spotify' | 'ytmusic'
export type StreamingProvider = 'spotify' | 'ytmusic'

export interface MusicPreset {
  id: string
  provider: StreamingProvider
  label: string
  subtitle: string
  url: string
}

export interface ParsedMusicEmbed {
  provider: StreamingProvider
  embedUrl: string
  openUrl: string
  kindLabel: string
  rawUrl: string
}

export interface StoredMusicPrefs {
  preferredProvider: StreamingProvider
  spotifyUrl: string
  ytmusicUrl: string
}

const STORAGE_KEY = 'sp-portfolio-music-v1'

export const SPOTIFY_PRESETS: MusicPreset[] = [
  {
    id: 'sp-chillsynth',
    provider: 'spotify',
    label: 'CHILLSYNTH',
    subtitle: 'Late night synthwave & analog pads',
    url: 'https://open.spotify.com/playlist/0FmKGz54DFOUMsZPfwzHhc',
  },
  {
    id: 'sp-dark-ambient',
    provider: 'spotify',
    label: 'DARK AMBIENT',
    subtitle: 'Minimal obsidian focus soundscapes',
    url: 'https://open.spotify.com/playlist/6ZRdKSsnPVj0dJSZO4L2ge',
  },
  {
    id: 'sp-retro-lofi',
    provider: 'spotify',
    label: 'RETRO LOFI',
    subtitle: 'Instrumental vapor & studio synth',
    url: 'https://open.spotify.com/playlist/6HXYyF1TXV2mDTv8QLHqoT',
  },
]

export const YTMUSIC_PRESETS: MusicPreset[] = [
  {
    id: 'yt-synthwave',
    provider: 'ytmusic',
    label: 'SYNTHWAVE RADIO',
    subtitle: 'Lofi Girl beats to chill & design',
    url: 'https://music.youtube.com/watch?v=4xDzrJKXOOY',
  },
  {
    id: 'yt-chillsynth',
    provider: 'ytmusic',
    label: 'CHILLSYNTH FM',
    subtitle: 'Nightride FM retro synth stream',
    url: 'https://music.youtube.com/watch?v=UedTcufyrHc',
  },
  {
    id: 'yt-lofi-mix',
    provider: 'ytmusic',
    label: 'LOFI STUDIO MIX',
    subtitle: 'Instrumental golden hour session',
    url: 'https://music.youtube.com/watch?v=CFGLoQIhmow',
  },
]

export const DEFAULT_MUSIC_PREFS: StoredMusicPrefs = {
  preferredProvider: 'spotify',
  spotifyUrl: SPOTIFY_PRESETS[0].url,
  ytmusicUrl: YTMUSIC_PRESETS[0].url,
}

export function loadMusicPrefs(): StoredMusicPrefs {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_MUSIC_PREFS }
    const parsed = JSON.parse(raw) as Partial<StoredMusicPrefs>
    return {
      preferredProvider: parsed.preferredProvider === 'ytmusic' ? 'ytmusic' : 'spotify',
      spotifyUrl:
        typeof parsed.spotifyUrl === 'string' && parseSpotifyUrl(parsed.spotifyUrl)
          ? parsed.spotifyUrl
          : DEFAULT_MUSIC_PREFS.spotifyUrl,
      ytmusicUrl:
        typeof parsed.ytmusicUrl === 'string' && parseYouTubeMusicUrl(parsed.ytmusicUrl)
          ? parsed.ytmusicUrl
          : DEFAULT_MUSIC_PREFS.ytmusicUrl,
    }
  } catch {
    return { ...DEFAULT_MUSIC_PREFS }
  }
}

export function saveMusicPrefs(prefs: StoredMusicPrefs): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

const SPOTIFY_TYPES = new Set(['track', 'album', 'playlist', 'artist', 'episode', 'show'])

export function parseSpotifyUrl(rawInput: string): ParsedMusicEmbed | null {
  const trimmed = rawInput.trim()
  if (!trimmed) return null

  // Support spotify:track:ID or spotify:playlist:ID URIs
  const uriMatch = trimmed.match(/^spotify:(track|album|playlist|artist|episode|show):([A-Za-z0-9]+)$/i)
  if (uriMatch) {
    const type = uriMatch[1].toLowerCase()
    const id = uriMatch[2]
    return {
      provider: 'spotify',
      embedUrl: `https://open.spotify.com/embed/${type}/${id}?utm_source=generator&theme=0`,
      openUrl: `https://open.spotify.com/${type}/${id}`,
      kindLabel: type.toUpperCase(),
      rawUrl: `https://open.spotify.com/${type}/${id}`,
    }
  }

  let parsedUrl: URL
  try {
    parsedUrl = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`)
  } catch {
    return null
  }

  const host = parsedUrl.hostname.toLowerCase()
  if (host !== 'open.spotify.com' && host !== 'play.spotify.com') {
    return null
  }

  // Strip optional /intl-xx and /embed prefixes
  const segments = parsedUrl.pathname
    .split('/')
    .filter(Boolean)
    .filter((seg) => !/^intl-[a-z-]+$/i.test(seg) && seg.toLowerCase() !== 'embed')

  if (segments.length < 2) return null
  const [typeRaw, idRaw] = segments
  const type = typeRaw.toLowerCase()
  const id = idRaw.replace(/[^A-Za-z0-9]/g, '')
  if (!SPOTIFY_TYPES.has(type) || id.length < 10) return null

  return {
    provider: 'spotify',
    embedUrl: `https://open.spotify.com/embed/${type}/${id}?utm_source=generator&theme=0`,
    openUrl: `https://open.spotify.com/${type}/${id}`,
    kindLabel: type.toUpperCase(),
    rawUrl: `https://open.spotify.com/${type}/${id}`,
  }
}

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/
const YT_LIST_RE = /^[A-Za-z0-9_-]{10,}$/

export function parseYouTubeMusicUrl(rawInput: string): ParsedMusicEmbed | null {
  const trimmed = rawInput.trim()
  if (!trimmed) return null

  // Allow bare 11-char video ID if someone pastes just an ID
  if (YT_ID_RE.test(trimmed)) {
    return {
      provider: 'ytmusic',
      embedUrl: `https://www.youtube.com/embed/${trimmed}?rel=0&modestbranding=1&color=white`,
      openUrl: `https://music.youtube.com/watch?v=${trimmed}`,
      kindLabel: 'TRACK',
      rawUrl: `https://music.youtube.com/watch?v=${trimmed}`,
    }
  }

  let parsedUrl: URL
  try {
    parsedUrl = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`)
  } catch {
    return null
  }

  const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '')
  const validHosts = new Set(['music.youtube.com', 'youtube.com', 'youtu.be', 'youtube-nocookie.com'])
  if (!validHosts.has(host)) return null

  const listParam = parsedUrl.searchParams.get('list')?.trim() ?? ''
  const validList = YT_LIST_RE.test(listParam) ? listParam : ''
  let videoId = ''

  if (host === 'youtu.be') {
    const first = parsedUrl.pathname.split('/').filter(Boolean)[0] ?? ''
    if (YT_ID_RE.test(first)) videoId = first
  } else {
    const vParam = parsedUrl.searchParams.get('v')?.trim() ?? ''
    if (YT_ID_RE.test(vParam)) {
      videoId = vParam
    } else {
      const parts = parsedUrl.pathname.split('/').filter(Boolean)
      if (parts.length >= 2 && ['embed', 'shorts', 'live', 'v'].includes(parts[0].toLowerCase())) {
        if (YT_ID_RE.test(parts[1])) videoId = parts[1]
      }
    }
  }

  if (videoId) {
    const listQuery = validList ? `&list=${encodeURIComponent(validList)}` : ''
    return {
      provider: 'ytmusic',
      embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?rel=0&modestbranding=1&color=white${listQuery}`,
      openUrl: `https://music.youtube.com/watch?v=${encodeURIComponent(videoId)}${listQuery}`,
      kindLabel: validList ? 'PLAYLIST TRACK' : 'TRACK',
      rawUrl: `https://music.youtube.com/watch?v=${encodeURIComponent(videoId)}${listQuery}`,
    }
  }

  if (validList) {
    return {
      provider: 'ytmusic',
      embedUrl: `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(validList)}&rel=0&modestbranding=1&color=white`,
      openUrl: `https://music.youtube.com/playlist?list=${encodeURIComponent(validList)}`,
      kindLabel: 'PLAYLIST',
      rawUrl: `https://music.youtube.com/playlist?list=${encodeURIComponent(validList)}`,
    }
  }

  return null
}

export function parseAnyMusicUrl(rawInput: string): ParsedMusicEmbed | null {
  return parseSpotifyUrl(rawInput) ?? parseYouTubeMusicUrl(rawInput)
}
