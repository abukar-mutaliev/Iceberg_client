import { parseStopDateTime } from './parseStopDateTime';

const DEFAULT_SLIDE = {
    id: 'title',
    line1: 'Остановки',
    line2: 'в твоем городе',
    variant: 'title',
};

const HIDDEN_STATUSES = new Set(['CANCELLED', 'COMPLETED']);
const NEAREST_WINDOW_MS = 60 * 60 * 1000;

const parseTimeString = (timeString) => {
    if (!timeString || typeof timeString !== 'string') {
        return null;
    }

    const [hoursPart, minutesPart] = timeString.split(':');
    const hours = Number(hoursPart);
    const minutes = Number(minutesPart);

    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
        return null;
    }

    return { hours, minutes };
};

const buildDateWithTime = (baseDate, timeString) => {
    const time = parseTimeString(timeString);
    if (!time) {
        return null;
    }

    const next = new Date(baseDate);
    next.setHours(time.hours, time.minutes, 0, 0);
    return next;
};

const formatClock = (date) => {
    if (!(date instanceof Date) || isNaN(date.getTime())) {
        return '';
    }

    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
};

const formatRemaining = (end, now) => {
    const minutesLeft = Math.max(1, Math.round((end.getTime() - now.getTime()) / 60000));

    if (minutesLeft < 60) {
        return `ещё ${minutesLeft} мин`;
    }

    const hoursLeft = Math.floor(minutesLeft / 60);
    const minsLeft = minutesLeft % 60;

    if (minsLeft === 0) {
        return `ещё ${hoursLeft} ч`;
    }

    return `ещё ${hoursLeft} ч ${minsLeft} мин`;
};

export const formatLocatorPlaceName = (address) => {
    let text = String(address || '').replace(/\s+/g, ' ').trim();
    if (!text) {
        return 'Адрес уточняется';
    }

    text = text.replace(/^(республика\s+ингушетия|ри)[,.\s:-]*/i, '');

    const settlementMatch = text.match(
        /(?:^|,)\s*((?:пгт|поселок|посёлок|станица|село|город|аул|ст|с|г|х|п)\.?\s+[A-ZА-ЯЁа-яёA-Za-z-]+(?:\s+[A-ZА-ЯЁа-яёA-Za-z-]+){0,2})/i
    );
    if (settlementMatch?.[1]) {
        text = settlementMatch[1].trim();
    } else if (text.includes(',')) {
        text = text.split(',')[0].trim();
    }

    return text || 'Адрес уточняется';
};

const SETTLEMENT_PREFIX = /^(?:пгт|поселок|посёлок|станица|село|город|аул|ст|с|г|х|п)\.?\s+/i;

export const formatLocatorStopLabel = (address) => {
    let text = String(address || '').replace(/\s+/g, ' ').trim();
    if (!text) {
        return 'Адрес уточняется';
    }

    text = text.replace(/^(республика\s+ингушетия|ри)[,.\s:-]*/i, '').trim();
    const parts = text.split(',').map((part) => part.trim()).filter(Boolean);
    const specific = parts.filter((part) => !SETTLEMENT_PREFIX.test(part));

    if (specific.length > 0) {
        return specific.join(', ');
    }

    return formatLocatorPlaceName(text);
};

export const getClientDistrictId = (user) => {
    if (!user) {
        return null;
    }

    const raw =
        user.client?.districtId ??
        user.client?.district?.id ??
        user.districtId ??
        user.district?.id ??
        null;

    if (raw === '' || raw == null) {
        return null;
    }

    const numeric = Number(raw);
    return Number.isFinite(numeric) ? numeric : null;
};

export const getStopDistrictId = (stop) => {
    const raw = stop?.districtId ?? stop?.district?.id ?? null;
    if (raw === '' || raw == null) {
        return null;
    }

    const numeric = Number(raw);
    return Number.isFinite(numeric) ? numeric : null;
};

const isSameLocalDay = (value, now) => {
    const date = parseStopDateTime(value);
    if (!date) return false;
    return date.getFullYear() === now.getFullYear()
        && date.getMonth() === now.getMonth()
        && date.getDate() === now.getDate();
};

export const hasPublicVisibleTime = (stop, now = new Date()) => {
    const today = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0, 0);
    const todayEnd = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59, 999);
    const status = String(stop?.status || '').toUpperCase();
    const skippedBySchedule = (stop?.schedule?.skips || []).some((skip) => (
        isSameLocalDay(skip?.date ?? skip, today)
    ));

    if (stop.schedule?.daysOfWeek?.length) {
        const days = stop.schedule.daysOfWeek
            .map((day) => Number(day))
            .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);
        const start = parseStopDateTime(stop.startTime);
        const isSkipToday = status === 'SKIPPED' ||
            skippedBySchedule ||
            (stop.skipReason && start && start >= todayStart && start <= todayEnd);

        return days.includes(today.getDay()) && !isSkipToday;
    }

    if (status === 'SKIPPED' || status === 'CANCELLED' || skippedBySchedule) {
        return false;
    }

    const start = parseStopDateTime(stop.startTime);
    const end = parseStopDateTime(stop.endTime);

    if (start && end) return start <= todayEnd && end >= todayStart;
    if (end) return end >= todayStart && end <= todayEnd;
    if (start) return start >= todayStart && start <= todayEnd;

    return false;
};

const nextOccurrenceFromSchedule = (schedule, fromDate, minDateTime) => {
    const days = (schedule?.daysOfWeek || [])
        .map((day) => Number(day))
        .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);

    if (!days.length) {
        return null;
    }

    const minTime = minDateTime instanceof Date && !isNaN(minDateTime.getTime())
        ? minDateTime
        : null;

    for (let offset = 0; offset <= 14; offset += 1) {
        const candidate = new Date(fromDate);
        candidate.setDate(candidate.getDate() + offset);
        if (!days.includes(candidate.getDay())) {
            continue;
        }

        const start = buildDateWithTime(candidate, schedule.startTime);
        const end = buildDateWithTime(candidate, schedule.endTime);
        if (!start || !end || (minTime && end <= minTime)) {
            continue;
        }

        return { start, end };
    }

    return null;
};

const isSkippedToday = (stop, now) => {
    const status = String(stop?.status || '').toUpperCase();
    const actualStart = parseStopDateTime(stop?.startTime);
    const skippedBySchedule = (stop?.schedule?.skips || []).some((skip) => (
        isSameLocalDay(skip?.date ?? skip, now)
    ));

    return status === 'SKIPPED' ||
        skippedBySchedule ||
        Boolean(stop?.skipReason && actualStart && isSameLocalDay(actualStart, now));
};

const scheduleWindowToday = (stop, now) => {
    const schedule = stop?.schedule;
    if (!schedule?.daysOfWeek?.length || isSkippedToday(stop, now)) {
        return null;
    }

    const days = schedule.daysOfWeek
        .map((day) => Number(day))
        .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);
    if (!days.includes(now.getDay())) {
        return null;
    }

    const start = buildDateWithTime(now, schedule.startTime);
    const end = buildDateWithTime(now, schedule.endTime);
    if (!start || !end || end < start) {
        return null;
    }

    return { start, end };
};

const containsNow = (occurrence, now) => Boolean(
    occurrence?.start &&
    occurrence?.end &&
    occurrence.start <= now &&
    occurrence.end >= now
);

// Сначала окно, которое ещё не закончилось. Следующий визит в startTime
// не должен прятать остановку, пока до её конца остаются минуты.
const getDisplayOccurrence = (stop, now) => {
    const actualStart = parseStopDateTime(stop.startTime);
    const actualEnd = parseStopDateTime(stop.endTime);
    const skippedToday = isSkippedToday(stop, now);
    const actual = { start: actualStart, end: actualEnd };
    const todayWindow = scheduleWindowToday(stop, now);

    if (!skippedToday && containsNow(actual, now)) {
        return actual;
    }

    if (containsNow(todayWindow, now)) {
        return todayWindow;
    }

    const upcoming = [];
    if (!skippedToday && actualStart && actualStart >= now) {
        upcoming.push(actual);
    }
    if (todayWindow?.start && todayWindow.start >= now && todayWindow.end >= now) {
        upcoming.push(todayWindow);
    }

    if (stop.schedule?.daysOfWeek?.length) {
        const fromDate = new Date(now);
        if (skippedToday) {
            fromDate.setDate(fromDate.getDate() + 1);
            fromDate.setHours(0, 0, 0, 0);
        }
        const next = nextOccurrenceFromSchedule(stop.schedule, fromDate, now);
        if (next?.start) {
            upcoming.push(next);
        }
    }

    upcoming.sort((left, right) => (
        (left.start?.getTime() ?? Number.MAX_SAFE_INTEGER)
        - (right.start?.getTime() ?? Number.MAX_SAFE_INTEGER)
    ));

    if (upcoming.length > 0) {
        return upcoming[0];
    }

    if (skippedToday) {
        return null;
    }

    return actualStart || actualEnd ? actual : null;
};

const collectUpcomingStops = (stops, districtId, now) => {
    const safeStops = Array.isArray(stops) ? stops : [];
    const normalizedDistrictId = districtId == null ? null : Number(districtId);
    const hasDistrictFilter = Number.isFinite(normalizedDistrictId);

    const upcoming = safeStops.reduce((result, stop) => {
        const status = String(stop?.status || '').toUpperCase();
        if (HIDDEN_STATUSES.has(status)) {
            return result;
        }

        if (!hasPublicVisibleTime(stop, now)) {
            return result;
        }

        if (hasDistrictFilter) {
            const stopDistrictId = getStopDistrictId(stop);
            if (stopDistrictId !== normalizedDistrictId) {
                return result;
            }
        }

        const occurrence = getDisplayOccurrence(stop, now);
        if (!occurrence) {
            return result;
        }

        const { start, end } = occurrence;
        const expired = end ? end < now : (start ? start < now : true);
        if (expired) {
            return result;
        }

        const isActive = !!(start && end && start <= now && end >= now);
        result.push({ stop, start, end, isActive });
        return result;
    }, []);

    upcoming.sort((left, right) => {
        if (left.isActive !== right.isActive) {
            return left.isActive ? -1 : 1;
        }

        const leftStart = left.start?.getTime();
        const rightStart = right.start?.getTime();
        return (Number.isFinite(leftStart) ? leftStart : Number.MAX_SAFE_INTEGER)
            - (Number.isFinite(rightStart) ? rightStart : Number.MAX_SAFE_INTEGER);
    });

    return upcoming;
};

export const getNextDistrictStop = (stops, districtId, now = new Date()) => (
    collectUpcomingStops(stops, districtId, now)[0] || null
);

const isOpenNow = (start, end, now) => Boolean(
    start instanceof Date &&
    end instanceof Date &&
    !Number.isNaN(start.getTime()) &&
    !Number.isNaN(end.getTime()) &&
    start <= now &&
    end >= now
);

export const getNearestHourStops = (stops, districtId, now = new Date()) => {
    const safeStops = Array.isArray(stops) ? stops : [];
    const nowMs = now.getTime();
    const hourEnd = nowMs + NEAREST_WINDOW_MS;
    const normalizedDistrictId = districtId == null ? null : Number(districtId);
    const hasDistrictFilter = Number.isFinite(normalizedDistrictId);
    const matches = [];

    safeStops.forEach((stop) => {
        const status = String(stop?.status || '').toUpperCase();
        if (HIDDEN_STATUSES.has(status) || isSkippedToday(stop, now)) {
            return;
        }

        const rawStart = parseStopDateTime(stop.startTime);
        const rawEnd = parseStopDateTime(stop.endTime);
        const occurrence = getDisplayOccurrence(stop, now);
        const active = isOpenNow(rawStart, rawEnd, now) || isOpenNow(occurrence?.start, occurrence?.end, now);
        const start = isOpenNow(rawStart, rawEnd, now) ? rawStart : (occurrence?.start || rawStart);
        const end = isOpenNow(rawStart, rawEnd, now) ? rawEnd : (occurrence?.end || rawEnd);
        const startMs = start?.getTime();
        const endMs = end?.getTime();
        const startsWithinHour = Number.isFinite(startMs) && startMs >= nowMs && startMs <= hourEnd;
        const endsWithinHour = Number.isFinite(endMs) && endMs >= nowMs && endMs <= hourEnd;

        if (!active && !startsWithinHour && !endsWithinHour) {
            return;
        }

        if (!active && !hasPublicVisibleTime(stop, now)) {
            return;
        }

        matches.push({
            stop,
            start,
            end,
            isActive: active,
            districtId: getStopDistrictId(stop),
        });
    });

    const inDistrict = hasDistrictFilter
        ? matches.filter((item) => item.districtId === normalizedDistrictId)
        : matches;
    const visible = inDistrict.length > 0 ? inDistrict : matches;

    visible.sort((left, right) => {
        if (left.isActive !== right.isActive) {
            return left.isActive ? -1 : 1;
        }

        const leftStart = left.start?.getTime();
        const rightStart = right.start?.getTime();
        return (Number.isFinite(leftStart) ? leftStart : Number.MAX_SAFE_INTEGER)
            - (Number.isFinite(rightStart) ? rightStart : Number.MAX_SAFE_INTEGER);
    });

    return visible;
};

const formatWhen = (start, now) => {
    if (!(start instanceof Date) || isNaN(start.getTime()) || isSameLocalDay(start, now)) {
        return 'Сегодня';
    }

    const day = String(start.getDate()).padStart(2, '0');
    const month = String(start.getMonth() + 1).padStart(2, '0');
    return `${day}.${month}`;
};

const formatTimeLine = ({ start, end, isActive }, now) => {
    const clockStart = formatClock(start);
    const clockEnd = formatClock(end);
    const when = formatWhen(start, now);

    if (isActive && end) {
        return `Сейчас · ${formatRemaining(end, now)}`;
    }
    if (clockStart && clockEnd) {
        return `${when} ${clockStart}–${clockEnd}`;
    }
    if (clockStart) {
        return `${when} с ${clockStart}`;
    }
    if (clockEnd) {
        return `${when} до ${clockEnd}`;
    }
    if (isActive) {
        return 'Сейчас на месте';
    }
    return '';
};

export const buildNextStopSlides = (nextStops, now = new Date()) => {
    const list = Array.isArray(nextStops)
        ? nextStops.filter((item) => item?.stop)
        : (nextStops?.stop ? [nextStops] : []);

    if (!list.length) {
        return [DEFAULT_SLIDE];
    }

    return [
        DEFAULT_SLIDE,
        ...list.map((item) => ({
            id: `place-${item.stop.id}`,
            line1: formatLocatorPlaceName(item.stop.address || item.stop.description),
            line2: formatTimeLine(item, now),
            variant: 'place',
        })),
    ];
};
