import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { isUpdateRequired } from '@/features/update/services/version.service';

/**
 * True when the server no longer supports this build (GET /v1/config minVersion).
 * Checked at start and every time the app comes back to the front. Offline or any error
 * reports false, so the app is never locked without a definite answer.
 */
export function useUpdateRequired(): boolean {
  const [required, setRequired] = useState(false);

  useEffect(() => {
    let alive = true;
    const check = (): void => {
      void isUpdateRequired().then((next) => {
        if (alive) {
          setRequired((prev) => (prev === next ? prev : next));
        }
      });
    };
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        check();
      }
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  return required;
}
