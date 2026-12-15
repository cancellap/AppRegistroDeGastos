import { useEffect, useState } from 'react';
import { Animated, Platform } from 'react-native';

import { useReducedMotion } from '@/hooks/use-reduced-motion';

const DURATION = 300;

/**
 * Deslize curto ao trocar de mês: o conteúdo some ao pedir outro mês e entra
 * pelo lado da troca quando ele termina de carregar. Sem animação quando o
 * celular pede menos movimento.
 */
export function useMonthTransition(loadedMonth: string | null) {
  const reduceMotion = useReducedMotion();
  const [opacity] = useState(() => new Animated.Value(0));
  const [offset] = useState(() => new Animated.Value(16));

  useEffect(() => {
    if (!loadedMonth) return;
    if (reduceMotion !== false) {
      opacity.setValue(1);
      offset.setValue(0);
      return;
    }
    const useNativeDriver = Platform.OS !== 'web';
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: DURATION, useNativeDriver }),
      Animated.timing(offset, { toValue: 0, duration: DURATION, useNativeDriver }),
    ]).start();
  }, [loadedMonth, offset, opacity, reduceMotion]);

  /** Chame antes de trocar de mês, com o mês atual e o próximo. */
  function prepare(from: string, to: string) {
    if (reduceMotion !== false) return;
    opacity.setValue(0);
    offset.setValue(to > from ? 10 : -10);
  }

  const style = { opacity, transform: [{ translateX: offset }] };
  return { style, prepare };
}
