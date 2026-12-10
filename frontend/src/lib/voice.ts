import type { ApiClient } from './api';
import type { GameSocket } from './ws';
import type { VoiceParticipant } from './types';

export interface VoiceViewState {
  supported: boolean;
  phase: 'idle' | 'joining' | 'joined';
  selfId: string | null;
  muted: boolean;
  volume: number;
  participants: VoiceParticipant[];
  speakingIds: Set<string>;
  peerStates: Record<string, 'connecting' | 'connected' | 'failed'>;
  hasFailedPeer: boolean;
  hasBlockedAudio: boolean;
  error: string;
}

interface PeerEntry {
  id: string;
  pc: RTCPeerConnection;
  audio: HTMLAudioElement;
  chain: Promise<void>;
  candidates: RTCIceCandidateInit[];
  failed: boolean;
  blocked: boolean;
  retries: number;
  timer: ReturnType<typeof setTimeout> | null;
}

interface MeterEntry {
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  data: Float32Array<ArrayBuffer>;
}

export class RoomVoiceManager {
  private socket: GameSocket;
  private api: ApiClient;
  private onChange: (state: VoiceViewState) => void;
  private unsubs: Array<() => void> = [];

  private code: string | null = null;
  private phase: 'idle' | 'joining' | 'joined' = 'idle';
  private selfId: string | null = null;
  private attempt: string | null = null;
  private muted = false;
  private volume = 0.8;
  private error = '';
  private generation = 0;

  private participants: VoiceParticipant[] = [];
  private speakingIds = new Set<string>();
  private peers = new Map<string, PeerEntry>();
  private meters = new Map<string, MeterEntry>();
  private pendingSignals: any[] = [];

  private stream: MediaStream | null = null;
  private rtcConfig: RTCConfiguration = {};
  private audioCtx: AudioContext | null = null;
  private meterTimer: ReturnType<typeof setInterval> | null = null;

  readonly supported: boolean;

  constructor(socket: GameSocket, api: ApiClient, onChange: (state: VoiceViewState) => void) {
    this.socket = socket;
    this.api = api;
    this.onChange = onChange;
    this.supported = Boolean(
      typeof window !== 'undefined' &&
      window.isSecureContext &&
      typeof navigator.mediaDevices?.getUserMedia === 'function' &&
      typeof window.RTCPeerConnection !== 'undefined'
    );
    try {
      const stored = localStorage.getItem('mines.voice.volume');
      if (stored !== null && Number.isFinite(Number(stored))) {
        this.volume = Math.max(0, Math.min(1, Number(stored)));
      }
    } catch {
      // ignore
    }

    this.unsubs.push(
      socket.on('voice:state', (data: { code: string; participants: VoiceParticipant[] }) => {
        if (data.code !== this.code) return;
        this.participants = data.participants || [];
        this.syncPeers();
        this.emit();
      }),
      socket.on('voice:signal', (data: any) => this.onSignal(data)),
      socket.on('voice:ended', (data: { id: string; reason: string }) => {
        if (data.id === this.selfId) this.leave(false, data.reason || '');
      }),
      socket.on('disconnect', () => {
        if (this.phase !== 'idle') this.leave(false, '连接断开，语音已关闭');
      })
    );
  }

  destroy() {
    this.leave(true, '');
    this.unsubs.forEach((fn) => fn());
    this.unsubs = [];
  }

  getState(): VoiceViewState {
    const peerStates: Record<string, 'connecting' | 'connected' | 'failed'> = {};
    let hasFailedPeer = false;
    let hasBlockedAudio = false;
    for (const [id, peer] of this.peers) {
      if (peer.failed) {
        peerStates[id] = 'failed';
        hasFailedPeer = true;
      } else if (peer.pc.connectionState === 'connected') {
        peerStates[id] = 'connected';
      } else {
        peerStates[id] = 'connecting';
      }
      if (peer.blocked) hasBlockedAudio = true;
    }
    return {
      supported: this.supported,
      phase: this.phase,
      selfId: this.selfId,
      muted: this.muted,
      volume: this.volume,
      participants: this.participants,
      speakingIds: new Set(this.speakingIds),
      peerStates,
      hasFailedPeer,
      hasBlockedAudio,
      error: this.error,
    };
  }

  private emit() {
    this.onChange(this.getState());
  }

  setRoom(code: string | null, voiceList: VoiceParticipant[]) {
    if (this.code !== code) {
      this.leave(true, '');
      this.code = code;
    }
    this.participants = voiceList || [];
    this.syncPeers();
    this.emit();
  }

  setVolume(val: number) {
    this.volume = Math.max(0, Math.min(1, val));
    for (const peer of this.peers.values()) {
      peer.audio.volume = this.volume;
    }
    try {
      localStorage.setItem('mines.voice.volume', String(this.volume));
    } catch {
      // ignore
    }
    this.emit();
  }

  private addMeter(id: string, media: MediaStream) {
    if (!this.audioCtx || this.audioCtx.state === 'closed') return;
    this.removeMeter(id);
    try {
      const source = this.audioCtx.createMediaStreamSource(media);
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      this.meters.set(id, { source, analyser, data: new Float32Array(512) });
    } catch {
      // ignore
    }
  }

  private removeMeter(id: string) {
    const m = this.meters.get(id);
    if (!m) return;
    try {
      m.source.disconnect();
      m.analyser.disconnect();
    } catch {
      // ignore
    }
    this.meters.delete(id);
  }

  private updateSpeaking() {
    let changed = false;
    const next = new Set<string>();
    for (const [id, m] of this.meters) {
      m.analyser.getFloatTimeDomainData(m.data);
      const participant = this.participants.find((p) => p.id === id);
      let sum = 0;
      for (let i = 0; i < m.data.length; i++) sum += m.data[i] * m.data[i];
      const rms = Math.sqrt(sum / m.data.length);
      if (participant && !participant.muted && rms > 0.025) {
        next.add(id);
      }
    }
    if (next.size !== this.speakingIds.size) {
      changed = true;
    } else {
      for (const id of next) {
        if (!this.speakingIds.has(id)) {
          changed = true;
          break;
        }
      }
    }
    if (changed) {
      this.speakingIds = next;
      this.emit();
    }
  }

  private dropPeer(id: string) {
    const peer = this.peers.get(id);
    if (!peer) return;
    this.peers.delete(id);
    if (peer.timer) clearTimeout(peer.timer);
    peer.pc.onconnectionstatechange = null;
    peer.pc.onicecandidate = null;
    peer.pc.ontrack = null;
    peer.pc.close();
    peer.audio.pause();
    peer.audio.srcObject = null;
    peer.audio.remove();
    this.removeMeter(id);
  }

  private validPeer(peer: PeerEntry) {
    return this.phase === 'joined' && this.selfId && this.peers.get(peer.id) === peer && peer.pc.signalingState !== 'closed';
  }

  private async sendSignal(peer: PeerEntry, payload: any) {
    if (!this.validPeer(peer) || !this.selfId) return;
    await this.socket.call('voice:signal', { id: this.selfId, to: peer.id, signal: payload });
  }

  private enqueue(peer: PeerEntry, task: () => Promise<void>) {
    peer.chain = peer.chain
      .then(async () => {
        if (this.validPeer(peer)) await task();
      })
      .catch(() => {
        if (this.validPeer(peer)) {
          peer.failed = true;
          this.emit();
        }
      });
  }

  private offer(peer: PeerEntry, iceRestart = false) {
    this.enqueue(peer, async () => {
      if (peer.pc.signalingState !== 'stable') return;
      const desc = await peer.pc.createOffer({ iceRestart });
      await peer.pc.setLocalDescription(desc);
      if (peer.pc.localDescription) {
        await this.sendSignal(peer, { description: peer.pc.localDescription.toJSON() });
      }
    });
  }

  private createPeer(participant: VoiceParticipant): PeerEntry {
    const pc = new RTCPeerConnection(this.rtcConfig);
    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.setAttribute('playsinline', '');
    audio.volume = this.volume;
    audio.style.display = 'none';
    document.body.appendChild(audio);

    const peer: PeerEntry = {
      id: participant.id,
      pc,
      audio,
      chain: Promise.resolve(),
      candidates: [],
      failed: false,
      blocked: false,
      retries: 0,
      timer: null,
    };
    this.peers.set(participant.id, peer);
    this.stream?.getAudioTracks().forEach((track) => pc.addTrack(track, this.stream!));

    peer.timer = setTimeout(() => {
      if (pc.connectionState !== 'connected' && this.validPeer(peer)) {
        peer.failed = true;
        this.emit();
      }
    }, 20000);

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.sendSignal(peer, { candidate: ev.candidate.toJSON() }).catch(() => {
          if (this.validPeer(peer)) {
            peer.failed = true;
            this.emit();
          }
        });
      }
    };

    pc.ontrack = (ev) => {
      if (!this.validPeer(peer) || ev.track.kind !== 'audio') return;
      const media = ev.streams[0] || new MediaStream([ev.track]);
      audio.srcObject = media;
      this.addMeter(peer.id, media);
      audio.play().then(
        () => { peer.blocked = false; this.emit(); },
        () => { peer.blocked = true; this.emit(); }
      );
    };

    pc.onconnectionstatechange = () => {
      if (!this.validPeer(peer)) return;
      if (pc.connectionState === 'connected') {
        if (peer.timer) clearTimeout(peer.timer);
        peer.failed = false;
      } else if (pc.connectionState === 'failed') {
        peer.failed = true;
        if (this.selfId && this.selfId < peer.id && peer.retries++ === 0) {
          this.offer(peer, true);
        }
      } else if (pc.connectionState === 'disconnected') {
        if (peer.timer) clearTimeout(peer.timer);
        peer.timer = setTimeout(() => {
          if (pc.connectionState !== 'connected' && this.validPeer(peer)) {
            peer.failed = true;
            this.emit();
          }
        }, 10000);
      }
      this.emit();
    };

    return peer;
  }

  private syncPeers() {
    if (this.phase !== 'joined' || !this.selfId || !this.stream) return;
    const activeIds = new Set(this.participants.filter((p) => p.id !== this.selfId).map((p) => p.id));
    for (const id of [...this.peers.keys()]) {
      if (!activeIds.has(id)) this.dropPeer(id);
    }
    for (const p of this.participants) {
      if (p.id !== this.selfId && !this.peers.has(p.id)) {
        const peer = this.createPeer(p);
        if (this.selfId < p.id) this.offer(peer);
      }
    }
  }

  private onSignal(data: any) {
    if (this.phase === 'joining') {
      if (this.pendingSignals.length < 64) this.pendingSignals.push(data);
      return;
    }
    if (this.phase !== 'joined' || data.to !== this.selfId) return;
    const target = this.participants.find((p) => p.id === data.from);
    if (!target) return;
    const peer = this.peers.get(data.from) || this.createPeer(target);
    this.enqueue(peer, async () => {
      if (data.signal?.description) {
        await peer.pc.setRemoteDescription(data.signal.description);
        for (const c of peer.candidates.splice(0)) {
          await peer.pc.addIceCandidate(c);
        }
        if (data.signal.description.type === 'offer') {
          const answer = await peer.pc.createAnswer();
          await peer.pc.setLocalDescription(answer);
          if (peer.pc.localDescription) {
            await this.sendSignal(peer, { description: peer.pc.localDescription.toJSON() });
          }
        }
      } else if (data.signal?.candidate) {
        if (peer.pc.remoteDescription) {
          await peer.pc.addIceCandidate(data.signal.candidate);
        } else if (peer.candidates.length < 32) {
          peer.candidates.push(data.signal.candidate);
        }
      }
    });
  }

  async join() {
    if (!this.supported || !this.code || !this.socket.isConnected || this.phase !== 'idle') return;
    const gen = ++this.generation;
    const roomCode = this.code;
    const attempt = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    this.attempt = attempt;
    this.phase = 'joining';
    this.error = '';
    this.emit();

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          this.audioCtx = new AudioCtx();
          this.audioCtx.resume().catch(() => {});
        } catch {
          // ignore
        }
      }
      const media = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      if (gen !== this.generation) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      this.stream = media;
      media.getAudioTracks().forEach((t) => {
        t.enabled = false;
        t.onended = () => this.leave(true, '麦克风已断开');
      });

      const cfg = await this.api.voiceConfig();
      if (gen !== this.generation) return;
      this.rtcConfig = cfg;

      const res = await this.socket.call<{ self: string; participants: VoiceParticipant[] }>('voice:join', {
        code: roomCode,
        attempt,
      });
      if (gen !== this.generation) {
        if (this.socket.isConnected) this.socket.send('voice:leave', { attempt });
        return;
      }
      this.selfId = res.self;
      this.participants = res.participants;
      this.phase = 'joined';
      this.muted = false;
      media.getAudioTracks().forEach((t) => { t.enabled = true; });
      this.addMeter(this.selfId, media);
      this.meterTimer = setInterval(() => this.updateSpeaking(), 150);
      this.syncPeers();
      const queued = this.pendingSignals.splice(0);
      queued.forEach((s) => this.onSignal(s));
      this.emit();
    } catch (err: any) {
      if (gen === this.generation) {
        const map: Record<string, string> = {
          NotAllowedError: '未授权麦克风',
          NotFoundError: '未检测到麦克风',
          NotReadableError: '麦克风被占用',
          SecurityError: '需 HTTPS 访问麦克风',
        };
        const msg = map[err?.name] || err?.message || '语音加入失败';
        this.leave(true, msg);
      }
    }
  }

  leave(notify = true, note = '') {
    this.generation++;
    const prevSelf = this.selfId;
    const prevAttempt = this.attempt;
    if (notify && prevAttempt && this.socket.isConnected) {
      this.socket.send('voice:leave', { attempt: prevAttempt });
    }
    this.selfId = null;
    this.attempt = null;
    this.phase = 'idle';
    this.muted = false;
    this.error = note;
    this.pendingSignals = [];
    this.speakingIds.clear();
    this.stream?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    this.stream = null;
    [...this.peers.keys()].forEach((id) => this.dropPeer(id));
    [...this.meters.keys()].forEach((id) => this.removeMeter(id));
    if (this.meterTimer) {
      clearInterval(this.meterTimer);
      this.meterTimer = null;
    }
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      this.audioCtx.close().catch(() => {});
    }
    this.audioCtx = null;
    if (prevSelf) {
      this.participants = this.participants.filter((p) => p.id !== prevSelf);
    }
    this.emit();
  }

  async toggleMute() {
    if (this.phase !== 'joined' || !this.selfId) return;
    const id = this.selfId;
    this.muted = !this.muted;
    this.stream?.getAudioTracks().forEach((t) => { t.enabled = !this.muted; });
    this.participants = this.participants.map((p) => (p.id === id ? { ...p, muted: this.muted } : p));
    this.emit();
    try {
      await this.socket.call('voice:mute', { id, muted: this.muted });
    } catch (err: any) {
      if (this.selfId === id) this.leave(false, err?.message || '操作失败');
    }
  }

  retry() {
    this.leave(true, '');
    void this.join();
  }

  unlockPlayback() {
    this.audioCtx?.resume().catch(() => {});
    for (const peer of this.peers.values()) {
      peer.audio.play().then(
        () => { peer.blocked = false; this.emit(); },
        () => { this.error = '浏览器阻止了音频播放'; this.emit(); }
      );
    }
  }
}
