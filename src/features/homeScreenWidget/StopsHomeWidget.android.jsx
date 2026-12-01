import { createWidget } from 'expo-widgets';
import { Box, Button, Column, LazyColumn, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import {
    background,
    cornerRadius,
    fillMaxSize,
    fillMaxWidth,
    height,
    padding,
    size,
    weight,
} from '@expo/ui/jetpack-compose/modifiers';

const INITIAL_PROPS = {
    title: 'Остановки',
    subtitle: 'Iceberg',
    message: 'Откройте приложение, чтобы увидеть остановки своего района',
    stops: [],
    total: 0,
};

const StopsHomeWidgetView = (props, environment) => {
    'widget';

    const dark = environment.colorScheme === 'dark';
    const canvas = dark ? '#10182E' : '#EAF2FF';
    const card = dark ? '#1A2748' : '#FFFFFF';
    const ink = dark ? '#F4F7FF' : '#102043';
    const muted = dark ? '#A9B7D4' : '#5C6B8A';
    const accent = dark ? '#9EBEFF' : '#1B4DFF';
    const live = dark ? '#7DFFC3' : '#0E8F5B';
    const stops = Array.isArray(props.stops) ? props.stops : [];
    const total = Number(props.total) || stops.length;
    const hiddenCount = Math.max(0, total - stops.length);

    const renderStop = (stop) => {
        const liveNow = stop.mark === 'сейчас';
        const markColor = liveNow ? live : muted;

        return (
            <Button
                key={stop.id}
                target={String(stop.id)}
                colors={{ containerColor: card, contentColor: ink }}
                contentPadding={{ start: 12, top: 10, end: 12, bottom: 10 }}
                modifiers={[fillMaxWidth(), cornerRadius(14)]}
            >
                <Row verticalAlignment="center" horizontalArrangement="start">
                    <Box modifiers={[
                        size(4, 32),
                        background(liveNow ? live : accent),
                        cornerRadius(2),
                    ]} />
                    <Spacer modifiers={[size(10, 1)]} />
                    <Column modifiers={[weight(1)]}>
                        <Text
                            color={ink}
                            maxLines={1}
                            overflow="ellipsis"
                            style={{ fontSize: 15, fontWeight: '700' }}
                        >
                            {stop.place}
                        </Text>
                        <Spacer modifiers={[height(4)]} />
                        <Text
                            color={muted}
                            maxLines={1}
                            style={{ fontSize: 13, fontWeight: '500' }}
                        >
                            {stop.time}
                        </Text>
                    </Column>
                    {stop.mark ? (
                        <Text
                            color={markColor}
                            style={{ fontSize: 12, fontWeight: '700' }}
                        >
                            {stop.mark}
                        </Text>
                    ) : null}
                </Row>
            </Button>
        );
    };

    return (
        <Column
            horizontalAlignment="start"
            modifiers={[
                fillMaxSize(),
                background(canvas),
                padding(14, 14, 14, 12),
            ]}
        >
            <Text color={accent} style={{ fontSize: 11, fontWeight: '700' }}>
                ICEBERG
            </Text>
            <Text color={ink} maxLines={1} style={{ fontSize: 20, fontWeight: '700' }}>
                {props.title || 'Остановки'}
            </Text>
            {props.subtitle ? (
                <Text color={muted} maxLines={1} style={{ fontSize: 13, fontWeight: '500' }}>
                    {props.subtitle}
                </Text>
            ) : null}
            <Spacer modifiers={[height(10)]} />
            {stops.length === 0 ? (
                <Text color={ink} style={{ fontSize: 14, fontWeight: '500' }}>
                    {props.message || 'Сегодня остановок нет'}
                </Text>
            ) : (
                <LazyColumn modifiers={[fillMaxWidth(), weight(1)]}>
                    {stops.flatMap((stop) => [
                        renderStop(stop),
                        <Spacer key={`${stop.id}-gap`} modifiers={[height(10)]} />,
                    ])}
                    {hiddenCount > 0 ? (
                        <Text color={accent} style={{ fontSize: 12, fontWeight: '700' }}>
                            {`ещё ${hiddenCount}`}
                        </Text>
                    ) : null}
                </LazyColumn>
            )}
        </Column>
    );
};

const StopsHomeWidget = createWidget('StopsHomeWidget', StopsHomeWidgetView, INITIAL_PROPS);

export default StopsHomeWidget;
