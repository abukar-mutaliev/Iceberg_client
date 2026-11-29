import 'react-native-gesture-handler';
import './src/polyfills/interactionManager';
import { registerRootComponent } from 'expo';

import App from "@app/App";

registerRootComponent(App);
