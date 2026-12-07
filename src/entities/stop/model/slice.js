import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { stopApi } from '../api/stopApi';
import { ensureJpegUploadFile } from '@shared/api/formDataFile';

const appendStopPhoto = async (formData, photo) => {
    if (!(photo instanceof Object) || !photo.uri) return;
    const prepared = await ensureJpegUploadFile({
        uri: photo.uri,
        name: photo.name || photo.fileName,
        type: photo.type || photo.mimeType,
    });
    formData.append('photo', {
        uri: prepared.uri,
        name: prepared.name || 'photo.jpg',
        type: prepared.type || 'image/jpeg',
    });
};
import { driverApi } from "@entities/driver/@x/stop";

const initialState = {
    stops: [],
    driverStops: [],
    currentStop: null,
    loading: false,
    error: null,
    lastFetchTime: null,
    selectedDistrict: null,
};

// Время жизни кэша (5 минут)
const CACHE_EXPIRY_TIME = 5 * 60 * 1000;

// Проверка валидности кэша
const isCacheValid = (lastFetchTime) => {
    return lastFetchTime && Date.now() - lastFetchTime < CACHE_EXPIRY_TIME;
};

// Обработчик ошибок для более дружественных сообщений
const handleError = (error) => {
    const isAxiosError =
        error &&
        typeof error === 'object' &&
        (error.isAxiosError === true || error.name === 'AxiosError');

    // Если ошибка уже является объектом с данными (после createProtectedRequest)
    // createProtectedRequest выбрасывает error.response?.data || error
    if (error && typeof error === 'object' && !error.response) {
        if (isAxiosError) {
            if (error.code === 'ECONNABORTED') {
                return 'Превышено время ожидания. Проверьте подключение к сети.';
            }
            return 'Ошибка сети. Проверьте подключение.';
        }
        // Проверяем, есть ли массив ошибок
        if (error.errors && Array.isArray(error.errors)) {
            return {
                status: error.status || 'error',
                message: error.message || 'Произошла ошибка',
                errors: error.errors,
                code: error.code || 400
            };
        }

        // Объект ошибки API (не Axios) — только сериализуемые поля
        if (error.status || error.message) {
            return {
                status: error.status || 'error',
                message:
                    typeof error.message === 'string'
                        ? error.message
                        : 'Произошла ошибка',
                code: error.code ?? error.status ?? 400
            };
        }
    }
    
    // Если это стандартная axios ошибка с response
    if (error.code === 'ECONNABORTED') {
        return 'Превышено время ожидания. Проверьте подключение к сети.';
    }
    
    if (!error.response) {
        return 'Ошибка сети. Проверьте подключение.';
    }
    
    const responseData = error.response?.data;
    
    // Если есть массив ошибок, возвращаем полную структуру (независимо от status)
    if (responseData?.errors && Array.isArray(responseData.errors)) {
        return {
            status: responseData.status || 'error',
            message: responseData.message || 'Произошла ошибка',
            errors: responseData.errors,
            code: error.response?.status || responseData.code
        };
    }
    
    // Если это объект с ошибкой, возвращаем его полностью
    if (responseData && typeof responseData === 'object' && responseData.status) {
        return responseData;
    }
    
    // Иначе возвращаем строку с сообщением
    return responseData?.message || 'Произошла ошибка';
};

export const fetchAllStops = createAsyncThunk(
    'stop/fetchAllStops',
    async (districtId = null, { rejectWithValue, getState }) => {
        try {
            const state = getState();

            if (
                isCacheValid(state.stop.lastFetchTime) &&
                state.stop.stops.length > 0 &&
                state.stop.selectedDistrict === districtId
            ) {
                return {
                    data: state.stop.stops,
                    fromCache: true,
                    selectedDistrict: districtId
                };
            }

            const params = {};
            if (districtId) {
                params.districtId = districtId;
            }

            const userRole = state.auth?.user?.role;
            const shouldUseAdminEndpoint = userRole === 'ADMIN' || userRole === 'EMPLOYEE';
            const response = shouldUseAdminEndpoint
                ? await stopApi.getAllStopsAdmin(params)
                : await stopApi.getAllStops(params);
            const responseData = response?.data ?? response;

            return {
                data: responseData.status === 'success' ? responseData.data : responseData,
                fromCache: false,
                selectedDistrict: districtId
            };
        } catch (error) {
            console.error('Ошибка получения списка остановок:', error);
            return rejectWithValue(handleError(error));
        }
    }
);

export const fetchDriverStops = createAsyncThunk(
    'stop/fetchDriverStops',
    async (driverId = null, { rejectWithValue }) => {
        try {
            const response = await driverApi.getDriverStops(driverId);
            return response.data.status === 'success' ? response.data.data : response.data;
        } catch (error) {
            console.error('Ошибка запроса остановок водителя:', error);
            return rejectWithValue(handleError(error));
        }
    }
);

export const createStop = createAsyncThunk(
    'stop/createStop',
    async (stopData, { rejectWithValue, dispatch }) => {
        try {
            const formData = new FormData();
            
            // Извлекаем onRetry callback если есть
            const onRetryCallback = stopData.onRetry;
            const actualStopData = { ...stopData };
            delete actualStopData.onRetry;

            // Добавляем данные остановки в FormData
            for (const [key, value] of Object.entries(actualStopData)) {
                if (key !== 'photo' && value !== null && value !== undefined) {
                    // Если это массив products, преобразуем в JSON строку
                    if (key === 'products' && Array.isArray(value)) {
                        formData.append(key, JSON.stringify(value));
                    } else if (key === 'schedule' && typeof value === 'object') {
                        formData.append(key, JSON.stringify(value));
                    } else {
                        formData.append(key, value);
                    }
                }
            }

            // Если есть фото, добавляем его
            await appendStopPhoto(formData, actualStopData.photo);

            const response = await stopApi.createStop(formData, onRetryCallback);
            return response.data.status === 'success' ? response.data.data : response.data;
        } catch (error) {
            console.error('Ошибка создания остановки:', error);
            return rejectWithValue(handleError(error));
        }
    }
);

export const updateStop = createAsyncThunk(
    'stop/updateStop',
    async ({ stopId, stopData, silent = false }, { rejectWithValue }) => {
        try {
            let formData = stopData;

            if (!(stopData instanceof FormData)) {
                formData = new FormData();

                for (const [key, value] of Object.entries(stopData)) {
                    if (key !== 'photo' && value !== null && value !== undefined) {
                        if (key === 'mapLocation') {
                            // Import the normalizeCoordinates helper
                            const { normalizeCoordinates } = require('@/shared/lib/coordinatesHelper');
                            const normalizedCoords = normalizeCoordinates(value);
                            if (normalizedCoords) {
                                formData.append(key, normalizedCoords);
                            } else {
                                formData.append(key, value);
                            }
                        } else if (key === 'products' && Array.isArray(value)) {
                            // Если это массив products, преобразуем в JSON строку
                            formData.append(key, JSON.stringify(value));
                        } else if (key === 'schedule' && typeof value === 'object') {
                            formData.append(key, JSON.stringify(value));
                        } else {
                            formData.append(key, value);
                        }
                    }
                }

                await appendStopPhoto(formData, stopData.photo);
            }

            const response = await stopApi.updateStop(stopId, formData);
            return response.data.status === 'success' ? response.data.data : response.data;
        } catch (error) {
            console.error('Ошибка обновления остановки:', error);
            return rejectWithValue(handleError(error));
        }
    }
);

export const deleteStop = createAsyncThunk(
    'stop/deleteStop',
    async (stopId, { rejectWithValue }) => {
        try {
            await stopApi.deleteStop(stopId);
            return stopId;
        } catch (error) {
            console.error('Ошибка удаления остановки:', error);
            return rejectWithValue(handleError(error));
        }
    }
);

export const activateStop = createAsyncThunk(
    'stop/activateStop',
    async (stopId, { rejectWithValue }) => {
        try {
            const response = await stopApi.activateStop(stopId);
            return response.data.status === 'success' ? response.data.data : response.data;
        } catch (error) {
            console.error('Ошибка активации остановки:', error);
            return rejectWithValue(handleError(error));
        }
    }
);

export const skipStop = createAsyncThunk(
    'stop/skipStop',
    async ({ stopId, reason = null }, { rejectWithValue }) => {
        try {
            const response = await stopApi.skipStop(stopId, reason);
            return response.data.status === 'success' ? response.data.data : response.data;
        } catch (error) {
            console.error('Ошибка пропуска остановки:', error);
            return rejectWithValue(handleError(error));
        }
    }
);

export const completeStop = createAsyncThunk(
    'stop/completeStop',
    async (stopId, { rejectWithValue }) => {
        try {
            const response = await stopApi.completeStop(stopId);
            return response.data.status === 'success' ? response.data.data : response.data;
        } catch (error) {
            console.error('Ошибка завершения остановки:', error);
            return rejectWithValue(handleError(error));
        }
    }
);

export const cancelStop = createAsyncThunk(
    'stop/cancelStop',
    async ({ stopId, reason = null }, { rejectWithValue }) => {
        try {
            const response = await stopApi.cancelStop(stopId, reason);
            return response.data.status === 'success' ? response.data.data : response.data;
        } catch (error) {
            console.error('Ошибка отмены остановки:', error);
            return rejectWithValue(handleError(error));
        }
    }
);

export const filterStopsByDistrict = createAsyncThunk(
    'stop/filterStopsByDistrict',
    async (districtId, { rejectWithValue, getState }) => {
        try {
            const state = getState();

            if (state.stop.stops.length > 0) {
                const filteredStops = districtId
                    ? state.stop.stops.filter(stop => stop.districtId === parseInt(districtId))
                    : state.stop.stops;

                return {
                    data: filteredStops,
                    fromCache: true,
                    selectedDistrict: districtId
                };
            }

            const params = districtId ? { districtId } : {};
            const response = await stopApi.getAllStops(params);

            return {
                data: response.data.status === 'success' ? response.data.data : response.data,
                fromCache: false,
                selectedDistrict: districtId
            };
        } catch (error) {
            console.error('Ошибка фильтрации остановок по району:', error);
            return rejectWithValue(handleError(error));
        }
    }
);

const stopSlice = createSlice({
    name: 'stop',
    initialState,
    reducers: {
        clearStopCache: (state) => {
            state.lastFetchTime = null;
        },
        clearStopError: (state) => {
            state.error = null;
        },
        setCurrentStop: (state, action) => {
            state.currentStop = action.payload;
        },
        patchStopTimes: (state, action) => {
            const { stopId, startTime, endTime, status } = action.payload;
            const id = Number(stopId);

            if (!Number.isFinite(id)) {
                return;
            }

            const index = state.stops.findIndex(stop => stop.id === id);
            if (index !== -1) {
                state.stops[index] = {
                    ...state.stops[index],
                    ...(startTime !== undefined ? { startTime } : {}),
                    ...(endTime !== undefined ? { endTime } : {}),
                    ...(status !== undefined ? { status } : {}),
                };
            }

            if (state.currentStop?.id === id) {
                state.currentStop = {
                    ...state.currentStop,
                    ...(startTime !== undefined ? { startTime } : {}),
                    ...(endTime !== undefined ? { endTime } : {}),
                    ...(status !== undefined ? { status } : {}),
                };
            }
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(fetchAllStops.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(fetchAllStops.fulfilled, (state, action) => {
                state.loading = false;
                if (!action.payload.fromCache) {
                    state.stops = action.payload.data;
                    state.lastFetchTime = Date.now();
                    state.selectedDistrict = action.payload.selectedDistrict;
                }
            })
            .addCase(fetchAllStops.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload;
            })

            .addCase(fetchDriverStops.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(fetchDriverStops.fulfilled, (state, action) => {
                state.loading = false;
                const driverStops = Array.isArray(action.payload) ? action.payload : [];
                state.driverStops = driverStops;

                if (state.stops.length === 0) {
                    state.stops = driverStops;
                    return;
                }

                const driverStopsById = new Map(
                    driverStops
                        .filter(stop => stop && stop.id !== undefined && stop.id !== null)
                        .map(stop => [Number(stop.id), stop])
                );

                state.stops = state.stops.map(stop => {
                    const driverStop = driverStopsById.get(Number(stop.id));
                    if (!driverStop) {
                        return stop;
                    }
                    return {
                        ...stop,
                        ...driverStop,
                        products: driverStop.products !== undefined ? driverStop.products : stop.products
                    };
                });
            })
            .addCase(fetchDriverStops.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload;
            })

            .addCase(createStop.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(createStop.fulfilled, (state, action) => {
                state.loading = false;
                state.stops.unshift(action.payload);
                state.lastFetchTime = null;
            })
            .addCase(createStop.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload;
            })

            .addCase(updateStop.pending, (state, action) => {
                if (!action.meta?.arg?.silent) {
                    state.loading = true;
                }
                state.error = null;
            })
            .addCase(updateStop.fulfilled, (state, action) => {
                if (!action.meta?.arg?.silent) {
                    state.loading = false;
                }
                const index = state.stops.findIndex(stop => stop.id === action.payload.id);
                if (index !== -1) {
                    // Сохраняем текущие координаты для логирования
                    const oldLocation = state.stops[index].mapLocation;
                    const newLocation = action.payload.mapLocation;
                    
                    // Обновляем остановку в массиве (включая товары если они есть в ответе)
                    state.stops[index] = {
                        ...state.stops[index],
                        ...action.payload,
                        // Убеждаемся, что товары обновляются если они есть в ответе
                        products: action.payload.products !== undefined 
                            ? action.payload.products 
                            : state.stops[index].products
                    };
                    
                    // Для обработки случая, когда координаты изменились
                    if (oldLocation !== newLocation) {
                        console.log('Координаты остановки изменились:', {
                            stopId: action.payload.id,
                            oldLocation,
                            newLocation
                        });
                    }
                    
                    // Обновляем текущую остановку, если она выбрана
                    if (state.currentStop && state.currentStop.id === action.payload.id) {
                        state.currentStop = {
                            ...state.currentStop,
                            ...action.payload,
                            // Убеждаемся, что товары обновляются если они есть в ответе
                            products: action.payload.products !== undefined 
                                ? action.payload.products 
                                : state.currentStop.products
                        };
                    }
                } else {
                    // Если остановка не найдена в списке, добавляем её
                    state.stops.push(action.payload);
                }
                state.lastFetchTime = null;
            })
            .addCase(updateStop.rejected, (state, action) => {
                if (!action.meta?.arg?.silent) {
                    state.loading = false;
                }
                state.error = action.payload;
            })

            .addCase(deleteStop.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(deleteStop.fulfilled, (state, action) => {
                state.loading = false;
                state.stops = state.stops.filter(stop => stop.id !== action.payload);
                state.lastFetchTime = null;
            })
            .addCase(deleteStop.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload;
            })
            .addCase(activateStop.fulfilled, (state, action) => {
                const result = action.payload;
                if (!result?.stopId) return;
                const stopId = Number(result.stopId);
                if (!Number.isFinite(stopId)) return;
                state.stops = state.stops.map(stop =>
                    stop.id === stopId ? { ...stop, status: 'ACTIVE' } : stop
                );
                if (state.currentStop?.id === stopId) {
                    state.currentStop = { ...state.currentStop, status: 'ACTIVE' };
                }
            })
            .addCase(skipStop.fulfilled, (state, action) => {
                const result = action.payload;
                const stopId = Number(result?.stopId ?? result?.stop?.id);
                if (!Number.isFinite(stopId)) return;

                if (result?.stop) {
                    state.stops = state.stops.map(stop =>
                        stop.id === stopId ? { ...stop, ...result.stop } : stop
                    );
                    if (state.currentStop?.id === stopId) {
                        state.currentStop = { ...state.currentStop, ...result.stop };
                    }
                } else {
                    state.stops = state.stops.map(stop =>
                        stop.id === stopId ? { ...stop, status: 'SKIPPED' } : stop
                    );
                    if (state.currentStop?.id === stopId) {
                        state.currentStop = { ...state.currentStop, status: 'SKIPPED' };
                    }
                }
            })
            .addCase(completeStop.fulfilled, (state, action) => {
                const result = action.payload;
                if (!result?.stopId) return;
                const stopId = Number(result.stopId);
                if (!Number.isFinite(stopId)) return;
                state.stops = state.stops.map(stop =>
                    stop.id === stopId ? { ...stop, status: 'COMPLETED' } : stop
                );
                if (state.currentStop?.id === stopId) {
                    state.currentStop = { ...state.currentStop, status: 'COMPLETED' };
                }
            })
            .addCase(cancelStop.fulfilled, (state, action) => {
                const result = action.payload;
                if (!result?.stopId) return;
                const stopId = Number(result.stopId);
                if (!Number.isFinite(stopId)) return;
                state.stops = state.stops.map(stop =>
                    stop.id === stopId ? { ...stop, status: 'CANCELLED' } : stop
                );
                if (state.currentStop?.id === stopId) {
                    state.currentStop = { ...state.currentStop, status: 'CANCELLED' };
                }
            })

            .addCase(filterStopsByDistrict.fulfilled, (state, action) => {
                state.loading = false;
                state.stops = action.payload.data;
                state.selectedDistrict = action.payload.selectedDistrict;
            });
    },
});

export const {
    clearStopCache,
    clearStopError,
    setCurrentStop,
    patchStopTimes,
} = stopSlice.actions;

export default stopSlice.reducer;