import { useLaunchDateStore } from '../src/stores/launch-date';

describe('data dos lançamentos por sessão', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('inicia uma sessão nova com Hoje mesmo após uma sessão anterior ter escolhido Ontem', () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 9, 24, 8, 0));
    useLaunchDateStore.setState({
      date: '2026-10-23',
      observedToday: '2026-10-24',
    });
    let initialDate = '';
    let observedToday = '';

    jest.isolateModules(() => {
      const { useLaunchDateStore } =
        require('../src/stores/launch-date') as typeof import('../src/stores/launch-date');
      initialDate = useLaunchDateStore.getState().date;
      observedToday = useLaunchDateStore.getState().observedToday;
    });

    expect(initialDate).toBe('2026-10-24');
    expect(observedToday).toBe('2026-10-24');
  });
});
