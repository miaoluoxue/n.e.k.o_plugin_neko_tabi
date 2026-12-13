"""Bounded per-session life diary, separate from companion context."""

import json
import re
from pathlib import Path
from threading import Lock
from typing import Any

from .state_store import JsonStateStore

KINDS = frozenset({
    'paid', 'soldOut', 'stock', 'bag', 'wage', 'tip', 'refund', 'weekly', 'sale', 'wish', 'shared',
})
LIMIT = 40
MAX_SAFE = 2**53 - 1
TOKEN = re.compile(r'[A-Za-z0-9_.:-]+')


def _token(value: Any, limit: int) -> bool:
    return isinstance(value, str) and len(value) <= limit and bool(TOKEN.fullmatch(value))


def _validate(row: Any) -> dict[str, Any]:
    if not isinstance(row, dict) or row.keys() - {'day', 'kind', 'id', 'price', 'key'}:
        raise ValueError
    day, kind, price = row.get('day'), row.get('kind'), row.get('price')
    if type(day) is not int or not 1 <= day <= MAX_SAFE:
        raise ValueError
    if type(price) is not int or not 0 <= price <= MAX_SAFE:
        raise ValueError
    if not isinstance(kind, str) or kind not in KINDS or not _token(row.get('id'), 80):
        raise ValueError
    if 'key' in row and not _token(row['key'], 160):
        raise ValueError
    return row


def parse_event(text: str) -> dict[str, Any]:
    if not isinstance(text, str) or len(text) > 512:
        raise ValueError
    return _validate(json.loads(text))


class LifeDiary:
    def __init__(self, memory_root: Path) -> None:
        self._store = JsonStateStore(memory_root / 'life_diary')
        self._lock = Lock()

    def _read(self, session: str) -> list[dict[str, Any]]:
        # Only a missing file may start an empty diary.
        try:
            raw = self._store.path_for(session).read_text(encoding='utf-8')
        except FileNotFoundError:
            return []
        data = json.loads(raw)
        if not isinstance(data, dict) or data.get('version') != 1 or not isinstance(data.get('entries'), list):
            raise ValueError
        return [_validate(row) for row in data['entries'][-LIMIT:]]

    def record(self, session: str, event: dict[str, Any]) -> dict[str, Any]:
        row = _validate(event)
        with self._lock:
            entries = self._read(session)
            if any(old.get('key', old) == row.get('key', row) for old in entries):
                return {'recorded': False, 'count': len(entries)}
            entries.append(row)
            entries = entries[-LIMIT:]
            self._store.save(session, {'version': 1, 'entries': entries})
            return {'recorded': True, 'count': len(entries)}
