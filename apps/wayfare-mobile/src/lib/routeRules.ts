/** Whether a journey's Route tab offers recording. Pure; tested in __tests__/route-rules.test.ts. */
import { tripPhase } from './format';

/**
 * 'recording': it is recording now (Stop is always offered). 'completed': marked complete, so the
 * route is kept as it is (reopen to record). 'over': its dates have passed, so starting asks first.
 * 'ready': record freely.
 */
export function routeRecordingState(
  status: string | null | undefined,
  startsOn: string | null | undefined,
  endsOn: string | null | undefined,
  tracking: boolean,
  today: Date = new Date()
): 'recording' | 'completed' | 'over' | 'ready' {
  if (tracking) return 'recording';
  if (status === 'completed') return 'completed';
  if (tripPhase(startsOn, endsOn, today) === 'past') return 'over';
  return 'ready';
}
