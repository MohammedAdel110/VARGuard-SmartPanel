import { useCallback, useEffect, useRef, useState } from 'react';

interface SirenAudioControls {
  isMuted: boolean;
  autoplayBlocked: boolean;
  isPlaying: boolean;
  toggleMute: () => void;
  unlockAudio: () => Promise<void>;
}

interface SirenAudioOptions {
  resetMuteWhenInactive?: boolean;
}

function getAudioContextCtor(): typeof AudioContext | undefined {
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  );
}

/**
 * Plays an inaudible 1-sample silent buffer inside a user gesture so iOS Safari
 * and Android Chrome permanently unlock the AudioContext for future automatic alarms.
 */
function warmAudioContext(ctx: AudioContext): void {
  try {
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // ignore — non-critical warm-up
  }
}

/**
 * Synthesizes an industrial dual-tone emergency siren using the Web Audio API.
 * Zero external MP3 dependencies; cleanly handles browser autoplay policies,
 * mobile background/foreground transitions, and StrictMode unmounts.
 */
export function useSirenAudio(
  shouldPlay: boolean,
  options?: SirenAudioOptions,
): SirenAudioControls {
  const resetMuteWhenInactive = Boolean(options?.resetMuteWhenInactive);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const ctxRef = useRef<AudioContext | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);
  const filterRef = useRef<BiquadFilterNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const sweepTimerRef = useRef<number | null>(null);
  const highToneRef = useRef<boolean>(false);
  const startGenRef = useRef<number>(0);
  const startingRef = useRef<boolean>(false);
  const warmedRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  const shouldPlayRef = useRef<boolean>(shouldPlay);
  const isMutedRef = useRef<boolean>(isMuted);
  const startSirenRef = useRef<() => Promise<void>>(async () => {});

  shouldPlayRef.current = shouldPlay;
  isMutedRef.current = isMuted;

  const stopSiren = useCallback(() => {
    // Invalidate any in-flight startSiren() awaiting ctx.resume()
    startGenRef.current += 1;
    startingRef.current = false;

    if (sweepTimerRef.current !== null) {
      window.clearInterval(sweepTimerRef.current);
      sweepTimerRef.current = null;
    }
    if (oscRef.current) {
      try {
        oscRef.current.stop();
        oscRef.current.disconnect();
      } catch {
        // ignore if already stopped
      }
      oscRef.current = null;
    }
    if (filterRef.current) {
      try {
        filterRef.current.disconnect();
      } catch {
        // ignore
      }
      filterRef.current = null;
    }
    if (gainRef.current) {
      try {
        gainRef.current.disconnect();
      } catch {
        // ignore
      }
      gainRef.current = null;
    }
    setIsPlaying(false);
  }, []);

  const ensureAudioContext = useCallback((): AudioContext | null => {
    const AudioCtx = getAudioContextCtor();
    if (!AudioCtx) return null;
    if (!ctxRef.current || ctxRef.current.state === 'closed') {
      const ctx = new AudioCtx();
      warmedRef.current = false;
      ctx.onstatechange = () => {
        if (!mountedRef.current || ctxRef.current !== ctx) return;
        if (ctx.state === 'running') {
          setAutoplayBlocked(false);
          if (shouldPlayRef.current && !isMutedRef.current && !oscRef.current && !startingRef.current) {
            void startSirenRef.current();
          }
        }
      };
      ctxRef.current = ctx;
    }
    return ctxRef.current;
  }, []);

  const startSiren = useCallback(async () => {
    stopSiren();
    const myGen = ++startGenRef.current;
    startingRef.current = true;

    try {
      const ctx = ensureAudioContext();
      if (!ctx) {
        startingRef.current = false;
        return;
      }

      if (ctx.state !== 'running') {
        // Mobile Chrome & Safari can leave ctx.resume() pending indefinitely when
        // autoplay is blocked without a user gesture; race with a short timeout so
        // the UI surfaces the unlock control if needed, while ctx.onstatechange
        // auto-starts the siren immediately if resume() completes slightly later.
        let timeoutId: number | null = null;
        try {
          await Promise.race([
            ctx.resume().catch(() => undefined),
            new Promise<void>((resolve) => {
              timeoutId = window.setTimeout(resolve, 500);
            }),
          ]);
        } finally {
          if (timeoutId !== null) {
            window.clearTimeout(timeoutId);
          }
        }
      }

      // Abort immediately if superseded by another startSiren(), stopSiren(), or unmount
      if (!mountedRef.current || startGenRef.current !== myGen) {
        return;
      }

      if (ctx.state !== 'running') {
        startingRef.current = false;
        setAutoplayBlocked(true);
        setIsPlaying(false);
        return;
      }

      setAutoplayBlocked(false);

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(760, ctx.currentTime);

      // Gentle low-pass filter so the industrial dual-tone is penetrating yet non-distorted
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1900, ctx.currentTime);

      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start();

      oscRef.current = osc;
      filterRef.current = filter;
      gainRef.current = gain;
      highToneRef.current = false;
      startingRef.current = false;
      setIsPlaying(true);

      // Industrial European two-tone alarm sweep (760 Hz <-> 1020 Hz every 480ms)
      sweepTimerRef.current = window.setInterval(() => {
        if (!ctxRef.current || !oscRef.current) return;
        highToneRef.current = !highToneRef.current;
        const targetHz = highToneRef.current ? 1020 : 760;
        try {
          oscRef.current.frequency.setTargetAtTime(targetHz, ctxRef.current.currentTime, 0.045);
        } catch {
          // ignore
        }
      }, 480);
    } catch {
      if (!mountedRef.current || startGenRef.current !== myGen) {
        return;
      }
      startingRef.current = false;
      setAutoplayBlocked(true);
      setIsPlaying(false);
    }
  }, [ensureAudioContext, stopSiren]);

  startSirenRef.current = startSiren;

  const unlockAudio = useCallback(async () => {
    try {
      const ctx = ensureAudioContext();
      if (!ctx) return;
      if (ctx.state !== 'running') {
        await ctx.resume();
      }
      if (!mountedRef.current) return;
      if (ctx.state === 'running') {
        if (!warmedRef.current) {
          warmAudioContext(ctx);
          warmedRef.current = true;
        }
        setAutoplayBlocked(false);
        if (shouldPlayRef.current && !isMutedRef.current && !oscRef.current && !startingRef.current) {
          await startSiren();
        }
      } else {
        setAutoplayBlocked(true);
      }
    } catch {
      if (mountedRef.current) {
        setAutoplayBlocked(true);
      }
    }
  }, [ensureAudioContext, startSiren]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  // Keep user-gesture unlock active across the full session so mobile OS audio
  // suspensions (screen lock / app switch) re-unlock seamlessly on any tap.
  useEffect(() => {
    const gestureEvents: (keyof WindowEventMap)[] = ['pointerdown', 'touchend', 'click', 'keydown'];

    const handleGestureUnlock = () => {
      if (
        ctxRef.current &&
        ctxRef.current.state === 'running' &&
        warmedRef.current &&
        (!shouldPlayRef.current || isMutedRef.current || oscRef.current || startingRef.current)
      ) {
        return;
      }
      try {
        const ctx = ensureAudioContext();
        if (!ctx) return;
        if (ctx.state === 'running') {
          if (!warmedRef.current) {
            warmAudioContext(ctx);
            warmedRef.current = true;
          }
          setAutoplayBlocked(false);
          if (shouldPlayRef.current && !isMutedRef.current && !oscRef.current && !startingRef.current) {
            void startSiren();
          }
          return;
        }
        void ctx
          .resume()
          .then(() => {
            if (!mountedRef.current) return;
            if (ctx.state === 'running') {
              if (!warmedRef.current) {
                warmAudioContext(ctx);
                warmedRef.current = true;
              }
              setAutoplayBlocked(false);
              if (shouldPlayRef.current && !isMutedRef.current && !oscRef.current && !startingRef.current) {
                void startSiren();
              }
            }
          })
          .catch(() => {});
      } catch {
        // ignore — explicit unlock button remains available
      }
    };

    gestureEvents.forEach((ev) =>
      window.addEventListener(ev, handleGestureUnlock, { passive: true }),
    );
    return () => {
      gestureEvents.forEach((ev) => window.removeEventListener(ev, handleGestureUnlock));
    };
  }, [ensureAudioContext, startSiren]);

  // Automatically retry starting the siren when returning from background (e.g. tapping a push notification)
  useEffect(() => {
    const handleForegroundResume = () => {
      if (document.visibilityState === 'hidden') return;
      if (!shouldPlayRef.current || isMutedRef.current) return;
      if (oscRef.current && ctxRef.current?.state === 'running') return;
      if (startingRef.current) return;
      void startSiren();
    };

    document.addEventListener('visibilitychange', handleForegroundResume);
    window.addEventListener('focus', handleForegroundResume);
    return () => {
      document.removeEventListener('visibilitychange', handleForegroundResume);
      window.removeEventListener('focus', handleForegroundResume);
    };
  }, [startSiren]);

  useEffect(() => {
    if (shouldPlay && !isMuted) {
      void startSiren();
    } else {
      stopSiren();
      if (!shouldPlay) {
        setAutoplayBlocked(false);
        if (resetMuteWhenInactive && isMutedRef.current) {
          setIsMuted(false);
        }
      }
    }
    return () => {
      stopSiren();
    };
  }, [shouldPlay, isMuted, resetMuteWhenInactive, startSiren, stopSiren]);

  // Clean up AudioContext completely on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopSiren();
      if (ctxRef.current && ctxRef.current.state !== 'closed') {
        ctxRef.current.onstatechange = null;
        void ctxRef.current.close().catch(() => {});
      }
      ctxRef.current = null;
    };
  }, [stopSiren]);

  return {
    isMuted,
    autoplayBlocked,
    isPlaying,
    toggleMute,
    unlockAudio,
  };
}
