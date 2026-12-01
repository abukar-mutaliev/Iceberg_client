import 'react-native-gesture-handler';
import './src/polyfills/interactionManager';
import './src/shared/services/chatNotificationActions';
import { registerRootComponent } from 'expo';

import App from "@app/App";

registerRootComponent(App);
