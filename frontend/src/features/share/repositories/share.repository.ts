import { z } from 'zod';

import type { CreateSharedTripInput, NumberedStatus, SharedTrip } from '@/features/share/types';
import { apiRequest, apiSend } from '@/shared/api/client';

/**
 * The trip sharing API (docs/architecture.md section 6). Every answer is checked with zod.
 * The write token travels only as a Bearer header (shared/api/client.ts), never in a URL.
 */

const TRIP_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

const CreatedSchema = z.object({
  tripId: z.string().regex(TRIP_ID),
  writeToken: z.string().regex(TOKEN),
  // Only our own https share links are accepted, so a bad answer can never make the app
  // share some other address.
  viewUrl: z.url().refine((u) => u.startsWith('https://') && /\/t\/[A-Za-z0-9_-]{43}$/.test(u)),
  expiresAt: z.iso.datetime({ offset: true }),
});

export interface CreatedTrip extends SharedTrip {
  readonly writeToken: string;
}

export async function createSharedTrip(
  input: CreateSharedTripInput,
  installId: string,
): Promise<CreatedTrip> {
  const created = await apiRequest('/v1/trips', CreatedSchema, {
    method: 'POST',
    body: { packVersion: input.packVersion, route: input.route, alarmAt: input.alarmAt },
    installId,
  });
  return {
    tripId: created.tripId,
    writeToken: created.writeToken,
    viewUrl: created.viewUrl,
    expiresAtMs: Date.parse(created.expiresAt),
  };
}

export async function putStatus(
  tripId: string,
  writeToken: string,
  status: NumberedStatus,
): Promise<void> {
  await apiSend(`/v1/trips/${encodeURIComponent(tripId)}/status`, {
    method: 'PUT',
    bearer: writeToken,
    body: {
      seq: status.seq,
      stationIndex: status.stationIndex,
      state: status.state,
      confidence: status.confidence,
      at: new Date(status.atMs).toISOString(),
    },
  });
}

export async function endSharedTrip(tripId: string, writeToken: string): Promise<void> {
  await apiSend(`/v1/trips/${encodeURIComponent(tripId)}`, {
    method: 'DELETE',
    bearer: writeToken,
  });
}
