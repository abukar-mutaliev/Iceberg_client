import React from 'react';
import { View, Text, TouchableOpacity, ScrollView, ActivityIndicator, Modal } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import {
    ALTERNATIVE_TYPE_LABELS,
    ALTERNATIVE_TYPE_ICONS,
    ALTERNATIVE_TYPE_COLORS,
} from '@entities/order';
import { formatAdditionalCost, formatEstimatedDate } from './orderChoice.format';

export const ChoiceConfirmModal = ({
    visible,
    onClose,
    onConfirm,
    responding,
    choiceDetails,
    selectedAlternativeId,
    selectedProducts,
    colors,
    styles,
}) => {
    return (
                    <Modal
                        visible={visible}
                        animationType="slide"
                        transparent={true}
                        onRequestClose={onClose}
                    >
                        <View style={styles.modalOverlay}>
                            <View style={styles.modalContent}>
                                <Text style={styles.modalTitle}>Подтверждение выбора</Text>
                                
                                <ScrollView 
                                    style={styles.modalScrollView} 
                                    showsVerticalScrollIndicator={false}
                                    contentContainerStyle={styles.modalScrollContent}
                                >
                                    {/* Показываем информацию о выбранной альтернативе */}
                                    {(() => {
                                        const selectedAlternative = choiceDetails?.alternatives?.find(
                                            alt => alt.id === selectedAlternativeId
                                        );
                                        return selectedAlternative && (
                                        <View style={styles.selectedChoiceInfo}>
                                            <View style={styles.selectedChoiceHeader}>
                                                <Icon 
                                                    name={ALTERNATIVE_TYPE_ICONS[selectedAlternative.alternativeType] || 'help'} 
                                                    size={24} 
                                                    color={ALTERNATIVE_TYPE_COLORS[selectedAlternative.alternativeType] || colors.textSecondary}
                                                />
                                                <Text style={styles.selectedChoiceTitle}>
                                                    {ALTERNATIVE_TYPE_LABELS[selectedAlternative.alternativeType] || selectedAlternative.alternativeType}
                                                </Text>
                                            </View>
                                            
                                            <Text style={styles.selectedChoiceDescription}>
                                                {selectedAlternative.description}
                                            </Text>
                                            
                                            {selectedAlternative.additionalCost !== undefined && selectedAlternative.additionalCost !== 0 && (
                                                <Text style={styles.selectedChoiceCost}>
                                                    Дополнительная стоимость: {formatAdditionalCost(selectedAlternative.additionalCost)}
                                                </Text>
                                            )}
                                            
                                            {selectedAlternative.estimatedDate && (
                                                <Text style={styles.selectedChoiceDate}>
                                                    📅 {formatEstimatedDate(selectedAlternative.estimatedDate)}
                                                </Text>
                                            )}
                                        </View>
                                        );
                                    })()}
        
                                    {/* Показываем выбранные товары только для SUBSTITUTE */}
                                    {(() => {
                                        const selectedAlternative = choiceDetails?.alternatives?.find(
                                            alt => alt.id === selectedAlternativeId
                                        );
                                        return selectedAlternative?.alternativeType === 'SUBSTITUTE' && Object.keys(selectedProducts).length > 0 && (
                                        <View style={styles.selectedChoiceInfo}>
                                            <View style={styles.selectedProductHeader}>
                                                <Icon name="shopping-basket" size={24} color={colors.primary} />
                                                <Text style={styles.selectedChoiceTitle}>
                                                    Выбранные товары ({Object.keys(selectedProducts).length})
                                                </Text>
                                            </View>
                                            
                                            <View style={styles.selectedProductsList}>
                                            {Object.entries(selectedProducts).map(([alternativeId, productData]) => {
                                                const totalPrice = productData.product.price * productData.quantity;
                                                
                                                return (
                                                    <View key={alternativeId} style={styles.modalProductItem}>
                                                        <View style={styles.selectedProductDetails}>
                                                            <Text style={styles.selectedProductName}>
                                                                {productData.product.name}
                                                            </Text>
                                                            
                                                            <View style={styles.selectedProductQuantity}>
                                                                <Text style={styles.quantityLabel}>Количество коробок:  <Text >{productData.quantity}</Text></Text>
                                                               
                                                            </View>
                                                            
                                                            <View style={styles.selectedProductPrice}>
                                                                <Text style={styles.priceLabel}>Цена за коробку:</Text>
                                                                <Text style={styles.priceValue}>
                                                                    {new Intl.NumberFormat('ru-RU', {
                                                                        style: 'currency',
                                                                        currency: 'RUB'
                                                                    }).format(productData.product.price)}
                                                                </Text>
                                                            </View>
                                                            
                                                            <View style={styles.selectedProductTotal}>
                                                                <Text style={styles.totalLabel}>Итого:</Text>
                                                                <Text style={styles.totalValue}>
                                                                    {new Intl.NumberFormat('ru-RU', {
                                                                        style: 'currency',
                                                                        currency: 'RUB'
                                                                    }).format(totalPrice)}
                                                                </Text>
                                                            </View>
                                                        </View>
                                                    </View>
                                                );
                                            })}
                                            </View>
                                            
                                            <View style={styles.grandTotal}>
                                                <Text style={styles.grandTotalLabel}>Общая сумма:</Text>
                                                <Text style={styles.grandTotalValue}>
                                                    {new Intl.NumberFormat('ru-RU', {
                                                        style: 'currency',
                                                        currency: 'RUB'
                                                    }).format(Object.values(selectedProducts).reduce((total, item) => 
                                                        total + (item.quantity * item.product.price), 0))}
                                                </Text>
                                            </View>
                                        </View>
                                        );
                                    })()}
                                </ScrollView>
        
                                <View style={styles.modalActions}>
                                    <TouchableOpacity
                                        style={styles.modalCancelButton}
                                        onPress={onClose}
                                        disabled={responding}
                                    >
                                        <Text style={styles.modalCancelText}>Отмена</Text>
                                    </TouchableOpacity>
                                    
                                    <TouchableOpacity
                                        style={styles.modalConfirmButton}
                                        onPress={onConfirm}
                                        disabled={responding}
                                    >
                                        {responding ? (
                                            <ActivityIndicator color={colors.textInverse} size="small" />
                                        ) : (
                                            <Text style={styles.modalConfirmText}>Подтвердить</Text>
                                        )}
                                    </TouchableOpacity>
                                </View>
                            </View>
                        </View>
                    </Modal>
    );
};
