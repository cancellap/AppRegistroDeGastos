import { NativeTabs } from 'expo-router/native-tabs';
import { useColorScheme } from 'react-native';

import { Colors, FontFamily } from '@/constants/theme';

export default function AppTabs() {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];

  return (
    <NativeTabs
      backgroundColor={colors.backgroundElement}
      indicatorColor={colors.accent}
      tintColor={colors.text}
      iconColor={{ default: colors.textSecondary, selected: colors.onAccent }}
      labelStyle={{
        default: { color: colors.textSecondary, fontFamily: FontFamily.bodyMedium },
        selected: { color: colors.text, fontFamily: FontFamily.bodySemiBold },
      }}
    >
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Mês</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'house', selected: 'house.fill' }}
          md={{ default: 'home', selected: 'home' }}
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="investimentos">
        <NativeTabs.Trigger.Label>Investimentos</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'chart.line.uptrend.xyaxis', selected: 'chart.line.uptrend.xyaxis' }}
          md={{ default: 'trending_up', selected: 'trending_up' }}
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="pendencias">
        <NativeTabs.Trigger.Label>Pendências</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'checklist', selected: 'checklist' }}
          md={{ default: 'checklist', selected: 'checklist' }}
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
