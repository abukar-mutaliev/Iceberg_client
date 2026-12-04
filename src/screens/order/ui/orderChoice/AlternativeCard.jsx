import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import {
    ALTERNATIVE_TYPE_LABELS,
    ALTERNATIVE_TYPE_ICONS,
    ALTERNATIVE_TYPE_COLORS,
} from '@entities/order';
import { formatAdditionalCost, formatEstimatedDate } from './orderChoice.format';

export const AlternativeCard = ({
    alternative,
    isSelected,
    isDisabled,
    colors,
    styles,
    onSelect,
    onDisabledPress,
}) => {
    const color = ALTERNATIVE_TYPE_COLORS[alternative.alternativeType] || colors.textSecondary;
    const icon = ALTERNATIVE_TYPE_ICONS[alternative.alternativeType] || 'help';
    const label = ALTERNATIVE_TYPE_LABELS[alternative.alternativeType] || alternative.alternativeType;
    const additionalCost = formatAdditionalCost(alternative.additionalCost);
    const estimatedDate = formatEstimatedDate(alternative.estimatedDate);

    return (
        <TouchableOpacity
            style={[
                styles.alternativeCard,
                isSelected && styles.alternativeCardSelected,
                isSelected && { borderColor: color },
                isDisabled && styles.alternativeCardDisabled
            ]}
            onPress={() => {
                if (isDisabled) {
                    onDisabledPress?.();
                    return;
                }
                onSelect(alternative.id);
            }}
            disabled={isDisabled}
            activeOpacity={0.8}
        >
            <View style={styles.alternativeHeader}>
                <View style={[styles.alternativeIcon, { backgroundColor: color }]}>
                    <Icon name={icon} size={24} color={colors.textInverse} />
                </View>
                <View style={styles.alternativeInfo}>
                    <Text style={styles.alternativeTitle}>{label}</Text>
                    {additionalCost && (
                        <Text style={[
                            styles.alternativeCost,
                            { color: alternative.additionalCost > 0 ? colors.error : colors.success }
                        ]}>
                            {additionalCost}
                        </Text>
                    )}
                    {estimatedDate && (
                        <Text style={styles.alternativeDate}>
                            📅 {estimatedDate}
                        </Text>
                    )}
                </View>
                <View style={[
                    styles.radioButton,
                    isSelected && styles.radioButtonSelected,
                    isSelected && { borderColor: color }
                ]}>
                    {isSelected && (
                        <View style={[styles.radioDot, { backgroundColor: color }]} />
                    )}
                </View>
            </View>

            <Text style={[
                styles.alternativeDescription,
                isDisabled && styles.alternativeDescriptionDisabled
            ]}>
                {alternative.description}
            </Text>

            {isDisabled && (
                <View style={styles.alreadyProcessedBadge}>
                    <Icon name="check-circle" size={16} color={colors.success} />
                    <Text style={styles.alreadyProcessedText}>
                        Товары уже удалены
                    </Text>
                </View>
            )}

            {alternative.product && (
                <View style={styles.productInfo}>
                    <Text style={styles.productInfoLabel}>Товар-заменитель:</Text>
                    <Text style={styles.productInfoText}>
                        {alternative.product.name} ({formatAdditionalCost(alternative.product.price)})
                    </Text>
                </View>
            )}

            {alternative.warehouse && (
                <View style={styles.warehouseInfo}>
                    <Text style={styles.warehouseInfoLabel}>Склад:</Text>
                    <Text style={styles.warehouseInfoText}>
                        {alternative.warehouse.name}
                    </Text>
                    <Text style={styles.warehouseInfoAddress}>
                        {alternative.warehouse.address}
                    </Text>
                </View>
            )}
        </TouchableOpacity>
    );
};
