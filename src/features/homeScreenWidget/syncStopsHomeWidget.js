import { parseStopDateTime } from '@entities/stop/lib/parseStopDateTime';
import {
    formatLocatorPlaceName,
    getClientDistrictId,
    getStopDistrictId,
    hasPublicVisibleTime,
} from '@entities/stop/lib/getNextDistrictStop';

const PRIVILEGED_ROLES = new Set(['ADMIN', 'EMPLOYEE', 'DRIVER']);
const MAX_STOPS = 8;

const EMPTY_PROPS = {
    title: 'Остановки',
    subtitle: 'Iceberg',
    message: 'Откройте приложение, чтобы увидеть остановки своего района',
    stops: [],
    total: 0,
};

const timeOnDay = (baseDate, timeString) => {
    if (!timeString || typeof timeString !== 'string') {
        return null;
    }

    const [hoursPart, minutesPart] = timeString.split(':');
    const hours = Number(hoursPart);
    const minutes = Number(minutesPart);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
        return null;
    }

    const next = new Date(baseDate);
    next.setHours(hours, minutes, 0, 0);
    return next;
};

const formatClock = (date) => {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
        return '';
    }

    return date.toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
    });
};

const todayOccurrence = (stop, now) => {
    if (stop?.schedule?.daysOfWeek?.length) {
        return {
            start: timeOnDay(now, stop.schedule.startTime) || parseStopDateTime(stop.startTime),
            end: timeOnDay(now, stop.schedule.endTime) || parseStopDateTime(stop.endTime),
        };
    }

    return {
        start: parseStopDateTime(stop?.startTime),
        end: parseStopDateTime(stop?.endTime),
    };
};

const formatRange = (start, end) => {
    const from = formatClock(start);
    const to = formatClock(end);
    if (from && to) return `${from}–${to}`;
    return from || to || 'время уточняется';
};

const districtNameOf = (user) => (
    user?.client?.district?.name
    || user?.district?.name
    || ''
);

const collectRows = (user, stops, now) => {
    const role = String(user?.role || '').toUpperCase();
    const districtId = PRIVILEGED_ROLES.has(role) ? null : getClientDistrictId(user);
    const rows = [];
    const list = Array.isArray(stops) ? stops : [];

    list.forEach((stop) => {
        const status = String(stop?.status || '').toUpperCase();
        if (status === 'CANCELLED' || status === 'COMPLETED') {
            return;
        }
        if (!hasPublicVisibleTime(stop, now)) {
            return;
        }
        if (districtId != null && getStopDistrictId(stop) !== districtId) {
            return;
        }

        const { start, end } = todayOccurrence(stop, now);
        const active = Boolean(start && end && start <= now && end >= now);
        const passed = end ? end < now : Boolean(start && start < now);

        rows.push({
            id: String(stop.id),
            place: formatLocatorPlaceName(stop.address || stop.description || ''),
            time: formatRange(start, end),
            mark: active ? 'сейчас' : (passed ? 'прошла' : ''),
            sort: start ? start.getTime() : Number.MAX_SAFE_INTEGER,
            active,
            start,
            end,
        });
    });

    rows.sort((left, right) => {
        if (left.active !== right.active) {
            return left.active ? -1 : 1;
        }
        return left.sort - right.sort;
    });

    return rows;
};

export const buildStopsWidgetProps = (user, stops, now = new Date()) => {
    if (!user) {
        return {
            ...EMPTY_PROPS,
            message: 'Войдите в Iceberg, чтобы увидеть остановки своего района',
        };
    }

    const districtId = getClientDistrictId(user);
    const role = String(user.role || '').toUpperCase();
    const privileged = PRIVILEGED_ROLES.has(role);
    const districtName = districtNameOf(user);

    if (districtId == null && !privileged) {
        return {
            title: 'Остановки',
            subtitle: 'Район не выбран',
            message: 'Выберите район в приложении — здесь появятся сегодняшние остановки',
            stops: [],
            total: 0,
        };
    }

    const rows = collectRows(user, stops, now);
    const visible = rows.slice(0, MAX_STOPS).map(({ id, place, time, mark }) => ({
        id,
        place,
        time,
        mark,
    }));

    let message = '';
    if (visible.length === 0) {
        message = privileged
            ? 'Сегодня остановок нет'
            : 'Сегодня в вашем районе остановок нет';
    }

    return {
        title: 'Остановки',
        subtitle: privileged ? 'Сегодня' : (districtName || 'Сегодня'),
        message,
        stops: visible,
        total: rows.length,
    };
};

export const buildStopsWidgetTimeline = (user, stops, now = new Date()) => {
    const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 0, 0);
    const stamps = new Set([now.getTime()]);

    collectRows(user, stops, now).forEach((row) => {
        if (row.start && row.start > now && row.start <= endOfDay) {
            stamps.add(row.start.getTime());
        }
        if (row.end && row.end > now && row.end <= endOfDay) {
            stamps.add(row.end.getTime() + 1000);
        }
    });

    return [...stamps]
        .sort((left, right) => left - right)
        .slice(0, 24)
        .map((timestamp) => ({
            date: new Date(timestamp),
            props: buildStopsWidgetProps(user, stops, new Date(timestamp)),
        }));
};

export const LOADING_WIDGET_PROPS = {
    title: 'Остановки',
    subtitle: 'Iceberg',
    message: 'Загружаем остановки…',
    stops: [],
    total: 0,
};
