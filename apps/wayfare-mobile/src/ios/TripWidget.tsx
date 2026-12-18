// iPhone only: the "Wayfare journey" widget for the Home Screen (small, medium) and the Lock Screen
// (rectangular, inline). Same content as Android's journey widget (src/widgets/widgetView.ts):
// the journey you're on, else the next one (countdown), else the last one.
//
// The layout below is turned into text at build time (the 'widget' directive) and runs inside
// iOS's widget process: only its arguments, plain JavaScript and SwiftUI names. No outside variables.
import { HStack, Image, Link, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, frame, lineLimit, monospacedDigit, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { IosTripWidgetProps } from '../lib/iosWidgetRules';

const TripWidget = (props: IosTripWidgetProps, environment: WidgetEnvironment) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  const accent = dark ? '#D9A6FF' : '#6A01A3';
  const muted = dark ? '#B8B8C0' : '#5E5E66';
  const bg = dark ? '#1C1B1F' : '#FFFFFF';
  const family = environment.widgetFamily;

  if (family === 'accessoryInline') {
    return <Text modifiers={[containerBackground('clear', 'widget'), widgetURL(props.url)]}>{props.inline}</Text>;
  }
  if (family === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" spacing={1} modifiers={[containerBackground('clear', 'widget'), widgetURL(props.url)]}>
        <Text modifiers={[font({ size: 11, weight: 'semibold' })]}>{props.label}</Text>
        <Text modifiers={[font({ size: 17, weight: 'bold' }), monospacedDigit(), lineLimit(1)]}>{props.big ? `${props.big} ${props.caption}` : props.caption}</Text>
        <Text modifiers={[font({ size: 13 }), lineLimit(1)]}>{props.title}</Text>
      </VStack>
    );
  }

  const summary = (
    <VStack alignment="leading" spacing={2}>
      <Text modifiers={[font({ size: 11, weight: 'bold' }), foregroundStyle(accent)]}>{props.label}</Text>
      <Spacer />
      {props.big ? <Text modifiers={[font({ size: 34, weight: 'bold', design: 'rounded' }), monospacedDigit(), lineLimit(1)]}>{props.big}</Text> : null}
      {props.caption ? <Text modifiers={[font({ size: 13 }), foregroundStyle(muted), lineLimit(1)]}>{props.caption}</Text> : null}
      <Text modifiers={[font({ size: 14, weight: 'semibold' }), lineLimit(2)]}>{props.title}</Text>
    </VStack>
  );

  if (family === 'systemMedium') {
    return (
      <HStack spacing={12} modifiers={[containerBackground(bg, 'widget'), widgetURL(props.url)]}>
        {summary}
        <Spacer />
        <VStack alignment="leading" spacing={10}>
          <Link destination={props.momentUrl}>
            <HStack spacing={6}>
              <Image systemName="square.and.pencil" color={accent} />
              <Text modifiers={[font({ size: 14, weight: 'semibold' })]}>New moment</Text>
            </HStack>
          </Link>
          <Link destination={props.recordUrl}>
            <HStack spacing={6}>
              <Image systemName="mic" color={accent} />
              <Text modifiers={[font({ size: 14, weight: 'semibold' })]}>Voice note</Text>
            </HStack>
          </Link>
          <Link destination={props.packUrl}>
            <HStack spacing={6}>
              <Image systemName="checklist" color={accent} />
              <Text modifiers={[font({ size: 14, weight: 'semibold' })]}>Packing</Text>
            </HStack>
          </Link>
        </VStack>
      </HStack>
    );
  }

  return (
    <HStack modifiers={[containerBackground(bg, 'widget'), widgetURL(props.url), frame({ maxWidth: 9999, alignment: 'leading' })]}>
      {summary}
      <Spacer />
    </HStack>
  );
};

export default createWidget('WayfareTrip', TripWidget);
