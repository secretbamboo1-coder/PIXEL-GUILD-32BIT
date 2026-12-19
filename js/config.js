/**
 * PIXEL GUILD 32-BIT — Runtime & API Integration Configuration
 *
 * IMPORTANT SECURITY NOTE:
 * Never commit production API keys or secrets directly into public repositories.
 * You can configure keys via:
 *  1) In-App Settings (Profile -> ตั้งค่า Google API) stored in localStorage on your device
 *  2) Local environment variables via `/api/public-config` (GOOGLE_OAUTH_CLIENT_ID, GOOGLE_MAPS_API_KEY)
 */
(function (global) {
  'use strict';

  const CONFIG_STORAGE_KEY = 'pixel_guild_32bit_runtime_cfg_v1';

  const DEFAULT_CONFIG = {
    appName: 'PIXEL GUILD 32-BIT',
    version: '32-BIT',
    fixedQuestXp: 10,
    assistCreatorXp: 2,
    maxLevel: 100,
    // Leave empty in source code; supply via Settings UI or server env (/api/public-config)
    googleClientId: '',
    googleMapsApiKey: '',
    googleMapsMapId: 'DEMO_MAP_ID',
    defaultLocale: 'th',
    defaultRegion: 'TH',
    defaultMapCenter: { lat: 13.7563, lng: 100.5018 },
  };

  function loadUserOverrides() {
    try {
      const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveUserOverrides(partial) {
    const cur = loadUserOverrides();
    const next = { ...cur, ...partial };
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
    Object.assign(global.APP_CONFIG, DEFAULT_CONFIG, next);
    return global.APP_CONFIG;
  }

  async function hydrateFromServer() {
    try {
      const res = await fetch('/api/public-config', { cache: 'no-store' });
      if (!res.ok) return global.APP_CONFIG;
      const serverCfg = await res.json();
      const userCfg = loadUserOverrides();
      // User local override wins if set; otherwise server public env config applies
      const merged = {
        ...DEFAULT_CONFIG,
        ...(serverCfg.googleClientId ? { googleClientId: serverCfg.googleClientId } : {}),
        ...(serverCfg.googleMapsApiKey ? { googleMapsApiKey: serverCfg.googleMapsApiKey } : {}),
        ...(serverCfg.googleMapsMapId ? { googleMapsMapId: serverCfg.googleMapsMapId } : {}),
        ...Object.fromEntries(Object.entries(userCfg).filter(([, v]) => v !== '' && v != null)),
      };
      Object.assign(global.APP_CONFIG, merged);
    } catch {
      // Offline / static file fallback
    }
    return global.APP_CONFIG;
  }

  global.APP_CONFIG = {
    ...DEFAULT_CONFIG,
    ...loadUserOverrides(),
  };

  global.AppConfigManager = {
    get: () => global.APP_CONFIG,
    save: saveUserOverrides,
    hydrateFromServer,
  };
})(window);
