"""Exercise private diary storage and plugin hooks without a host."""

import asyncio
import json
import sys
import tempfile
import unittest
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from backend.life_diary import LIMIT, LifeDiary, parse_event
from backend.state_store import JsonStateStore

ROW = dict(day=1, kind='paid', id='berry_pudding', price=14)


class DiaryTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.diary = LifeDiary(self.root)
        self.store = JsonStateStore(self.root / 'life_diary')

    def test_round_trip_keys_and_isolation(self):
        old = JsonStateStore(self.root)
        old.save('a', {'version': 1, 'recent': []})
        self.assertTrue(self.diary.record('a', ROW)['recorded'])
        self.assertFalse(LifeDiary(self.root).record('a', ROW)['recorded'])
        self.assertTrue(self.diary.record('b', ROW)['recorded'])
        for key in ['1:paid:1', '1:paid:2']:
            self.assertTrue(self.diary.record('a', dict(ROW, key=key))['recorded'])
            self.assertFalse(self.diary.record('a', dict(ROW, key=key, price=2))['recorded'])
        self.assertEqual(len(self.store.load('a')['entries']), 3)
        self.assertEqual(self.store.load('b')['entries'], [ROW])
        self.assertEqual(old.load('a'), {'version': 1, 'recent': []})

    def test_limit_and_order(self):
        for day in range(1, LIMIT + 3):
            self.diary.record('a', dict(ROW, day=day))
        entries = self.store.load('a')['entries']
        self.assertEqual([e['day'] for e in entries], list(range(3, LIMIT + 3)))

    def test_contract(self):
        for kind in 'paid soldOut stock bag wage tip refund weekly sale wish shared'.split():
            row = dict(ROW, kind=kind, price=0)
            self.assertEqual(parse_event(json.dumps(row)), row)
        for change in [dict(day=True), dict(day=0), dict(price=-1), dict(price=1.5),
                       dict(price=2**53), dict(id=''), dict(id='a'*81), dict(key=None),
                       dict(key='a b'), dict(text='extra'), dict(kind=[]), dict(kind='pet')]:
            with self.assertRaises(ValueError):
                parse_event(json.dumps(dict(ROW, **change)))
        for text in ['{', '[]', '{}', ' ' * 513 + json.dumps(ROW)]:
            with self.assertRaises(ValueError):
                parse_event(text)

    def test_bad_file_not_replaced(self):
        path = self.store.path_for('a')
        for text in ['{', '{"version":2,"entries":[]}']:
            path.write_text(text, encoding='utf-8')
            with self.assertRaises(ValueError):
                self.diary.record('a', ROW)
            self.assertEqual(path.read_text(encoding='utf-8'), text)


class PluginTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

        def decorator(**kwargs):
            return lambda fn: fn

        sdk = SimpleNamespace(NekoPluginBase=object, neko_plugin=lambda cls: cls,
                              plugin_entry=decorator, lifecycle=decorator, message=decorator,
                              ui=SimpleNamespace(context=decorator), Ok=dict, Err=str, SdkError=str)
        spec = spec_from_file_location('backend.plugin', Path(__file__).parents[1] / 'backend/plugin.py')
        module = module_from_spec(spec)
        with patch.dict(sys.modules, {'plugin.sdk.plugin': sdk}):
            spec.loader.exec_module(module)
        self.plugin = object.__new__(module.NekoTabiPlugin)
        self.plugin.ctx = SimpleNamespace()
        self.plugin.logger = Mock()

    def test_static_ui_only_caches_versioned_builds_long_term(self):
        dist = self.root / 'dist'
        dist.mkdir()
        self.plugin.config_dir = self.root
        self.plugin.data_path = self.root.joinpath
        self.plugin.register_static_ui = Mock()
        for base, policy in [('', 'no-cache'), ('<base href="./dev/">', 'no-cache'),
                             ('<base href="./app-0123456789abcdef/">',
                              'public, max-age=31536000, immutable')]:
            with self.subTest(base=base):
                (dist / 'index.html').write_text(base, encoding='utf-8')
                self.plugin.register_static_ui.reset_mock()
                result = asyncio.run(self.plugin.startup())
                self.assertEqual(result['status'], 'ready')
                self.plugin.register_static_ui.assert_called_once_with(
                    'dist', index_file='index.html', cache_control=policy)

    def test_entry_bypasses_companion_even_with_announce(self):
        plugin = self.plugin
        plugin._diary = LifeDiary(self.root)
        store = JsonStateStore(self.root / 'life_diary')

        def send(text):
            return asyncio.run(plugin.entry_event('life_diary', text, announce=True, _ctx={'user_id': 'a'}))

        self.assertEqual(send(json.dumps(ROW)), {'recorded': True, 'count': 1})
        self.assertEqual(store.load('local:a')['entries'], [ROW])
        self.assertEqual(send('not json'), 'invalid_life_diary_event')
        with patch.object(JsonStateStore, 'save', side_effect=OSError):
            self.assertEqual(send(json.dumps(dict(ROW, day=2))), 'life_diary_save_failed')
        plugin._diary = None
        self.assertEqual(send(json.dumps(ROW)), 'life_diary_unavailable')
