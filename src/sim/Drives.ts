// Drives (brief §4.2): player goals gated by unlockIf and finished by completeWhen. Completion sticks.
import { evaluate } from './Conditions';
import type { DriveDef, DriveStatus, SimSnapshot } from './types';

export function driveStatus(def: DriveDef, s: SimSnapshot): DriveStatus {
  if (s.drives[def.id] === 'complete') return 'complete';
  const unlocked = def.unlockIf === null || evaluate(def.unlockIf, s);
  if (!unlocked) return 'locked';
  return evaluate(def.completeWhen, s) ? 'complete' : 'active';
}
