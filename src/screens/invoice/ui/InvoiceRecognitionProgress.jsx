import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '@shared/theme/ThemeProvider';
import {
    recognitionPercent,
    recognitionStage,
} from '../lib/invoiceRecognitionProgress';

const SIZE = 148;
const STROKE = 10;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const STEPS = [
    { label: 'Очередь', from: 0 },
    { label: 'Чтение', from: 28 },
    { label: 'Строки', from: 55 },
    { label: 'Итог', from: 80 },
];

export function InvoiceRecognitionProgress({ scan, compact = false, phase = 'running', onFinished }) {
    const { colors } = useTheme();
    const styles = useMemo(() => createStyles(colors), [colors]);
    const [now, setNow] = useState(Date.now());
    const [shown, setShown] = useState(() => Math.round(recognitionPercent(scan, Date.now())));

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 200);
        return () => clearInterval(timer);
    }, []);

    useEffect(() => {
        const goal = phase === 'done' ? 100 : phase === 'matching' ? 99 : Math.round(recognitionPercent(scan, now));
        setShown((prev) => {
            if (prev >= goal) return phase === 'running' ? goal : prev;
            const gap = goal - prev;
            const step = phase === 'done' ? Math.max(2, Math.ceil(gap / 8)) : Math.max(1, Math.ceil(gap / 12));
            return Math.min(goal, prev + step);
        });
    }, [now, phase, scan]);

    const onFinishedRef = useRef(onFinished);
    onFinishedRef.current = onFinished;

    useEffect(() => {
        if (phase !== 'done' || shown < 100) return undefined;
        const timer = setTimeout(() => onFinishedRef.current?.(), 500);
        return () => clearTimeout(timer);
    }, [phase, shown]);

    const percent = shown;
    const stage = phase === 'matching'
        ? { title: 'Подбираем товары', hint: 'Ищем совпадения в каталоге. Строки пока нельзя подтверждать' }
        : phase === 'done'
            ? { title: 'Готово', hint: 'Можно проверять строки и совпадения' }
            : recognitionStage(percent, scan?.ocrStatus);
    const dashOffset = CIRCUMFERENCE * (1 - percent / 100);

    if (compact) {
        return (
            <View style={styles.compact} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }}>
                <View style={styles.compactRow}>
                    <Text style={styles.compactTitle}>{stage.title}</Text>
                    <Text style={styles.compactPercent}>{percent}%</Text>
                </View>
                <View style={styles.track}>
                    <View style={[styles.fill, { width: `${percent}%` }]} />
                </View>
            </View>
        );
    }

    return (
        <View style={styles.card} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }}>
            <View style={styles.ringWrap}>
                <Svg width={SIZE} height={SIZE}>
                    <Circle
                        cx={SIZE / 2}
                        cy={SIZE / 2}
                        r={RADIUS}
                        stroke={colors.border}
                        strokeWidth={STROKE}
                        fill="none"
                    />
                    <Circle
                        cx={SIZE / 2}
                        cy={SIZE / 2}
                        r={RADIUS}
                        stroke={colors.primary}
                        strokeWidth={STROKE}
                        fill="none"
                        strokeLinecap="round"
                        strokeDasharray={`${CIRCUMFERENCE} ${CIRCUMFERENCE}`}
                        strokeDashoffset={dashOffset}
                        transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
                    />
                </Svg>
                <View style={styles.center} pointerEvents="none">
                    <Text style={styles.percent}>{percent}%</Text>
                    <Text style={styles.live}>идёт</Text>
                </View>
            </View>
            <Text style={styles.title}>{stage.title}</Text>
            <Text style={styles.hint}>{stage.hint}</Text>
            <View style={styles.steps}>
                {STEPS.map((step) => {
                    const done = percent >= step.from;
                    return (
                        <View key={step.label} style={styles.step}>
                            <View style={[styles.dot, done && styles.dotDone]} />
                            <Text style={[styles.stepLabel, done && styles.stepLabelDone]}>{step.label}</Text>
                        </View>
                    );
                })}
            </View>
        </View>
    );
}

const createStyles = (colors) => StyleSheet.create({
    card: {
        marginTop: 16,
        paddingVertical: 20,
        paddingHorizontal: 16,
        borderRadius: 20,
        backgroundColor: colors.surfaceSecondary,
        alignItems: 'center',
    },
    ringWrap: {
        width: SIZE,
        height: SIZE,
        alignItems: 'center',
        justifyContent: 'center',
    },
    center: {
        position: 'absolute',
        alignItems: 'center',
    },
    percent: {
        color: colors.textPrimary,
        fontSize: 32,
        fontWeight: '700',
    },
    live: {
        color: colors.primary,
        fontSize: 12,
        fontWeight: '600',
        letterSpacing: 0.4,
        textTransform: 'uppercase',
    },
    title: {
        marginTop: 14,
        color: colors.textPrimary,
        fontSize: 18,
        fontWeight: '700',
    },
    hint: {
        marginTop: 4,
        color: colors.textSecondary,
        textAlign: 'center',
    },
    steps: {
        marginTop: 16,
        flexDirection: 'row',
        alignSelf: 'stretch',
        justifyContent: 'space-between',
    },
    step: { alignItems: 'center', flex: 1 },
    dot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: colors.border,
        marginBottom: 6,
    },
    dotDone: { backgroundColor: colors.primary },
    stepLabel: { color: colors.textTertiary, fontSize: 12 },
    stepLabelDone: { color: colors.textPrimary, fontWeight: '600' },
    compact: { marginTop: 10 },
    compactRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 6,
    },
    compactTitle: { color: colors.textPrimary, fontWeight: '600' },
    compactPercent: { color: colors.primary, fontWeight: '700' },
    track: {
        height: 6,
        borderRadius: 3,
        backgroundColor: colors.border,
        overflow: 'hidden',
    },
    fill: {
        height: '100%',
        borderRadius: 3,
        backgroundColor: colors.primary,
    },
});
