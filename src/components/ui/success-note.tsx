import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';

import { AppIcon } from '@/components/app-icon';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useTheme } from '@/hooks/use-theme';

/**
 * Aviso de sucesso com um check que "salta" ao aparecer. Troque a `key` para
 * animar de novo a cada salvamento.
 */
export function SuccessNote({ message, detail }: { message: string; detail?: string | null }) {
  const colors = useTheme();
  const reduceMotion = useReducedMotion();
  const [pop] = useState(() => new Animated.Value(0));
  const [enter] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reduceMotion !== false) {
      pop.setValue(1);
      enter.setValue(1);
      return;
    }
    const useNativeDriver = Platform.OS !== 'web';
    Animated.parallel([
      Animated.timing(enter, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.quad),
        useNativeDriver,
      }),
      Animated.spring(pop, {
        toValue: 1,
        delay: 60,
        friction: 5,
        tension: 160,
        useNativeDriver,
      }),
    ]).start();
  }, [enter, pop, reduceMotion]);

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={[
        styles.note,
        {
          backgroundColor: colors.backgroundElement,
          opacity: enter,
          transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }],
        },
      ]}
    >
      <Animated.View
        style={[
          styles.check,
          { backgroundColor: colors.accent, transform: [{ scale: pop }] },
        ]}
      >
        <AppIcon
          name={{ ios: 'checkmark', android: 'check', web: 'check' }}
          color={colors.onAccent}
          size={18}
        />
      </Animated.View>
      <View style={styles.text}>
        <ThemedText type="smallBold" accessibilityRole="text">
          {message}
        </ThemedText>
        {detail ? (
          <ThemedText type="small" themeColor="textSecondary">
            {detail}
          </ThemedText>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three - 4,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three - 4,
    marginTop: Spacing.two,
  },
  check: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 2 },
});
