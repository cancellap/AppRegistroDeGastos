import type { ReactNode } from 'react';

import { ToastHost } from '@/components/ui/toast-host';

/** Wrapper do RNTL que desenha os avisos (showToast) junto da tela testada. */
export function WithToast({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <ToastHost />
    </>
  );
}
