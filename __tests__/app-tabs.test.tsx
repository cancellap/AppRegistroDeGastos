import { render } from '@testing-library/react-native';

jest.mock('expo-router/native-tabs', () => {
  const mockReact = require('react') as typeof import('react');
  const mockRN = require('react-native') as typeof import('react-native');
  const Trigger = ({
    children,
    name,
  }: {
    children: import('react').ReactNode;
    name: string;
  }) => mockReact.createElement(mockRN.View, { testID: `tab-trigger-${name}` }, children);
  Trigger.Label = ({ children }: { children: import('react').ReactNode }) =>
    mockReact.createElement(mockRN.Text, null, children);
  const Icon = () => null;
  Icon.displayName = 'NativeTabIcon';
  Trigger.Icon = Icon;
  const NativeTabs = ({ children }: { children: import('react').ReactNode }) =>
    mockReact.createElement(mockRN.View, null, children);
  NativeTabs.Trigger = Trigger;
  return { NativeTabs };
});
import AppTabs from '@/components/app-tabs';

describe('abas principais', () => {
  it('oferece as três abas principais', async () => {
    const screen = await render(<AppTabs />);

    expect(screen.getByText('Mês')).toBeTruthy();
    expect(screen.getByText('Investimentos')).toBeTruthy();
    expect(screen.getByText('Pendências')).toBeTruthy();
    expect(screen.getByTestId('tab-trigger-index')).toBeTruthy();
    expect(screen.getByTestId('tab-trigger-investimentos')).toBeTruthy();
    expect(screen.getByTestId('tab-trigger-pendencias')).toBeTruthy();
    expect(screen.queryByText('Gastos')).toBeNull();
    expect(screen.queryByText('Categorias')).toBeNull();
  });
});
