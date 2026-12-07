import { createWidget } from 'expo-widgets';
import { HStack, Link, Text, VStack } from '@expo/ui/swift-ui';
import {
    containerBackground,
    font,
    foregroundStyle,
    frame,
    lineLimit,
    padding,
    widgetURL,
} from '@expo/ui/swift-ui/modifiers';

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
    const ink = dark ? '#F4F7FF' : '#102043';
    const muted = dark ? '#A9B7D4' : '#5C6B8A';
    const accent = dark ? '#9EBEFF' : '#1B4DFF';
    const live = dark ? '#7DFFC3' : '#0E8F5B';
    const family = environment.widgetFamily || 'systemMedium';
    const stops = Array.isArray(props.stops) ? props.stops : [];
    const total = Number(props.total) || stops.length;

    let limit = 3;
    if (family === 'systemSmall') limit = 1;
    if (family === 'systemLarge') limit = 6;
    if (family === 'systemExtraLarge') limit = 8;

    const shown = stops.slice(0, limit);
    const hiddenCount = Math.max(0, total - shown.length);

    const renderStop = (stop) => {
        const liveNow = stop.mark === 'сейчас';
        const markColor = liveNow ? live : muted;

        return (
            <Link key={stop.id} destination={`iceberg://stop/${stop.id}`}>
            <HStack spacing={8} alignment="center">
                <Text modifiers={[
                    font({ size: family === 'systemSmall' ? 13 : 16, weight: 'bold' }),
                    foregroundStyle(liveNow ? live : accent),
                ]}>
                    ●
                </Text>
                <VStack alignment="leading" spacing={1}>
                    <Text modifiers={[
                        font({ size: family === 'systemSmall' ? 15 : 16, weight: 'semibold' }),
                        foregroundStyle(ink),
                        lineLimit(1),
                    ]}>
                        {stop.place}
                    </Text>
                    <HStack spacing={6} alignment="center">
                        <Text modifiers={[
                            font({ size: 13, weight: 'medium', design: 'rounded' }),
                            foregroundStyle(muted),
                            lineLimit(1),
                        ]}>
                            {stop.time}
                        </Text>
                        {stop.mark ? (
                            <Text modifiers={[
                                font({ size: 12, weight: 'bold' }),
                                foregroundStyle(markColor),
                            ]}>
                                {stop.mark}
                            </Text>
                        ) : null}
                    </HStack>
                </VStack>
            </HStack>
            </Link>
        );
    };

    return (
        <VStack
            alignment="leading"
            spacing={family === 'systemSmall' ? 6 : 8}
            modifiers={[
                containerBackground({
                    type: 'linearGradient',
                    colors: dark ? ['#1A2A52', '#0C1428'] : ['#F7FBFF', '#D7E6FF'],
                    startPoint: { x: 0, y: 0 },
                    endPoint: { x: 1, y: 1 },
                }, 'widget'),
                padding({ all: family === 'systemSmall' ? 12 : 14 }),
                frame({ maxWidth: 1200, maxHeight: 1200, alignment: 'topLeading' }),
                // Одна widgetURL на весь виджет перехватывает нажатие строки.
                // Пустой виджет открывает список, строки — свои Link.
                ...(shown.length === 0 ? [widgetURL('iceberg://stops')] : []),
            ]}
        >
            <Text modifiers={[
                font({ size: 11, weight: 'bold', design: 'rounded' }),
                foregroundStyle(accent),
            ]}>
                ICEBERG
            </Text>
            <Text modifiers={[
                font({ size: family === 'systemSmall' ? 17 : 20, weight: 'bold' }),
                foregroundStyle(ink),
                lineLimit(1),
            ]}>
                {props.title || 'Остановки'}
            </Text>
            {props.subtitle ? (
                <Text modifiers={[
                    font({ size: 13, weight: 'medium' }),
                    foregroundStyle(muted),
                    lineLimit(1),
                ]}>
                    {props.subtitle}
                </Text>
            ) : null}

            {shown.length === 0 ? (
                <Text modifiers={[
                    font({ size: 14, weight: 'medium' }),
                    foregroundStyle(ink),
                    lineLimit(family === 'systemSmall' ? 4 : 3),
                ]}>
                    {props.message || 'Сегодня остановок нет'}
                </Text>
            ) : shown.map(renderStop)}

            {hiddenCount > 0 ? (
                <Text modifiers={[
                    font({ size: 12, weight: 'semibold' }),
                    foregroundStyle(accent),
                ]}>
                    {`ещё ${hiddenCount}`}
                </Text>
            ) : null}
        </VStack>
    );
};

const StopsHomeWidget = createWidget('StopsHomeWidget', StopsHomeWidgetView, INITIAL_PROPS);

export default StopsHomeWidget;
