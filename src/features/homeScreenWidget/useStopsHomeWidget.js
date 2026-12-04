import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { fetchAllStops, selectStops } from '@entities/stop';
import { subscribeAppActivity, isAppActive } from '@app/bootstrap/appActivity';
import { selectCurrentUserComplete } from '@entities/user/model/selectors';
import {
    LOADING_WIDGET_PROPS,
    buildStopsWidgetProps,
    buildStopsWidgetTimeline,
} from './syncStopsHomeWidget';

let widgetModule = null;
let widgetUnavailable = false;

const loadWidget = () => {
    if (widgetUnavailable) return null;
    if (widgetModule) return widgetModule;
    if (!requireOptionalNativeModule('ExpoWidgets')) {
        widgetUnavailable = true;
        return null;
    }

    try {
        widgetModule = require('./StopsHomeWidget').default ?? null;
        if (!widgetModule) widgetUnavailable = true;
        return widgetModule;
    } catch {
        widgetUnavailable = true;
        return null;
    }
};

const widgetSignature = (props) => {
    if (!props) return '';
    const rows = Array.isArray(props.stops) ? props.stops : [];
    return JSON.stringify({
        title: props.title,
        subtitle: props.subtitle,
        message: props.message,
        total: props.total,
        stops: rows.map((stop) => [stop.id, stop.place, stop.time, stop.mark]),
    });
};

export const useStopsHomeWidget = () => {
    const dispatch = useDispatch();
    const user = useSelector(selectCurrentUserComplete);
    const stops = useSelector(selectStops);
    const rehydrated = useSelector((state) => state?._persist?.rehydrated === true);
    const authUserId = useSelector((state) => state?.auth?.user?.id ?? null);
    const hasToken = useSelector((state) => Boolean(state?.auth?.tokens?.accessToken));
    const [openedAt, setOpenedAt] = useState(() => Date.now());
    const [awaitingFirstStops, setAwaitingFirstStops] = useState(false);
    const publishedSignature = useRef('');
    const stopsRef = useRef(stops);
    stopsRef.current = stops;

    const userId = user?.id ?? authUserId ?? null;
    const hasSession = Boolean(userId || hasToken);

    useEffect(() => {
        if (!rehydrated || !userId) {
            setAwaitingFirstStops(false);
            return undefined;
        }

        let active = true;
        if (!stopsRef.current?.length) {
            setAwaitingFirstStops(true);
        }

        dispatch(fetchAllStops(null)).finally(() => {
            if (active) setAwaitingFirstStops(false);
        });

        return () => {
            active = false;
        };
    }, [dispatch, rehydrated, userId]);

    useEffect(() => {
        let timer = null;

        const startTimer = () => {
            if (timer) clearInterval(timer);
            timer = null;
            if (!isAppActive()) return;
            timer = setInterval(() => setOpenedAt(Date.now()), 60000);
        };

        startTimer();

        const unsubscribe = subscribeAppActivity({
            onBackground: () => {
                if (timer) {
                    clearInterval(timer);
                    timer = null;
                }
            },
            onForeground: () => {
                setOpenedAt(Date.now());
                if (userId) {
                    dispatch(fetchAllStops(null));
                }
                startTimer();
            },
        });

        return () => {
            unsubscribe();
            if (timer) clearInterval(timer);
        };
    }, [dispatch, userId]);

    const snapshot = useMemo(() => {
        if (!rehydrated) return null;
        if (!hasSession) {
            return buildStopsWidgetProps(null, [], new Date(openedAt));
        }
        if (!userId || (awaitingFirstStops && (!stops || stops.length === 0))) {
            return LOADING_WIDGET_PROPS;
        }
        return buildStopsWidgetProps(user, stops, new Date(openedAt));
    }, [awaitingFirstStops, hasSession, openedAt, rehydrated, stops, user, userId]);

    useEffect(() => {
        if (!snapshot) return;

        const signature = widgetSignature(snapshot);
        if (signature === publishedSignature.current) return;

        const widget = loadWidget();
        if (!widget?.updateSnapshot) return;

        try {
            if (Platform.OS === 'ios' && typeof widget.updateTimeline === 'function') {
                const timeline = snapshot === LOADING_WIDGET_PROPS
                    ? [{ date: new Date(), props: snapshot }]
                    : buildStopsWidgetTimeline(user, stops, new Date(openedAt));
                widget.updateTimeline(timeline);
            } else {
                widget.updateSnapshot(snapshot);
            }
            publishedSignature.current = signature;
        } catch (error) {
            if (__DEV__) {
                console.warn('Stops widget update failed:', error?.message);
            }
        }
    }, [openedAt, snapshot, stops, user]);
};
