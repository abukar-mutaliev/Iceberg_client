import React from 'react';
import { ErrorState } from '@shared/ui/states/ErrorState';

/**
 * Совместимая обёртка над единым блоком ошибки загрузки.
 */
export const ErrorMessage = ({
    message,
    onRetry,
    retryText = 'Повторить попытку',
    title = 'Не удалось загрузить данные',
    style,
}) => (
    <ErrorState
        title={title}
        message={message}
        onRetry={onRetry}
        buttonText={retryText}
        fill
        showStatusBar={false}
        style={style}
    />
);
