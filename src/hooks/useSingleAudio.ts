import { useCallback, useEffect, useRef, useState } from 'react';

// 1-sample silent PCM WAV data URI used solely to unlock the HTML5 Audio element
// inside a synchronous user click before an async iTunes playlist load completes.
const SILENT_UNLOCK_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

export interface PlayTrackOptions {
  startOffsetSec?: number;
  maxListenDurationSec?: number | null;
}

export interface SingleAudioController {
  currentUrl: string | null;
  isPlaying: boolean;
  isLooping: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  autoplayBlocked: boolean;
  audioError: string | null;
  clipMaxDuration: number | null;
  clipEnded: boolean;
  unlockAudio: () => void;
  playTrack: (
    url: string,
    autoPlay?: boolean,
    loop?: boolean,
    options?: PlayTrackOptions
  ) => void;
  setLoop: (loop: boolean) => void;
  clearClipLimit: () => void;
  togglePlayPause: () => void;
  stopAudio: () => void;
  setVolume: (value: number) => void;
  toggleMute: () => void;
  seekTo: (ratio: number) => void;
}

export function useSingleAudio(): SingleAudioController {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastUrlRef = useRef<string | null>(null);
  const playSessionIdRef = useRef<number>(0);
  const isMutedRef = useRef<boolean>(false);
  const loopRef = useRef<boolean>(false);

  // Post-metadata start offset & Legend short-clip tracking
  const pendingStartOffsetRef = useRef<number>(0);
  const appliedStartOffsetRef = useRef<number>(0);
  const offsetAppliedRef = useRef<boolean>(true);
  const maxListenDurationRef = useRef<number | null>(null);
  const clipEndedRef = useRef<boolean>(false);

  const [currentUrl, setCurrentUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(30);
  const [volume, setVolumeState] = useState(0.75);
  const [isMuted, setIsMuted] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [clipMaxDuration, setClipMaxDuration] = useState<number | null>(null);
  const [clipEnded, setClipEnded] = useState(false);

  // Initialize single shared HTML5 Audio instance once (explicitly NO crossOrigin attribute)
  useEffect(() => {
    const audio = new Audio();
    audio.removeAttribute('crossorigin');
    audio.preload = 'auto';
    audio.volume = 0.75;
    audioRef.current = audio;

    const isSilentUnlock = () => audio.src === SILENT_UNLOCK_WAV;

    const applyPendingStartOffset = () => {
      if (isSilentUnlock()) return;
      if (offsetAppliedRef.current) return;
      const requested = pendingStartOffsetRef.current;
      if (requested <= 0) {
        offsetAppliedRef.current = true;
        appliedStartOffsetRef.current = 0;
        return;
      }

      const dur =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : 30;
      const maxSafeOffset = Math.max(0, dur - 2);
      const safeOffset = Math.min(requested, maxSafeOffset);

      try {
        audio.currentTime = safeOffset;
        appliedStartOffsetRef.current = safeOffset;
        offsetAppliedRef.current = true;
        setCurrentTime(safeOffset);
      } catch {
        // Retry once media reaches canplay/timeupdate
      }
    };

    const handleTimeUpdate = () => {
      if (isSilentUnlock()) return;

      if (
        !offsetAppliedRef.current &&
        pendingStartOffsetRef.current > 0 &&
        audio.readyState >= 1
      ) {
        applyPendingStartOffset();
        return;
      }

      const nowTime = audio.currentTime || 0;
      setCurrentTime(nowTime);
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }

      // Enforce Legend short-clip auto-pause without stopping the round timer
      const maxListen = maxListenDurationRef.current;
      if (
        maxListen !== null &&
        !clipEndedRef.current &&
        offsetAppliedRef.current
      ) {
        const stopAt = appliedStartOffsetRef.current + maxListen;
        if (nowTime >= stopAt) {
          clipEndedRef.current = true;
          setClipEnded(true);
          audio.pause();
          setIsPlaying(false);
        }
      }
    };

    const handleLoadedMetadata = () => {
      if (isSilentUnlock()) return;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
      applyPendingStartOffset();
    };

    const handleCanPlay = () => {
      if (isSilentUnlock()) return;
      applyPendingStartOffset();
    };

    const handlePlay = () => {
      if (isSilentUnlock()) return;
      if (clipEndedRef.current && maxListenDurationRef.current !== null) {
        audio.pause();
        setIsPlaying(false);
        return;
      }
      setIsPlaying(true);
      setAutoplayBlocked(false);
      setAudioError(null);
    };

    const handlePause = () => {
      if (isSilentUnlock()) return;
      setIsPlaying(false);
    };

    const handleEnded = () => {
      if (isSilentUnlock()) return;

      if (maxListenDurationRef.current !== null) {
        clipEndedRef.current = true;
        setClipEnded(true);
        setIsPlaying(false);
        return;
      }

      // Fallback loop restart in case a browser fires `ended` while looping is active
      if (loopRef.current && audio.src) {
        audio.currentTime = 0;
        const promise = audio.play();
        if (promise !== undefined) {
          promise.catch(() => {
            setIsPlaying(false);
          });
        }
        return;
      }
      setIsPlaying(false);
      setCurrentTime(audio.duration || 30);
    };

    const handleError = () => {
      if (isSilentUnlock()) return;
      setIsPlaying(false);
      if (audio.src) {
        setAudioError('Impossible de lire cet extrait audio.');
      }
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('canplay', handleCanPlay);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);

    return () => {
      playSessionIdRef.current += 1;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('canplay', handleCanPlay);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
    };
  }, []);

  const clearClipLimit = useCallback(() => {
    maxListenDurationRef.current = null;
    clipEndedRef.current = false;
    setClipMaxDuration(null);
    setClipEnded(false);
  }, []);

  const stopAudio = useCallback(() => {
    const audio = audioRef.current;
    playSessionIdRef.current += 1;
    lastUrlRef.current = null;
    loopRef.current = false;
    pendingStartOffsetRef.current = 0;
    appliedStartOffsetRef.current = 0;
    offsetAppliedRef.current = true;
    maxListenDurationRef.current = null;
    clipEndedRef.current = false;
    setIsLooping(false);
    setClipMaxDuration(null);
    setClipEnded(false);
    if (!audio) return;
    audio.loop = false;
    audio.pause();
    audio.currentTime = 0;
    audio.removeAttribute('src');
    setCurrentUrl(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setAutoplayBlocked(false);
    setAudioError(null);
  }, []);

  const setLoop = useCallback((loop: boolean) => {
    const effectiveLoop = maxListenDurationRef.current !== null ? false : loop;
    loopRef.current = effectiveLoop;
    setIsLooping(effectiveLoop);
    const audio = audioRef.current;
    if (audio && audio.src !== SILENT_UNLOCK_WAV) {
      audio.loop = effectiveLoop;
    }
  }, []);

  // Must be invoked synchronously inside a click handler ("Lancer la partie", "Piste suivante", etc.)
  const unlockAudio = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    // Never interrupt an active real track that is already playing
    if (!audio.paused && audio.src && audio.src !== SILENT_UNLOCK_WAV) return;

    const unlockSessionId = ++playSessionIdRef.current;
    const prevMuted = isMutedRef.current;
    try {
      audio.removeAttribute('crossorigin');
      audio.loop = false;
      audio.muted = true;
      audio.src = SILENT_UNLOCK_WAV;
      const promise = audio.play();
      if (promise !== undefined) {
        promise
          .then(() => {
            if (playSessionIdRef.current !== unlockSessionId) return;
            audio.pause();
            audio.currentTime = 0;
            audio.muted = prevMuted;
          })
          .catch(() => {
            if (playSessionIdRef.current !== unlockSessionId) return;
            audio.muted = prevMuted;
          });
      } else {
        audio.muted = prevMuted;
      }
    } catch {
      audio.muted = prevMuted;
    }
  }, []);

  const playTrack = useCallback(
    (
      url: string,
      autoPlay = true,
      loop = false,
      options?: PlayTrackOptions
    ) => {
      const audio = audioRef.current;
      if (!audio || !url) return;

      const startOffset =
        options?.startOffsetSec && options.startOffsetSec > 0
          ? options.startOffsetSec
          : 0;
      const maxListen =
        options?.maxListenDurationSec && options.maxListenDurationSec > 0
          ? options.maxListenDurationSec
          : null;
      const effectiveLoop = maxListen !== null ? false : loop;

      const sessionId = ++playSessionIdRef.current;
      lastUrlRef.current = url;
      loopRef.current = effectiveLoop;
      pendingStartOffsetRef.current = startOffset;
      appliedStartOffsetRef.current = 0;
      offsetAppliedRef.current = startOffset <= 0;
      maxListenDurationRef.current = maxListen;
      clipEndedRef.current = false;

      setIsLooping(effectiveLoop);
      setClipMaxDuration(maxListen);
      setClipEnded(false);

      // Guarantee single track playback: pause, reset, and reload source cleanly without crossOrigin
      audio.pause();
      audio.removeAttribute('crossorigin');
      audio.loop = effectiveLoop;
      audio.muted = isMutedRef.current;
      audio.currentTime = 0;
      setCurrentTime(startOffset);
      setDuration(30);
      setAudioError(null);
      setAutoplayBlocked(false);

      audio.src = url;
      audio.load();
      setCurrentUrl(url);

      if (autoPlay) {
        const promise = audio.play();
        if (promise !== undefined) {
          promise
            .then(() => {
              if (playSessionIdRef.current !== sessionId) return;
              setIsPlaying(true);
              setAutoplayBlocked(false);
              setAudioError(null);
            })
            .catch((err: unknown) => {
              if (playSessionIdRef.current !== sessionId) return;
              setIsPlaying(false);
              const name = err instanceof Error ? err.name : '';
              if (name === 'AbortError') return;
              setAutoplayBlocked(true);
            });
        }
      }
    },
    []
  );

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    // In Legend short-clip mode, do not allow resuming once the 12s clip finished during guessing
    if (clipEndedRef.current && maxListenDurationRef.current !== null) {
      return;
    }

    const targetUrl = lastUrlRef.current;
    if ((!audio.src || audio.src === SILENT_UNLOCK_WAV) && targetUrl) {
      playTrack(targetUrl, true, loopRef.current, {
        startOffsetSec: pendingStartOffsetRef.current,
        maxListenDurationSec: maxListenDurationRef.current,
      });
      return;
    }
    if (!audio.src) return;

    if (audio.paused) {
      const sessionId = ++playSessionIdRef.current;
      audio.loop = loopRef.current;
      audio.muted = isMutedRef.current;
      if (audio.ended) {
        audio.currentTime = appliedStartOffsetRef.current || 0;
      }
      const promise = audio.play();
      if (promise !== undefined) {
        promise
          .then(() => {
            if (playSessionIdRef.current !== sessionId) return;
            setIsPlaying(true);
            setAutoplayBlocked(false);
            setAudioError(null);
          })
          .catch((err: unknown) => {
            if (playSessionIdRef.current !== sessionId) return;
            setIsPlaying(false);
            const name = err instanceof Error ? err.name : '';
            if (name === 'NotAllowedError') {
              setAutoplayBlocked(true);
            } else if (targetUrl) {
              playTrack(targetUrl, true, loopRef.current, {
                startOffsetSec: pendingStartOffsetRef.current,
                maxListenDurationSec: maxListenDurationRef.current,
              });
            }
          });
      }
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [playTrack]);

  const setVolume = useCallback((value: number) => {
    const clamped = Math.min(1, Math.max(0, value));
    setVolumeState(clamped);
    const muted = clamped === 0;
    isMutedRef.current = muted;
    setIsMuted(muted);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
      audioRef.current.muted = muted;
    }
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      if (audioRef.current) {
        audioRef.current.muted = next;
      }
      return next;
    });
  }, []);

  const seekTo = useCallback((ratio: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    const clamped = Math.min(1, Math.max(0, ratio));
    let targetTime = clamped * audio.duration;

    // While Legend 12s clip limit is active during guessing, clamp seeking to the allowed 12s window
    const maxListen = maxListenDurationRef.current;
    if (maxListen !== null) {
      if (clipEndedRef.current) return;
      const minTime = appliedStartOffsetRef.current;
      const maxTime = Math.min(audio.duration, minTime + maxListen);
      targetTime = Math.min(maxTime, Math.max(minTime, targetTime));
    }

    audio.currentTime = targetTime;
    setCurrentTime(audio.currentTime);
  }, []);

  return {
    currentUrl,
    isPlaying,
    isLooping,
    currentTime,
    duration,
    volume,
    isMuted,
    autoplayBlocked,
    audioError,
    clipMaxDuration,
    clipEnded,
    unlockAudio,
    playTrack,
    setLoop,
    clearClipLimit,
    togglePlayPause,
    stopAudio,
    setVolume,
    toggleMute,
    seekTo,
  };
}
