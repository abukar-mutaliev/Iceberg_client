import React from 'react';
import { ErrorState as SharedErrorState } from '@shared/ui/states/ErrorState';

export const ErrorState = React.memo(({ onRetry, errorMessage = 'Не удалось загрузить данные' }) => (
    <SharedErrorState
        fill={false}
        showStatusBar={false}
        title="Не удалось загрузить вознаграждения"
        message={errorMessage}
        onRetry={onRetry}
    />
));
