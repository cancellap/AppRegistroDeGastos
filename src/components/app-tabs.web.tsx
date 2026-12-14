import type { SymbolViewProps } from 'expo-symbols';
import {
  TabList,
  TabListProps,
  Tabs,
  TabSlot,
  TabTrigger,
  TabTriggerSlotProps,
} from 'expo-router/ui';
import { useContext, type ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { MaxContentWidth, MinTouch, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { AppIcon } from './app-icon';
import { ThemedText } from './themed-text';

const ICONS: Record<string, SymbolViewProps['name']> = {
  Mês: { ios: 'house', android: 'home', web: 'home' },
  Investimentos: {
    ios: 'chart.line.uptrend.xyaxis',
    android: 'trending_up',
    web: 'trending_up',
  },
  Pendências: { ios: 'checklist', android: 'checklist', web: 'checklist' },
};

export default function AppTabs() {
  return (
    <Tabs style={styles.root}>
      <TabSlot style={styles.slot} />
      <TabList asChild>
        <CustomTabList>
          <TabTrigger name="index" href="/" asChild>
            <TabButton>Mês</TabButton>
          </TabTrigger>
          <TabTrigger name="investimentos" href={'/investimentos' as never} asChild>
            <TabButton>Investimentos</TabButton>
          </TabTrigger>
          <TabTrigger name="pendencias" href={'/pendencias' as never} asChild>
            <TabButton>Pendências</TabButton>
          </TabTrigger>
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

export function TabButton({ children, isFocused, ...props }: TabTriggerSlotProps) {
  const colors = useTheme();
  const pressableProps = props as unknown as ComponentProps<typeof Pressable>;
  const label = typeof children === 'string' ? children : '';
  const icon = ICONS[label];

  return (
    <Pressable
      {...pressableProps}
      accessibilityRole="tab"
      accessibilityLabel={label || undefined}
      accessibilityState={{ selected: !!isFocused }}
      style={({ pressed }) => [styles.tabButton, pressed && styles.pressed]}
    >
      <View
        style={[
          styles.indicator,
          isFocused && { backgroundColor: colors.accent },
        ]}
      >
        {icon ? (
          <AppIcon
            name={icon}
            size={20}
            color={isFocused ? colors.onAccent : colors.textSecondary}
          />
        ) : null}
      </View>
      <ThemedText
        type={isFocused ? 'smallBold' : 'small'}
        themeColor={isFocused ? 'text' : 'textSecondary'}
        style={styles.label}
      >
        {children}
      </ThemedText>
    </Pressable>
  );
}

export function CustomTabList(props: TabListProps) {
  const colors = useTheme();
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  return (
    <View
      {...props}
      style={[
        styles.bar,
        {
          backgroundColor: colors.backgroundElement,
          borderTopColor: colors.border,
          paddingBottom: Math.max(bottomInset, Spacing.two),
        },
      ]}
    >
      <View style={styles.inner}>{props.children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  slot: { flex: 1 },
  bar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.two,
    alignItems: 'center',
  },
  inner: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: MaxContentWidth,
    justifyContent: 'space-around',
  },
  tabButton: {
    minHeight: MinTouch + 8,
    minWidth: 88,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
  },
  indicator: {
    width: 56,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 12, lineHeight: 16 },
  pressed: { opacity: 0.7 },
});
