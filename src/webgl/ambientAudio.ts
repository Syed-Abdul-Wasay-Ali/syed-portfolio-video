// Procedural Web Audio synthesizer for the Obsidian Studio WebGL journey.
// Off by default; starts cleanly on user gesture and modulates subtly with scroll velocity.

export class ObsidianAudio {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private filter: BiquadFilterNode | null = null
  private osc1: OscillatorNode | null = null
  private osc2: OscillatorNode | null = null
  private oscSub: OscillatorNode | null = null
  private noiseNode: AudioBufferSourceNode | null = null
  private enabled = false

  isEnabled(): boolean {
    return this.enabled
  }

  private ensureContext() {
    if (this.ctx) return
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return

    const ctx = new AudioCtx()
    const master = ctx.createGain()
    master.gain.value = 0.0001
    master.connect(ctx.destination)

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 260
    filter.Q.value = 1.4
    filter.connect(master)

    // Deep obsidian fifth drone (D2 + A2 + sub D1)
    const oscSub = ctx.createOscillator()
    oscSub.type = 'sine'
    oscSub.frequency.value = 55 // A1
    const gSub = ctx.createGain()
    gSub.gain.value = 0.14
    oscSub.connect(gSub).connect(filter)

    const osc1 = ctx.createOscillator()
    osc1.type = 'triangle'
    osc1.frequency.value = 110 // A2
    const g1 = ctx.createGain()
    g1.gain.value = 0.055
    osc1.connect(g1).connect(filter)

    const osc2 = ctx.createOscillator()
    osc2.type = 'sine'
    osc2.frequency.value = 164.81 // E3
    osc2.detune.value = 4
    const g2 = ctx.createGain()
    g2.gain.value = 0.035
    osc2.connect(g2).connect(filter)

    // Soft filtered icy air texture
    const bufferSize = ctx.sampleRate * 3
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    let lastOut = 0
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1
      data[i] = (lastOut + 0.02 * white) / 1.02
      lastOut = data[i]
      data[i] *= 1.8
    }
    const noise = ctx.createBufferSource()
    noise.buffer = noiseBuffer
    noise.loop = true
    const noiseFilter = ctx.createBiquadFilter()
    noiseFilter.type = 'bandpass'
    noiseFilter.frequency.value = 620
    noiseFilter.Q.value = 0.9
    const gNoise = ctx.createGain()
    gNoise.gain.value = 0.032
    noise.connect(noiseFilter).connect(gNoise).connect(master)

    oscSub.start()
    osc1.start()
    osc2.start()
    noise.start()

    this.ctx = ctx
    this.masterGain = master
    this.filter = filter
    this.osc1 = osc1
    this.osc2 = osc2
    this.oscSub = oscSub
    this.noiseNode = noise
  }

  setEnabled(next: boolean): boolean {
    if (next === this.enabled) return this.enabled
    return this.toggle()
  }

  toggle(): boolean {
    this.enabled = !this.enabled
    if (this.enabled) {
      this.ensureContext()
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {})
      }
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime
        this.masterGain.gain.cancelScheduledValues(now)
        this.masterGain.gain.setValueAtTime(Math.max(this.masterGain.gain.value, 0.0001), now)
        this.masterGain.gain.exponentialRampToValueAtTime(0.32, now + 0.7)
      }
      this.playChime(523.25, 0.08)
    } else if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime
      this.masterGain.gain.cancelScheduledValues(now)
      this.masterGain.gain.setValueAtTime(Math.max(this.masterGain.gain.value, 0.0001), now)
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45)
    }
    return this.enabled
  }

  // Smoothly breathes the ambient drone filter with camera descent speed
  setVelocity(velocity: number, progress: number) {
    if (!this.enabled || !this.ctx || !this.filter) return
    const now = this.ctx.currentTime
    const clampedV = Math.min(Math.abs(velocity) * 240, 1)
    const targetFreq = 190 + clampedV * 540 + Math.sin(progress * Math.PI) * 140
    this.filter.frequency.setTargetAtTime(targetFreq, now, 0.14)
  }

  // Delicate crystalline ping when hovering or inspecting a monolith
  playChime(freq = 659.25, volume = 0.055) {
    if (!this.enabled || !this.ctx || !this.masterGain) return
    const now = this.ctx.currentTime
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, now)
    osc.frequency.exponentialRampToValueAtTime(freq * 1.008, now + 0.45)

    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.018)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55)

    osc.connect(gain).connect(this.masterGain)
    osc.start(now)
    osc.stop(now + 0.6)
  }

  dispose() {
    try {
      this.osc1?.stop()
      this.osc2?.stop()
      this.oscSub?.stop()
      this.noiseNode?.stop()
      this.ctx?.close()
    } catch {
      // ignore audio cleanup errors
    }
    this.ctx = null
    this.masterGain = null
    this.filter = null
    this.enabled = false
  }
}
