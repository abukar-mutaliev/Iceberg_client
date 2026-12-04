import React, { memo, useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDispatch, useSelector } from 'react-redux';
import { MessageReactions } from '../ReactionPicker/MessageReactions';
import ChatApi from '@entities/chat/api/chatApi';
import { updatePollInMessage } from '@entities/chat/model/slice';
import { useMessageStyles, useMutedIconColor, IMAGE_GRID_WIDTH } from '../messageBubble.styles';
import { Avatar, StatusTicks, MessageTimeFooter, BubbleContainer } from './chrome';

export const PollMessage = memo(({
    message,
    isOwn,
    time,
    status,
    avatarUri,
    showAvatar,
    isSelectionMode,
    isSelected,
    isContextMenuActive,
    hasContextMenu,
    canDelete,
    onToggleSelection,
    onLongPress,
    onAvatarPress,
    currentUserId,
    replyTo,
    onReplyPress,
    onReply,
    onAddReaction,
    showSenderName = false,
    senderName = null,
    senderId = null,
    senderNameColor = '#667781',
    onSenderNamePress = null,
    isForwarded = false
}) => {
    const styles = useMessageStyles();
    const mutedIconColor = useMutedIconColor();
    const dispatch = useDispatch();
    const resolvedRoomId = useSelector((state) => {
        const directRoomId = message?.roomId || message?.chatRoomId || message?.room?.id;
        if (directRoomId) return directRoomId;
        const allBuckets = state.chat?.messages || {};
        const foundRoomId = Object.keys(allBuckets).find((roomId) => allBuckets?.[roomId]?.byId?.[message?.id]);
        return foundRoomId || null;
    });
    const [poll, setPoll] = useState(message.poll || null);
    const [isVoting, setIsVoting] = useState(false);

    useEffect(() => {
        if (message.poll) {
            setPoll(message.poll);
        }
    }, [message.poll]);
    
    useEffect(() => {
        if (message.poll) {
            const currentPollId = poll?.id;
            const messagePollId = message.poll.id;
            
            if (!poll || 
                messagePollId === currentPollId || 
                (currentPollId && typeof currentPollId === 'string' && currentPollId.startsWith('temp_')) ||
                (messagePollId && typeof messagePollId === 'number' && currentPollId !== messagePollId)) {
                setPoll(message.poll);
            }
        }
    }, [message]);

    const handleVote = useCallback(async (optionId) => {
        if (!poll || isVoting) return;

        const pollId = poll.id;
        if (!pollId || typeof pollId === 'string' && pollId.startsWith('temp_')) {
            return;
        }

        setIsVoting(true);
        try {
            const currentVotedOptionIds = poll.options
                ?.filter(opt => opt.votes?.some(vote => vote.userId === currentUserId))
                .map(opt => opt.id) || [];
            
            let newOptionIds = [];
            if (poll.allowMultiple) {
                if (currentVotedOptionIds.includes(optionId)) {
                    setIsVoting(false);
                    return;
                } else {
                    newOptionIds = [...currentVotedOptionIds, optionId];
                }
            } else {
                if (currentVotedOptionIds.length > 0) {
                    setIsVoting(false);
                    return;
                } else {
                    newOptionIds = [optionId];
                }
            }

            const result = await ChatApi.votePoll(pollId, newOptionIds);
            
            let updatedPoll = null;
            
            if (result?.data?.data?.poll) {
                updatedPoll = result.data.data.poll;
            } else if (result?.data?.poll) {
                updatedPoll = result.data.poll;
            } else if (result?.poll) {
                updatedPoll = result.poll;
            } else if (result?.data?.data && result.data.data.options) {
                updatedPoll = result.data.data;
            }
            
            if (updatedPoll && updatedPoll.options) {
                setPoll(updatedPoll);
                if (resolvedRoomId && message?.id) {
                    dispatch(updatePollInMessage({
                        messageId: message.id,
                        roomId: resolvedRoomId,
                        poll: updatedPoll,
                    }));
                }
            } else {
                if (message.poll && message.poll.id && typeof message.poll.id === 'number') {
                    setPoll(message.poll);
                }
            }
        } catch (error) {
            console.error('Ошибка голосования:', error);
        } finally {
            setIsVoting(false);
        }
    }, [dispatch, poll, isVoting, currentUserId, message, resolvedRoomId]);

    if (!poll) {
        return (
            <BubbleContainer
                isOwn={isOwn}
                time={time}
                status={status}
                avatarUri={avatarUri}
                showAvatar={showAvatar}
                text={message.content || 'Опрос'}
                hasImage={false}
                isSelectionMode={isSelectionMode}
                isSelected={isSelected}
                isContextMenuActive={isContextMenuActive}
                canDelete={canDelete}
                onToggleSelection={onToggleSelection}
                onLongPress={onLongPress}
                onAvatarPress={onAvatarPress}
                replyTo={replyTo}
                onReplyPress={onReplyPress}
                onReply={onReply}
                isForwarded={isForwarded}
            >
                <Text style={styles.messageText}>Опрос недоступен</Text>
            </BubbleContainer>
        );
    }

    const totalVotes = poll.options?.reduce((sum, opt) => sum + (opt.votes?.length || 0), 0) || 0;
    const userVotedOptions = poll.options?.filter(opt => 
        opt.votes?.some(vote => vote.userId === currentUserId)
    ) || [];
    const hasVoted = userVotedOptions.length > 0;

    return (
        <>
            <BubbleContainer
                isOwn={isOwn}
                time={time}
                status={status}
                avatarUri={avatarUri}
                showAvatar={showAvatar}
                text={poll.question}
                hasImage={false}
                isSelectionMode={isSelectionMode}
                isSelected={isSelected}
                isContextMenuActive={isContextMenuActive}
                hasContextMenu={hasContextMenu}
                canDelete={canDelete}
                onToggleSelection={onToggleSelection}
                onLongPress={onLongPress}
                onAvatarPress={onAvatarPress}
                replyTo={replyTo}
                onReplyPress={onReplyPress}
                onReply={onReply}
                showSenderName={showSenderName}
                senderName={senderName}
                senderId={senderId}
                senderNameColor={senderNameColor}
                onSenderNamePress={onSenderNamePress}
                isForwarded={isForwarded}
            >
                <View style={styles.pollContainer}>
                    <Text style={styles.pollQuestion}>{poll.question}</Text>
                    
                    <View style={styles.pollHeader}>
                        <Ionicons name="chatbubbles" size={16} color={mutedIconColor} style={styles.pollHeaderIcon} />
                        <Text style={styles.pollHeaderText}>
                            {poll.allowMultiple ? 'Выберите один или несколько вариантов' : 'Выберите один вариант'}
                        </Text>
                    </View>

                    {poll.options?.map((option, index) => {
                        const voteCount = option.votes?.length || 0;
                        const percentage = totalVotes > 0 ? (voteCount / totalVotes) * 100 : 0;
                        const isVoted = userVotedOptions.some(vo => vo.id === option.id);
                        const canVote = !hasVoted || (poll.allowMultiple && !isVoted);

                        return (
                            <TouchableOpacity
                                key={option.id || index}
                                style={[
                                    styles.pollOption,
                                    isVoted && styles.pollOptionVoted,
                                    !canVote && styles.pollOptionDisabled
                                ]}
                                onPress={() => canVote && handleVote(option.id)}
                                disabled={!canVote || isVoting}
                                activeOpacity={canVote ? 0.7 : 1}
                            >
                                {hasVoted && isVoted && (
                                    <View style={styles.pollOptionLeftBar} />
                                )}
                                
                                <View style={styles.pollOptionRow}>
                                    <View style={[
                                        styles.pollOptionRadio,
                                        isVoted && styles.pollOptionRadioVoted
                                    ]}>
                                        {isVoted && (
                                            <Ionicons name="checkmark" size={14} color="#fff" />
                                        )}
                                    </View>
                                    
                                    <View style={styles.pollOptionContent}>
                                        <Text style={[
                                            styles.pollOptionText,
                                            isVoted && styles.pollOptionTextVoted
                                        ]}>
                                            {option.text}
                                        </Text>
                                        {hasVoted && (
                                            <Text style={[
                                                styles.pollOptionVoteCount,
                                                isVoted && styles.pollOptionVoteCountVoted
                                            ]}>
                                                {percentage.toFixed(0)}%
                                            </Text>
                                        )}
                                    </View>
                                </View>
                            </TouchableOpacity>
                        );
                    })}
                    
                    {totalVotes > 0 && (
                        <View style={styles.pollFooter}>
                            <Ionicons name="person" size={12} color={mutedIconColor} />
                            <Text style={styles.pollFooterText}>
                                {totalVotes} {totalVotes === 1 ? 'голос' : totalVotes < 5 ? 'голоса' : 'голосов'}
                            </Text>
                        </View>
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
});

// ============= КОМПОНЕНТ КОНТЕЙНЕРА ПУЗЫРЯ =============

