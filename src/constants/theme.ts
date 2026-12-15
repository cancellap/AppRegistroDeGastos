/**
 * Tokens visuais do app: cores (claro e escuro), tipografia, espaços e raios.
 * As telas devem usar só estes valores, nunca cores ou tamanhos soltos.
 */

import '@/app/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#17181B',
    textSecondary: '#5F6368',
    /** Fundo das telas. */
    background: '#EEF0EA',
    /** Cartões, campos e botões secundários. */
    backgroundElement: '#FFFFFF',
    /** Estado selecionado ou pressionado sobre um cartão. */
    backgroundSelected: '#E2E5DC',
    border: '#E2E5DC',
    /** Destaque principal (cartão do mês, aba ativa). Texto sobre ele: onAccent. */
    accent: '#CDEB5C',
    onAccent: '#17181B',
    /** Dados: barras de progresso das categorias e links. */
    data: '#6E56CF',
    dataSoft: '#ECE8FB',
    /** Passou do planejado, erros e ações destrutivas. */
    danger: '#C8363B',
    dangerSoft: '#FCE7E7',
    success: '#2F7D32',
    /** Botão principal: fundo escuro com texto claro. */
    primary: '#17181B',
    onPrimary: '#FFFFFF',
  },
  dark: {
    text: '#F2F3EE',
    textSecondary: '#A4A8A0',
    background: '#121315',
    backgroundElement: '#1D1E21',
    backgroundSelected: '#2B2D30',
    border: '#2B2D30',
    accent: '#CDEB5C',
    onAccent: '#17181B',
    data: '#A08CFF',
    dataSoft: '#2A2540',
    danger: '#FF6B6B',
    dangerSoft: '#3A1F21',
    success: '#7BD88F',
    primary: '#F2F3EE',
    onPrimary: '#17181B',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/** Famílias carregadas em app/_layout.tsx (expo-google-fonts). */
export const FontFamily = {
  display: 'BricolageGrotesque_700Bold',
  displayHeavy: 'BricolageGrotesque_800ExtraBold',
  body: 'Onest_400Regular',
  bodyMedium: 'Onest_500Medium',
  bodySemiBold: 'Onest_600SemiBold',
  bodyBold: 'Onest_700Bold',
} as const;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = {
  /** Chips e pílulas usam metade da altura; estes são para blocos. */
  small: 12,
  medium: 18,
  large: 22,
  hero: 28,
  pill: 999,
} as const;

/** Menor área de toque recomendada (Apple HIG 44pt, Material 48dp). */
export const MinTouch = 44;

/** Margem lateral padrão das telas. */
export const ScreenPadding = 20;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 640;
