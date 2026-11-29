/**
 * Мост с expo-av Sound API на expo-audio 1.x.
 * CachedVoice считает позицию в миллисекундах и вызывает getStatusAsync /
 * playAsync / pauseAsync / unloadAsync. Здесь это переводится в секунды
 * и методы AudioPlayer.
 */
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

export async function setPlaybackAudioModeAsync() {
  await setAudioModeAsync({
    allowsRecording: false,
    playsInSilentMode: true,
    shouldRouteThroughEarpiece: false,
    shouldPlayInBackground: false,
    interruptionMode: 'duckOthers',
  });
}

export async function setRecordingAudioModeAsync() {
  await setAudioModeAsync({
    allowsRecording: true,
    playsInSilentMode: true,
    shouldRouteThroughEarpiece: false,
    shouldPlayInBackground: false,
    interruptionMode: 'doNotMix',
  });
}

function toAvStatus(player) {
  const status = player.currentStatus || {};
  const duration = Number(status.duration ?? player.duration ?? 0);
  const currentTime = Number(status.currentTime ?? player.currentTime ?? 0);
  return {
    isLoaded: !!(status.isLoaded ?? player.isLoaded),
    isPlaying: !!status.playing,
    durationMillis: Math.round(duration * 1000),
    positionMillis: Math.round(currentTime * 1000),
    didJustFinish: !!status.didJustFinish,
  };
}

function waitUntilLoaded(player, timeoutMs) {
  if (player.isLoaded || player.currentStatus?.isLoaded) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    let settled = false;
    let subscription = null;
    const finish = (loaded) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        subscription?.remove();
      } catch (_) {}
      resolve(loaded);
    };
    try {
      subscription = player.addListener('playbackStatusUpdate', (status) => {
        if (status?.isLoaded) finish(true);
      });
    } catch (_) {}
    const timer = setTimeout(() => {
      finish(!!(player.isLoaded || player.currentStatus?.isLoaded));
    }, timeoutMs);
  });
}

/**
 * Аналог Audio.Sound.createAsync(source, initialStatus, onPlaybackStatusUpdate).
 */
export async function createSoundAsync(source, options = {}, onPlaybackStatusUpdate) {
  const player = createAudioPlayer(source, {
    updateInterval: options.progressUpdateIntervalMillis || 250,
  });

  if (typeof options.volume === 'number') {
    player.volume = options.volume;
  }
  if (typeof options.isMuted === 'boolean') {
    player.muted = options.isMuted;
  }
  if (typeof options.rate === 'number') {
    player.setPlaybackRate(options.rate, options.shouldCorrectPitch === false ? undefined : 'high');
  }

  const emit = () => {
    if (!onPlaybackStatusUpdate) return;
    try {
      onPlaybackStatusUpdate(toAvStatus(player));
    } catch (_) {}
  };

  let subscription = null;
  try {
    subscription = player.addListener('playbackStatusUpdate', () => emit());
  } catch (_) {}

  const sound = {
    async getStatusAsync() {
      return toAvStatus(player);
    },
    async playAsync() {
      player.play();
    },
    async pauseAsync() {
      player.pause();
    },
    async stopAsync() {
      player.pause();
    },
    async setPositionAsync(positionMillis) {
      await player.seekTo((positionMillis || 0) / 1000);
    },
    async setRateAsync(rate, shouldCorrectPitch = true) {
      player.setPlaybackRate(rate, shouldCorrectPitch ? 'high' : undefined);
    },
    async unloadAsync() {
      try {
        subscription?.remove();
      } catch (_) {}
      subscription = null;
      try {
        player.pause();
      } catch (_) {}
      try {
        player.remove();
      } catch (_) {}
    },
  };

  const loaded = await waitUntilLoaded(player, 4500);
  if (!loaded) {
    await sound.unloadAsync();
    throw new Error('Audio player failed to load');
  }

  if (options.positionMillis) {
    await sound.setPositionAsync(options.positionMillis);
  }
  if (options.shouldPlay) {
    player.play();
  }

  return { sound };
}
