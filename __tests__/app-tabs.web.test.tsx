import React from 'react';
import { render } from '@testing-library/react-native';

jest.mock('expo-router/ui', () => {
  const mockReact = require('react') as typeof React;
  const mockRN = require('react-native') as typeof import('react-native');
  const passthrough = ({ children }: { children: React.ReactNode }) =>
    mockReact.createElement(mockReact.Fragment, null, children);
  const TabTrigger = ({
    children,
    name,
    href,
  }: {
    children: React.ReactElement;
    name: string;
    href: string;
  }) =>
    mockReact.cloneElement(
      children as React.ReactElement<{ testID?: string; accessibilityHint?: string }>,
      { testID: `tab-trigger-${name}`, accessibilityHint: href },
    );

  return {
    Tabs: passthrough,
    TabList: passthrough,
    TabSlot: () => null,
    TabTrigger,
  };
});

import AppTabs from '@/components/app-tabs.web';

describe('abas web', () => {
  it('liga as três abas às rotas sem prefixos nem duplicações', async () => {
    const screen = await render(<AppTabs />);

    expect(screen.getByTestId('tab-trigger-index').props.accessibilityHint).toBe('/');
    expect(screen.getByTestId('tab-trigger-investimentos').props.accessibilityHint).toBe(
      '/investimentos',
    );
    expect(screen.getByTestId('tab-trigger-pendencias').props.accessibilityHint).toBe(
      '/pendencias',
    );
  });

  it('exibe somente as três abas principais com seus rótulos finais', async () => {
    const screen = await render(<AppTabs />);

    expect(screen.getByText('Mês')).toBeTruthy();
    expect(screen.getByText('Investimentos')).toBeTruthy();
    expect(screen.getByText('Pendências')).toBeTruthy();
    expect(screen.queryByText('Gastos')).toBeNull();
    expect(screen.queryByText('Categorias')).toBeNull();
  });
});
