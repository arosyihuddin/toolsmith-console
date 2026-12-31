import { describe, expect, test } from 'bun:test';
import { joinShortcut, keyName, modifierOf, splitShortcut } from '../src/lib/utils/shortcut-keys';

describe('shortcut keys', () => {
  test('maps browser key events to stored names', () => {
    expect(keyName({ key: 'T', code: 'KeyT' })).toBe('t');
    expect(keyName({ key: '!', code: 'Digit1' })).toBe('1');
    expect(keyName({ key: 'Enter', code: 'Enter' })).toBe('enter');
    expect(keyName({ key: 'F5', code: 'F5' })).toBe('f5');
    expect(keyName({ key: '+', code: 'Equal' })).toBe('equal');
    expect(keyName({ key: 'PrintScreen', code: 'PrintScreen' })).toBeNull();
    expect(modifierOf({ key: 'Super', code: 'MetaLeft' })).toBe('super');
  });

  test('splits and joins the stored format', () => {
    expect(splitShortcut('ctrl++')).toEqual({ modifiers: ['ctrl'], key: '+' });
    expect(splitShortcut('win+enter')).toEqual({ modifiers: ['super'], key: 'enter' });
    expect(splitShortcut('ctrl+shift')).toEqual({ modifiers: ['ctrl', 'shift'], key: '' });
    expect(joinShortcut(['shift', 'ctrl', 'shift'], 't')).toBe('ctrl+shift+t');
  });
});
