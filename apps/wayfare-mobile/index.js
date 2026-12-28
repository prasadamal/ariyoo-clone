// App entry: registers what Android can start without any screen (the home-screen widgets, a new position for a route or a
// live link), then starts the app (expo-router).
import { Platform } from 'react-native';

if (Platform.OS === 'android') {
  const { registerWidgetTaskHandler, registerWidgetConfigurationScreen } = require('react-native-android-widget');
  registerWidgetTaskHandler(require('./src/widgets/taskHandler').widgetTaskHandler);
  registerWidgetConfigurationScreen(require('./src/widgets/ConfigScreen').WidgetConfigScreen);
}

if (Platform.OS !== 'web') require('./src/lib/positionTask');

require('./src/lib/newestWindow').oneWindowAtATime();
require('expo-router/entry');
