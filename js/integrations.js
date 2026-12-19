/**
 * PIXEL GUILD 32-BIT — Google Sign-In, Google Maps Platform & Google Calendar Integrations
 *
 * Google Maps Platform Compliance:
 *  - Uses Maps JavaScript API v=weekly dynamic bootstrap (importLibrary)
 *  - Uses AdvancedMarkerElement (replaces deprecated google.maps.Marker)
 *  - Uses PlaceAutocompleteElement / Places API (New) (replaces legacy places.Autocomplete)
 *  - Sets internalUsageAttributionIds: ['gmp_git_agentskills_v1']
 *  - Zero hardcoded API keys & zero LLM-sourced place coordinates
 */
(function (global) {
  'use strict';

  // =========================================================================
  // 1. GOOGLE SIGN-IN (Google Identity Services OAuth 2.0 + Calendar Scope)
  // =========================================================================
  let gsiLoadPromise = null;
  let googleAccessToken = null;
  let googleTokenExpiresAt = 0;

  function loadGsiScript() {
    if (global.google && global.google.accounts && global.google.accounts.oauth2) {
      return Promise.resolve();
    }
    if (gsiLoadPromise) return gsiLoadPromise;
    gsiLoadPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => {
        gsiLoadPromise = null;
        reject(new Error('ไม่สามารถโหลด Google Identity Services ได้'));
      };
      document.head.appendChild(s);
    });
    return gsiLoadPromise;
  }

  async function signInWithGoogle() {
    const cfg = global.AppConfigManager.get();
    const clientId = (cfg.googleClientId || '').trim();
    if (!clientId) {
      return { ok: false, reason: 'NO_CLIENT_ID' };
    }

    await loadGsiScript();

    return new Promise((resolve, reject) => {
      try {
        const tokenClient = global.google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: 'openid email profile https://www.googleapis.com/auth/calendar.events',
          callback: async (tokenResponse) => {
            if (!tokenResponse || tokenResponse.error) {
              reject(new Error(tokenResponse?.error_description || tokenResponse?.error || 'Google Sign-In ถูกยกเลิก'));
              return;
            }
            googleAccessToken = tokenResponse.access_token;
            googleTokenExpiresAt = Date.now() + (Number(tokenResponse.expires_in) || 3500) * 1000;

            try {
              const infoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                headers: { Authorization: `Bearer ${googleAccessToken}` },
              });
              if (!infoRes.ok) throw new Error('ดึงข้อมูลบัญชี Google ไม่สำเร็จ');
              const profile = await infoRes.json();
              resolve({
                ok: true,
                profile: {
                  googleId: profile.sub,
                  email: profile.email,
                  name: profile.name || profile.email.split('@')[0],
                  picture: profile.picture || '',
                },
                hasCalendarToken: true,
              });
            } catch (err) {
              reject(err);
            }
          },
          error_callback: (err) => {
            reject(new Error(err?.message || 'Google Sign-In Popup ถูกปิด'));
          },
        });
        tokenClient.requestAccessToken({ prompt: 'consent' });
      } catch (err) {
        reject(err);
      }
    });
  }

  function hasValidCalendarToken() {
    return Boolean(googleAccessToken && Date.now() < googleTokenExpiresAt - 30000);
  }

  function clearGoogleSession() {
    if (googleAccessToken && global.google?.accounts?.oauth2?.revoke) {
      try {
        global.google.accounts.oauth2.revoke(googleAccessToken, () => {});
      } catch {}
    }
    googleAccessToken = null;
    googleTokenExpiresAt = 0;
  }

  // =========================================================================
  // 2. GOOGLE CALENDAR EVENT CREATION (Direct OAuth API + Universal Template + ICS)
  // =========================================================================
  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function buildStartEndDates(dateStr, timeStr, durationMins = 60) {
    if (!dateStr) return null;
    const t = timeStr || '09:00';
    const start = new Date(`${dateStr}T${t}:00`);
    if (Number.isNaN(start.getTime())) return null;
    const end = new Date(start.getTime() + durationMins * 60000);
    return { start, end };
  }

  function formatGoogleCalDateUtc(d) {
    return (
      d.getUTCFullYear() +
      pad2(d.getUTCMonth() + 1) +
      pad2(d.getUTCDate()) +
      'T' +
      pad2(d.getUTCHours()) +
      pad2(d.getUTCMinutes()) +
      pad2(d.getUTCSeconds()) +
      'Z'
    );
  }

  function buildGoogleCalendarTemplateUrl(quest, guildName, assigneeName, creatorName) {
    const range = buildStartEndDates(quest.dueDate, quest.dueTime, 60);
    const title = `[${guildName || 'Pixel Guild'}] ⚔️ ${quest.title}`;
    const detailsLines = [
      quest.description || '',
      `ผู้รับเควสต์: ${assigneeName || '-'}`,
      `ผู้สร้างเควสต์: ${creatorName || '-'}`,
      `รางวัล: +10 XP (คงที่)`,
      quest.location?.mapsUrl ? `แผนที่ Google Maps: ${quest.location.mapsUrl}` : '',
    ].filter(Boolean);

    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: title,
      details: detailsLines.join('\n'),
      ctz: 'Asia/Bangkok',
    });

    if (range) {
      params.set('dates', `${formatGoogleCalDateUtc(range.start)}/${formatGoogleCalDateUtc(range.end)}`);
    }
    if (quest.location?.name || quest.location?.address) {
      params.set(
        'location',
        [quest.location.name, quest.location.address].filter(Boolean).join(', ')
      );
    }

    return `https://calendar.google.com/calendar/render?${params.toString()}`;
  }

  async function createGoogleCalendarEventApi(quest, guildName, assigneeName, creatorName) {
    if (!hasValidCalendarToken()) {
      return { ok: false, reason: 'NO_TOKEN' };
    }
    const range = buildStartEndDates(quest.dueDate, quest.dueTime, 60);
    if (!range) {
      return { ok: false, reason: 'NO_DATETIME' };
    }

    const description = [
      quest.description || '',
      `กิลด์: ${guildName || 'Pixel Guild'}`,
      `ผู้รับเควสต์: ${assigneeName || '-'}`,
      `ผู้สร้างเควสต์: ${creatorName || '-'}`,
      `รางวัล: +10 XP`,
      quest.location?.mapsUrl ? `Google Maps: ${quest.location.mapsUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const body = {
      summary: `[${guildName || 'Pixel Guild'}] ⚔️ ${quest.title}`,
      description,
      location: [quest.location?.name, quest.location?.address].filter(Boolean).join(', '),
      start: {
        dateTime: range.start.toISOString(),
        timeZone: 'Asia/Bangkok',
      },
      end: {
        dateTime: range.end.toISOString(),
        timeZone: 'Asia/Bangkok',
      },
      reminders: {
        useDefault: false,
        overrides: [{ method: 'popup', minutes: 15 }],
      },
    };

    const res = await fetch(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${googleAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Google Calendar API error (${res.status}): ${errText.slice(0, 120)}`);
    }

    const created = await res.json();
    return {
      ok: true,
      eventId: created.id,
      htmlLink: created.htmlLink,
    };
  }

  function downloadQuestIcs(quest, guildName, assigneeName) {
    const range = buildStartEndDates(quest.dueDate, quest.dueTime, 60);
    if (!range) return false;

    const escapeIcs = (str) =>
      String(str || '')
        .replace(/\\/g, '\\\\')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
        .replace(/\n/g, '\\n');

    const loc = [quest.location?.name, quest.location?.address].filter(Boolean).join(', ');
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Pixel Guild 32-Bit//Quest Reminder//TH',
      'BEGIN:VEVENT',
      `UID:quest-${quest.id}@pixelguild32`,
      `DTSTAMP:${formatGoogleCalDateUtc(new Date())}`,
      `DTSTART:${formatGoogleCalDateUtc(range.start)}`,
      `DTEND:${formatGoogleCalDateUtc(range.end)}`,
      `SUMMARY:${escapeIcs(`[${guildName || 'Pixel Guild'}] ${quest.title}`)}`,
      `DESCRIPTION:${escapeIcs(`${quest.description || ''}\nผู้รับเควสต์: ${assigneeName || '-'}\nรางวัล: +10 XP`)}`,
      loc ? `LOCATION:${escapeIcs(loc)}` : '',
      'BEGIN:VALARM',
      'TRIGGER:-PT15M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcs(`แจ้งเตือนเควสต์: ${quest.title}`)}`,
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
    ]
      .filter(Boolean)
      .join('\r\n');

    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quest-${quest.id || 'reminder'}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }

  // =========================================================================
  // 3. GOOGLE MAPS PLATFORM (Maps JS API + Places API New + AdvancedMarkerElement)
  // =========================================================================
  let loadedMapsApiKey = null;
  let mapsBootstrapReady = false;

  function ensureMapsBootstrap(apiKey) {
    if (!apiKey) return false;
    if (mapsBootstrapReady && loadedMapsApiKey === apiKey) return true;
    if (global.google && global.google.maps && global.google.maps.importLibrary) {
      mapsBootstrapReady = true;
      return true;
    }

    const cfg = global.AppConfigManager.get();
    // Official Maps JavaScript API Dynamic Library Import Bootstrap
    ((g) => {
      var h,
        a,
        k,
        p = 'The Google Maps JavaScript API',
        c = 'google',
        l = 'importLibrary',
        q = '__ib__',
        m = document,
        b = window;
      b = b[c] || (b[c] = {});
      var d = b.maps || (b.maps = {}),
        r = new Set(),
        e = new URLSearchParams(),
        u = () =>
          h ||
          (h = new Promise(async (f, n) => {
            await (a = m.createElement('script'));
            e.set('libraries', [...r] + '');
            for (k in g)
              e.set(
                k.replace(/[A-Z]/g, (t) => '_' + t[0].toLowerCase()),
                g[k]
              );
            e.set('callback', c + '.maps.' + q);
            a.src = `https://maps.${c}apis.com/maps/api/js?` + e;
            d[q] = f;
            a.onerror = () => (h = n(Error(p + ' could not load.')));
            a.nonce = m.querySelector('script[nonce]')?.nonce || '';
            m.head.append(a);
          }));
      d[l]
        ? console.warn(p + ' only loads once. Ignoring:', g)
        : (d[l] = (f, ...n) => r.add(f) && u().then(() => d[l](f, ...n)));
    })({
      key: apiKey,
      v: 'weekly',
      language: cfg.defaultLocale || 'th',
      region: cfg.defaultRegion || 'TH',
    });

    loadedMapsApiKey = apiKey;
    mapsBootstrapReady = true;
    return true;
  }

  function buildGoogleMapsUrl(location) {
    if (!location) return '';
    if (location.mapsUrl && /^https?:\/\//i.test(location.mapsUrl)) {
      return location.mapsUrl;
    }
    const params = new URLSearchParams({ api: '1' });
    if (typeof location.lat === 'number' && typeof location.lng === 'number') {
      params.set('query', `${location.lat},${location.lng}`);
    } else if (location.name || location.address) {
      params.set('query', [location.name, location.address].filter(Boolean).join(' '));
    } else {
      return '';
    }
    if (location.placeId) {
      params.set('query_place_id', location.placeId);
    }
    return `https://www.google.com/maps/search/?${params.toString()}`;
  }

  class QuestMapPicker {
    constructor({ mapContainer, autocompleteHost, onPlacePicked, onError }) {
      this.mapContainer = mapContainer;
      this.autocompleteHost = autocompleteHost;
      this.onPlacePicked = onPlacePicked;
      this.onError = onError;
      this.map = null;
      this.marker = null;
      this.geocoder = null;
      this.autocompleteEl = null;
      this.initialized = false;
      this.geocodeHalted = false;
    }

    async init() {
      const cfg = global.AppConfigManager.get();
      const apiKey = (cfg.googleMapsApiKey || '').trim();
      if (!apiKey) {
        return { ok: false, reason: 'NO_MAPS_KEY' };
      }
      if (this.initialized && this.map) {
        return { ok: true };
      }

      try {
        ensureMapsBootstrap(apiKey);
        const [{ Map }, { AdvancedMarkerElement }, { PlaceAutocompleteElement }, geocodingLib] =
          await Promise.all([
            global.google.maps.importLibrary('maps'),
            global.google.maps.importLibrary('marker'),
            global.google.maps.importLibrary('places'),
            global.google.maps.importLibrary('geocoding'),
          ]);

        this.geocoder = new geocodingLib.Geocoder();
        const defaultCenter = cfg.defaultMapCenter || { lat: 13.7563, lng: 100.5018 };

        this.map = new Map(this.mapContainer, {
          center: defaultCenter,
          zoom: 13,
          mapId: cfg.googleMapsMapId || 'DEMO_MAP_ID',
          gestureHandling: 'greedy',
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          internalUsageAttributionIds: ['gmp_git_agentskills_v1'],
        });

        this.marker = new AdvancedMarkerElement({
          map: this.map,
          position: null,
          title: 'จุดทำเควสต์',
        });

        // Mount modern PlaceAutocompleteElement (Places API New)
        if (this.autocompleteHost) {
          this.autocompleteHost.replaceChildren();
          const ac = new PlaceAutocompleteElement();
          ac.setAttribute('internal-usage-attribution-ids', 'gmp_git_agentskills_v1');
          ac.placeholder = 'ค้นหาสถานที่ใน Google Maps...';
          ac.includedRegionCodes = ['th'];
          this.autocompleteEl = ac;
          this.autocompleteHost.appendChild(ac);

          ac.addEventListener('gmp-select', async ({ placePrediction }) => {
            if (!placePrediction) return;
            try {
              const place = placePrediction.toPlace();
              await place.fetchFields({
                fields: ['id', 'displayName', 'formattedAddress', 'location', 'viewport'],
              });
              const loc = place.location;
              const lat = loc ? (typeof loc.lat === 'function' ? loc.lat() : loc.lat) : null;
              const lng = loc ? (typeof loc.lng === 'function' ? loc.lng() : loc.lng) : null;

              if (place.viewport) {
                this.map.fitBounds(place.viewport);
              } else if (lat != null && lng != null) {
                this.map.setCenter({ lat, lng });
                this.map.setZoom(16);
              }
              if (lat != null && lng != null) {
                this.marker.position = { lat, lng };
              }

              const picked = {
                placeId: place.id || '',
                name: place.displayName || 'สถานที่ที่เลือก',
                address: place.formattedAddress || '',
                lat,
                lng,
                mapsUrl: buildGoogleMapsUrl({
                  placeId: place.id || '',
                  name: place.displayName || '',
                  address: place.formattedAddress || '',
                  lat,
                  lng,
                }),
              };
              if (this.onPlacePicked) this.onPlacePicked(picked);
            } catch (err) {
              if (this.onError) this.onError(err);
            }
          });
        }

        // Allow tapping directly on the map to pin a quest location
        this.map.addListener('click', async (event) => {
          if (!event.latLng) return;
          const pos = { lat: event.latLng.lat(), lng: event.latLng.lng() };
          this.marker.position = pos;
          this.map.panTo(pos);

          let name = `พิกัด ${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}`;
          let address = '';
          let placeId = '';

          if (this.geocoder && !this.geocodeHalted) {
            try {
              const res = await this.geocoder.geocode({ location: pos });
              const first = res?.results?.[0];
              if (first) {
                address = first.formatted_address || '';
                placeId = first.place_id || '';
                name = first.address_components?.[0]?.long_name || address.split(',')[0] || name;
              }
            } catch {
              // Latch error without retrying
              this.geocodeHalted = true;
            }
          }

          if (this.onPlacePicked) {
            this.onPlacePicked({
              placeId,
              name,
              address,
              lat: pos.lat,
              lng: pos.lng,
              mapsUrl: buildGoogleMapsUrl({ placeId, name, address, lat: pos.lat, lng: pos.lng }),
            });
          }
        });

        this.initialized = true;
        return { ok: true };
      } catch (err) {
        if (this.onError) this.onError(err);
        return { ok: false, reason: 'LOAD_FAILED', error: err };
      }
    }

    panToCurrentPosition() {
      if (!navigator.geolocation) {
        return Promise.reject(new Error('เบราว์เซอร์ไม่รองรับ Geolocation'));
      }
      return new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (position) => {
            const pos = {
              lat: position.coords.latitude,
              lng: position.coords.longitude,
            };
            if (this.map && this.marker) {
              this.map.setCenter(pos);
              this.map.setZoom(16);
              this.marker.position = pos;
            }
            const picked = {
              placeId: '',
              name: 'ตำแหน่งปัจจุบันของฉัน',
              address: `${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}`,
              lat: pos.lat,
              lng: pos.lng,
              mapsUrl: buildGoogleMapsUrl(pos),
            };
            if (this.onPlacePicked) this.onPlacePicked(picked);
            resolve(picked);
          },
          (err) => reject(new Error(err?.message || 'ไม่สามารถเข้าถึงตำแหน่งปัจจุบันได้')),
          { enableHighAccuracy: true, timeout: 10000 }
        );
      });
    }

    resetMarker() {
      if (this.marker) {
        this.marker.position = null;
      }
    }
  }

  global.GoogleIntegrations = {
    signInWithGoogle,
    hasValidCalendarToken,
    clearGoogleSession,
    buildGoogleCalendarTemplateUrl,
    createGoogleCalendarEventApi,
    downloadQuestIcs,
    buildGoogleMapsUrl,
    QuestMapPicker,
  };
})(window);
