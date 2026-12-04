import React, { memo, useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDispatch, useSelector } from 'react-redux';
import { ProductCard } from '@entities/product/ui/ProductCard';
import { MessageReactions } from '../ReactionPicker/MessageReactions';
import { selectIsProductDeleted, selectProductById, selectCurrentProduct } from '@entities/product/model/selectors';
import { fetchProductById } from '@entities/product/model/slice';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';
import { useMessageStyles, useMutedIconColor, IMAGE_GRID_WIDTH } from '../messageBubble.styles';
import { Avatar, StatusTicks, MessageTimeFooter, BubbleContainer } from './chrome';

export const ProductMessage = memo(({
    product,
    productId,
    isOwn,
    time,
    status,
    onOpenProduct,
    avatarUri,
    showAvatar,
    isSelectionMode,
    isSelected,
    isPressed = false,
    isContextMenuActive,
    hasContextMenu,
    canDelete,
    onToggleSelection,
    onLongPress,
    onPress,
    onAvatarPress,
    replyTo,
    onReplyPress,
    onReply,
    currentUserId,
    message,
    onAddReaction,
    showSenderName = false,
    senderName = null,
    senderId = null,
    senderNameColor = '#667781',
    onSenderNamePress = null,
    isForwarded = false
}) => {
    const styles = useMessageStyles();
    const {colors, isDark} = useTheme();
    const dispatch = useDispatch();
    // Проверяем, удален ли продукт
    const isProductDeleted = useSelector((state) => selectIsProductDeleted(state, productId));
    const cachedProduct = useSelector((state) =>
        productId ? selectProductById(state, productId) : null
    );
    const currentProduct = useSelector(selectCurrentProduct);
    const currentProductMatch = useMemo(() => {
        if (!currentProduct || !productId) return null;
        const currentId = Number(currentProduct.id);
        const targetId = Number(productId);
        return Number.isFinite(currentId) && Number.isFinite(targetId) && currentId === targetId
            ? currentProduct
            : null;
    }, [currentProduct, productId]);

    const resolvedProduct = useMemo(() => {
        const payload = product || {};
        const nested = payload?.product || payload?.productInfo || payload?.item || payload?.data?.product || {};
        const cached = cachedProduct || currentProductMatch || {};
        const merged = { ...cached, ...nested, ...payload };

        const images = Array.isArray(payload.images) && payload.images.length > 0
            ? payload.images
            : Array.isArray(nested.images) && nested.images.length > 0
                ? nested.images
                : Array.isArray(cached.images) && cached.images.length > 0
                    ? cached.images
                    : [];

        const image = payload.image || nested.image || cached.image || (images[0] ?? null);

        return {
            ...merged,
            images,
            image,
        };
    }, [product, cachedProduct, currentProductMatch]);

    const fetchAttemptedRef = useRef(false);

    useEffect(() => {
        fetchAttemptedRef.current = false;
    }, [productId]);

    useEffect(() => {
        if (!productId || fetchAttemptedRef.current) return;
        const hasImages = Array.isArray(resolvedProduct?.images) && resolvedProduct.images.length > 0;
        const hasImage = Boolean(resolvedProduct?.image);
        if (hasImages || hasImage) return;

        fetchAttemptedRef.current = true;
        dispatch(fetchProductById({ productId, force: true }));
    }, [dispatch, productId, resolvedProduct]);

    // Если продукт удален, показываем специальное сообщение
    if (isProductDeleted) {
        return (
            <>
                <BubbleContainer
                    isOwn={isOwn}
                    time={time}
                    status={status}
                    avatarUri={avatarUri}
                    showAvatar={showAvatar}
                    text={''}
                    hasImage={false}
                    isSelectionMode={isSelectionMode}
                    isSelected={isSelected}
                    isPressed={isPressed}
                    isContextMenuActive={isContextMenuActive}
                    canDelete={canDelete}
                    onToggleSelection={onToggleSelection}
                    onLongPress={onLongPress}
                    onPress={onPress}
                    onAvatarPress={onAvatarPress}
                    replyTo={replyTo}
                    onReplyPress={onReplyPress}
                    onReply={onReply}
                    currentUserId={currentUserId}
                    showSenderName={showSenderName}
                    senderName={senderName}
                    senderId={senderId}
                    senderNameColor={senderNameColor}
                    onSenderNamePress={onSenderNamePress}
                    isForwarded={isForwarded}
                >
                    <View style={styles.deletedProductContainer}>
                        <View style={styles.deletedProductIcon}>
                            <Ionicons name="ban" size={24} color={isDark ? colors.textTertiary : '#999'} />
                        </View>
                        <Text style={styles.deletedProductText}>
                            Товар удален
                        </Text>
                        {product?.name && (
                            <Text style={styles.deletedProductName} numberOfLines={2}>
                                {product.name}
                            </Text>
                        )}
                    </View>
                </BubbleContainer>
                {message?.reactions && message.reactions.length > 0 && (
                    <View style={[styles.reactionsWrapper, isOwn ? styles.reactionsWrapperOwn : styles.reactionsWrapperOther]}>
                        <MessageReactions
                            reactions={message.reactions}
                            currentUserId={currentUserId}
                            messageId={message.id}
                            onReactionPress={onAddReaction}
                            onReactionLongPress={onAddReaction}
                        />
                    </View>
                )}
            </>
        );
    }

    const itemsPerBox = Math.max(
      1,
      Number(resolvedProduct.itemsPerBox) || 1,
    );
    const pricePerItem = Number(
      resolvedProduct.pricePerItem ?? resolvedProduct.price,
    ) || 0;
    const explicitBoxPrice = Number(resolvedProduct.boxPrice);
    const boxPrice = Number.isFinite(explicitBoxPrice) && explicitBoxPrice > 0
      ? explicitBoxPrice
      : pricePerItem * itemsPerBox;

    const transformedProduct = {
        id: resolvedProduct.productId || resolvedProduct.id || productId,
        name: resolvedProduct.name,
        description: resolvedProduct.description,
        price: pricePerItem,
        images: resolvedProduct.images || [],
        image: resolvedProduct.image || (resolvedProduct.images?.[0] ?? null),
        stockQuantity: resolvedProduct.stockQuantity ?? 1,
        isActive: true,
        itemsPerBox,
        boxPrice,
        availableBoxes: resolvedProduct.availableBoxes ?? 1,
        pricePerItem,
        // В чате продажа коробками — показываем цену за коробку как основную
        preferBoxPrice: true,
    };

    return (
        <>
            <BubbleContainer
                isOwn={isOwn}
                time={time}
                status={status}
                avatarUri={avatarUri}
                showAvatar={showAvatar}
                text={''}
                hasImage={false}
                isSelectionMode={isSelectionMode}
                isSelected={isSelected}
                isPressed={isPressed}
                isContextMenuActive={isContextMenuActive}
                canDelete={canDelete}
                onToggleSelection={onToggleSelection}
                onLongPress={onLongPress}
                onPress={onPress}
                onAvatarPress={onAvatarPress}
                replyTo={replyTo}
                onReplyPress={onReplyPress}
                onReply={onReply}
                currentUserId={currentUserId}
                showSenderName={showSenderName}
                senderName={senderName}
                senderId={senderId}
                senderNameColor={senderNameColor}
                onSenderNamePress={onSenderNamePress}
                isForwarded={isForwarded}
            >
                <View style={styles.productCardContainer}>
                    <ProductCard
                        product={transformedProduct}
                        productId={productId}
                        onPress={() => {
                            // Если режим выбора активен, выделяем сообщение вместо открытия товара
                            if (isSelectionMode && onToggleSelection) {
                                onToggleSelection();
                            } else {
                                onOpenProduct?.(productId);
                            }
                        }}
                        width={250}
                        compact={true}
                        compactImageHeight={260}
                    />
                </View>
            </BubbleContainer>
            {message?.reactions && message.reactions.length > 0 && (
                <View style={[styles.reactionsWrapper, isOwn ? styles.reactionsWrapperOwn : styles.reactionsWrapperOther]}>
                    <MessageReactions
                        reactions={message.reactions}
                        currentUserId={currentUserId}
                        messageId={message.id}
                        onReactionPress={onAddReaction}
                        onReactionLongPress={onAddReaction}
                    />
                </View>
            )}
        </>
    );
});

