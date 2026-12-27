import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal } from 'react-native';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { CHAT_VIDEO_MAX_DURATION_SEC } from '@entities/chat/lib/chatVideoLimits';

const MAX_SECONDS = CHAT_VIDEO_MAX_DURATION_SEC;

const formatTimer = (totalSeconds) => {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
};

export const VideoNoteRecorder = ({ visible, onCancel, onSend }) => {
  const cameraRef = useRef(null);
  const timerRef = useRef(null);
  const secondsRef = useRef(0);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [micPermission, requestMicPermission] = useMicrophonePermissions();
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!visible) {
      setRecording(false);
      setSeconds(0);
      if (timerRef.current) clearInterval(timerRef.current);
    }
  }, [visible]);

  const ensurePermissions = async () => {
    if (!cameraPermission?.granted) {
      const next = await requestCameraPermission();
      if (!next.granted) return false;
    }
    if (!micPermission?.granted) {
      const next = await requestMicPermission();
      if (!next.granted) return false;
    }
    return true;
  };

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const startRecording = async () => {
    const ok = await ensurePermissions();
    if (!ok || !cameraRef.current) return;
    setRecording(true);
    setSeconds(0);
    secondsRef.current = 0;
    timerRef.current = setInterval(() => {
      setSeconds((prev) => {
        const next = prev + 1 >= MAX_SECONDS ? MAX_SECONDS : prev + 1;
        secondsRef.current = next;
        if (next >= MAX_SECONDS) {
          stopRecording();
        }
        return next;
      });
    }, 1000);

    try {
      const result = await cameraRef.current.recordAsync({ maxDuration: MAX_SECONDS });
      stopTimer();
      setRecording(false);
      if (result?.uri) {
        onSend?.({
          uri: result.uri,
          duration: Math.max(1, secondsRef.current || 1),
          mimeType: 'video/mp4',
          type: 'video/mp4',
        });
      }
    } catch (error) {
      stopTimer();
      setRecording(false);
    }
  };

  const stopRecording = () => {
    try {
      cameraRef.current?.stopRecording();
    } catch (_) {}
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <View style={styles.container}>
        <TouchableOpacity style={styles.close} onPress={onCancel}>
          <Ionicons name="close" size={28} color="#fff" />
        </TouchableOpacity>
        {cameraPermission?.granted ? (
          <CameraView
            ref={cameraRef}
            style={styles.camera}
            facing="front"
            mode="video"
          />
        ) : (
          <View style={styles.permission}>
            <Text style={styles.permissionText}>Нужен доступ к камере и микрофону</Text>
            <TouchableOpacity style={styles.permissionBtn} onPress={ensurePermissions}>
              <Text style={styles.permissionBtnText}>Разрешить</Text>
            </TouchableOpacity>
          </View>
        )}
        <Text style={styles.timer}>{recording ? formatTimer(seconds) : 'Видеосообщение'}</Text>
        <TouchableOpacity
          style={[styles.recordBtn, recording && styles.recordBtnActive]}
          onPress={recording ? stopRecording : startRecording}
        >
          <Ionicons name={recording ? 'stop' : 'radio-button-on'} size={34} color="#fff" />
        </TouchableOpacity>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  camera: {
    width: 280,
    height: 280,
    borderRadius: 140,
    overflow: 'hidden',
  },
  close: {
    position: 'absolute',
    top: 52,
    left: 20,
  },
  timer: {
    color: '#fff',
    marginTop: 24,
    fontSize: 16,
  },
  recordBtn: {
    marginTop: 20,
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#E53935',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordBtnActive: {
    backgroundColor: '#B71C1C',
  },
  permission: {
    alignItems: 'center',
    padding: 24,
  },
  permissionText: {
    color: '#fff',
    marginBottom: 12,
  },
  permissionBtn: {
    backgroundColor: '#00A884',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  permissionBtnText: {
    color: '#fff',
  },
});
