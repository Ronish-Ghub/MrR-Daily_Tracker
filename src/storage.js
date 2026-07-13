// Standalone replacement for the Claude-artifact `window.storage` API.
// Uses localStorage so data persists on-device between sessions.
// Swap this out for a real backend (e.g. Supabase, Firebase) later if you
// want data to sync across devices instead of staying on one phone.

const PREFIX = "dailyforge:";

export async function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export async function saveJSON(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch (e) {
    console.error("storage save failed", key, e);
    return false;
  }
}
