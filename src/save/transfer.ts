import { migrateSave } from '../core/storage.ts';
import { cleanVisit, freshVisit, visitMigrations, type Visit } from './visit.ts';
import residents from '../../data/cats.json' with { type:'json' };

export const maxVisitBytes = 256 * 1024;

/** Compare validated JSON by value, independently of key order. Never repair a partial import silently. */
function matches(actual:unknown, expected:unknown):boolean {
  if (actual === expected) return true;
  if (!actual || !expected || typeof actual !== 'object' || typeof expected !== 'object') return false;
  if (Array.isArray(actual) !== Array.isArray(expected)) return false;
  return Object.keys(actual).length === Object.keys(expected).length &&
    Object.entries(expected).every(([key, value]) =>
      Object.hasOwn(actual,key) && matches((actual as Record<string, unknown>)[key],value));
}

export function exportVisit(visit:Visit):string {
  return JSON.stringify({ format:'tuxedocafe-visit', version:1, visit:cleanVisit(visit) });
}

export function importVisit(raw:string):Visit {
  if (raw.length > maxVisitBytes || new TextEncoder().encode(raw).length > maxVisitBytes) throw new Error('File too large');
  const file = JSON.parse(raw) as {format:string; version:number; visit:Visit};
  if (file?.format !== 'tuxedocafe-visit' || file.version !== 1) throw new Error('Unknown visit format');
  const current = freshVisit().schemaVersion;
  const migrated = migrateSave(file.visit, current, visitMigrations) as Visit;
  const result = cleanVisit(migrated);
  const { ledger } = result;
  const known = new Set(residents.cats.map(cat => cat.id));
  if (!result.profile || !matches(ledger, migrated.ledger) || !matches(result.profile, migrated.profile)
    || typeof migrated.waterDone !== 'boolean' || (!ledger.credited && ledger.session)
    || [...Object.keys(ledger.bonds),...ledger.immune,...ledger.activeNip].some(id => !known.has(id))
    || (file.visit.schemaVersion === current && !matches(result, migrated))) {
    throw new Error('Incomplete or invalid visit');
  }
  return result;
}
