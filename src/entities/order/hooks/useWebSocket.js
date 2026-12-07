import { useEffect, useRef, useCallback, useState } from 'react';
import { useAuth } from '@entities/auth/@x/order';
import { getBaseUrl } from '@shared/api/api';
import io from 'socket.io-client';
import { subscribeAppActivity } from '@shared/lib/appActivity';

export const useWebSocket = (onMessage, onError) => {
    const { currentUser } = useAuth();
    const socketRef = useRef(null);
    const reconnectTimeoutRef = useRef(null);
    const reconnectAttempts = useRef(0);
    const maxReconnectAttempts = 5;
    const isConnectingRef = useRef(false);
    const pausedForBackgroundRef = useRef(false);
    const [isConnected, setIsConnected] = useState(false);

    const onMessageRef = useRef(onMessage);
    const onErrorRef = useRef(onError);

    useEffect(() => {
        onMessageRef.current = onMessage;
        onErrorRef.current = onError;
    }, [onMessage, onError]);

    const clearReconnectTimer = useCallback(() => {
        if (reconnectTimeoutRef.current) {
            clearTimeout(reconnectTimeoutRef.current);
            reconnectTimeoutRef.current = null;
        }
    }, []);

    const connect = useCallback(async () => {
        if (!currentUser?.id) {
            if (__DEV__) {
                console.log('🔌 Orders WebSocket: No currentUser, skipping connection');
            }
            return;
        }

        if (pausedForBackgroundRef.current) {
            return;
        }

        if (isConnectingRef.current) {
            if (__DEV__) {
                console.log('🔌 Orders WebSocket: Already connecting, skipping...');
            }
            return;
        }

        if (socketRef.current?.connected) {
            if (__DEV__) {
                console.log('🔌 Orders WebSocket: Already connected');
            }
            return;
        }

        isConnectingRef.current = true;

        try {
            const { authService } = await import('@shared/api/api');
            const tokens = await authService.getStoredTokens();
            let token = tokens?.accessToken || null;
            const refreshToken = tokens?.refreshToken || null;

            // Без access token не создаём сокет — иначе connect → disconnect петля.
            if (!token) {
                if (__DEV__) {
                    console.warn('🔌 Orders WebSocket: No access token yet, skipping');
                }
                isConnectingRef.current = false;
                return;
            }

            if (refreshToken && !authService.isTokenValid(token)) {
                if (!authService.isTokenValid(refreshToken)) {
                    isConnectingRef.current = false;
                    return;
                }
                try {
                    const refreshed = await authService.refreshAccessToken();
                    if (!refreshed?.accessToken) {
                        isConnectingRef.current = false;
                        return;
                    }
                    token = refreshed.accessToken;
                } catch (refreshError) {
                    if (__DEV__) {
                        console.error('❌ Orders WebSocket: Error refreshing token:', refreshError?.message);
                    }
                    isConnectingRef.current = false;
                    return;
                }
            }

            if (socketRef.current) {
                socketRef.current.removeAllListeners();
                socketRef.current.disconnect();
                socketRef.current = null;
            }

            if (__DEV__) {
                console.log('🔌 Attempting to connect to Orders WebSocket:', {
                    baseUrl: getBaseUrl(),
                    hasToken: true,
                    tokenLength: token.length,
                    userId: currentUser.id,
                });
            }

            socketRef.current = io(getBaseUrl(), {
                path: '/ws/orders',
                auth: { token },
                query: { userId: currentUser.id },
                transports: ['websocket', 'polling'],
                timeout: 20000,
                forceNew: false,
                reconnection: true,
                reconnectionDelay: 1000,
                reconnectionDelayMax: 5000,
                reconnectionAttempts: 10,
                randomizationFactor: 0.5,
                upgrade: true,
                rememberUpgrade: true,
                pingTimeout: 60000,
                pingInterval: 25000,
            });

            socketRef.current.io.on('reconnect_attempt', async () => {
                try {
                    const currentTokens = await authService.getStoredTokens();
                    if (!currentTokens?.accessToken || !currentTokens?.refreshToken) {
                        return;
                    }
                    if (!authService.isTokenValid(currentTokens.accessToken)) {
                        const refreshed = await authService.refreshAccessToken();
                        if (refreshed?.accessToken && socketRef.current) {
                            socketRef.current.auth = { token: refreshed.accessToken };
                        }
                    }
                } catch (err) {
                    if (__DEV__) {
                        console.error('❌ Orders WebSocket: Error refreshing token on reconnect:', err?.message);
                    }
                }
            });

            socketRef.current.on('connect', () => {
                if (__DEV__) {
                    console.log('🔌 Orders WebSocket connected successfully');
                }
                reconnectAttempts.current = 0;
                isConnectingRef.current = false;
                setIsConnected(true);
            });

            socketRef.current.on('disconnect', (reason) => {
                if (__DEV__) {
                    console.log('🔌 Orders WebSocket disconnected:', reason);
                }
                setIsConnected(false);
                isConnectingRef.current = false;

                if (pausedForBackgroundRef.current || reason === 'io client disconnect') {
                    return;
                }

                const shouldReconnect = reason === 'io server disconnect'
                    || reason === 'ping timeout'
                    || reason === 'transport close'
                    || reason === 'transport error';

                if (shouldReconnect && reconnectAttempts.current < maxReconnectAttempts) {
                    reconnectAttempts.current += 1;
                    const delay = Math.min(1000 * (2 ** (reconnectAttempts.current - 1)), 10000);
                    clearReconnectTimer();
                    reconnectTimeoutRef.current = setTimeout(() => {
                        connect().catch(() => {});
                    }, delay);
                }
            });

            socketRef.current.on('connect_error', async (error) => {
                if (__DEV__) {
                    console.log('❌ Orders WebSocket connection error:', error?.message || error);
                }
                setIsConnected(false);
                isConnectingRef.current = false;

                const message = error?.message || '';
                const isAuthError = message.includes('jwt expired')
                    || message.includes('Token expired')
                    || message.includes('jwt invalid')
                    || message.includes('unauthorized');

                if (isAuthError) {
                    if (socketRef.current) {
                        socketRef.current.io.opts.reconnection = false;
                        socketRef.current.removeAllListeners();
                        socketRef.current.disconnect();
                        socketRef.current = null;
                    }

                    try {
                        const currentTokens = await authService.getStoredTokens();
                        if (!currentTokens?.refreshToken || !authService.isTokenValid(currentTokens.refreshToken)) {
                            return;
                        }
                        const refreshed = await authService.refreshAccessToken();
                        if (refreshed?.accessToken) {
                            reconnectAttempts.current = 0;
                            clearReconnectTimer();
                            reconnectTimeoutRef.current = setTimeout(() => {
                                connect().catch(() => {});
                            }, 1000);
                        }
                    } catch (refreshError) {
                        if (__DEV__) {
                            console.error('❌ Orders WebSocket: Error refreshing token:', refreshError?.message);
                        }
                    }
                }

                onErrorRef.current?.(error);
            });

            socketRef.current.on('order_update', (data) => {
                onMessageRef.current?.(data);
            });

            socketRef.current.on('orders_list_update', (data) => {
                onMessageRef.current?.(data);
            });
        } catch (error) {
            isConnectingRef.current = false;
            onErrorRef.current?.(error);
        }
    }, [clearReconnectTimer, currentUser?.id]);

    const disconnect = useCallback(() => {
        clearReconnectTimer();

        if (socketRef.current) {
            socketRef.current.removeAllListeners();
            socketRef.current.disconnect();
            socketRef.current = null;
        }

        reconnectAttempts.current = 0;
        isConnectingRef.current = false;
        setIsConnected(false);
    }, [clearReconnectTimer]);

    const sendMessage = useCallback((message) => {
        if (socketRef.current?.connected) {
            if (__DEV__) {
                console.log('📤 Sending WebSocket message:', message);
            }
            socketRef.current.emit('subscribe_orders', message);
            return true;
        }
        if (__DEV__) {
            console.warn('⚠️ WebSocket not connected, cannot send message');
        }
        return false;
    }, []);

    const connectRef = useRef(connect);
    connectRef.current = connect;

    const forceReconnect = useCallback(() => {
        if (__DEV__) {
            console.log('🔄 Force reconnecting WebSocket...');
        }
        clearReconnectTimer();
        if (socketRef.current) {
            socketRef.current.removeAllListeners();
            socketRef.current.disconnect();
            socketRef.current = null;
        }
        reconnectAttempts.current = 0;
        isConnectingRef.current = false;
        setIsConnected(false);
        reconnectTimeoutRef.current = setTimeout(() => {
            connectRef.current().catch(() => {});
        }, 1000);
    }, [clearReconnectTimer]);

    useEffect(() => {
        return subscribeAppActivity({
            onBackground: () => {
                pausedForBackgroundRef.current = true;
                clearReconnectTimer();
                if (socketRef.current) {
                    socketRef.current.io.opts.reconnection = false;
                    socketRef.current.removeAllListeners();
                    socketRef.current.disconnect();
                    socketRef.current = null;
                }
                isConnectingRef.current = false;
                setIsConnected(false);
            },
            onForeground: () => {
                pausedForBackgroundRef.current = false;
                reconnectAttempts.current = 0;
                if (currentUser?.id) {
                    connectRef.current().catch(() => {});
                }
            },
        });
    }, [clearReconnectTimer, currentUser?.id]);

    useEffect(() => {
        if (currentUser?.id) {
            connect().catch((error) => {
                if (__DEV__) {
                    console.error('❌ Ошибка подключения к WebSocket:', error);
                }
                onErrorRef.current?.(error);
            });
        }

        return () => {
            disconnect();
        };
    }, [currentUser?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- connect/disconnect стабильны по userId

    return {
        isConnected,
        sendMessage,
        disconnect,
        connect,
        forceReconnect,
    };
};
