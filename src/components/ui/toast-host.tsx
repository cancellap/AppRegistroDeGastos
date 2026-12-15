import { useContext, useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/app-icon';
import { ThemedText } from '@/components/themed-text';
import { MinTouch, Radius, ScreenPadding, Spacing } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useTheme } from '@/hooks/use-theme';
import { hideToast, pressToastAction, useToastStore, type Toast } from '@/../src/feedback/toast';

const useNativeDriver = Platform.OS !== 'web';

/**
 * Desenha o aviso atual (ver src/feedback/toast.ts): pílula escura no topo,
 * abaixo da área segura, que entra deslizando e some sozinha. Tocar no aviso
 * fecha; o botão de ação (ex.: "Desfazer") roda a ação e fecha.
 */
export function ToastHost() {
  const current = useToastStore((state) => state.current);
  const reduceMotion = useReducedMotion() !== false;
  const insets = useContext(SafeAreaInsetsContext);
  const colors = useTheme();
  const [shown, setShown] = useState<Toast | null>(current);
  const [enter] = useState(() => new Animated.Value(0));
  const [pop] = useState(() => new Animated.Value(0));

  // Guarda o último aviso enquanto ele sai, para a animação de saída ter o que mostrar.
  if (current && current !== shown) setShown(current);
  // Sem animação de saída, o aviso some na hora.
  if (!current && shown && reduceMotion) setShown(null);

  useEffect(() => {
    if (current) {
      if (Platform.OS !== 'web') {
        const text = current.detail ? `${current.message}. ${current.detail}` : current.message;
        AccessibilityInfo.announceForAccessibility(text);
      }
      // Com "reduzir movimento" o aviso só aparece e some, sem animação.
      if (reduceMotion) return;
      enter.setValue(0);
      pop.setValue(0);
      Animated.parallel([
        Animated.timing(enter, {
          toValue: 1,
          duration: 200,
          easing: Easing.out(Easing.cubic),
          useNativeDriver,
        }),
        Animated.spring(pop, { toValue: 1, delay: 80, friction: 5, tension: 160, useNativeDriver }),
      ]).start();
      return;
    }
    if (reduceMotion) return;
    Animated.timing(enter, {
      toValue: 0,
      duration: 160,
      easing: Easing.in(Easing.quad),
      useNativeDriver,
    }).start(({ finished }) => {
      if (finished) setShown(null);
    });
  }, [current, enter, pop, reduceMotion]);

  if (!shown) return null;

  const isError = shown.type === 'error';
  const badge =
    shown.type === 'success'
      ? {
          background: colors.accent,
          color: colors.onAccent,
          icon: { ios: 'checkmark', android: 'check', web: 'check' } as const,
        }
      : isError
        ? {
            background: colors.danger,
            color: '#FFFFFF',
            icon: {
              ios: 'exclamationmark',
              android: 'priority_high',
              web: 'priority_high',
            } as const,
          }
        : null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.layer, { top: (insets?.top ?? 0) + Spacing.two }]}
    >
      <Animated.View
        style={[
          styles.wrapper,
          {
            opacity: reduceMotion ? 1 : enter,
            transform: reduceMotion
              ? []
              : [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }],
          },
        ]}
      >
        <Pressable
          testID="toast"
          onPress={() => hideToast(shown.id)}
          accessibilityRole={isError ? 'alert' : undefined}
          accessibilityLiveRegion={isError ? 'assertive' : 'polite'}
          accessibilityHint="Toque para fechar"
          style={[
            styles.toast,
            {
              backgroundColor: colors.primary,
              borderRadius: shown.detail ? Radius.medium : Radius.pill,
            },
          ]}
        >
          {badge ? (
            <Animated.View
              style={[
                styles.badge,
                {
                  backgroundColor: badge.background,
                  transform: [{ scale: reduceMotion ? 1 : pop }],
                },
              ]}
            >
              <AppIcon name={badge.icon} color={badge.color} size={15} />
            </Animated.View>
          ) : null}
          <View style={[styles.text, !badge && styles.textAlone]}>
            <ThemedText type="smallBold" style={{ color: colors.onPrimary }} numberOfLines={2}>
              {shown.message}
            </ThemedText>
            {shown.detail ? (
              <ThemedText
                type="caption"
                style={[styles.detail, { color: colors.onPrimary }]}
                numberOfLines={3}
              >
                {shown.detail}
              </ThemedText>
            ) : null}
          </View>
          {shown.action ? (
            <Pressable
              onPress={() => pressToastAction(shown.id)}
              accessibilityRole="button"
              accessibilityLabel={shown.action.accessibilityLabel ?? shown.action.label}
              hitSlop={8}
              style={({ pressed }) => [
                styles.action,
                { backgroundColor: colors.accent, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <ThemedText type="smallBold" style={{ color: colors.onAccent }}>
                {shown.action.label}
              </ThemedText>
            </Pressable>
          ) : null}
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    left: ScreenPadding,
    right: ScreenPadding,
    alignItems: 'center',
    zIndex: 1000,
    elevation: 1000,
  },
  wrapper: { maxWidth: 440, width: '100%', alignItems: 'center' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + 2,
    minHeight: MinTouch,
    maxWidth: '100%',
    paddingVertical: Spacing.two,
    paddingLeft: Spacing.two + 2,
    paddingRight: Spacing.two + 2,
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.18)',
  },
  badge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flexShrink: 1, paddingRight: Spacing.one, paddingLeft: Spacing.half },
  textAlone: { paddingLeft: Spacing.two },
  detail: { opacity: 0.72 },
  action: {
    minHeight: 32,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three - 2,
    justifyContent: 'center',
  },
});
