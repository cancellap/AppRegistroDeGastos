import { useMemo, useState, type ReactNode } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { FontFamily, Radius, Spacing } from '@/constants/theme';
import type { Transaction } from '@/db';
import { useTheme } from '@/hooks/use-theme';

const SWIPE_THRESHOLD = 64;

type SwipeableExpenseCardProps = {
  item: Transaction;
  onSwipe: () => void;
  children: ReactNode;
};

/** O cartão acompanha o dedo e revela o fundo "Excluir"; abaixo do limite volta ao lugar. */
export function SwipeableExpenseCard({ item, onSwipe, children }: SwipeableExpenseCardProps) {
  const colors = useTheme();
  const [translateX] = useState(() => new Animated.Value(0));
  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) =>
          gesture.dx < -28 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
        onPanResponderMove: (_event, gesture) => {
          translateX.setValue(Math.min(0, gesture.dx));
        },
        onPanResponderRelease: (_event, gesture) => {
          if (gesture.dx < -SWIPE_THRESHOLD) {
            // O item sai da lista na hora; ao desfazer, ele volta montado do zero.
            onSwipe();
            return;
          }
          Animated.spring(translateX, { toValue: 0, useNativeDriver: true }).start();
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateX, { toValue: 0, useNativeDriver: true }).start();
        },
      }),
    [onSwipe, translateX],
  );

  return (
    <View
      {...responder.panHandlers}
      style={styles.container}
      accessibilityLabel={`Gasto ${item.description || item.categoryName}. Deslize para excluir.`}
    >
      <View
        style={[styles.background, { backgroundColor: colors.danger }]}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <ThemedText style={styles.backgroundText}>Excluir</ThemedText>
      </View>
      <Animated.View style={{ transform: [{ translateX }] }}>{children}</Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { borderRadius: Radius.large, overflow: 'hidden' },
  background: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: Radius.large,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: Spacing.four,
  },
  backgroundText: { color: '#FFFFFF', fontFamily: FontFamily.bodyBold },
});
