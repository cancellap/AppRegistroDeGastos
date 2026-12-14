import { useRouter } from 'expo-router';

import { IconButton } from '@/components/ui/button';

/**
 * Voltar visível nas telas empilhadas (o Stack não mostra cabeçalho). Sem
 * histórico, como ao abrir um link direto na web, volta para a aba Mês.
 * "Fechar" mostra um X (telas modais); o resto, uma seta.
 */
export function BackButton({ label = 'Voltar' }: { label?: string }) {
  const router = useRouter();
  const close = label === 'Fechar';
  return (
    <IconButton
      onPress={() => {
        if (router.canGoBack()) router.back();
        else router.replace('/');
      }}
      accessibilityLabel={label}
      icon={
        close
          ? { ios: 'xmark', android: 'close', web: 'close' }
          : { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }
      }
    />
  );
}
