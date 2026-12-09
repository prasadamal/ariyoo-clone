// iPhone only: the Live Activity shown on the Lock Screen and in the Dynamic Island while Wayfare
// records a route or shares live location. Import it only on iOS (src/lib/journeyActivity.ts).
//
// The layout function below is turned into text at build time (the 'widget' directive) and runs
// inside iOS's widget process, so it may use ONLY its own arguments, plain JavaScript and the
// SwiftUI components/modifiers (which that process provides by name). No outside variables.
import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle, lineLimit, monospacedDigit, padding } from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets';
import type { JourneyActivityProps } from '../lib/journeyActivityRules';

const JourneyActivity = (props: JourneyActivityProps, environment: LiveActivityEnvironment) => {
  'widget';
  const accent = environment.isLuminanceReduced ? '#FFFFFF' : environment.colorScheme === 'dark' ? '#D9A6FF' : '#6A01A3';
  const muted = environment.colorScheme === 'dark' ? '#B8B8C0' : '#5E5E66';
  const symbol = props.route ? 'figure.walk' : 'location.fill';
  const headline = props.route ? (props.live ? 'Recording · sharing location' : 'Recording your route') : 'Sharing your live location';
  const since = new Date(props.startedAt);
  const until = props.liveUntil ? new Date(props.liveUntil) : null;

  return {
    banner: (
      <HStack spacing={12} modifiers={[padding({ all: 16 })]}>
        <Image systemName={symbol} size={26} color={accent} />
        <VStack alignment="leading" spacing={2}>
          <Text modifiers={[font({ weight: 'semibold', size: 16 }), lineLimit(1)]}>{headline}</Text>
          {until ? (
            <HStack spacing={4}>
              <Text modifiers={[font({ size: 13 }), foregroundStyle(muted)]}>Link ends at</Text>
              <Text date={until} dateStyle="time" modifiers={[font({ size: 13 }), foregroundStyle(muted)]} />
            </HStack>
          ) : (
            <Text modifiers={[font({ size: 13 }), foregroundStyle(muted)]}>Open Wayfare to stop</Text>
          )}
        </VStack>
        <Spacer />
        <VStack alignment="trailing" spacing={2}>
          <Text date={since} dateStyle="timer" modifiers={[font({ weight: 'semibold', size: 18 }), monospacedDigit(), foregroundStyle(accent)]} />
          {props.km ? <Text modifiers={[font({ size: 13 }), monospacedDigit(), foregroundStyle(muted)]}>{props.km}</Text> : null}
        </VStack>
      </HStack>
    ),
    compactLeading: <Image systemName={symbol} color={accent} />,
    compactTrailing: <Text date={since} dateStyle="timer" modifiers={[monospacedDigit(), foregroundStyle(accent)]} />,
    minimal: <Image systemName={symbol} color={accent} />,
    expandedLeading: (
      <HStack spacing={6} modifiers={[padding({ leading: 4 })]}>
        <Image systemName={symbol} color={accent} />
        <Text modifiers={[font({ weight: 'semibold', size: 14 })]}>{props.route ? 'Route' : 'Live'}</Text>
      </HStack>
    ),
    expandedTrailing: (
      <Text date={since} dateStyle="timer" modifiers={[font({ weight: 'semibold', size: 16 }), monospacedDigit(), foregroundStyle(accent)]} />
    ),
    expandedBottom: (
      <HStack spacing={6} modifiers={[padding({ horizontal: 4 })]}>
        <Text modifiers={[font({ size: 13 }), foregroundStyle(muted), lineLimit(1)]}>{headline}</Text>
        <Spacer />
        {props.km ? <Text modifiers={[font({ size: 13 }), monospacedDigit(), foregroundStyle(muted)]}>{props.km}</Text> : null}
      </HStack>
    ),
  };
};

export default createLiveActivity('WayfareJourney', JourneyActivity);
