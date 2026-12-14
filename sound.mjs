export const SOUND_STORAGE_KEY = 'krushka_sound';

export function readSoundPref(storage = globalThis.localStorage) {
  try {
    return storage?.getItem?.(SOUND_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeSoundPref(on, storage = globalThis.localStorage) {
  try {
    storage?.setItem?.(SOUND_STORAGE_KEY, on ? '1' : '0');
    return true;
  } catch {
    return false;
  }
}

export function soundToggleLabel(on) {
  return on ? 'Звук вкл' : 'Звук выкл';
}
