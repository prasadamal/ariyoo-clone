import { useEffect, useState } from 'react';
import { Text as RNText } from 'react-native';
import { space, type, useTokens } from './tokens';

/**
 * The server sleeps when nobody uses it and needs up to a minute to wake. After a few seconds of waiting this
 * says so, instead of leaving a spinner that looks stuck.
 */
export function SlowNote({ waiting }: { waiting: boolean }) {
  const { c } = useTokens();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!waiting) return;
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, [waiting]);
  if (!waiting || !slow) return null;
  return (
    <RNText accessibilityLiveRegion="polite" style={[type.small, { color: c.textMuted, textAlign: 'center', marginTop: space.md }]}>
      Still working. After a quiet spell the first try can take up to a minute.
    </RNText>
  );
}
