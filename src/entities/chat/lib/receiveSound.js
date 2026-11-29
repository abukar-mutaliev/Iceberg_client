/**
 * Звук входящего сообщения в открытом чате.
 */

import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

let isInitialized = false;
let currentPlayer = null;
let currentSubscription = null;

const releasePlayer = () => {
  try {
    currentSubscription?.remove();
  } catch (_) {}
  currentSubscription = null;
  try {
    currentPlayer?.pause();
    currentPlayer?.remove();
  } catch (_) {}
  currentPlayer = null;
};

const initializeReceiveSound = async () => {
  if (isInitialized) return;

  try {
    await setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
      shouldRouteThroughEarpiece: false,
      shouldPlayInBackground: false,
      interruptionMode: 'duckOthers',
    });
    isInitialized = true;
  } catch (error) {
    if (__DEV__) {
      console.warn('⚠️ Failed to initialize receive sound:', error.message);
    }
  }
};

const playSource = (source, volume) => {
  const player = createAudioPlayer(source);
  player.volume = volume;
  currentPlayer = player;
  currentSubscription = player.addListener('playbackStatusUpdate', (status) => {
    if (status.didJustFinish) {
      releasePlayer();
    }
  });
  player.play();
};

export const playReceiveSound = async () => {
  try {
    await initializeReceiveSound();
    releasePlayer();

    try {
      if (__DEV__) {
        console.log('🔊 Attempting to play receive.mp3');
      }
      playSource(require('../../../assets/sounds/receive.mp3'), 0.5);
      if (__DEV__) {
        console.log('✅ Successfully loaded receive.mp3');
      }
    } catch (error) {
      if (__DEV__) {
        console.warn('⚠️ Failed to load receive.mp3, using send.mp3 as fallback:', error.message);
      }
      try {
        playSource(require('../../../assets/sounds/send.mp3'), 0.5);
      } catch (fallbackError) {
        if (__DEV__) {
          console.error('❌ Failed to load fallback send.mp3:', fallbackError.message);
        }
      }
    }
  } catch (_) {}
};
