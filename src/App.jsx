import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Eye,
  EyeOff,
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Crosshair,
  Lock,
  Unlock,
  Orbit,
  Disc,
  Layers,
  Sun,
  RefreshCw,
  CheckCircle2
} from 'lucide-react';

// ============================================================================
// 1. PURE MATH & SAFE NUMERIC UTILITIES
// ============================================================================
function clamp(val, min, max) {
  const num = Number(val);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

// ============================================================================
// 2. HYPNOTIC SHEPARD TONE AUDIO ILLUSION ENGINE (WEB AUDIO API)
// ============================================================================
class ShepardToneEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.oscillators = [];
    this.oscGains = [];
    this.subOsc = null;
    this.subGain = null;
    this.isActive = false;
    this.phase = 0; // 0..1 continuous upward octave cycle
    this.rafId = null;
    this.lastTime = 0;
    this.numVoices = 7; // 7 octave-spaced voices
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      const now = this.ctx.currentTime;

      // Soft lowpass warmth filter so the Shepard tone feels velvety and hypnotic
      const warmthFilter = this.ctx.createBiquadFilter();
      warmthFilter.type = 'lowpass';
      warmthFilter.frequency.setValueAtTime(1650, now);
      warmthFilter.Q.setValueAtTime(0.7, now);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.0001, now);

      warmthFilter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Create 7 octave-spaced sine oscillators for the endless pitch glide
      this.oscillators = [];
      this.oscGains = [];

      for (let i = 0; i < this.numVoices; i++) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(55 * Math.pow(2, i), now);
        gain.gain.setValueAtTime(0.0001, now);

        osc.connect(gain);
        gain.connect(warmthFilter);
        osc.start(now);

        this.oscillators.push(osc);
        this.oscGains.push(gain);
      }

      // Deep warm sub-bass pulse anchor (55Hz A1)
      this.subOsc = this.ctx.createOscillator();
      this.subOsc.type = 'sine';
      this.subOsc.frequency.setValueAtTime(55, now);

      this.subGain = this.ctx.createGain();
      this.subGain.gain.setValueAtTime(0.08, now);

      this.subOsc.connect(this.subGain);
      this.subGain.connect(this.masterGain);
      this.subOsc.start(now);
    } catch {
      this.ctx = null;
    }
  }

  start() {
    this.init();
    if (!this.ctx || !this.masterGain) return;
    if (this.isActive) return;

    this.isActive = true;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.28, now, 0.25);

    this.lastTime = performance.now();
    const updateLoop = (t) => {
      if (!this.isActive || !this.ctx) return;

      const dt = Math.max(0, Math.min((t - this.lastTime) / 1000, 0.05));
      this.lastTime = t;

      // Complete 1 octave glide every 8.5 seconds -> endless rising Shepard illusion
      this.phase = (this.phase + dt / 8.5) % 1;

      const audioNow = this.ctx.currentTime;
      const baseFreq = 42; // ~E1 lowest boundary

      for (let i = 0; i < this.numVoices; i++) {
        const voicePos = (i + this.phase) / this.numVoices; // 0..1 across full 7-octave span
        const freq = baseFreq * Math.pow(2, i + this.phase);

        // Raised-cosine spectral bell window fades edges to zero seamlessly
        const bell = Math.sin(Math.PI * clamp(voicePos, 0, 1));
        const envelope = bell * bell * 0.22;

        if (this.oscillators[i] && this.oscGains[i]) {
          this.oscillators[i].frequency.setTargetAtTime(freq, audioNow, 0.03);
          this.oscGains[i].gain.setTargetAtTime(envelope, audioNow, 0.03);
        }
      }

      // Gentle hypnotic sub-bass breathing pulse (~0.65 Hz)
      if (this.subGain) {
        const pulse = 0.07 + 0.045 * Math.sin(t * 0.004);
        this.subGain.gain.setTargetAtTime(pulse, audioNow, 0.04);
      }

      this.rafId = requestAnimationFrame(updateLoop);
    };

    this.rafId = requestAnimationFrame(updateLoop);
  }

  stop() {
    this.isActive = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.14);
    }
  }

  toggle() {
    if (this.isActive) {
      this.stop();
      return false;
    } else {
      this.start();
      return true;
    }
  }

  dispose() {
    this.stop();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

// ============================================================================
// 3. RESILIENT ERROR BOUNDARY FOR FULL-VIEWPORT CANVAS
// ============================================================================
class CanvasErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-screen h-screen bg-black text-white flex flex-col items-center justify-center gap-4 p-6 text-center">
          <p className="text-sm font-bold tracking-wider uppercase text-cyan-400">
            Optical Canvas Recalibrating
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            className="px-4 py-2 rounded-full bg-white text-black text-xs font-extrabold uppercase tracking-wider cursor-pointer"
          >
            Restore Illusion
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ============================================================================
// 4. ILLUSION MODES METADATA
// ============================================================================
const ILLUSION_MODES = [
  {
    id: 'vortex',
    num: '01',
    label: '15s Vortex Trap',
    badge: 'VORTEXLAB • STARE AT CENTER',
    icon: Orbit,
  },
  {
    id: 'snakes',
    num: '02',
    label: 'Peripheral Drift',
    badge: 'VORTEXLAB • MOVE YOUR EYES ACROSS THE WHEELS',
    icon: Disc,
  },
  {
    id: 'cylinder',
    num: '03',
    label: 'Depth Cylinder',
    badge: 'VORTEXLAB • STARE AT CENTER FOR 3D TUBE',
    icon: Layers,
  },
  {
    id: 'afterimage',
    num: '04',
    label: '12s Afterimage',
    badge: 'VORTEXLAB • FIXATE ON CENTER CROSS',
    icon: Sun,
  },
];

// ============================================================================
// 5. MAIN FULL-VIEWPORT APPLICATION: VORTEXLAB
// ============================================================================
export default function App() {
  const canvasRef = useRef(null);
  const audioRef = useRef(null);
  if (!audioRef.current) {
    audioRef.current = new ShepardToneEngine();
  }

  // Active Mode: 'vortex' | 'snakes' | 'cylinder' | 'afterimage'
  const [mode, setMode] = useState('vortex');

  // Global Playback & HUD Visibility
  const [isPaused, setIsPaused] = useState(false);
  const [hideHud, setHideHud] = useState(false);
  const [shepardOn, setShepardOn] = useState(false);

  // Mode 01: 15s Vortex Trap State
  const [vortexElapsed, setVortexElapsed] = useState(0); // 0 -> 15.0s
  const [vortexComplete, setVortexComplete] = useState(false);
  const [warpRemaining, setWarpRemaining] = useState(6.0); // 6.0s real-world warp countdown
  const [lockCenter, setLockCenter] = useState(false);

  // Mode 02: Peripheral Drift (Rotating Snakes) State
  const [verifyStatic, setVerifyStatic] = useState(false);

  // Mode 03: Counter-Rotating Depth Cylinder State
  const [reverseCylinder, setReverseCylinder] = useState(false);

  // Mode 04: 12s Chromatic Afterimage Burn-In State
  const [afterimageRemaining, setAfterimageRemaining] = useState(12.0); // 12.0s -> 0.0s
  const [afterimageBlank, setAfterimageBlank] = useState(false);

  // Smooth Pointer Coordinates (-1..1 normalized) for 3D tunnel bending
  const pointerRef = useRef({
    targetX: 0,
    targetY: 0,
    currentX: 0,
    currentY: 0,
  });

  // Live animation state refs for 60fps Canvas loop without re-binding RAF
  const simRef = useRef({
    mode: 'vortex',
    isPaused: false,
    vortexElapsed: 0,
    vortexComplete: false,
    warpRemaining: 6.0,
    lockCenter: false,
    verifyStatic: false,
    reverseCylinder: false,
    afterimageRemaining: 12.0,
    afterimageBlank: false,
    spiralPhase: 0,
    radialPhase: 0,
    cylinderPhase: 0,
  });

  useEffect(() => {
    simRef.current.mode = mode;
    simRef.current.isPaused = isPaused;
    simRef.current.lockCenter = lockCenter;
    simRef.current.verifyStatic = verifyStatic;
    simRef.current.reverseCylinder = reverseCylinder;
  }, [mode, isPaused, lockCenter, verifyStatic, reverseCylinder]);

  // Cleanup Shepard audio on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.dispose();
      }
    };
  }, []);

  // Restart Mode 01 (15s Vortex Trap)
  const restartVortex = useCallback(() => {
    simRef.current.vortexElapsed = 0;
    simRef.current.vortexComplete = false;
    simRef.current.warpRemaining = 6.0;
    setVortexElapsed(0);
    setVortexComplete(false);
    setWarpRemaining(6.0);
    setIsPaused(false);
  }, []);

  // Restart Mode 04 (12s Chromatic Afterimage)
  const restartAfterimage = useCallback(() => {
    simRef.current.afterimageRemaining = 12.0;
    simRef.current.afterimageBlank = false;
    setAfterimageRemaining(12.0);
    setAfterimageBlank(false);
    setIsPaused(false);
  }, []);

  // Switch Mode Handler
  const handleSelectMode = useCallback(
    (nextMode) => {
      setMode(nextMode);
      setIsPaused(false);
      if (nextMode === 'vortex') {
        restartVortex();
      } else if (nextMode === 'afterimage') {
        restartAfterimage();
      } else if (nextMode === 'snakes') {
        setVerifyStatic(false);
      }
    },
    [restartVortex, restartAfterimage]
  );

  // Keyboard Shortcuts: Spacebar (Pause), H (Hide UI), 1-4 (Modes), R (Restart)
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPaused((p) => !p);
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        setHideHud((h) => !h);
      } else if (e.key === '1') {
        handleSelectMode('vortex');
      } else if (e.key === '2') {
        handleSelectMode('snakes');
      } else if (e.key === '3') {
        handleSelectMode('cylinder');
      } else if (e.key === '4') {
        handleSelectMode('afterimage');
      } else if (e.key === 'r' || e.key === 'R') {
        if (simRef.current.mode === 'vortex') restartVortex();
        if (simRef.current.mode === 'afterimage') restartAfterimage();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSelectMode, restartVortex, restartAfterimage]);

  // High-DPI Full-Viewport Canvas Resize Handler
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resizeCanvas = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    };

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    return () => window.removeEventListener('resize', resizeCanvas);
  }, []);

  // ==========================================================================
  // 60FPS MASTER RENDERING ENGINE FOR ALL 4 OPTICAL ILLUSIONS
  // ==========================================================================
  useEffect(() => {
    let rafId;
    let lastTime = performance.now();
    let lastUiSync = 0;

    const renderFrame = (now) => {
      const dt = Math.max(0, Math.min((now - lastTime) / 1000, 0.05));
      lastTime = now;

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        const w = canvas.width;
        const h = canvas.height;

        if (ctx && w > 0 && h > 0) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const sim = simRef.current;
          const ptr = pointerRef.current;

          // Smooth cursor vanishing-point interpolation
          const goalX = sim.lockCenter ? 0 : ptr.targetX;
          const goalY = sim.lockCenter ? 0 : ptr.targetY;
          ptr.currentX += (goalX - ptr.currentX) * 0.08;
          ptr.currentY += (goalY - ptr.currentY) * 0.08;

          // Advance timers when not paused
          if (!sim.isPaused) {
            if (sim.mode === 'vortex') {
              if (!sim.vortexComplete) {
                sim.vortexElapsed = Math.min(15.0, sim.vortexElapsed + dt);
                if (sim.vortexElapsed >= 15.0) {
                  sim.vortexComplete = true;
                  sim.warpRemaining = 6.0;
                }
              } else {
                sim.warpRemaining = Math.max(0, sim.warpRemaining - dt);
              }

              // Progressive acceleration from 0s -> 15s for intense Motion Aftereffect
              const intensity = clamp(sim.vortexElapsed / 15.0, 0, 1);
              const angularSpeed = 1.65 + intensity * 2.35; // rad/s
              const radialSpeed = 1.45 + intensity * 2.1; // cycles/s
              sim.spiralPhase = (sim.spiralPhase + dt * angularSpeed) % (Math.PI * 2);
              sim.radialPhase = (sim.radialPhase + dt * radialSpeed) % 1;
            } else if (sim.mode === 'cylinder') {
              const dir = sim.reverseCylinder ? -1 : 1;
              sim.cylinderPhase =
                (sim.cylinderPhase + dt * 1.15 * dir + Math.PI * 20) % (Math.PI * 2);
            } else if (sim.mode === 'afterimage') {
              if (!sim.afterimageBlank) {
                sim.afterimageRemaining = Math.max(0, sim.afterimageRemaining - dt);
                if (sim.afterimageRemaining <= 0) {
                  sim.afterimageBlank = true;
                }
              }
            }
          }

          // Sync React UI timers smoothly (~15fps for crisp HUD readouts)
          if (now - lastUiSync > 65) {
            lastUiSync = now;
            if (sim.mode === 'vortex') {
              setVortexElapsed(sim.vortexElapsed);
              setVortexComplete(sim.vortexComplete);
              setWarpRemaining(sim.warpRemaining);
            } else if (sim.mode === 'afterimage') {
              setAfterimageRemaining(sim.afterimageRemaining);
              setAfterimageBlank(sim.afterimageBlank);
            }
          }

          // ==================================================================
          // RENDER MODE 01: 15s VORTEX TRAP (MOTION AFTEREFFECT)
          // ==================================================================
          if (sim.mode === 'vortex') {
            const cx = w * 0.5;
            const cy = h * 0.5;
            const maxR = Math.hypot(cx, cy) * 1.08;
            const progress = clamp(sim.vortexElapsed / 15.0, 0, 1);

            // Deep Pitch Black Backdrop
            ctx.fillStyle = '#030408';
            ctx.fillRect(0, 0, w, h);

            // Vanishing point offset (bends tunnel in 3D space with mouse movement)
            const bendX = ptr.currentX * w * 0.14;
            const bendY = ptr.currentY * h * 0.14;

            // 1. High-Contrast Logarithmic Spiral Arms (16 alternating arms)
            const numArms = 16;
            const armStep = (Math.PI * 2) / numArms;
            const twistFactor = 3.2 + progress * 1.35; // Tightens spiral slightly as 15s builds
            const ringSteps = 54;

            const drawSpiralPass = (offsetX, offsetY, fillStyle, composite = 'source-over') => {
              ctx.save();
              ctx.globalCompositeOperation = composite;
              ctx.fillStyle = fillStyle;

              for (let a = 0; a < numArms; a += 2) {
                const baseAngle = a * armStep - sim.spiralPhase;
                ctx.beginPath();

                // Outer-to-inner edge of arm
                for (let s = 0; s <= ringSteps; s++) {
                  const t = s / ringSteps; // 0 (center) -> 1 (edge)
                  const r = Math.pow(t, 1.35) * maxR;
                  const depthBend = 1 - t; // Vanishing point bends strongest near center
                  const ox = cx + offsetX + bendX * depthBend;
                  const oy = cy + offsetY + bendY * depthBend;
                  const theta = baseAngle + Math.log(Math.max(0.008, t)) * twistFactor;
                  const px = ox + Math.cos(theta) * r;
                  const py = oy + Math.sin(theta) * r;
                  if (s === 0) ctx.moveTo(px, py);
                  else ctx.lineTo(px, py);
                }

                // Inner-to-outer return edge of arm
                for (let s = ringSteps; s >= 0; s--) {
                  const t = s / ringSteps;
                  const r = Math.pow(t, 1.35) * maxR;
                  const depthBend = 1 - t;
                  const ox = cx + offsetX + bendX * depthBend;
                  const oy = cy + offsetY + bendY * depthBend;
                  const theta =
                    baseAngle + armStep + Math.log(Math.max(0.008, t)) * twistFactor;
                  const px = ox + Math.cos(theta) * r;
                  const py = oy + Math.sin(theta) * r;
                  ctx.lineTo(px, py);
                }

                ctx.closePath();
                ctx.fill();
              }
              ctx.restore();
            };

            // Chromatic edge aberration intensifies smoothly from 0s -> 15s
            if (progress > 0.12) {
              const chromaShift = progress * 7.5 * dpr;
              drawSpiralPass(
                -chromaShift,
                -chromaShift * 0.4,
                'rgba(0, 245, 255, 0.72)',
                'screen'
              );
              drawSpiralPass(
                chromaShift,
                chromaShift * 0.4,
                'rgba(255, 42, 133, 0.72)',
                'screen'
              );
              drawSpiralPass(
                0,
                chromaShift * 0.65,
                'rgba(255, 190, 11, 0.45)',
                'screen'
              );
            }

            // Crisp razor-sharp white spiral core pass
            drawSpiralPass(0, 0, '#FFFFFF', 'source-over');

            // 2. Inward-Converging Concentric Chevron Tunnel Rings (amplifies radial motion aftereffect)
            const tunnelRings = 14;
            ctx.save();
            for (let i = 0; i < tunnelRings; i++) {
              // Phase flows from 1 (outer edge) -> 0 (center)
              const norm = ((i - sim.radialPhase + tunnelRings) % tunnelRings) / tunnelRings;
              const r = Math.pow(norm, 1.55) * maxR;
              if (r < 12 * dpr) continue;

              const depthBend = 1 - norm;
              const rx = cx + bendX * depthBend;
              const ry = cy + bendY * depthBend;

              ctx.beginPath();
              ctx.arc(rx, ry, r, 0, Math.PI * 2);
              ctx.lineWidth = Math.max(1.5 * dpr, norm * 7 * dpr);
              ctx.strokeStyle =
                i % 2 === 0
                  ? `rgba(3, 4, 8, ${0.55 + norm * 0.35})`
                  : `rgba(255, 255, 255, ${0.22 + progress * 0.25})`;
              ctx.stroke();
            }
            ctx.restore();

            // 3. Center Fixation Dot + Circular 15-Second Progress Ring
            const fixX = cx + bendX * 0.85;
            const fixY = cy + bendY * 0.85;
            const ringR = 26 * dpr;

            // Dark contrast isolation halo around center dot
            const haloGrad = ctx.createRadialGradient(
              fixX,
              fixY,
              4 * dpr,
              fixX,
              fixY,
              46 * dpr
            );
            haloGrad.addColorStop(0, 'rgba(3, 4, 8, 0.96)');
            haloGrad.addColorStop(0.65, 'rgba(3, 4, 8, 0.78)');
            haloGrad.addColorStop(1, 'rgba(3, 4, 8, 0)');
            ctx.fillStyle = haloGrad;
            ctx.beginPath();
            ctx.arc(fixX, fixY, 46 * dpr, 0, Math.PI * 2);
            ctx.fill();

            // Circular 15s progress track
            ctx.beginPath();
            ctx.arc(fixX, fixY, ringR, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
            ctx.lineWidth = 3 * dpr;
            ctx.stroke();

            // Active 15s progress arc
            ctx.beginPath();
            ctx.arc(
              fixX,
              fixY,
              ringR,
              -Math.PI / 2,
              -Math.PI / 2 + progress * Math.PI * 2
            );
            ctx.strokeStyle = progress > 0.7 ? '#00F5FF' : '#FF2A6D';
            ctx.lineWidth = 3.5 * dpr;
            ctx.lineCap = 'round';
            ctx.stroke();

            // Glowing Center Fixation Dot
            ctx.beginPath();
            ctx.arc(fixX, fixY, 6.5 * dpr, 0, Math.PI * 2);
            ctx.fillStyle = '#FF2A6D';
            ctx.fill();

            ctx.beginPath();
            ctx.arc(fixX, fixY, 2.6 * dpr, 0, Math.PI * 2);
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();
          }

          // ==================================================================
          // RENDER MODE 02: PERIPHERAL DRIFT (ROTATING SNAKES — STATIC GEOMETRY)
          // ==================================================================
          else if (sim.mode === 'snakes') {
            // Warm neutral-gold background maximizes Kitaoka peripheral drift contrast
            ctx.fillStyle = sim.verifyStatic ? '#CBD5E1' : '#E5DFC5';
            ctx.fillRect(0, 0, w, h);

            // Kitaoka Asymmetric Luminance Sequence:
            // Black -> Deep Cobalt Blue -> Pure White -> Warm Amber
            const seqForward = sim.verifyStatic
              ? ['#64748B', '#7C8BA1', '#94A3B8', '#8594AA']
              : ['#07090F', '#1D4ED8', '#FFFFFF', '#F59E0B'];
            const seqReverse = sim.verifyStatic
              ? ['#64748B', '#8594AA', '#94A3B8', '#7C8BA1']
              : ['#07090F', '#F59E0B', '#FFFFFF', '#1D4ED8'];

            const wheelRadius = Math.max(58 * dpr, Math.min(w, h) * 0.115);
            const spacingX = wheelRadius * 2.18;
            const spacingY = wheelRadius * 2.18;

            const cols = Math.ceil(w / spacingX) + 1;
            const rows = Math.ceil(h / spacingY) + 1;
            const offsetX = (w - (cols - 1) * spacingX) * 0.5;
            const offsetY = (h - (rows - 1) * spacingY) * 0.5;

            const ringFracs = [1.0, 0.77, 0.56, 0.37, 0.21];
            const segmentsPerRing = 20;
            const segAngle = (Math.PI * 2) / segmentsPerRing;

            for (let r = 0; r < rows; r++) {
              for (let c = 0; c < cols; c++) {
                // Stagger alternating rows slightly for rich peripheral coverage
                const stagger = (r % 2) * (spacingX * 0.22);
                const wx = offsetX + c * spacingX + stagger - spacingX * 0.11;
                const wy = offsetY + r * spacingY;

                // Alternate chirality between adjacent wheels so neighbors counter-spin visually
                const isEvenWheel = (r + c) % 2 === 0;
                const palette = isEvenWheel ? seqForward : seqReverse;

                // Draw concentric static rings of asymmetric luminance wedges
                for (let ringIdx = 0; ringIdx < ringFracs.length; ringIdx++) {
                  const outerR = wheelRadius * ringFracs[ringIdx];
                  const innerR =
                    ringIdx < ringFracs.length - 1
                      ? wheelRadius * ringFracs[ringIdx + 1]
                      : wheelRadius * 0.08;
                  const phaseShift = ringIdx * 0.35;

                  for (let s = 0; s < segmentsPerRing; s++) {
                    const a0 = s * segAngle + phaseShift;
                    const a1 = a0 + segAngle + 0.008; // Tiny overlap eliminates hairline gaps

                    ctx.beginPath();
                    ctx.arc(wx, wy, outerR, a0, a1);
                    ctx.arc(wx, wy, innerR, a1, a0, true);
                    ctx.closePath();

                    ctx.fillStyle = palette[s % 4];
                    ctx.fill();
                  }
                }

                // Crisp central jewel anchor inside each wheel
                ctx.beginPath();
                ctx.arc(wx, wy, wheelRadius * 0.085, 0, Math.PI * 2);
                ctx.fillStyle = sim.verifyStatic ? '#475569' : '#0F172A';
                ctx.fill();

                ctx.beginPath();
                ctx.arc(wx, wy, wheelRadius * 0.035, 0, Math.PI * 2);
                ctx.fillStyle = '#FFFFFF';
                ctx.fill();
              }
            }

            // If "Verify Static Image" is active, draw a crisp stationary reference grid
            if (sim.verifyStatic) {
              ctx.save();
              ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
              ctx.lineWidth = 1.5 * dpr;
              ctx.setLineDash([6 * dpr, 6 * dpr]);
              for (let r = 0; r < rows; r++) {
                const gy = offsetY + r * spacingY;
                ctx.beginPath();
                ctx.moveTo(0, gy);
                ctx.lineTo(w, gy);
                ctx.stroke();
              }
              ctx.restore();
            }
          }

          // ==================================================================
          // RENDER MODE 03: COUNTER-ROTATING 3D DEPTH CYLINDER
          // ==================================================================
          else if (sim.mode === 'cylinder') {
            const cx = w * 0.5 + ptr.currentX * w * 0.06;
            const cy = h * 0.5 + ptr.currentY * h * 0.06;
            const maxR = Math.hypot(w, h) * 0.62;

            ctx.fillStyle = '#060812';
            ctx.fillRect(0, 0, w, h);

            const numRings = 16;
            const ringWidth = maxR / numRings;
            const stripesPerRing = 28;
            const stripeAngle = (Math.PI * 2) / stripesPerRing;

            // Draw from outermost ring inward so inner rings cleanly layer
            for (let i = numRings - 1; i >= 0; i--) {
              const rInner = i * ringWidth;
              const rOuter = (i + 1) * ringWidth + 1;
              const isEven = i % 2 === 0;
              const dir = isEven ? 1 : -1;
              const rot = sim.cylinderPhase * dir * (1 + (numRings - i) * 0.03);
              const slant = (isEven ? 0.42 : -0.42); // Herringbone chevron slant

              // Clip to ring annulus
              ctx.save();
              ctx.beginPath();
              ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
              if (rInner > 0) {
                ctx.arc(cx, cy, rInner, 0, Math.PI * 2, true);
              }
              ctx.clip();

              // Base ring fill
              ctx.fillStyle = isEven ? '#0B1120' : '#111827';
              ctx.fillRect(cx - rOuter, cy - rOuter, rOuter * 2, rOuter * 2);

              // Slanted high-contrast barber-pole stripes
              for (let s = 0; s < stripesPerRing; s += 2) {
                const a0 = rot + s * stripeAngle;
                const a1 = a0 + stripeAngle;

                ctx.beginPath();
                ctx.moveTo(cx + Math.cos(a0) * rInner, cy + Math.sin(a0) * rInner);
                ctx.lineTo(
                  cx + Math.cos(a0 + slant) * rOuter,
                  cy + Math.sin(a0 + slant) * rOuter
                );
                ctx.lineTo(
                  cx + Math.cos(a1 + slant) * rOuter,
                  cy + Math.sin(a1 + slant) * rOuter
                );
                ctx.lineTo(cx + Math.cos(a1) * rInner, cy + Math.sin(a1) * rInner);
                ctx.closePath();

                ctx.fillStyle = isEven ? '#F8FAFC' : '#38BDF8';
                ctx.fill();
              }

              // Subtle cylindrical 3D depth shading gradient across each ring boundary
              const cylShade = ctx.createRadialGradient(
                cx,
                cy,
                rInner,
                cx,
                cy,
                rOuter
              );
              cylShade.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
              cylShade.addColorStop(0.5, 'rgba(255, 255, 255, 0.14)');
              cylShade.addColorStop(1, 'rgba(0, 0, 0, 0.45)');
              ctx.fillStyle = cylShade;
              ctx.fillRect(cx - rOuter, cy - rOuter, rOuter * 2, rOuter * 2);

              ctx.restore();
            }

            // Sharp Center Fixation Dot
            ctx.beginPath();
            ctx.arc(cx, cy, 8 * dpr, 0, Math.PI * 2);
            ctx.fillStyle = '#060812';
            ctx.fill();

            ctx.beginPath();
            ctx.arc(cx, cy, 4 * dpr, 0, Math.PI * 2);
            ctx.fillStyle = '#F59E0B';
            ctx.fill();
          }

          // ==================================================================
          // RENDER MODE 04: 12s CHROMATIC AFTERIMAGE BURN-IN
          // ==================================================================
          else if (sim.mode === 'afterimage') {
            const cx = w * 0.5;
            const cy = h * 0.5;
            const baseR = Math.min(w, h) * 0.36;
            const progress = clamp(1 - sim.afterimageRemaining / 12.0, 0, 1);

            if (!sim.afterimageBlank) {
              // PHASE 1: High-Saturation Inverted False-Color Optical Target
              // Deep navy-indigo backdrop
              ctx.fillStyle = '#090D24';
              ctx.fillRect(0, 0, w, h);

              // Outer 16-Ray Inverted Sunburst (Cyan & Electric Blue -> projects Warm Gold & Amber!)
              const rays = 16;
              for (let i = 0; i < rays; i++) {
                const a0 = (i / rays) * Math.PI * 2;
                const a1 = ((i + 0.5) / rays) * Math.PI * 2;
                ctx.beginPath();
                ctx.moveTo(cx, cy);
                ctx.arc(cx, cy, baseR * 1.35, a0, a1);
                ctx.closePath();
                ctx.fillStyle = i % 2 === 0 ? '#00F5FF' : '#1D4ED8';
                ctx.fill();
              }

              // Middle Ring of 8 Inverted Magenta Petals (-> projects Vivid Emerald Green!)
              const petals = 8;
              for (let p = 0; p < petals; p++) {
                const angle = (p / petals) * Math.PI * 2;
                ctx.save();
                ctx.translate(cx, cy);
                ctx.rotate(angle);
                ctx.beginPath();
                ctx.ellipse(0, -baseR * 0.58, baseR * 0.22, baseR * 0.42, 0, 0, Math.PI * 2);
                ctx.fillStyle = p % 2 === 0 ? '#FF00AA' : '#9333EA';
                ctx.fill();
                ctx.restore();
              }

              // Inner Core Inverted Teal/Green Disc (-> projects Glowing Rose-Coral!)
              ctx.beginPath();
              ctx.arc(cx, cy, baseR * 0.34, 0, Math.PI * 2);
              ctx.fillStyle = '#00FF9D';
              ctx.fill();

              // Center Fixation Cross + 12s Countdown Ring
              ctx.beginPath();
              ctx.arc(cx, cy, 24 * dpr, 0, Math.PI * 2);
              ctx.fillStyle = '#090D24';
              ctx.fill();

              ctx.beginPath();
              ctx.arc(
                cx,
                cy,
                20 * dpr,
                -Math.PI / 2,
                -Math.PI / 2 + progress * Math.PI * 2
              );
              ctx.strokeStyle = '#FFFFFF';
              ctx.lineWidth = 3 * dpr;
              ctx.stroke();

              // Crisp white fixation cross
              ctx.strokeStyle = '#FFFFFF';
              ctx.lineWidth = 2.5 * dpr;
              ctx.beginPath();
              ctx.moveTo(cx - 7 * dpr, cy);
              ctx.lineTo(cx + 7 * dpr, cy);
              ctx.moveTo(cx, cy - 7 * dpr);
              ctx.lineTo(cx, cy + 7 * dpr);
              ctx.stroke();
            } else {
              // PHASE 2: Pure Neutral White / Subtle Grayscale Outline Field
              // The viewer's fatigued retinal cones project vivid glowing colors onto this card!
              ctx.fillStyle = '#F8FAFC';
              ctx.fillRect(0, 0, w, h);

              // Faint neutral outline guides so the brain locks the afterimage onto contours
              ctx.strokeStyle = '#E2E8F0';
              ctx.lineWidth = 1.5 * dpr;

              const petals = 8;
              for (let p = 0; p < petals; p++) {
                const angle = (p / petals) * Math.PI * 2;
                ctx.save();
                ctx.translate(cx, cy);
                ctx.rotate(angle);
                ctx.beginPath();
                ctx.ellipse(0, -baseR * 0.58, baseR * 0.22, baseR * 0.42, 0, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
              }

              ctx.beginPath();
              ctx.arc(cx, cy, baseR * 0.34, 0, Math.PI * 2);
              ctx.stroke();

              // Center fixation dot to keep afterimage anchored
              ctx.beginPath();
              ctx.arc(cx, cy, 4.5 * dpr, 0, Math.PI * 2);
              ctx.fillStyle = '#0F172A';
              ctx.fill();
            }
          }
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Mouse / Touch Vanishing Point Interaction
  const handlePointerMove = (e) => {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    const touch = e.touches && e.touches[0];
    const clientX = touch ? touch.clientX : e.clientX;
    const clientY = touch ? touch.clientY : e.clientY;
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return;

    pointerRef.current.targetX = clamp((clientX / w - 0.5) * 2, -1, 1);
    pointerRef.current.targetY = clamp((clientY / h - 0.5) * 2, -1, 1);
  };

  const handlePointerLeave = () => {
    pointerRef.current.targetX = 0;
    pointerRef.current.targetY = 0;
  };

  const activeModeObj =
    ILLUSION_MODES.find((m) => m.id === mode) || ILLUSION_MODES[0];

  const isLightBackdrop =
    (mode === 'snakes' && !verifyStatic) ||
    (mode === 'afterimage' && afterimageBlank);

  return (
    <div
      onMouseMove={handlePointerMove}
      onMouseLeave={handlePointerLeave}
      onTouchStart={handlePointerMove}
      onTouchMove={handlePointerMove}
      className="w-screen h-screen overflow-hidden relative select-none bg-black"
      style={{
        fontFamily:
          "'Plus Jakarta Sans', 'Inter', ui-sans-serif, system-ui, sans-serif",
      }}
    >
      {/* Embedded Monospace Tabular Numerals */}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@600;700;800&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap');

        .font-mono-hud {
          font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace;
          font-variant-numeric: tabular-nums;
        }

        @keyframes revealPop {
          0% { opacity: 0; transform: translate(-50%, -50%) scale(0.92); }
          100% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
        }

        .reveal-pop {
          animation: revealPop 0.3s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
      `}</style>

      {/* FULL-BLEED 100VW X 100VH 60FPS HTML5 CANVAS */}
      <CanvasErrorBoundary resetKey={mode}>
        <canvas
          ref={canvasRef}
          className="fixed inset-0 w-screen h-screen block"
        />
      </CanvasErrorBoundary>

      {/* ====================================================================
          TOP-LEFT TINY TRANSLUCENT STATUS BADGE
         ==================================================================== */}
      {!hideHud && (
        <div className="fixed top-4 left-4 z-20 flex flex-wrap items-center gap-2 pointer-events-none">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-950/75 backdrop-blur-md border border-white/15 text-white shadow-lg">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
            <span className="font-mono-hud text-[11px] font-extrabold tracking-widest uppercase">
              {activeModeObj.badge}
            </span>
          </div>

          {/* Live Timer Pill for Mode 01 (15s Vortex) & Mode 04 (12s Afterimage) */}
          {mode === 'vortex' && !vortexComplete && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/75 backdrop-blur-md border border-cyan-400/30 text-cyan-300 shadow-lg">
              <Crosshair className="w-3.5 h-3.5" />
              <span className="font-mono-hud text-[11px] font-extrabold">
                {vortexElapsed.toFixed(1)}s / 15.0s
              </span>
            </div>
          )}

          {mode === 'afterimage' && !afterimageBlank && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/75 backdrop-blur-md border border-fuchsia-400/30 text-fuchsia-300 shadow-lg">
              <Crosshair className="w-3.5 h-3.5" />
              <span className="font-mono-hud text-[11px] font-extrabold">
                HOLD GAZE: {afterimageRemaining.toFixed(1)}s
              </span>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          MODE 01: 15.0s MOTION AFTEREFFECT PERCEPTUAL REVEAL OVERLAY
         ==================================================================== */}
      {mode === 'vortex' && vortexComplete && (
        <div className="reveal-pop fixed top-1/2 left-1/2 z-30 w-[92vw] max-w-md rounded-3xl p-6 sm:p-7 bg-slate-950/90 backdrop-blur-xl border border-cyan-400/40 text-white text-center shadow-2xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 font-mono-hud text-[11px] font-extrabold uppercase tracking-wider mb-3">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Motion Aftereffect Primed</span>
          </div>

          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight leading-snug text-white">
            15s COMPLETE — LOOK AT YOUR HAND OR WALL NOW!
          </h2>

          <p className="text-xs sm:text-sm font-medium text-slate-300 mt-2 leading-relaxed">
            Your visual motion neurons are adapted—watch real-world surfaces swirl and breathe in reverse!
          </p>

          {/* 6-Second Real-World Warp Countdown Bar */}
          <div className="mt-4 mb-5">
            <div className="flex items-center justify-between font-mono-hud text-[11px] font-bold text-cyan-300 mb-1.5">
              <span>REAL-WORLD WARP WINDOW</span>
              <span>{warpRemaining.toFixed(1)}s</span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 via-fuchsia-400 to-amber-400 transition-all duration-75"
                style={{ width: `${clamp((warpRemaining / 6.0) * 100, 0, 100)}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={restartVortex}
            className="w-full py-3 px-5 rounded-2xl bg-white hover:bg-cyan-50 text-slate-950 text-xs sm:text-sm font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-transform active:scale-95 cursor-pointer shadow-lg"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Restart 15s Trap</span>
          </button>
        </div>
      )}

      {/* ====================================================================
          MODE 04: AFTERIMAGE PHASE 2 SUBTLE PROMPT BADGE
         ==================================================================== */}
      {!hideHud && mode === 'afterimage' && afterimageBlank && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-full bg-slate-950/85 backdrop-blur-md border border-white/15 text-white text-xs font-extrabold tracking-wide shadow-lg flex items-center gap-2.5 whitespace-nowrap">
          <span>Keep staring at the center dot — see the glowing phantom colors!</span>
          <button
            type="button"
            onClick={restartAfterimage}
            className="px-2.5 py-0.5 rounded-full bg-white text-slate-950 text-[11px] font-black cursor-pointer hover:bg-slate-200"
          >
            Replay 12s
          </button>
        </div>
      )}

      {/* ====================================================================
          PURE ILLUSION MODE RESTORE PILL (WHEN HUD IS HIDDEN)
         ==================================================================== */}
      {hideHud && (
        <button
          type="button"
          onClick={() => setHideHud(false)}
          className={`fixed bottom-4 right-4 z-30 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold backdrop-blur-md transition-opacity opacity-45 hover:opacity-100 cursor-pointer ${
            isLightBackdrop
              ? 'bg-slate-950/75 text-white border border-black/20'
              : 'bg-slate-950/70 text-white border border-white/20'
          }`}
          title="Show Studio Controls (H)"
        >
          <Eye className="w-3.5 h-3.5" />
          <span className="font-mono-hud">Show UI (H)</span>
        </button>
      )}

      {/* ====================================================================
          BOTTOM-CENTER COMPACT FLOATING TRANSLUCENT PILL DOCK
         ==================================================================== */}
      {!hideHud && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 w-[96vw] max-w-4xl flex flex-col items-center gap-2">
          <div className="w-full sm:w-auto flex flex-wrap items-center justify-center gap-1.5 p-1.5 rounded-3xl sm:rounded-full bg-slate-950/80 backdrop-blur-xl border border-white/15 text-white shadow-2xl">
            {/* 4 Optical Illusion Mode Switchers */}
            {ILLUSION_MODES.map((item) => {
              const IconComp = item.icon;
              const active = mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectMode(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold transition-all active:scale-95 cursor-pointer ${
                    active
                      ? 'bg-white text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <IconComp className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-mono-hud text-[11px] opacity-70">
                    {item.num}
                  </span>
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}

            <div className="hidden sm:block w-px h-5 bg-white/15 mx-0.5" />

            {/* Mode-Specific Quick Control Pill */}
            {mode === 'vortex' && (
              <>
                <button
                  type="button"
                  onClick={() => setLockCenter((l) => !l)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-bold transition-all active:scale-95 cursor-pointer ${
                    lockCenter
                      ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-400/40'
                      : 'bg-white/10 text-slate-200 hover:bg-white/15'
                  }`}
                  title="Lock center vanishing point vs. bend with mouse"
                >
                  {lockCenter ? (
                    <Lock className="w-3 h-3" />
                  ) : (
                    <Unlock className="w-3 h-3" />
                  )}
                  <span>{lockCenter ? 'Center Locked' : 'Mouse Bend'}</span>
                </button>

                <button
                  type="button"
                  onClick={restartVortex}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-bold bg-white/10 hover:bg-white/20 text-slate-200 transition-all active:scale-95 cursor-pointer"
                  title="Restart 15s Vortex Countdown (R)"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>15s</span>
                </button>
              </>
            )}

            {mode === 'snakes' && (
              <button
                type="button"
                onClick={() => setVerifyStatic((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-extrabold transition-all active:scale-95 cursor-pointer ${
                  verifyStatic
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-white/10 hover:bg-white/20 text-amber-300 border border-amber-400/30'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>{verifyStatic ? 'Restore Full Contrast' : 'Verify Static Image'}</span>
              </button>
            )}

            {mode === 'cylinder' && (
              <button
                type="button"
                onClick={() => setReverseCylinder((r) => !r)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold bg-white/10 hover:bg-white/20 text-cyan-300 transition-all active:scale-95 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Reverse Spin</span>
              </button>
            )}

            {mode === 'afterimage' && (
              <button
                type="button"
                onClick={restartAfterimage}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold bg-white/10 hover:bg-white/20 text-fuchsia-300 transition-all active:scale-95 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Restart 12s</span>
              </button>
            )}

            <div className="hidden sm:block w-px h-5 bg-white/15 mx-0.5" />

            {/* Pause Motion (Spacebar) */}
            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-bold transition-all active:scale-95 cursor-pointer ${
                isPaused
                  ? 'bg-rose-500 text-white'
                  : 'bg-white/10 hover:bg-white/20 text-slate-200'
              }`}
              title="Pause / Resume Motion (Spacebar)"
              aria-label={isPaused ? 'Resume motion' : 'Pause motion'}
            >
              {isPaused ? (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span className="hidden md:inline">Resume</span>
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span className="hidden md:inline">Pause</span>
                </>
              )}
            </button>

            {/* Shepard Tone Audio Illusion Toggle */}
            <button
              type="button"
              onClick={() => {
                const next = audioRef.current.toggle();
                setShepardOn(next);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-extrabold transition-all active:scale-95 cursor-pointer ${
                shepardOn
                  ? 'bg-cyan-400 text-slate-950 shadow-sm'
                  : 'bg-white/10 hover:bg-white/20 text-slate-200'
              }`}
              title="Toggle Endlessly Rising Shepard Tone Audio Illusion"
            >
              {shepardOn ? (
                <Volume2 className="w-3.5 h-3.5" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
              <span>Shepard Tone</span>
            </button>

            {/* Pure Illusion / Hide UI Toggle (H) */}
            <button
              type="button"
              onClick={() => setHideHud(true)}
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 transition-all active:scale-95 cursor-pointer"
              title="Pure Illusion / Hide UI (H)"
              aria-label="Hide UI"
            >
              <EyeOff className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}