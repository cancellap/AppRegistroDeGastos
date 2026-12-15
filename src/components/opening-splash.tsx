import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Colors } from '@/constants/theme';

/**
 * Abertura animada: continua a abertura nativa (mesmo lima, mesmas três barras)
 * e enche as barras antes de revelar o app. Também encobre a preparação do banco:
 * só sai quando `ready` for verdadeiro. Um toque pula a animação.
 */

const LIME = Colors.light.accent;
const INK = Colors.light.onAccent;
const VIOLET = Colors.light.data;

/**
 * Geometria do ícone (desenhado em 1024 px): três barras de 560 de largura,
 * 132 de altura e 70 de espaço. O splash-icon.png (512 px) usa a mesma marca
 * com 410 px de largura; aqui ela é reduzida para o tamanho exibido.
 */
const MARK_SIZE = 120;
const ICON_BAR_WIDTH = 560;
const ICON_BAR_HEIGHT = 132;
const ICON_BAR_GAP = 70;
const SCALE = (410 / ICON_BAR_WIDTH) * (MARK_SIZE / 512);
const BAR_WIDTH = ICON_BAR_WIDTH * SCALE;
const BAR_HEIGHT = ICON_BAR_HEIGHT * SCALE;
const BAR_LEFT = (MARK_SIZE - BAR_WIDTH) / 2;
const MARK_HEIGHT = (3 * ICON_BAR_HEIGHT + 2 * ICON_BAR_GAP) * SCALE;
const BAR_TOPS = [0, 1, 2].map(
  (index) => (MARK_SIZE - MARK_HEIGHT) / 2 + index * (ICON_BAR_HEIGHT + ICON_BAR_GAP) * SCALE,
);
/** Quanto de cada barra o ícone mostra preenchido. */
const FILL_RATIOS = [0.86, 0.6, 0.34];
/** Cor de cada barra: a última é violeta, como no ícone. */
const FILL_COLORS = [INK, INK, VIOLET];

const FILL_DELAY = 80;
const FILL_DURATION = 380;
const FILL_STAGGER = 70;
const EXIT_DURATION = 320;
const REDUCED_EXIT_DURATION = 150;

type Phase = 'waiting' | 'filling' | 'filled' | 'gone';

export function OpeningSplash({
  ready,
  reduceMotion,
}: {
  /** O app está pronto para aparecer (banco aberto e migrado). */
  ready: boolean;
  /** Preferência de menos movimento; enquanto desconhecida, trate como verdadeira. */
  reduceMotion: boolean;
}) {
  const [phase, setPhase] = useState<Phase>('waiting');
  const [fills] = useState(() => FILL_RATIOS.map((ratio) => new Animated.Value(ratio)));
  const [exit] = useState(() => new Animated.Value(0));
  const reduceMotionRef = useRef(reduceMotion);
  const started = useRef(false);
  const useNativeDriver = Platform.OS !== 'web';

  useEffect(() => {
    reduceMotionRef.current = reduceMotion;
  }, [reduceMotion]);
  function startFilling() {
    if (reduceMotionRef.current) {
      fills.forEach((fill) => fill.setValue(1));
      setPhase('filled');
      return;
    }
    setPhase('filling');
    Animated.stagger(
      FILL_STAGGER,
      fills.map((fill) =>
        Animated.timing(fill, {
          toValue: 1,
          duration: FILL_DURATION,
          easing: Easing.out(Easing.cubic),
          useNativeDriver,
        }),
      ),
    ).start(() => setPhase((current) => (current === 'filling' ? 'filled' : current)));
  }

  function onLayout() {
    if (started.current) return;
    started.current = true;
    // Só esconde a abertura nativa quando esta já está desenhada por cima.
    SplashScreen.hideAsync()
      .catch(() => undefined)
      .finally(() => setTimeout(startFilling, reduceMotionRef.current ? 0 : FILL_DELAY));
  }

  function skip() {
    if (phase !== 'filling') return;
    fills.forEach((fill) => {
      fill.stopAnimation();
      fill.setValue(1);
    });
    setPhase('filled');
  }

  useEffect(() => {
    if (phase !== 'filled' || !ready) return;
    Animated.timing(exit, {
      toValue: 1,
      duration: reduceMotionRef.current ? REDUCED_EXIT_DURATION : EXIT_DURATION,
      easing: Easing.in(Easing.quad),
      useNativeDriver,
    }).start(() => setPhase('gone'));
  }, [exit, phase, ready, useNativeDriver]);

  if (phase === 'gone') return null;

  const leaving = phase === 'filled' && ready;

  const overlayOpacity = exit.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const markScale = reduceMotion
    ? 1
    : exit.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] });

  return (
    <Animated.View
      testID="opening-splash"
      onLayout={onLayout}
      pointerEvents={leaving ? 'none' : 'auto'}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.overlay, { opacity: overlayOpacity }]}
    >
      <Pressable onPress={skip} style={styles.center} accessible={false}>
        <Animated.View style={[styles.mark, { transform: [{ scale: markScale }] }]}>
          {fills.map((fill, index) => (
            <View key={index} style={[styles.track, { top: BAR_TOPS[index] }]}>
              <Animated.View
                style={[
                  styles.fill,
                  {
                    backgroundColor: FILL_COLORS[index],
                    transform: [
                      {
                        translateX: fill.interpolate({
                          inputRange: [0, 1],
                          outputRange: [-BAR_WIDTH, 0],
                        }),
                      },
                    ],
                  },
                ]}
              />
            </View>
          ))}
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    // Mesmo lima do ícone e da abertura nativa, para a troca não piscar.
    backgroundColor: LIME,
    zIndex: 1000,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: {
    width: MARK_SIZE,
    height: MARK_SIZE,
  },
  track: {
    position: 'absolute',
    left: BAR_LEFT,
    width: BAR_WIDTH,
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
    overflow: 'hidden',
    // Trilho do ícone: tinta com 14% de opacidade sobre o lima.
    backgroundColor: 'rgba(23, 24, 27, 0.14)',
  },
  fill: {
    width: BAR_WIDTH,
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
  },
});
