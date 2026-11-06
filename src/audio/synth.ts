/**
 * Procedural audio.
 *
 * The slice ships no audio files: the rain bed, the low hum and the UI clicks
 * are synthesised into small WAV buffers at load, then handed to Howler. That
 * keeps the project asset-free and makes the mix tunable in code, at the cost
 * of a few milliseconds of generation on an idle tick.
 *
 * Everything is mono 16-bit at 22.05 kHz — plenty for noise beds and clicks at
 * this art scale, and half the memory of 44.1 kHz.
 */

export const SAMPLE_RATE = 22_050

/** Deterministic noise so the generated bed is identical on every load. */
function noise(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state ^= state << 13
    state >>>= 0
    state ^= state >>> 17
    state ^= state << 5
    state >>>= 0
    return (state / 0xffffffff) * 2 - 1
  }
}

/**
 * 2.6 s of filtered noise with a slow gust, crossfaded into itself so the loop
 * seam is inaudible. The tail is folded into the head rather than faded out,
 * which keeps the energy constant across the seam.
 */
export function rainLoop(sampleRate = SAMPLE_RATE): Float32Array {
  const seconds = 2.6
  const fade = Math.floor(sampleRate * 0.25)
  const length = Math.floor(seconds * sampleRate)
  const raw = new Float32Array(length + fade)
  const white = noise(0x9e3779b9)
  let low = 0
  let slower = 0

  for (let index = 0; index < raw.length; index += 1) {
    const sample = white()
    low += (sample - low) * 0.18
    slower += (low - slower) * 0.02
    const drop = low - slower * 0.6
    const gust = 0.75 + 0.25 * Math.sin((index / sampleRate) * Math.PI * 2 * 0.7)
    raw[index] = drop * gust * 0.55
  }

  const out = new Float32Array(length)
  for (let index = 0; index < length; index += 1) {
    if (index < fade) {
      const t = index / fade
      out[index] = (raw[index] ?? 0) * t + (raw[length + index] ?? 0) * (1 - t)
    } else {
      out[index] = raw[index] ?? 0
    }
  }
  return out
}

/** Four seconds of mains hum: every partial completes a whole number of cycles. */
export function humLoop(sampleRate = SAMPLE_RATE): Float32Array {
  const length = Math.floor(sampleRate * 4)
  const out = new Float32Array(length)
  for (let index = 0; index < length; index += 1) {
    const t = index / sampleRate
    const swell = 0.8 + 0.2 * Math.sin(2 * Math.PI * 0.25 * t)
    out[index] =
      (Math.sin(2 * Math.PI * 50 * t) * 0.12 +
        Math.sin(2 * Math.PI * 100 * t + 1.1) * 0.06 +
        Math.sin(2 * Math.PI * 150 * t + 2.3) * 0.025) *
      swell
  }
  return out
}

/** A short click for keys and slot selection. */
export function tickSound(sampleRate = SAMPLE_RATE): Float32Array {
  const length = Math.floor(sampleRate * 0.06)
  const out = new Float32Array(length)
  const white = noise(0x1234567)
  for (let index = 0; index < length; index += 1) {
    const t = index / sampleRate
    const envelope = Math.exp(-t * 90)
    out[index] = (Math.sin(2 * Math.PI * 1800 * t) * 0.5 + white() * 0.2) * envelope
  }
  return out
}

/** Two rising notes for committing a cycle. */
export function confirmSound(sampleRate = SAMPLE_RATE): Float32Array {
  const length = Math.floor(sampleRate * 0.22)
  const out = new Float32Array(length)
  for (let index = 0; index < length; index += 1) {
    const t = index / sampleRate
    const first = Math.sin(2 * Math.PI * 440 * t) * Math.exp(-t * 26) * 0.35
    const secondStart = 0.09
    const second =
      t < secondStart
        ? 0
        : Math.sin(2 * Math.PI * 660 * (t - secondStart)) * Math.exp(-(t - secondStart) * 18) * 0.35
    out[index] = first + second
  }
  return out
}

/** A low refusal buzz, kept for locked choices and blocked slots. */
export function denySound(sampleRate = SAMPLE_RATE): Float32Array {
  const length = Math.floor(sampleRate * 0.16)
  const out = new Float32Array(length)
  for (let index = 0; index < length; index += 1) {
    const t = index / sampleRate
    const envelope = Math.exp(-t * 20)
    const square = Math.sign(Math.sin(2 * Math.PI * 180 * t))
    out[index] = square * 0.18 * envelope
  }
  return out
}

/** RIFF/WAVE, mono 16-bit PCM. Exported without a data URI so it can be tested. */
export function encodeWavBytes(samples: Float32Array, sampleRate = SAMPLE_RATE): Uint8Array {
  const dataBytes = samples.length * 2
  const bytes = new Uint8Array(44 + dataBytes)
  const view = new DataView(bytes.buffer)

  const ascii = (offset: number, text: string): void => {
    for (let index = 0; index < text.length; index += 1) {
      view.setUint8(offset + index, text.charCodeAt(index))
    }
  }

  ascii(0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  ascii(8, 'WAVE')
  ascii(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  ascii(36, 'data')
  view.setUint32(40, dataBytes, true)

  for (let index = 0; index < samples.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, samples[index] ?? 0))
    view.setInt16(44 + index * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
  }
  return bytes
}

/** Wraps a generated buffer as a WAV data URI for Howler. */
export function wavDataUri(samples: Float32Array, sampleRate = SAMPLE_RATE): string {
  const bytes = encodeWavBytes(samples, sampleRate)
  let binary = ''
  const chunk = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk))
  }
  return `data:audio/wav;base64,${btoa(binary)}`
}
