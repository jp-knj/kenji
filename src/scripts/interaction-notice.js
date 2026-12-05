const STORAGE_KEY = 'kenji-interactions-v1';

export function readInteractionChoice() {
  try {
    const choice = sessionStorage.getItem(STORAGE_KEY);
    return choice === 'on' || choice === 'off' ? choice : null;
  } catch { return null; }
}
