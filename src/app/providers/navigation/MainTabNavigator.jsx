import React, { useCallback } from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CustomTabBar, useTabBar } from '@widgets/navigation';
import { featureFlags } from '@shared/config/featureFlags';

const Tab = createBottomTabNavigator();

const MainTabNavigatorContent = ({
    MainStackScreen,
    SearchStackScreen,
    CartStackScreen,
    ChatStackScreen,
    ProfileStackScreen,
    CatalogScreen,
}) => {
    const { isTabBarVisible } = useTabBar();
    const insets = useSafeAreaInsets();
    const tabBarHeight = 80 + insets.bottom;
    const renderTabBar = useCallback((props) => <CustomTabBar {...props} />, []);

    const tabBarStyle = React.useMemo(() => {
        const baseStyle = {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'transparent',
            borderTopWidth: 0,
            elevation: 0,
            shadowOpacity: 0,
            zIndex: 100,
        };

        const style = isTabBarVisible ? {
            ...baseStyle,
            height: tabBarHeight,
        } : {
            ...baseStyle,
            height: 0,
            opacity: 0,
            overflow: 'hidden',
        };
        return style;
    }, [isTabBarVisible, tabBarHeight]);

    return (
        <Tab.Navigator
            id="MainTabs"
            screenOptions={() => ({
                headerShown: false,
                tabBarStyle: tabBarStyle,
                lazy: true,
                unmountOnBlur: false,
                freezeOnBlur: true,
                animationEnabled: false,
            })}
            sceneContainerStyle={isTabBarVisible ? { paddingBottom: tabBarHeight } : undefined}
            detachInactiveScreens={false}
            tabBar={renderTabBar}
            backBehavior="none"
        >
            <Tab.Screen name="MainTab" component={MainStackScreen} options={{ lazy: false }} />
            <Tab.Screen name="Search" component={SearchStackScreen} />
            <Tab.Screen name="Cart" component={CartStackScreen} />
            {featureFlags.chat && <Tab.Screen name="ChatList" component={ChatStackScreen} />}
            <Tab.Screen name="ProfileTab" component={ProfileStackScreen} />
            <Tab.Screen name="Catalog" component={CatalogScreen} options={{ tabBarVisible: false }} />
        </Tab.Navigator>
    );
};

export const MainTabNavigator = (props) => (
    <MainTabNavigatorContent {...props} />
);
