import { useCallback, useEffect, useState } from 'react';

import { getDelhiNcrIndex, type CityIndex } from '@/features/cities/services/city.service';
import { toUserMessage } from '@/shared/errors/app-error';
import { logger } from '@/shared/logging/logger';

export type CityPackState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly index: CityIndex }
  | { readonly status: 'error'; readonly message: string };

/**
 * Load and validate the bundled city pack on start-up. Validation failures yield a typed
 * error state so the screen can render a safe recovery view instead of crashing.
 */
export function useCityPack(): { readonly state: CityPackState; readonly retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<CityPackState>({ status: 'loading' });

  useEffect(() => {
    try {
      const index = getDelhiNcrIndex();
      setState({ status: 'ready', index });
    } catch (error) {
      logger.error('cities.hook', 'Failed to load city pack', {
        shape: error instanceof Error ? error.name : 'unknown',
      });
      setState({ status: 'error', message: toUserMessage(error) });
    }
  }, [attempt]);

  const retry = useCallback((): void => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  return { state, retry };
}
