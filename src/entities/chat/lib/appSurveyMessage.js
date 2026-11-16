export const APP_SURVEY_KIND = 'APP_SURVEY';

export const APP_SURVEY_TITLE = 'Ваши пожелания';

export const APP_SURVEY_PREVIEW = 'Опрос: Ваши пожелания';

export function buildAppSurveyMessageContent() {
    return JSON.stringify({
        kind: APP_SURVEY_KIND,
        title: APP_SURVEY_TITLE,
        subtitle: 'Как работает приложение, чем довольны и что стоит изменить',
    });
}

export function parseAppSurveyMessage(message) {
    const type = String(message?.type || 'TEXT').toUpperCase();
    if (type !== 'TEXT') return null;

    const raw = message?.content;
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed.startsWith('{')) return null;

    try {
        const data = JSON.parse(trimmed);
        if (data?.kind !== APP_SURVEY_KIND) return null;
        return data;
    } catch {
        return null;
    }
}

export function isAppSurveyMessage(message) {
    return Boolean(parseAppSurveyMessage(message));
}
