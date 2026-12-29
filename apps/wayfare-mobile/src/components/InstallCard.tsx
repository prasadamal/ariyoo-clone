import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { Button, IconButton, Text } from 'react-native-paper';
import { promptInstall, useInstallHelp } from '../lib/installApp';
import { useAppTheme } from '../theme';
import { Icon } from '../ui/Icon';

const PUT_AWAY = 'wayfare_install_card_v1';

const STEPS = {
  iphone: [
    { icon: 'export-variant', text: 'Tap Share. In Safari it’s in the toolbar or under ⋯.' },
    { icon: 'plus-box-outline', text: 'Choose Add to Home Screen, then Add.' },
  ],
  'iphone-other-browser': [
    { icon: 'apple-safari', text: 'Open this page in Safari (in the ⋯ menu).' },
    { icon: 'export-variant', text: 'Tap Share, then Add to Home Screen.' },
  ],
  android: [
    { icon: 'dots-vertical', text: 'Open your browser’s menu.' },
    { icon: 'cellphone-arrow-down', text: 'Tap Add to Home screen or Install app.' },
  ],
} as const;

/**
 * Browser only: how to put Wayfare on the Home Screen. On sign-in, because an iPhone gives the Home Screen app a storage
 * of its own: a journal begun in Safari isn't in it until it has been backed up. Later in Settings, where it also says
 * that. Nothing in the phone app, and nothing once it is on the Home Screen.
 */
export function InstallCard({ place }: { place: 'login' | 'settings' }) {
  const { colors, dark } = useAppTheme();
  const help = useInstallHelp();
  const [putAway, setPutAway] = useState(place === 'login');
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (help && place === 'login') void AsyncStorage.getItem(PUT_AWAY).then(v => setPutAway(v === 'yes'), () => undefined);
  }, [help, place]);
  if (!help || putAway) return null;
  const iphone = help === 'iphone' || help === 'iphone-other-browser';
  return (
    <View style={{ marginTop: 20, padding: 16, gap: 12, borderRadius: 22, backgroundColor: colors.surfaceVariant }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <Image source={require('../../assets/logo-mark.png')} style={{ width: 46, height: 26, marginTop: 4, ...(dark ? { tintColor: colors.primary } : null) }} resizeMode="contain" accessible={false} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', fontSize: 15 }}>Put Wayfare on your Home Screen</Text>
          <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 2 }}>
            {place === 'login'
              ? 'It opens full screen like an app and keeps your journal safe there. Best done before you sign in.'
              : iphone
                ? 'It opens full screen like an app. It starts with an empty journal there: turn on cloud backup here first, then sign in there and everything comes back.'
                : 'It opens full screen like an app, with the same journal.'}
          </Text>
        </View>
        {place === 'login' ? (
          <IconButton
            icon="close"
            size={18}
            style={{ margin: -4 }}
            accessibilityLabel="Not now"
            onPress={() => {
              setPutAway(true);
              void AsyncStorage.setItem(PUT_AWAY, 'yes').catch(() => undefined);
            }}
          />
        ) : null}
      </View>
      {help === 'prompt' ? (
        <Button
          mode="contained"
          icon="cellphone-arrow-down"
          loading={asking}
          disabled={asking}
          onPress={async () => {
            setAsking(true);
            await promptInstall();
            setAsking(false);
          }}
        >
          Add to Home Screen
        </Button>
      ) : (
        STEPS[help].map((step, i) => (
          <View key={step.text} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary }}>
              <Text style={{ color: colors.onPrimary, fontSize: 12, fontWeight: '700' }}>{i + 1}</Text>
            </View>
            <Text style={{ flex: 1, fontSize: 14 }}>{step.text}</Text>
            <Icon name={step.icon} size={20} color={colors.muted} />
          </View>
        ))
      )}
    </View>
  );
}
