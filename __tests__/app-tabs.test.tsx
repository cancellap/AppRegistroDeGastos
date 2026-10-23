import { render } from '@testing-library/react-native';

jest.mock('expo-router/native-tabs', () => {
  const mockReact = require('react') as typeof import('react');
  const mockRN = require('react-native') as typeof import('react-native');
  const Trigger = ({ children }: { children: import('react').ReactNode }) =>
    mockReact.createElement(mockRN.View, null, children);
  Trigger.Label = ({ children }: { children: import('react').ReactNode }) =>
    mockReact.createElement(mockRN.Text, null, children);
  Trigger.Icon = () => null;
  const NativeTabs = ({ children }: { children: import('react').ReactNode }) =>
    mockReact.createElement(mockRN.View, null, children);
  NativeTabs.Trigger = Trigger;
  return { NativeTabs };
});
import AppTabs from '@/components/app-tabs';

describe('abas principais', () => {
  it('oferece a aba Resumo', async () => {
    const screen = await render(<AppTabs />);

    expect(screen.getByText('Resumo')).toBeTruthy();
  });
});
