'use no memo';
import { FlexWidget, TextWidget } from 'react-native-android-widget';

import { formatCents } from '../domain/money';
import { launchUri } from '../domain/quick-launch';
import { Colors } from '../constants/theme';

/** Nome do widget no app.json (plugin react-native-android-widget). */
export const QUICK_LAUNCH_WIDGET = 'NovoGasto';
export const APP_SCHEME = 'gerenciadordegastos';

export type WidgetCategory = { id: number; name: string; color: string };

export type QuickLaunchWidgetProps = {
  categories: readonly WidgetCategory[];
  /** null: não mostra valor (padrão, ou bloqueio com digital ligado). */
  freeToSpendCents: number | null;
  dark?: boolean;
};

type Hex = `#${string}`;

/**
 * Widget da tela inicial (Card 11): "+ Novo gasto" e até 3 categorias. Cada
 * botão abre o app direto no "Novo gasto" pelo link do app, com a categoria
 * já marcada. Usa os tokens do redesign (lima, cartão arredondado).
 */
export function QuickLaunchWidget({
  categories,
  freeToSpendCents,
  dark = false,
}: QuickLaunchWidgetProps) {
  const palette = Colors[dark ? 'dark' : 'light'];
  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        flexDirection: 'column',
        justifyContent: 'center',
        backgroundColor: palette.backgroundElement as Hex,
        borderRadius: 24,
        padding: 8,
        flexGap: 6,
      }}
    >
      {freeToSpendCents !== null ? (
        <FlexWidget
          clickAction="OPEN_APP"
          accessibilityLabel={`Livre para gastar ${formatCents(freeToSpendCents)}. Abrir o app`}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 8,
            width: 'match_parent',
          }}
        >
          <TextWidget
            text="Livre para gastar  "
            style={{ fontSize: 12, color: palette.textSecondary as Hex }}
          />
          <TextWidget
            text={formatCents(freeToSpendCents)}
            style={{
              fontSize: 14,
              fontWeight: '700',
              color: (freeToSpendCents < 0 ? palette.danger : palette.text) as Hex,
            }}
          />
        </FlexWidget>
      ) : null}
      <FlexWidget
        style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent', flexGap: 6 }}
      >
        <FlexWidget
          clickAction="OPEN_URI"
          clickActionData={{ uri: launchUri(APP_SCHEME) }}
          accessibilityLabel="Novo gasto"
          style={{
            height: 44,
            paddingHorizontal: 14,
            borderRadius: 22,
            backgroundColor: palette.accent as Hex,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <TextWidget
            text="+ Novo"
            style={{ fontSize: 15, fontWeight: '700', color: palette.onAccent as Hex }}
          />
        </FlexWidget>
        {categories.map((category) => (
          <FlexWidget
            key={category.id}
            clickAction="OPEN_URI"
            clickActionData={{ uri: launchUri(APP_SCHEME, category.id) }}
            accessibilityLabel={`Novo gasto em ${category.name}`}
            style={{
              flex: 1,
              height: 44,
              paddingHorizontal: 10,
              borderRadius: 22,
              backgroundColor: palette.background as Hex,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              flexGap: 6,
            }}
          >
            <FlexWidget
              style={{
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: category.color as Hex,
              }}
            />
            <TextWidget
              text={category.name}
              maxLines={1}
              truncate="END"
              style={{ fontSize: 13, fontWeight: '600', color: palette.text as Hex }}
            />
          </FlexWidget>
        ))}
      </FlexWidget>
    </FlexWidget>
  );
}
