/**
 * Звук отправки сообщения.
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

const initializeSendSound = async () => {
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
  } catch (_) {}
};

export const playSendSound = async () => {
  try {
    await initializeSendSound();
    releasePlayer();

    try {
      const player = createAudioPlayer(require('../../../assets/sounds/send.mp3'));
      player.volume = 0.3;
      currentPlayer = player;
      currentSubscription = player.addListener('playbackStatusUpdate', (status) => {
        if (status.didJustFinish) {
          releasePlayer();
        }
      });
      player.play();
    } catch (_) {}
  } catch (_) {}
};
