export function isRecognitionRunning(scan) {
    if (!scan || scan.cancelledAt || scan.supplyDocumentId) return false;
    return scan.ocrStatus === 'UPLOADED' || scan.ocrStatus === 'PROCESSING';
}

export function recognitionPercent(scan, now = Date.now()) {
    if (!scan) return 0;
    if (!isRecognitionRunning(scan)) return 100;

    if (scan.ocrStatus === 'UPLOADED') {
        const started = Date.parse(scan.createdAt);
        const elapsed = Number.isFinite(started) ? Math.max(0, now - started) / 1000 : 0;
        return Math.min(24, 8 + 16 * (1 - Math.exp(-elapsed / 12)));
    }

    const started = Date.parse(scan.processingStartedAt || scan.updatedAt || scan.createdAt);
    const elapsed = Number.isFinite(started) ? Math.max(0, now - started) / 1000 : 0;
    return Math.min(96, 28 + 68 * (1 - Math.exp(-elapsed / 42)));
}

export function recognitionStage(percent, status) {
    if (status === 'FAILED') {
        return { title: 'Нужна проверка', hint: 'Автоматическое чтение остановилось' };
    }
    if (status === 'RECOGNIZED' || percent >= 100) {
        return { title: 'Готово', hint: 'Можно проверить строки' };
    }
    if (percent < 28) {
        return { title: 'Файл в очереди', hint: 'Скоро начнём читать накладную' };
    }
    if (percent < 55) {
        return { title: 'Читаем документ', hint: 'Смотрим фото или страницы PDF' };
    }
    if (percent < 80) {
        return { title: 'Распознаём строки', hint: 'Названия, коробки и цены' };
    }
    return { title: 'Собираем результат', hint: 'Ещё немного, не закрывайте экран' };
}
