// App entry: registers the Android home-screen widgets, then starts the app (expo-router).
import { Platform } from 'react-native';

if (Platform.OS === 'android') {
  const { registerWidgetTaskHandler, registerWidgetConfigurationScreen } = require('react-native-android-widget');
  registerWidgetTaskHandler(require('./src/widgets/taskHandler').widgetTaskHandler);
  registerWidgetConfigurationScreen(require('./src/widgets/ConfigScreen').WidgetConfigScreen);
}

require('expo-router/entry');
