import test from 'node:test';
import assert from 'node:assert/strict';
import {
  factoryWipeDevice,
  isKoshStorageKey,
  listKoshStorageKeys,
} from './deviceReset';

test('isKoshStorageKey matches only kosh_-prefixed keys case-insensitively', () => {
  assert.equal(isKoshStorageKey('kosh_lang'), true);
  assert.equal(isKoshStorageKey('KOSH_pin_lock_v1'), true);
  assert.equal(isKoshStorageKey('kosh_pin_lock_v1::ws_branch'), true);
  assert.equal(isKoshStorageKey('other_app_key'), false);
  assert.equal(isKoshStorageKey('my_kosh_note'), false);
});

test('listKoshStorageKeys filters storage keys strictly to Kosh namespace', () => {
  const keys = ['kosh_lang', 'theme_external', 'kosh_pin_lock_v1', 'user_pref'];
  const fakeStorage = {
    get length() {
      return keys.length;
    },
    key(index: number) {
      return keys[index] ?? null;
    },
  };
  assert.deepEqual(listKoshStorageKeys(fakeStorage), ['kosh_lang', 'kosh_pin_lock_v1']);
});

test('factoryWipeDevice runs cleanly in non-browser Node environments', async () => {
  const result = await factoryWipeDevice();
  assert.equal(result.removedLocalKeys, 0);
  assert.equal(result.deletedDb, false);
  assert.equal(result.clearedCaches, 0);
});
