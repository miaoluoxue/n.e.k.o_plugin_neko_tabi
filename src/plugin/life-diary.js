// Send only structured life records over the existing host event queue.
import { reportHostEvent } from './host-events.js';

const kinds = new Set([
  'paid', 'soldOut', 'stock', 'bag', 'wage', 'tip', 'refund', 'weekly', 'sale', 'wish', 'shared',
]);

function token(value, limit) {
  return typeof value === 'string' && value.length <= limit && /^[A-Za-z0-9_.:-]+$/.test(value);
}

export function reportLifeDiary(row) {
  if (!row) return;
  const { day, kind, id, price, key } = row;
  if (!Number.isSafeInteger(day) || day < 1 || !kinds.has(kind) || !token(id, 80)) return;
  if (!Number.isSafeInteger(price) || price < 0 || (key !== undefined && !token(key, 160))) return;
  reportHostEvent('life_diary', JSON.stringify({ day, kind, id, price, key }));
}
