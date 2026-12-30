import { Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { MOODS } from '../../components/MoodChips';
import { useAppTheme } from '../../theme';
import { ChipSelect } from '../../ui/ChipSelect';
import { Icon } from '../../ui/Icon';

/** The bar is deep purple in light and dark alike, so its own colours don't follow the theme. */
const BAR = { ground: '#260c36', rim: 'rgba(255,255,255,0.16)', icon: '#eadff1', on: '#ffb469', onGround: 'rgba(254,159,65,0.2)', stop: '#ff9b9b', stopGround: 'rgba(255,120,120,0.2)' };

export type MenuTool = 'mood' | 'photo' | 'voice' | 'place' | 'money' | 'when';

type Props = {
  /** Which moment it adds to: "10:30 am". */
  forWhat: string;
  /** What the moment has already (a small dot). */
  has: Partial<Record<MenuTool, boolean>>;
  tools: MenuTool[];
  moneyIcon: string;
  busy?: MenuTool | null;
  recording: boolean;
  onTool: (tool: MenuTool) => void;
  /** The moods lie over the bar while one is chosen. */
  moodOpen: boolean;
  mood: string;
  onMood: (mood: string) => void;
};

const TOOLS: Record<MenuTool, { name: string; icon: string; label: string }> = {
  mood: { name: 'Mood', icon: 'emoticon-happy-outline', label: 'Add a mood' },
  photo: { name: 'Photo', icon: 'camera-outline', label: 'Add photos' },
  voice: { name: 'Voice', icon: 'microphone-outline', label: 'Record a voice note' },
  place: { name: 'Place', icon: 'map-marker-outline', label: 'Add a place' },
  money: { name: 'Money', icon: 'cash', label: 'Add money spent' },
  when: { name: 'When', icon: 'calendar-clock', label: 'Set when it happened' },
};

/** What can be added to one of several moments, as a dark bar that floats over the page. */
export function MomentMenuBar({ forWhat, has, tools, moneyIcon, busy, recording, onTool, moodOpen, mood, onMood }: Props) {
  const { colors } = useAppTheme();
  return (
    <Animated.View entering={FadeInDown.duration(180)} style={{ width: '100%', maxWidth: 480, gap: 8 }}>
      {moodOpen ? (
        <Animated.View
          entering={FadeIn.duration(140)}
          style={{ padding: 14, borderRadius: 24, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 10 }}
        >
          <ChipSelect allowDeselect value={mood || null} onChange={onMood} options={MOODS.map(m => ({ value: m, label: m }))} />
        </Animated.View>
      ) : null}
      <View
        accessibilityRole="toolbar"
        accessibilityLabel={`Add to ${forWhat}`}
        style={{ flexDirection: 'row', padding: 6, borderRadius: 34, borderWidth: 1, borderColor: BAR.rim, backgroundColor: BAR.ground, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 12 }}
      >
        {tools.map(key => {
          const stop = key === 'voice' && recording;
          const t = stop ? { name: 'Stop', icon: 'stop-circle', label: 'Stop recording' } : TOOLS[key];
          const open = stop || (key === 'mood' && moodOpen);
          const color = stop ? BAR.stop : open ? BAR.on : BAR.icon;
          const off = (recording && !stop) || busy != null;
          return (
            <Pressable
              key={key}
              onPress={() => onTool(key)}
              disabled={off}
              accessibilityRole="button"
              accessibilityLabel={`${t.label}, ${forWhat}`}
              accessibilityState={{ selected: Boolean(open || has[key]), disabled: off, busy: busy === key }}
              style={({ pressed }) => ({
                flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', borderRadius: 26,
                backgroundColor: open ? (stop ? BAR.stopGround : BAR.onGround) : 'transparent',
                opacity: off ? 0.45 : 1,
                transform: [{ scale: pressed ? 0.94 : 1 }],
              })}
            >
              <View>
                <Icon name={key === 'money' ? moneyIcon : t.icon} size={24} color={color} />
                {has[key] ? <View style={{ position: 'absolute', top: -2, right: -5, width: 8, height: 8, borderRadius: 4, backgroundColor: BAR.on }} /> : null}
              </View>
              <Text style={{ color, fontSize: 12, fontWeight: '600', marginTop: 3 }} maxFontSizeMultiplier={1.2} numberOfLines={1}>
                {t.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Animated.View>
  );
}
