import { useEffect, useRef, useState } from 'react';
import { Animated, Easing } from 'react-native';

import { formatCents } from '@/../src/domain/money';
import { ThemedText, type ThemedTextProps } from '@/components/themed-text';
import { useReducedMotion } from '@/hooks/use-reduced-motion';

const DURATION = 650;

/**
 * Valor em reais que "conta" do número anterior até o novo (do zero na
 * primeira vez). Com menos movimento, mostra o valor final direto.
 */
export function CountUpCents({ cents, ...props }: { cents: number } & ThemedTextProps) {
  const reduceMotion = useReducedMotion();
  const [shown, setShown] = useState(cents);
  const [progress] = useState(() => new Animated.Value(0));
  const previous = useRef<number | null>(null);

  useEffect(() => {
    const from = previous.current ?? 0;
    previous.current = cents;
    if (reduceMotion !== false || from === cents) {
      setShown(cents);
      return;
    }
    progress.setValue(0);
    const id = progress.addListener(({ value }) => {
      setShown(Math.round(from + (cents - from) * value));
    });
    Animated.timing(progress, {
      toValue: 1,
      duration: DURATION,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start(() => setShown(cents));
    return () => {
      progress.stopAnimation();
      progress.removeListener(id);
    };
  }, [cents, progress, reduceMotion]);

  // Leitores de tela ouvem só o valor final.
  return (
    <ThemedText accessibilityLabel={formatCents(cents)} {...props}>
      {formatCents(shown)}
    </ThemedText>
  );
}
