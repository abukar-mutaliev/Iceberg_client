import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, TouchableOpacity, TextInput, Switch, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useWarehouses } from '@entities/warehouse/hooks/useWarehouses';
import { useTheme } from '@shared/theme/ThemeProvider';
import { buildWarehouseSelectionPayload, WarehouseQuantityInput, createStyles } from '@entities/warehouse/ui/WarehouseSelection';
import { ErrorState } from '@shared/ui/states/ErrorState';

export const WarehouseSelectionScreen = ({ navigation: navigationProp, route: routeProp } = {}) => {
    const navigation = navigationProp || useNavigation();
    const route = routeProp || useRoute();
    const {
        warehouses: allWarehouses,
        loading: loadingWarehouses,
        error: warehousesError,
        loadWarehouses,
    } = useWarehouses({ autoLoad: true });
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

    const {
        selectedWarehouseQuantities = [],
        basePrice = null,
        isAdmin = false,
        canSetWarehousePrice = isAdmin,
        allowedWarehouseIds = null,
        onSelectWarehouseQuantities
    } = route.params || {};

    const warehouses = useMemo(() => {
        if (!allowedWarehouseIds?.length) return allWarehouses;
        return (allWarehouses || []).filter((w) => allowedWarehouseIds.includes(w.id));
    }, [allWarehouses, allowedWarehouseIds]);

    const [searchText, setSearchText] = useState('');
    const [filteredWarehouses, setFilteredWarehouses] = useState(warehouses);
    const [tempSelectedWarehouses, setTempSelectedWarehouses] = useState([]);
    const [warehouseQuantities, setWarehouseQuantities] = useState({});
    const [warehousePrices, setWarehousePrices] = useState({});
    const [reservedMap, setReservedMap] = useState({});
    const [selectAll, setSelectAll] = useState(false);
    const [commonWarehousePrice, setCommonWarehousePrice] = useState('');

    useEffect(() => {
        const selectedIds = selectedWarehouseQuantities.map(item => item.warehouseId);
        setTempSelectedWarehouses(selectedIds);

        const quantitiesMap = {};
        const pricesMap = {};
        const nextReserved = {};
        selectedWarehouseQuantities.forEach(item => {
            quantitiesMap[item.warehouseId] = item.quantity;
            nextReserved[item.warehouseId] = item.reserved || 0;
            if (item.warehousePrice !== undefined && item.warehousePrice !== null) {
                pricesMap[item.warehouseId] = item.warehousePrice;
            }
        });
        setWarehouseQuantities(quantitiesMap);
        setWarehousePrices(pricesMap);
        setReservedMap(nextReserved);
    }, []);

    // Обновление списка складов при изменении поиска
    useEffect(() => {
        if (!warehouses || loadingWarehouses) {
            setFilteredWarehouses([]);
            return;
        }

        if (!searchText) {
            setFilteredWarehouses(warehouses);
            return;
        }

        const filtered = warehouses.filter(warehouse =>
            warehouse.name.toLowerCase().includes(searchText.toLowerCase()) ||
            (warehouse.address && warehouse.address.toLowerCase().includes(searchText.toLowerCase())) ||
            (warehouse.district && warehouse.district.name && warehouse.district.name.toLowerCase().includes(searchText.toLowerCase()))
        );
        setFilteredWarehouses(filtered);
    }, [searchText, warehouses, loadingWarehouses]);

    const handleWarehouseToggle = React.useCallback((warehouseId) => {
        setTempSelectedWarehouses(prev => {
            if (prev.includes(warehouseId)) {
                if ((reservedMap[warehouseId] || 0) > 0) {
                    return prev;
                }
                return prev.filter(id => id !== warehouseId);
            }
            const newSelected = [...prev, warehouseId];
            setWarehouseQuantities(prevQ => {
                if (prevQ[warehouseId] === undefined) {
                    return { ...prevQ, [warehouseId]: 0 };
                }
                return prevQ;
            });
            return newSelected;
        });
    }, [reservedMap]);

    const handleQuantityChange = React.useCallback((warehouseId, quantity) => {
        setWarehouseQuantities(prev => ({ ...prev, [warehouseId]: quantity }));
    }, []);

    const handlePriceChange = React.useCallback((warehouseId, price) => {
        setWarehousePrices(prev => ({ ...prev, [warehouseId]: price }));
    }, []);

    const handleRemoveWarehouse = React.useCallback((warehouseId) => {
        if ((reservedMap[warehouseId] || 0) > 0) return;
        setTempSelectedWarehouses(prev => prev.filter(id => id !== warehouseId));
        setWarehouseQuantities(prev => {
            const newQuantities = { ...prev };
            delete newQuantities[warehouseId];
            return newQuantities;
        });
        setWarehousePrices(prev => {
            const newPrices = { ...prev };
            delete newPrices[warehouseId];
            return newPrices;
        });
    }, [reservedMap]);

    const handleSelectAll = React.useCallback(() => {
        if (selectAll || tempSelectedWarehouses.length === warehouses.length) {
            setTempSelectedWarehouses((prev) => prev.filter((id) => (reservedMap[id] || 0) > 0));
            setSelectAll(false);
        } else {
            const allIds = warehouses.map(w => w.id);
            setTempSelectedWarehouses(allIds);
            setWarehouseQuantities((prev) => {
                const allQuantities = { ...prev };
                warehouses.forEach(w => {
                    if (allQuantities[w.id] === undefined) {
                        allQuantities[w.id] = 0;
                    }
                });
                return allQuantities;
            });
            setSelectAll(true);
        }
    }, [selectAll, tempSelectedWarehouses.length, warehouses, reservedMap]);

    const handleApply = React.useCallback(() => {
        const result = buildWarehouseSelectionPayload(
            tempSelectedWarehouses,
            warehouseQuantities,
            warehousePrices,
            reservedMap,
            warehouses
        );
        if (onSelectWarehouseQuantities) {
            onSelectWarehouseQuantities(result);
        }
        navigation.goBack();
    }, [tempSelectedWarehouses, warehouseQuantities, warehousePrices, reservedMap, warehouses, onSelectWarehouseQuantities, navigation]);

    const handleCancel = React.useCallback(() => {
        navigation.goBack();
    }, [navigation]);

    const handleApplyCommonPrices = React.useCallback(() => {
        const warehousePriceNum = commonWarehousePrice.trim() ? parseFloat(commonWarehousePrice.replace(',', '.')) : null;

        if (warehousePriceNum !== null && !isNaN(warehousePriceNum) && warehousePriceNum > 0) {
            const newPrices = {};
            tempSelectedWarehouses.forEach(id => {
                newPrices[id] = warehousePriceNum;
            });
            setWarehousePrices(prev => ({ ...prev, ...newPrices }));
        } else if (commonWarehousePrice.trim() === '') {
            setWarehousePrices(prev => {
                const updated = { ...prev };
                tempSelectedWarehouses.forEach(id => {
                    updated[id] = null;
                });
                return updated;
            });
        }
    }, [commonWarehousePrice, tempSelectedWarehouses]);

    const selectedWarehousesData = useMemo(() => 
        tempSelectedWarehouses
            .map(id => warehouses.find(w => w.id === id))
            .filter(Boolean),
        [tempSelectedWarehouses, warehouses]
    );

    const renderWarehousesList = React.useCallback(() => (
        <>
            {filteredWarehouses.map((item) => {
                const isSelected = tempSelectedWarehouses.includes(item.id);
                return (
                    <TouchableOpacity
                        key={item.id.toString()}
                        style={[
                            styles.warehouseItem,
                            isSelected && styles.selectedItem
                        ]}
                        onPress={() => handleWarehouseToggle(item.id)}
                    >
                        <View style={styles.warehouseInfo}>
                            <Text style={[
                                styles.warehouseName,
                                isSelected && styles.selectedItemText
                            ]}>
                                {item.name}{item.isMain ? ' · главный' : ' · филиал'}
                            </Text>
                        </View>
                        <View style={styles.checkboxContainer}>
                            <View style={[styles.checkbox, isSelected && styles.checkboxSelected]}>
                                {isSelected && <Text style={styles.checkmark}>✓</Text>}
                            </View>
                        </View>
                    </TouchableOpacity>
                );
            })}
            {filteredWarehouses.length === 0 && (
                warehousesError && !loadingWarehouses ? (
                    <ErrorState
                        fill={false}
                        showStatusBar={false}
                        title="Не удалось загрузить склады"
                        error={warehousesError}
                        onRetry={() => loadWarehouses(true)}
                    />
                ) : (
                    <View style={styles.emptyContainer}>
                        <Text style={styles.emptyText}>
                            {loadingWarehouses ? 'Загрузка складов...' : searchText ? 'Склады не найдены' : 'Список складов пуст'}
                        </Text>
                    </View>
                )
            )}
        </>
    ), [filteredWarehouses, tempSelectedWarehouses, handleWarehouseToggle, loadingWarehouses, searchText, warehousesError, loadWarehouses]);

    return (
        <SafeAreaView style={styles.container} edges={['left', 'right']}>
            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.closeButton}
                    onPress={handleCancel}
                >
                    <Text style={styles.closeButtonText}>Отмена</Text>
                </TouchableOpacity>
                <Text style={styles.modalTitle}>Выберите склады и укажите количества</Text>
                <View style={styles.placeholder} />
            </View>

            <KeyboardAvoidingView
                style={styles.keyboardAvoidingView}
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
            >
                <ScrollView 
                    style={styles.scrollContent}
                    contentContainerStyle={styles.scrollContentContainer}
                    showsVerticalScrollIndicator={true}
                    keyboardShouldPersistTaps="handled"
                >
                <View style={styles.searchContainer}>
                    <TextInput
                        style={styles.searchInput}
                        placeholder="Поиск склада..."
                        value={searchText}
                        onChangeText={setSearchText}
                        placeholderTextColor={isDark ? colors.textTertiary : '#999'}
                    />
                </View>

                <TouchableOpacity
                    style={styles.selectAllContainer}
                    onPress={handleSelectAll}
                >
                    <Text style={styles.selectAllText}>
                        {selectAll ? 'Снять выделение' : 'Выбрать все'}
                    </Text>
                    <Switch
                        value={selectAll || (tempSelectedWarehouses.length === warehouses.length && warehouses.length > 0)}
                        onValueChange={handleSelectAll}
                    />
                </TouchableOpacity>

                {renderWarehousesList()}

                {selectedWarehousesData.length > 0 && canSetWarehousePrice && (
                    <View style={styles.commonPricesSection}>
                        <Text style={styles.commonPricesTitle}>Общая цена склада для выбранных:</Text>
                        <View style={styles.commonPricesRow}>
                            <View style={styles.commonPriceInputContainer}>
                                <Text style={styles.commonPriceLabel}>Цена склада (₽)</Text>
                                <TextInput
                                    style={styles.commonPriceInput}
                                    value={commonWarehousePrice}
                                    onChangeText={setCommonWarehousePrice}
                                    placeholder={basePrice ? basePrice.toString() : "Авто"}
                                    keyboardType="numeric"
                                    placeholderTextColor={isDark ? colors.textTertiary : '#999'}
                                />
                            </View>
                            <TouchableOpacity
                                style={styles.applyCommonPriceButton}
                                onPress={handleApplyCommonPrices}
                            >
                                <Text style={styles.applyCommonPriceButtonText}>Применить</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                )}

                {/* Секция для указания количеств и цен выбранных складов */}
                {selectedWarehousesData.length > 0 && (
                    <View style={styles.quantitiesSection}>
                        <Text style={styles.quantitiesTitle}>
                            {canSetWarehousePrice ? 'Укажите количество коробок и закупочную цену склада:' : 'Укажите количество коробок:'}
                        </Text>
                        <View style={styles.quantitiesList}>
                            {selectedWarehousesData.map(warehouse => {
                                const warehouseId = warehouse.id;
                                return (
                                    <WarehouseQuantityInput
                                        key={warehouseId}
                                        warehouse={warehouse}
                                        quantity={warehouseQuantities[warehouseId] || 0}
                                        warehousePrice={warehousePrices[warehouseId]}
                                        reserved={reservedMap[warehouseId] || 0}
                                        basePrice={basePrice}
                                        onQuantityChange={handleQuantityChange}
                                        onPriceChange={handlePriceChange}
                                        onRemove={handleRemoveWarehouse}
                                        canSetWarehousePrice={canSetWarehousePrice}
                                    />
                                );
                            })}
                        </View>
                    </View>
                )}

                {/* Отступ для кнопки */}
                <View style={styles.bottomSpacer} />
                </ScrollView>
            </KeyboardAvoidingView>

            <View style={styles.footer}>
                <TouchableOpacity
                    style={[styles.footerButton, styles.applyButton]}
                    onPress={handleApply}
                >
                    <Text style={styles.applyButtonText}>Применить</Text>
                </TouchableOpacity>
            </View>
        </SafeAreaView>
    );
};

export default WarehouseSelectionScreen;
