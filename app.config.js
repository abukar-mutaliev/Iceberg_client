const IS_DEV = process.env.APP_VARIANT === 'development';
const IS_PREVIEW = process.env.APP_VARIANT === 'preview' || process.env.APP_VARIANT === 'preview-debug' || process.env.EXPO_PUBLIC_BUILD_TYPE === 'preview';
const IS_PREVIEW_DEBUG = process.env.APP_VARIANT === 'preview-debug' || process.env.EXPO_PUBLIC_BUILD_TYPE === 'preview-debug';

export default {
    expo: {
        name: IS_DEV ? 'Iceberg (Dev)' : 'Iceberg',
        slug: 'iceberg',
        version: '2.0.2',
        scheme: 'iceberg',
        icon: './assets/notification-icon.png',
        userInterfaceStyle: 'automatic',
        splash: {
            image: './assets/logo/logo.png',
            resizeMode: 'contain',
            backgroundColor: '#ffffff',
        },
        platforms: ['ios', 'android'],
        assetBundlePatterns: ['**/*', 'src/assets/**/*', 'src/assets/images/**/*'],
        web: {
            favicon: './assets/icon.png',
            bundler: 'metro',
        },
        developmentClient: {
            silentLaunch: true,
        },
        plugins: [
            [
                'react-native-maps',
                {
                    iosGoogleMapsApiKey: 'AIzaSyDev-AMb24bvlQn3a-b4DGsItiYB6su6_E',
                    androidGoogleMapsApiKey: 'AIzaSyDev-AMb24bvlQn3a-b4DGsItiYB6su6_E',
                },
            ],
            'expo-font',
            'expo-image',
            [
                'expo-widgets',
                {
                    bundleIdentifier: 'com.abuingush.iceberg.widgets',
                    groupIdentifier: 'group.com.abuingush.iceberg',
                    enableAndroid: true,
                    widgets: [
                        {
                            name: 'StopsHomeWidget',
                            displayName: 'Остановки',
                            description: 'Сегодняшние остановки Iceberg в вашем районе',
                            ios: {
                                supportedFamilies: [
                                    'systemSmall',
                                    'systemMedium',
                                    'systemLarge',
                                    'systemExtraLarge',
                                ],
                                contentMarginsDisabled: true,
                                initialLayout: './src/features/homeScreenWidget/StopsHomeWidget.ios.jsx',
                            },
                            android: {
                                minWidth: 110,
                                minHeight: 110,
                                targetCellWidth: 4,
                                targetCellHeight: 2,
                                resizeMode: 'both',
                                initialLayout: './src/features/homeScreenWidget/StopsHomeWidget.android.jsx',
                            },
                        },
                    ],
                },
            ],
            'expo-asset',
            'expo-audio',
            'expo-video',
            [
                'expo-camera',
                {
                    cameraPermission: 'Приложению требуется доступ к камере для съемки фото и видео в чате.',
                    microphonePermission: 'Нужен доступ к микрофону для записи голосовых и видео сообщений в чате.',
                    recordAudioAndroid: true,
                },
            ],
            'expo-sharing',
            'expo-status-bar',
            'expo-sqlite',
            [
                'expo-location',
                {
                    locationWhenInUsePermission: 'Приложению требуется доступ к геолокации для определения вашего текущего местоположения на карте.',
                    locationAlwaysAndWhenInUsePermission: 'Приложению требуется доступ к геолокации для определения вашего текущего местоположения на карте.',
                },
            ],
            ...(IS_DEV || IS_PREVIEW ? ['expo-dev-client'] : []),
            './app.plugin.js',
            [
                'expo-build-properties',
                {
                    android: {
                        minSdkVersion: 24,
                        compileSdkVersion: 37,
                        kotlinVersion: '2.4.0',
                        targetSdkVersion: 36,
                        // Старый artifactory-external.vkpartner.ru больше не отдаёт ru.rustore.sdk:pushclient.
                        // rustore-exposed — актуальный репозиторий SDK, vkteam — tracer-manifest 1.0.1.
                        extraMavenRepos: [
                            'https://nexus-external.rustore.ru/repository/maven-rustore-exposed/',
                            'https://nexus-external.vkteam.ru/repository/maven/',
                        ],
                        usesCleartextTraffic: true,
                        networkSecurityConfig: './network_security_config.xml',
                        enableProguardInReleaseBuilds: true,
                        enableShrinkResourcesInReleaseBuilds: true,
                        extraProguardRules: `
# Prevent ClassCastException: MainApplication -> ReactApplication at startup (R8 release builds)
-keep interface com.facebook.react.ReactApplication { *; }
-keep class * implements com.facebook.react.ReactApplication { *; }
-keep class com.abuingush.iceberg.MainApplication { *; }
-keep class com.abuingush.iceberg.MainActivity { *; }
-keep class com.facebook.react.** { *; }
-keep class expo.modules.** { *; }
-keepattributes *Annotation*
                        `.trim(),
                        ...(IS_PREVIEW_DEBUG && {
                            enableHermes: true,
                            enableProfiling: true,
                        }),
                    },
                    ios: {
                        deploymentTarget: '16.4',
                        useFrameworks: 'dynamic',
                    },
                },
            ],
            [
                'expo-notifications',
                {
                    icon: './assets/notification-icon.png',
                    color: '#ffffff',
                    mode: 'production',
                },
            ],
            '@react-native-firebase/app',
            '@react-native-firebase/messaging',
        ],
        extra: {
            eas: {
                projectId: '934456aa-74ef-4c35-844b-aa0c0c2899f3',
            },
            apiUrl: 'это сделано на :5000',
            environment: IS_DEV ? 'development' : IS_PREVIEW ? 'preview' : 'production',
            googleMapsApiKey: 'AIzaSyDev-AMb24bvlQn3a-b4DGsItiYB6su6_E',
            yandexMapsApiKey: '17ee620d-aee1-482c-acc9-c7144fd46087',
            expoPushToken: true,
            rustoreProjectId: process.env.EXPO_PUBLIC_RUSTORE_PROJECT_ID || 'lTkNaNfvb3nRgzw9vqtltesSJyeNgaBH',
        },
        owner: 'abuingush',
        runtimeVersion: '2.0.0',
        updates: {
            enabled: true,
            fallbackToCacheTimeout: 0,
            url: 'https://u.expo.dev/934456aa-74ef-4c35-844b-aa0c0c2899f3',
        },
        android: {
            googleServicesFile: './google-services.json',
            package: 'com.abuingush.iceberg',
            versionCode: 63,
            versionName: '2.0.2',
            icon: './assets/icon.png',
            userInterfaceStyle: 'automatic',
            adaptiveIcon: {
                foregroundImage: './assets/icon.png',
                backgroundColor: '#E3F2FD',
            },
            softwareKeyboardLayoutMode: 'resize',
            config: {
                googleMaps: {
                    apiKey: 'AIzaSyDev-AMb24bvlQn3a-b4DGsItiYB6su6_E',
                },
                yandexMaps: {
                    apiKey: '17ee620d-aee1-482c-acc9-c7144fd46087',
                },
            },
            permissions: [
                'RECEIVE_BOOT_COMPLETED',
                'VIBRATE',
                'WAKE_LOCK',
                'RECORD_AUDIO',
                'CAMERA',
                'POST_NOTIFICATIONS',
                'INTERNET',
                'ACCESS_NETWORK_STATE',
                'com.google.android.gms.permission.AD_ID',
                'android.permission.RECEIVE_BOOT_COMPLETED',
                'android.permission.VIBRATE',
                'android.permission.WAKE_LOCK',
                'android.permission.RECORD_AUDIO',
                'android.permission.CAMERA',
                'android.permission.POST_NOTIFICATIONS',
                'android.permission.INTERNET',
                'android.permission.ACCESS_NETWORK_STATE',
            ],
            blockedPermissions: [
                'android.permission.READ_MEDIA_IMAGES',
                'android.permission.READ_MEDIA_VIDEO',
                'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
                'android.permission.READ_EXTERNAL_STORAGE',
                'android.permission.WRITE_EXTERNAL_STORAGE',
            ],
            intentFilters: [
                {
                    action: 'VIEW',
                    autoVerify: true,
                    data: [
                        {
                            scheme: 'iceberg',
                        },
                    ],
                    category: ['BROWSABLE', 'DEFAULT'],
                },
            ],
        },
        ios: {
            googleServicesFile: './GoogleService-Info.plist',
            deploymentTarget: '16.4',
            icon: './assets/icon.png',
            bundleIdentifier: 'com.abuingush.iceberg',
            buildNumber: '10',
            userInterfaceStyle: 'automatic',
            config: {
                yandexMapsApiKey: '17ee620d-aee1-482c-acc9-c7144fd46087',
            },
            infoPlist: {
                UIBackgroundModes: ['remote-notification'],
                CFBundleURLTypes: [
                    {
                        CFBundleURLName: 'iceberg',
                        CFBundleURLSchemes: ['iceberg'],
                    },
                ],
                NSAppTransportSecurity: {
                    NSAllowsArbitraryLoads: true,
                },
                NSLocationWhenInUseUsageDescription: 'Приложению требуется доступ к геолокации для определения вашего текущего местоположения на карте.',
                NSLocationAlwaysAndWhenInUseUsageDescription: 'Приложению требуется доступ к геолокации для определения вашего текущего местоположения на карте.',
                NSCameraUsageDescription: 'Приложению требуется доступ к камере для съемки фото и видео в чате.',
                NSPhotoLibraryUsageDescription: 'Приложению требуется доступ к вашим фото и видео для отправки в чате.',
                NSPhotoLibraryAddUsageDescription: 'Приложению требуется доступ для сохранения фотографий в вашу галерею.',
                NSMicrophoneUsageDescription: 'Нужен доступ к микрофону для записи голосовых и видео сообщений в чате.',
                NSContactsUsageDescription: 'Нужен доступ к контактам, чтобы выбирать и отправлять контакты в чате и приглашать друзей.',
                LSApplicationQueriesSchemes: ['whatsapp'],
            },
        },
    },
};