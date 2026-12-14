// Um aviso de um teste não pode vazar (nem deixar timer) para o próximo.
// Os require ficam dentro do afterEach para não carregar o módulo (e o
// expo-haptics real) antes dos jest.mock de cada arquivo de teste.
afterEach(async () => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { act } = require('react') as typeof import('react');
  const { hideToast } = require('./src/feedback/toast') as typeof import('./src/feedback/toast');
  /* eslint-enable @typescript-eslint/no-require-imports */
  await act(async () => hideToast());
});
