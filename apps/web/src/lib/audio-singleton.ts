declare global {
  interface Window {
    __SONORA_GLOBAL_AUDIO__?: HTMLAudioElement;
    __SONORA_AUDIO_TRACK_ID__?: string | null;
  }
}

/**
 * Returns a single persistent HTMLAudioElement attached to window.
 * Never recreated on route transitions or React Strict Mode remounts,
 * preventing duplicate audio streams and background audio interruption.
 */
export function getGlobalAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  if (!window.__SONORA_GLOBAL_AUDIO__) {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.setAttribute('playsinline', 'true');
    audio.setAttribute('webkit-playsinline', 'true');
    window.__SONORA_GLOBAL_AUDIO__ = audio;
  }
  return window.__SONORA_GLOBAL_AUDIO__;
}

export function getTrackPlayableUrl(track: {
  audioUrl?: string | null;
  previewUrl?: string | null;
  playbackAvailability?: string;
}): string | null {
  if (track.playbackAvailability === 'METADATA_ONLY') return null;
  return track.audioUrl || track.previewUrl || null;
}
