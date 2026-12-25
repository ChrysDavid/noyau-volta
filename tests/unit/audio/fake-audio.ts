/** Faux AudioContext minimal : enregistre le graphe, le temps est piloté par `advance`. */
export class FakeParam {
  value = 0
  calls: Array<[string, number, number?]> = []
  setValueAtTime(v: number, t: number) {
    this.value = v
    this.calls.push(['set', v, t])
    return this
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.calls.push(['lin', v, t])
    return this
  }
  exponentialRampToValueAtTime(v: number, t: number) {
    this.calls.push(['exp', v, t])
    return this
  }
  setTargetAtTime(v: number, t: number) {
    this.value = v
    this.calls.push(['target', v, t])
    return this
  }
  cancelScheduledValues() {
    return this
  }
}

export class FakeNode {
  disconnected = false
  targets: FakeNode[] = []
  constructor(
    public ctx: FakeAudioContext,
    public kind: string,
  ) {
    ctx.nodes.push(this)
  }
  connect(n: FakeNode) {
    this.targets.push(n)
    return n
  }
  disconnect() {
    this.disconnected = true
    this.targets = []
  }
}

export class FakeSource extends FakeNode {
  type = ''
  frequency = new FakeParam()
  detune = new FakeParam()
  buffer: unknown = null
  loop = false
  startedAt?: number
  stopAt?: number
  ended = false
  onended: (() => void) | null = null
  start(t = 0) {
    this.startedAt = t
  }
  stop(t = 0) {
    this.stopAt = t
  }
}

export class FakeFilter extends FakeNode {
  type = ''
  frequency = new FakeParam()
  Q = new FakeParam()
}
export class FakeGain extends FakeNode {
  gain = new FakeParam()
}
export class FakePanner extends FakeNode {
  pan = new FakeParam()
}
export class FakeCompressor extends FakeNode {
  threshold = new FakeParam()
  knee = new FakeParam()
  ratio = new FakeParam()
  attack = new FakeParam()
  release = new FakeParam()
}

export class FakeAudioContext {
  currentTime = 0
  sampleRate = 8000
  state: 'suspended' | 'running' | 'closed' = 'suspended'
  nodes: FakeNode[] = []
  destination = new FakeNode(this, 'destination')
  resumeCalls = 0
  suspendCalls = 0
  async resume() {
    this.resumeCalls++
    this.state = 'running'
  }
  async suspend() {
    this.suspendCalls++
    this.state = 'suspended'
  }
  createGain() {
    return new FakeGain(this, 'gain')
  }
  createOscillator() {
    return new FakeSource(this, 'osc')
  }
  createBufferSource() {
    return new FakeSource(this, 'buffer')
  }
  createBiquadFilter() {
    return new FakeFilter(this, 'filter')
  }
  createStereoPanner() {
    return new FakePanner(this, 'panner')
  }
  createDynamicsCompressor() {
    return new FakeCompressor(this, 'compressor')
  }
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length)
    return { getChannelData: () => data, length }
  }
  advance(dt: number) {
    this.currentTime += dt
    for (const n of this.nodes) {
      if (n instanceof FakeSource && n.stopAt !== undefined && !n.ended && n.stopAt <= this.currentTime) {
        n.ended = true
        n.onended?.()
      }
    }
  }
  get sources() {
    return this.nodes.filter((n): n is FakeSource => n instanceof FakeSource)
  }
  /** Sources encore branchées (non libérées). */
  get liveSources() {
    return this.sources.filter((s) => !s.disconnected)
  }
  /** Tout nœud non libéré, hors graphe permanent (destination, compresseur, deux bus). */
  get liveNodes() {
    return this.nodes.filter((n) => !n.disconnected && !['destination', 'compressor'].includes(n.kind))
  }
}
