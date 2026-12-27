import { useEffect, useCallback, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * Хук для управления клавиатурой и эмодзи-пикером
 * Содержит логику переключения между клавиатурой и эмодзи
 */
export const useComposerKeyboard = ({
  textInputRef,
  autoFocus,
  showEmojiPicker,
  setShowEmojiPicker,
  showAttachmentMenu,
  setShowAttachmentMenu,
  setIsKeyboardVisible,
  isSwitchingToKeyboardRef,
  isSwitchingToEmojiRef,
  disabled,
}) => {
  // Высота клавиатуры для правильного позиционирования
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  
  // ============ KEYBOARD LISTENERS ============
  
  useEffect(() => {
    const keyboardWillShow = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (e) => {
        setIsKeyboardVisible(true);
        setKeyboardHeight(e.endCoordinates.height);
        // Если переключаемся на клавиатуру намеренно - не скрываем эмодзи-пикер сразу
        if (!isSwitchingToKeyboardRef.current) {
          setShowEmojiPicker(false);
        }
        setShowAttachmentMenu?.(false);
      }
    );

    const keyboardWillHide = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => {
        setIsKeyboardVisible(false);
        setKeyboardHeight(0);
        // Показываем эмодзи-пикер только если это намеренное переключение на эмодзи
        if (isSwitchingToEmojiRef.current) {
          setShowEmojiPicker(true);
          isSwitchingToEmojiRef.current = false;
        }
      }
    );

    return () => {
      keyboardWillShow.remove();
      keyboardWillHide.remove();
    };
  }, [setIsKeyboardVisible, setShowEmojiPicker, setShowAttachmentMenu, isSwitchingToKeyboardRef, isSwitchingToEmojiRef]);
  
  // ============ AUTO FOCUS ============
  
  useEffect(() => {
    if (autoFocus && textInputRef.current) {
      const timer = setTimeout(() => {
        textInputRef.current?.focus();
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [autoFocus, textInputRef]);
  
  // ============ HANDLERS ============
  
  const toggleEmojiPicker = useCallback(() => {
    if (disabled) return;
    
    if (!showEmojiPicker) {
      setShowAttachmentMenu?.(false);
      // Открываем эмодзи-пикер
      if (Keyboard.isVisible?.()) {
        // Если клавиатура открыта - переключаемся на эмодзи
        isSwitchingToEmojiRef.current = true;
        textInputRef.current?.blur();
        Keyboard.dismiss();
      } else {
        // Если клавиатура закрыта - просто показываем эмодзи-пикер
        setShowEmojiPicker(true);
      }
    } else {
      // Закрываем эмодзи-пикер и открываем клавиатуру
      isSwitchingToKeyboardRef.current = true;
      setShowEmojiPicker(false);
      textInputRef.current?.focus();
      setTimeout(() => {
        isSwitchingToKeyboardRef.current = false;
      }, 300);
    }
  }, [
    disabled, 
    showEmojiPicker, 
    setShowEmojiPicker,
    setShowAttachmentMenu,
    textInputRef, 
    isSwitchingToKeyboardRef, 
    isSwitchingToEmojiRef
  ]);
  
  const handleInputFocus = useCallback(() => {
    // При фокусе на поле ввода закрываем эмодзи-пикер и панель вложений
    // Но только если это не было намеренное переключение через кнопку клавиатуры
    if (showEmojiPicker && !isSwitchingToKeyboardRef.current) {
      setShowEmojiPicker(false);
    }
    if (showAttachmentMenu) {
      setShowAttachmentMenu?.(false);
    }
  }, [showEmojiPicker, showAttachmentMenu, setShowEmojiPicker, setShowAttachmentMenu, isSwitchingToKeyboardRef]);
  
  return {
    toggleEmojiPicker,
    handleInputFocus,
    keyboardHeight, // Экспортируем высоту клавиатуры
  };
};