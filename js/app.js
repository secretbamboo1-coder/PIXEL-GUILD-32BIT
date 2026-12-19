/**
 * PIXEL GUILD 32-BIT — Main Mobile RPG App Controller
 */
(function () {
  'use strict';

  const { Sprites32, GuildStore, GoogleIntegrations, Sound32, AppConfigManager } = window;

  const state = {
    db: null,
    currentUserId: null,
    activeTab: 'guild',
    questFilter: 'open',
    theme: localStorage.getItem('pg32_theme') || 'day',
    avatarPose: 'idle',
    avatarDraft: null,
    pickedLocation: null,
    inspectedMemberId: null,
    selectedGuildIcon: 'shield',
    tick: 0,
  };

  let hallScene = null;
  let mapPicker = null;
  let animRaf = null;

  const $ = (id) => document.getElementById(id);

  // --- Utilities ---
  function toast(msg, type = 'info') {
    const stack = $('toastStack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = `toast-32 ${type === 'xp' ? 'toast-xp' : type === 'assist' ? 'toast-assist' : type === 'err' ? 'toast-err' : ''}`;
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 3400);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatGuildDisplayName(name) {
    const clean = String(name || '').trim();
    if (!clean) return 'PIXEL GUILD';
    return /(GUILD|กิลด์)$/i.test(clean) ? clean : `${clean} GUILD`;
  }

  function getCurrentUser() {
    if (!state.db || !state.currentUserId) return null;
    return state.db.users.find((u) => u.id === state.currentUserId) || null;
  }

  function getActiveGuild() {
    const user = getCurrentUser();
    if (!user || !state.db) return null;
    if (user.activeGuildId) {
      const g = state.db.guilds.find((x) => x.id === user.activeGuildId && x.memberIds.includes(user.id));
      if (g) return g;
    }
    return state.db.guilds.find((x) => x.memberIds.includes(user.id)) || null;
  }

  function getGuildMembers(guild) {
    if (!guild || !state.db) return [];
    const activeQuestsByMember = {};
    (state.db.quests || []).forEach((q) => {
      if (q.guildId === guild.id && q.status === 'open') {
        activeQuestsByMember[q.assigneeId] = (activeQuestsByMember[q.assigneeId] || 0) + 1;
      }
    });
    return guild.memberIds
      .map((id) => state.db.users.find((u) => u.id === id))
      .filter(Boolean)
      .map((u) => ({
        ...u,
        activeQuestCount: activeQuestsByMember[u.id] || 0,
      }));
  }

  function getUserById(id) {
    return state.db?.users?.find((u) => u.id === id) || null;
  }

  function todayDateStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function applyTheme(theme) {
    state.theme = theme === 'night' ? 'night' : 'day';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('pg32_theme', state.theme);
    const icon = $('themeBtnIcon');
    if (icon) icon.textContent = state.theme === 'night' ? '🌙' : '☀️';
    if (hallScene) hallScene.setTheme(state.theme);
  }

  // --- Initialization ---
  async function init() {
    applyTheme(state.theme);

    // Register PWA Service Worker
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    await AppConfigManager.hydrateFromServer();

    const res = await GuildStore.dispatch('getState');
    state.db = res.db;

    const savedUid = GuildStore.getSessionUserId();
    if (savedUid && state.db.users.some((u) => u.id === savedUid)) {
      state.currentUserId = savedUid;
    }

    hallScene = new Sprites32.GuildHall32Scene($('guildHallCanvas'), (memberId) => {
      Sound32.click();
      openMemberModal(memberId);
    });
    hallScene.setTheme(state.theme);

    Sprites32.drawGuildCrest32($('hudCrestCanvas'));

    bindEvents();
    renderAll();
    startAnimationLoop();
  }

  function startAnimationLoop() {
    const loop = () => {
      state.tick += 1;
      const frame = Math.floor(state.tick / 14);
      const blink = state.tick % 130 < 6;

      // Auth mascot preview
      if (!$('authView').classList.contains('hidden')) {
        const c = $('authMascotCanvas');
        if (c) {
          const ctx = c.getContext('2d');
          ctx.clearRect(0, 0, c.width, c.height);
          Sprites32.drawCharacter32(
            ctx,
            {
              skin: '#ffd7ba',
              hairColor: '#4a314d',
              hairStyle: 'spiky',
              outfitColor: '#ff5c8a',
              outfitStyle: 'cloak',
              accessory: 'crown',
              eyeColor: '#4c3a7a',
            },
            { x: 0, y: 0, scale: 4, frame, pose: 'happy', blink }
          );
        }
      }

      // Live 32-Bit My Hero Card on Home Tab
      if (state.currentUserId && state.activeTab === 'guild') {
        const me = getCurrentUser();
        const hc = $('homeMyHeroCanvas');
        if (me && hc) {
          const ctx = hc.getContext('2d');
          ctx.clearRect(0, 0, hc.width, hc.height);
          Sprites32.drawCharacter32(ctx, me.appearance, {
            x: 0,
            y: 0,
            scale: 4,
            frame,
            pose: me.status === 'break' ? 'coffee' : me.status === 'quest' ? 'quest' : me.status === 'happy' ? 'happy' : 'idle',
            blink,
          });
        }
      }

      // Live 32-Bit Guild Hall
      if (state.currentUserId && state.activeTab === 'guild' && hallScene && getActiveGuild()) {
        hallScene.render(state.tick);
      }

      // Live 32-Bit Avatar Editor Preview
      if (state.currentUserId && state.activeTab === 'avatar' && state.avatarDraft) {
        const c = $('avatarEditorCanvas');
        if (c) {
          const ctx = c.getContext('2d');
          ctx.clearRect(0, 0, c.width, c.height);
          Sprites32.drawCharacter32(ctx, state.avatarDraft, {
            x: 0,
            y: 0,
            scale: 6,
            frame,
            pose: state.avatarPose,
            blink,
          });
        }
      }

      // Live Character Sheet Modal Preview
      if (state.inspectedMemberId && !$('memberModal').classList.contains('hidden')) {
        const m = getUserById(state.inspectedMemberId);
        const c = $('memberSheetCanvas');
        if (m && c) {
          const ctx = c.getContext('2d');
          ctx.clearRect(0, 0, c.width, c.height);
          Sprites32.drawCharacter32(ctx, m.appearance, {
            x: 0,
            y: 0,
            scale: 5,
            frame,
            pose: m.status === 'break' ? 'coffee' : m.status === 'quest' ? 'quest' : 'idle',
            blink,
          });
        }
      }

      animRaf = requestAnimationFrame(loop);
    };
    if (animRaf) cancelAnimationFrame(animRaf);
    animRaf = requestAnimationFrame(loop);
  }

  // --- Render Orchestrator ---
  function renderAll() {
    const user = getCurrentUser();
    if (!user) {
      $('authView').classList.remove('hidden');
      $('appView').classList.add('hidden');
      return;
    }

    $('authView').classList.add('hidden');
    $('appView').classList.remove('hidden');

    renderTopHud(user);
    renderGuildTab(user);
    renderQuestsTab(user);
    renderSocialTab(user);
    renderAvatarTab(user);
    renderProfileTab(user);
    updateTabVisibility();
  }

  function updateTabVisibility() {
    document.querySelectorAll('.tab-pane').forEach((el) => el.classList.remove('active'));
    const pane = $(`tab-${state.activeTab}`);
    if (pane) pane.classList.add('active');

    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === state.activeTab);
    });

    const guild = getActiveGuild();
    const showFab = Boolean(guild && (state.activeTab === 'guild' || state.activeTab === 'quests'));
    $('fabAddQuest').classList.toggle('hidden', !showFab);
  }

  function switchTab(tab) {
    state.activeTab = tab;
    Sound32.tab();
    if (tab === 'avatar') {
      const u = getCurrentUser();
      if (u) syncAvatarFormFromUser(u);
    }
    updateTabVisibility();
    $('mainScroll').scrollTop = 0;
  }

  // --- Top HUD ---
  function renderTopHud(user) {
    const guild = getActiveGuild();
    Sprites32.drawGuildCrest32($('hudCrestCanvas'), guild?.icon || 'shield');

    if (guild) {
      const gLv = guild.level || 1;
      const gXp = guild.xp || 0;
      const gNeed = GuildStore.getGuildXpToNext(gLv);
      const gPct = gLv >= GuildStore.MAX_GUILD_LEVEL ? 100 : Math.min(100, Math.round((gXp / gNeed) * 100));

      $('hudGuildName').textContent = formatGuildDisplayName(guild.name);
      $('hudGuildLevel').textContent = gLv >= GuildStore.MAX_GUILD_LEVEL ? 'LV.25 MAX' : `LV.${gLv}`;
      $('hudGuildCode').textContent = guild.code;
      $('hudMemberCount').textContent = `${guild.memberIds.length} สมาชิก`;
      $('hudGuildXpRow').classList.remove('hidden');
      $('hudGuildXpFill').style.width = `${gPct}%`;
      $('hudGuildXpText').textContent = gLv >= GuildStore.MAX_GUILD_LEVEL ? 'MAX XP' : `${gXp}/${gNeed} XP`;
    } else {
      $('hudGuildName').textContent = 'ยังไม่ได้เข้ากิลด์';
      $('hudGuildLevel').textContent = 'LV.0';
      $('hudGuildCode').textContent = 'สร้างกิลด์เลย';
      $('hudMemberCount').textContent = '0 สมาชิก';
      $('hudGuildXpRow').classList.add('hidden');
    }

    const pendingInvites = (state.db.invites || []).filter(
      (i) => i.toUserId === user.id && i.status === 'pending'
    );
    const invCount = pendingInvites.length;
    $('inviteBellBadge').textContent = String(invCount);
    $('inviteBellBadge').classList.toggle('hidden', invCount === 0);
    $('navInviteBadge').textContent = String(invCount);
    $('navInviteBadge').classList.toggle('hidden', invCount === 0);

    const myOpenQuests = guild
      ? (state.db.quests || []).filter(
          (q) => q.guildId === guild.id && q.status === 'open' && q.assigneeId === user.id
        ).length
      : 0;
    $('navQuestBadge').textContent = String(myOpenQuests);
    $('navQuestBadge').classList.toggle('hidden', myOpenQuests === 0);
  }

  // --- TAB 1: Guild Hall & Roster ---
  function renderMyHeroHomeCard(user) {
    const cls = GuildStore.RPG_CLASSES[user.rpgClass] || GuildStore.RPG_CLASSES.Adventurer;
    const rank = GuildStore.getRankBadge(user.level);
    const need = GuildStore.getXpToNext(user.level);
    const pct = Math.min(100, Math.round(((user.xp || 0) / need) * 100));
    const statusMap = {
      idle: '🔥 พร้อมลุย',
      quest: '⚔️ กำลังทำเควสต์',
      break: '☕ พักจิบกาแฟ',
      happy: '🎉 อารมณ์ดี',
    };

    const rankEl = $('homeHeroRank');
    rankEl.textContent = `${rank.icon} ${rank.label}`;
    rankEl.className = `badge-32 ${rank.tierClass}`;

    $('homeHeroLv').textContent = `LV.${user.level || 1}`;
    $('homeHeroClass').textContent = `${cls.icon} ${cls.title}`;
    $('homeHeroStatus').textContent = statusMap[user.status] || '🔥 พร้อมลุย';
    $('homeHeroName').textContent = `${user.nickname || user.name}`;
    $('homeHeroQuote').textContent = `"${user.quote || 'พร้อมลุยทุกเควสต์วันนี้!'}"`;
    $('homeHeroXpText').textContent = `${user.xp || 0} / ${need} XP`;
    $('homeHeroXpFill').style.width = `${pct}%`;

    const hc = $('homeMyHeroCanvas');
    if (hc) {
      const ctx = hc.getContext('2d');
      ctx.clearRect(0, 0, hc.width, hc.height);
      Sprites32.drawCharacter32(ctx, user.appearance, { x: 0, y: 0, scale: 4, frame: 0 });
    }
  }

  function renderHomeDailyQuests(user, guild) {
    const listEl = $('homeDailyQuestList');
    const summaryEl = $('homeQuestSummary');
    listEl.replaceChildren();

    const guildQuests = (state.db.quests || []).filter((q) => q.guildId === guild.id);
    const doneCount = guildQuests.filter((q) => q.status === 'done').length;
    summaryEl.textContent = `${doneCount}/${guildQuests.length} สำเร็จ`;

    if (guildQuests.length === 0) {
      listEl.innerHTML = '<p class="muted-tiny" style="text-align:center;padding:8px;">ยังไม่มี Daily Quest กด "＋ เพิ่มเควสต์" ด้านบนได้เลย!</p>';
      return;
    }

    // Show open quests first, then completed quests
    const sorted = [...guildQuests].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });

    sorted.slice(0, 8).forEach((q) => {
      const assignee = getUserById(q.assigneeId);
      const creator = getUserById(q.creatorId);
      const isSelf = q.creatorId === q.assigneeId;
      const isMine = q.assigneeId === user.id;

      const row = document.createElement('div');
      row.className = `home-quest-row ${q.status === 'done' ? 'is-done' : ''}`;
      row.innerHTML = `
        <div class="home-quest-avatar">
          <canvas width="34" height="34"></canvas>
        </div>
        <div class="home-quest-body">
          <div class="home-quest-title">${q.status === 'done' ? '✅ ' : '⚔️ '}${escapeHtml(q.title)}</div>
          <div class="home-quest-meta">
            <span>👤 <strong>${escapeHtml(assignee?.nickname || '-')}</strong></span>
            ${!isSelf ? `<span>• 🤝 จาก ${escapeHtml(creator?.nickname || '-')} (+2 XP)</span>` : ''}
            ${q.dueTime ? `<span>• ⏰ ${escapeHtml(q.dueTime)}</span>` : ''}
            ${q.location?.name ? `<span>• 📍 ${escapeHtml(q.location.name)}</span>` : ''}
          </div>
        </div>
        <div class="home-quest-action">
          ${
            q.status === 'open'
              ? isMine
                ? `<button class="mini-pill-btn btn-accent-pill btn-home-done" type="button">เสร็จ +10xp</button>`
                : `<span class="badge-32 badge-gold">+10 XP</span>`
              : `<span class="badge-32 badge-mint">DONE</span>`
          }
        </div>
      `;

      const c = row.querySelector('canvas');
      if (assignee && c) {
        Sprites32.drawCharacter32(c.getContext('2d'), assignee.appearance, { x: 1, y: 1, scale: 1 });
      }
      const doneBtn = row.querySelector('.btn-home-done');
      if (doneBtn) {
        doneBtn.addEventListener('click', () => handleCompleteQuest(q.id));
      }
      listEl.appendChild(row);
    });
  }

  function renderGuildTab(user) {
    renderMyHeroHomeCard(user);

    const guild = getActiveGuild();
    if (!guild) {
      $('noGuildCard').classList.remove('hidden');
      $('activeGuildContent').classList.add('hidden');
      return;
    }
    $('noGuildCard').classList.add('hidden');
    $('activeGuildContent').classList.remove('hidden');

    renderHomeDailyQuests(user, guild);

    const members = getGuildMembers(guild);
    const guildQuests = (state.db.quests || []).filter((q) => q.guildId === guild.id);
    const openCount = guildQuests.filter((q) => q.status === 'open').length;
    const doneCount = guildQuests.filter((q) => q.status === 'done').length;
    const gLv = guild.level || 1;
    const gXp = guild.xp || 0;
    const gNeed = GuildStore.getGuildXpToNext(gLv);
    const gPct = Math.min(100, Math.round((gXp / gNeed) * 100));

    hallScene.setGuildData({
      guildName: formatGuildDisplayName(guild.name),
      members,
      currentUserId: user.id,
    });
    hallScene.render(state.tick);

    $('guildHallTitle').textContent = `🏰 ${formatGuildDisplayName(guild.name)} HALL`;
    $('guildLevelBadge').textContent = gLv >= GuildStore.MAX_GUILD_LEVEL ? 'LV.25 MAX' : `LV.${gLv}`;
    $('guildXpText').innerHTML = gLv >= GuildStore.MAX_GUILD_LEVEL
      ? '<strong>MAX LEVEL!</strong> (+1 XP ต่อความสำเร็จ)'
      : `<strong>${gXp} / ${gNeed} XP</strong> (+1 XP ต่อความสำเร็จ)`;
    $('guildXpFill').style.width = `${gPct}%`;

    $('guildAnnouncementText').textContent = guild.announcement || `ยินดีต้อนรับสู่กิลด์ ${guild.name}!`;
    $('statMembers').textContent = String(members.length);
    $('statOpenQuests').textContent = String(openCount);
    $('statDoneQuests').textContent = String(doneCount);
    $('statGuildXp').textContent = String(guild.totalXp || 0);
    $('rosterCount').textContent = String(members.length);

    // Render Member Cards
    const grid = $('guildMembersList');
    grid.replaceChildren();
    members.forEach((m) => {
      const isSelf = m.id === user.id;
      const need = GuildStore.getXpToNext(m.level);
      const pct = Math.min(100, Math.round(((m.xp || 0) / need) * 100));
      const cls = GuildStore.RPG_CLASSES[m.rpgClass] || GuildStore.RPG_CLASSES.Adventurer;
      const rank = GuildStore.getRankBadge(m.level);

      const card = document.createElement('article');
      card.className = `member-card panel-32 ${isSelf ? 'is-self' : ''}`;
      card.innerHTML = `
        <span class="badge-32 badge-gold member-lv-tag">LV.${m.level || 1}</span>
        ${isSelf ? '<span class="member-you-tag">YOU</span>' : ''}
        <div class="member-sprite-ring">
          <canvas width="64" height="64"></canvas>
        </div>
        <div class="member-name">${escapeHtml(m.nickname || m.name)}</div>
        <span class="badge-32 ${rank.tierClass}" style="font-size:0.6rem;">${rank.icon} ${rank.label}</span>
        <div class="member-role">${cls.icon} ${escapeHtml(m.rpgClass || 'Adventurer')}</div>
        <div class="bar-32"><div class="bar-32-fill bar-xp-grad" style="width:${pct}%"></div></div>
        <div class="muted-tiny">${m.xp || 0}/${need} XP • เควสต์ค้าง ${m.activeQuestCount}</div>
      `;
      const c = card.querySelector('canvas');
      Sprites32.drawCharacter32(c.getContext('2d'), m.appearance, {
        x: 0,
        y: 0,
        scale: 2,
        frame: 0,
        pose: m.status === 'break' ? 'coffee' : 'idle',
      });
      card.addEventListener('click', () => {
        Sound32.click();
        openMemberModal(m.id);
      });
      grid.appendChild(card);
    });

    // Render Guild Activity Logs
    const logList = $('guildLogsList');
    const logs = (state.db.logs || []).filter((l) => l.guildId === guild.id).slice(0, 14);
    logList.replaceChildren();
    if (logs.length === 0) {
      logList.innerHTML = '<li class="muted-tiny" style="text-align:center;padding:8px;">ยังไม่มีกิจกรรมในกิลด์ สร้างเควสต์แรกเลย!</li>';
    } else {
      logs.forEach((l) => {
        const li = document.createElement('li');
        li.className = 'log-item';
        const xpBadge =
          l.xpDelta > 0
            ? `<span class="log-xp ${l.type === 'assist_bonus' ? 'assist' : ''}">+${l.xpDelta} XP</span>`
            : '';
        li.innerHTML = `
          <span class="log-time">${escapeHtml(l.time)}</span>
          <span style="flex:1">${escapeHtml(l.message)}</span>
          ${xpBadge}
        `;
        logList.appendChild(li);
      });
    }
  }

  // --- TAB 2: Quest Board ---
  function renderQuestsTab(user) {
    const guild = getActiveGuild();
    const container = $('questListContainer');
    const emptyBox = $('emptyQuestsBox');
    container.replaceChildren();

    if (!guild) {
      emptyBox.classList.remove('hidden');
      return;
    }

    let quests = (state.db.quests || []).filter((q) => q.guildId === guild.id);
    if (state.questFilter === 'open') {
      quests = quests.filter((q) => q.status === 'open');
    } else if (state.questFilter === 'mine') {
      quests = quests.filter((q) => q.assigneeId === user.id && q.status === 'open');
    } else if (state.questFilter === 'assigned') {
      quests = quests.filter((q) => q.creatorId === user.id && q.assigneeId !== user.id);
    } else if (state.questFilter === 'done') {
      quests = quests.filter((q) => q.status === 'done');
    }

    if (quests.length === 0) {
      emptyBox.classList.remove('hidden');
      return;
    }
    emptyBox.classList.add('hidden');

    quests.forEach((q) => {
      const assignee = getUserById(q.assigneeId);
      const creator = getUserById(q.creatorId);
      const isSelfQuest = q.creatorId === q.assigneeId;
      const canComplete = q.status === 'open' && q.assigneeId === user.id;

      const card = document.createElement('article');
      card.className = `quest-card panel-32 ${q.status === 'done' ? 'is-done' : ''}`;

      const locUrl = q.location ? GoogleIntegrations.buildGoogleMapsUrl(q.location) : '';
      const hasDate = Boolean(q.dueDate);
      const dateStr = q.dueDate ? `${q.dueDate}${q.dueTime ? ` เวลา ${q.dueTime} น.` : ''}` : '';

      card.innerHTML = `
        <div class="quest-top-row">
          <div>
            <div class="quest-title">${q.status === 'done' ? '✅ ' : '⚔️ '}${escapeHtml(q.title)}</div>
            ${q.description ? `<p class="quest-desc">${escapeHtml(q.description)}</p>` : ''}
          </div>
          <span class="badge-32 badge-gold">+10 XP</span>
        </div>

        <div class="quest-people-row">
          <div class="quest-assignee">
            <canvas width="36" height="36"></canvas>
            <div>
              <strong style="font-size:0.84rem;">ผู้รับเควสต์: ${escapeHtml(assignee?.nickname || 'ไม่ระบุ')}</strong>
              <div class="muted-tiny">
                ${
                  isSelfQuest
                    ? 'สร้างให้ตัวเอง (ไม่มีโบนัสผู้ช่วย +2 XP)'
                    : `มอบโดย ${escapeHtml(creator?.nickname || '-')} • 🤝 โบนัสผู้สร้าง +2 XP`
                }
              </div>
            </div>
          </div>
        </div>

        <div class="quest-meta-chips">
          ${
            q.location
              ? locUrl
                ? `<a class="meta-chip meta-chip-map" href="${escapeHtml(locUrl)}" target="_blank" rel="noopener noreferrer">🗺️ ${escapeHtml(q.location.name || q.location.address || 'เปิด Google Maps')} ↗</a>`
                : `<span class="meta-chip meta-chip-map">📍 ${escapeHtml(q.location.name || q.location.address)}</span>`
              : ''
          }
          ${
            hasDate
              ? `<span class="meta-chip meta-chip-cal">⏰ ${escapeHtml(dateStr)}${q.calendarSynced ? ' (ลงปฏิทินแล้ว)' : ''}</span>`
              : ''
          }
        </div>

        <div class="quest-actions-row">
          ${
            q.status === 'open'
              ? canComplete
                ? `<button class="btn-32 btn-emerald btn-complete-quest" type="button">✅ เสร็จ +10xp</button>`
                : `<button class="btn-32 btn-secondary btn-switch-assignee" type="button">⏳ รอ ${escapeHtml(assignee?.nickname || 'เพื่อน')} กดเสร็จ (แตะสลับบัญชี)</button>`
              : `<div class="muted-tiny" style="width:100%;font-weight:600;">🎉 สำเร็จแล้ว! ${escapeHtml(assignee?.nickname || '')} รับ +10 XP${
                  q.assistXpAwarded > 0
                    ? ` • 🤝 ${escapeHtml(creator?.nickname || '')} รับโบนัสผู้ช่วย +${q.assistXpAwarded} XP`
                    : ' • (สร้างเองไม่มีโบนัส +2 XP)'
                }</div>`
          }
          ${
            hasDate
              ? `<button class="btn-32 btn-amber btn-cal-sync" type="button">📅 Google Calendar</button>
                 <button class="mini-pill-btn btn-ics-dl" type="button" title="ดาวน์โหลดไฟล์ปฏิทิน .ics">.ICS</button>`
              : ''
          }
        </div>
      `;

      // Render mini 32-bit assignee avatar
      const c = card.querySelector('canvas');
      if (assignee && c) {
        Sprites32.drawCharacter32(c.getContext('2d'), assignee.appearance, {
          x: 2,
          y: 2,
          scale: 1,
          frame: 0,
        });
      }

      const completeBtn = card.querySelector('.btn-complete-quest');
      if (completeBtn) {
        completeBtn.addEventListener('click', () => handleCompleteQuest(q.id));
      }

      const switchBtn = card.querySelector('.btn-switch-assignee');
      if (switchBtn && assignee) {
        switchBtn.addEventListener('click', () => {
          switchAccount(assignee.id);
          toast(`สลับเป็นบัญชี ${assignee.nickname} แล้ว กดทำเควสต์เสร็จได้เลย!`);
        });
      }

      const calBtn = card.querySelector('.btn-cal-sync');
      if (calBtn) {
        calBtn.addEventListener('click', () => handleSyncQuestCalendar(q));
      }

      const icsBtn = card.querySelector('.btn-ics-dl');
      if (icsBtn) {
        icsBtn.addEventListener('click', () => {
          GoogleIntegrations.downloadQuestIcs(q, guild.name, assignee?.nickname);
          toast('📥 ดาวน์โหลดไฟล์แจ้งเตือนปฏิทิน (.ics) แล้ว');
        });
      }

      container.appendChild(card);
    });
  }

  // --- TAB 3: Friend Invites Only ---
  function renderSocialTab(user) {
    const guild = getActiveGuild();

    // 1. Pending incoming invitations for current user
    const incoming = (state.db.invites || []).filter(
      (i) => i.toUserId === user.id && i.status === 'pending'
    );
    const incSec = $('incomingInvitesSection');
    const incList = $('incomingInvitesList');
    incList.replaceChildren();
    if (incoming.length > 0) {
      incSec.classList.remove('hidden');
      incoming.forEach((inv) => {
        const g = state.db.guilds.find((x) => x.id === inv.guildId);
        const from = getUserById(inv.fromUserId);
        const box = document.createElement('div');
        box.className = 'invite-card panel-32';
        box.innerHTML = `
          <div>
            <strong>🏰 คำเชิญเข้าร่วมกิลด์ "${escapeHtml(g?.name || 'Guild')}"</strong>
            <p class="muted-small">เชิญโดย ${escapeHtml(from?.nickname || from?.name || 'เพื่อน')}</p>
          </div>
          <div class="field-row-2">
            <button class="btn-32 btn-emerald btn-accept-inv" type="button">✅ ตอบรับเข้ากิลด์</button>
            <button class="btn-32 btn-secondary btn-decline-inv" type="button">ปฏิเสธ</button>
          </div>
        `;
        box.querySelector('.btn-accept-inv').addEventListener('click', () => respondInvite(inv.id, true));
        box.querySelector('.btn-decline-inv').addEventListener('click', () => respondInvite(inv.id, false));
        incList.appendChild(box);
      });
    } else {
      incSec.classList.add('hidden');
    }

    // 2. Registered friends NOT yet in this guild
    $('inviteFriendsCard').classList.toggle('hidden', !guild);
    if (guild) {
      renderRegisteredFriendsList(guild, $('friendSearchInput').value || '');
    }
  }

  function openGuildSettingsModal() {
    const user = getCurrentUser();
    const guild = getActiveGuild();
    if (!user) return;
    if (!guild) {
      switchTab('guild');
      toast('กรุณาสร้างหรือเข้าร่วมกิลด์ก่อนตั้งค่า', 'err');
      return;
    }

    state.selectedGuildIcon = guild.icon || 'shield';
    $('gsGuildCodeLabel').textContent = guild.code;
    $('editGuildNameInput').value = guild.name;
    $('editGuildNoticeInput').value = guild.announcement || '';

    const iconGrid = $('guildIconGrid');
    iconGrid.replaceChildren();
    (Sprites32.GUILD_ICONS || []).forEach((ic) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `guild-icon-opt ${state.selectedGuildIcon === ic.id ? 'active' : ''}`;
      btn.innerHTML = `<canvas width="36" height="36"></canvas><span>${ic.label}</span>`;
      Sprites32.drawGuildCrest32(btn.querySelector('canvas'), ic.id);
      btn.addEventListener('click', () => {
        state.selectedGuildIcon = ic.id;
        iconGrid.querySelectorAll('.guild-icon-opt').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        Sound32.click();
      });
      iconGrid.appendChild(btn);
    });

    $('guildSettingsModal').classList.remove('hidden');
  }

  function renderRegisteredFriendsList(guild, queryStr) {
    const listEl = $('registeredFriendsList');
    listEl.replaceChildren();
    const q = queryStr.trim().toLowerCase();

    const candidates = (state.db.users || []).filter((u) => {
      if (guild.memberIds.includes(u.id)) return false;
      if (!q) return true;
      return (
        u.nickname.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });

    if (candidates.length === 0) {
      listEl.innerHTML =
        '<p class="muted-tiny" style="text-align:center;padding:8px;">เพื่อนที่สมัครไว้ทั้งหมดอยู่ในกิลด์นี้แล้ว หรือลองชวนเพื่อนใหม่สมัครแอคเค้าท์ดูนะ!</p>';
      return;
    }

    candidates.forEach((f) => {
      const pending = (state.db.invites || []).find(
        (i) => i.guildId === guild.id && i.toUserId === f.id && i.status === 'pending'
      );
      const row = document.createElement('div');
      row.className = 'friend-row';
      row.innerHTML = `
        <div class="friend-left">
          <canvas width="40" height="40"></canvas>
          <div class="friend-info">
            <strong>${escapeHtml(f.nickname)} <span class="badge-32 badge-gold">LV.${f.level || 1}</span></strong>
            <span class="muted-tiny">${escapeHtml(f.email)}</span>
          </div>
        </div>
        ${
          pending
            ? '<span class="badge-32 badge-lavender">รอตอบรับ</span>'
            : '<button class="mini-pill-btn btn-accent-pill btn-send-inv" type="button">✉️ เชิญเข้ากิลด์</button>'
        }
      `;
      const c = row.querySelector('canvas');
      Sprites32.drawCharacter32(c.getContext('2d'), f.appearance, { x: 4, y: 4, scale: 1 });
      const btn = row.querySelector('.btn-send-inv');
      if (btn) {
        btn.addEventListener('click', () => sendGuildInvite({ toUserId: f.id }));
      }
      listEl.appendChild(row);
    });
  }

  // --- TAB 4: 32-Bit Character Creator ---
  function syncAvatarFormFromUser(user) {
    state.avatarDraft = { ...(user.appearance || {}) };
    $('avHairStyle').value = state.avatarDraft.hairStyle || 'bob';
    $('avOutfitStyle').value = state.avatarDraft.outfitStyle || 'hoodie';
    $('avAccessory').value = state.avatarDraft.accessory || 'none';
    $('avSkinColor').value = state.avatarDraft.skin || '#ffd7ba';
    $('avHairColor').value = state.avatarDraft.hairColor || '#4a314d';
    $('avOutfitColor').value = state.avatarDraft.outfitColor || '#ff6b8b';
    $('avEyeColor').value = state.avatarDraft.eyeColor || '#4c3a7a';

    $('avNickname').value = user.nickname || '';
    $('avFullName').value = user.name || '';
    $('avClass').value = user.rpgClass || 'Adventurer';
    $('avStatus').value = user.status || 'idle';
    $('avQuote').value = user.quote || '';
  }

  function renderAvatarTab(user) {
    if (!state.avatarDraft) {
      syncAvatarFormFromUser(user);
    }
  }

  // --- TAB 5: Profile & Settings ---
  function renderProfileTab(user) {
    const c = $('profileAvatarCanvas');
    if (c) {
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, c.width, c.height);
      Sprites32.drawCharacter32(ctx, user.appearance, { x: 0, y: 0, scale: 3, frame: 0 });
    }
    const need = GuildStore.getXpToNext(user.level);
    const pct = Math.min(100, Math.round(((user.xp || 0) / need) * 100));
    const cls = GuildStore.RPG_CLASSES[user.rpgClass] || GuildStore.RPG_CLASSES.Adventurer;
    const rank = GuildStore.getRankBadge(user.level);

    $('profLevelPill').textContent = `LV.${user.level || 1}`;
    const profRank = $('profRankPill');
    profRank.textContent = `${rank.icon} ${rank.label}`;
    profRank.className = `badge-32 ${rank.tierClass}`;
    $('profProviderPill').textContent = (user.provider || 'EMAIL').toUpperCase();
    $('profName').textContent = `${user.name} (${user.nickname})`;
    $('profEmail').textContent = user.email;
    $('profClass').textContent = `${cls.icon} ${cls.title}`;
    $('profXpText').textContent = `${user.xp || 0} / ${need} XP`;
    $('profXpFill').style.width = `${pct}%`;
    $('profQuestsDone').textContent = String(user.questsCompleted || 0);
    $('profAssists').textContent = String(user.assistsCount || 0);
    $('profTotalXp').textContent = String(user.totalXp || 0);

    // Account Switcher
    const sw = $('accountSwitcherList');
    sw.replaceChildren();
    (state.db.users || []).forEach((u) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `switcher-btn ${u.id === user.id ? 'active' : ''}`;
      const invCnt = (state.db.invites || []).filter((i) => i.toUserId === u.id && i.status === 'pending').length;
      btn.innerHTML = `
        <canvas width="36" height="36"></canvas>
        <div style="min-width:0">
          <strong style="font-size:0.82rem;display:block;">${escapeHtml(u.nickname)} ${invCnt > 0 ? `📩${invCnt}` : ''}</strong>
          <span class="muted-tiny">LV.${u.level || 1} • ${u.totalXp || 0} XP</span>
        </div>
      `;
      Sprites32.drawCharacter32(btn.querySelector('canvas').getContext('2d'), u.appearance, {
        x: 2,
        y: 2,
        scale: 1,
      });
      btn.addEventListener('click', () => switchAccount(u.id));
      sw.appendChild(btn);
    });

    // Settings values
    const cfg = AppConfigManager.get();
    $('cfgGoogleClientId').value = cfg.googleClientId || '';
    $('cfgMapsApiKey').value = cfg.googleMapsApiKey || '';
    $('cfgMapsMapId').value = cfg.googleMapsMapId || 'DEMO_MAP_ID';
    $('backendModeLabel').textContent =
      GuildStore.getBackendMode() === 'cloud'
        ? 'โหมดฐานข้อมูล: เชื่อมต่อ Server API (แชร์ข้อมูลกับเพื่อนได้)'
        : 'โหมดฐานข้อมูล: Local Storage (ออฟไลน์บนเครื่องนี้)';
  }

  function switchAccount(userId) {
    state.currentUserId = userId;
    state.avatarDraft = null;
    GuildStore.setSessionUserId(userId);
    Sound32.click();
    renderAll();
    const u = getCurrentUser();
    if (u) toast(`สลับบัญชีเป็น ${u.nickname} (LV.${u.level})`);
  }

  // --- Member Character Sheet Modal ---
  function openMemberModal(memberId) {
    const member = getUserById(memberId);
    const guild = getActiveGuild();
    if (!member) return;
    state.inspectedMemberId = memberId;

    const cls = GuildStore.RPG_CLASSES[member.rpgClass] || GuildStore.RPG_CLASSES.Adventurer;
    const rank = GuildStore.getRankBadge(member.level);
    const need = GuildStore.getXpToNext(member.level);
    const pct = Math.min(100, Math.round(((member.xp || 0) / need) * 100));

    $('memberModalName').textContent = `${member.nickname} — CHARACTER SHEET`;
    $('msLevel').textContent = `LV.${member.level || 1}`;
    const msRank = $('msRank');
    msRank.textContent = `${rank.icon} ${rank.label}`;
    msRank.className = `badge-32 ${rank.tierClass}`;
    $('msClass').textContent = `${cls.icon} ${cls.title}`;
    $('msFullName').textContent = member.name;
    $('msClassDesc').textContent = cls.desc;
    $('msQuote').textContent = `"${member.quote || 'พร้อมลุยทุกเควสต์!'}"`;
    $('msXpText').textContent = `${member.xp || 0} / ${need} XP`;
    $('msXpFill').style.width = `${pct}%`;
    $('msDone').textContent = String(member.questsCompleted || 0);
    $('msAssists').textContent = String(member.assistsCount || 0);
    $('msTotalXp').textContent = String(member.totalXp || 0);

    const activeList = $('msActiveQuests');
    activeList.replaceChildren();
    const qs = (state.db.quests || []).filter(
      (q) => q.guildId === guild?.id && q.assigneeId === member.id && q.status === 'open'
    );
    if (qs.length === 0) {
      activeList.innerHTML = '<p class="muted-tiny">ไม่มีเควสต์ค้างอยู่ตอนนี้</p>';
    } else {
      qs.forEach((q) => {
        const div = document.createElement('div');
        div.className = 'meta-chip';
        div.textContent = `⚔️ ${q.title} (+10 XP)`;
        activeList.appendChild(div);
      });
    }

    const isSelf = member.id === state.currentUserId;
    $('btnAssignToMember').textContent = isSelf
      ? '📜 สร้างเควสต์ให้ตัวเอง (+10 XP)'
      : `📜 มอบหมายเควสต์ให้ ${member.nickname} (+10 XP / คุณได้ +2 XP)`;

    $('memberModal').classList.remove('hidden');
  }

  // --- Create Quest Modal & Google Maps Picker ---
  function openQuestModal(preselectAssigneeId = '') {
    const user = getCurrentUser();
    const guild = getActiveGuild();
    if (!user || !guild) {
      toast('กรุณาสร้างหรือเข้าร่วมกิลด์ก่อนสร้างเควสต์', 'err');
      switchTab('guild');
      return;
    }

    const select = $('qAssignee');
    select.replaceChildren();
    const selfOpt = document.createElement('option');
    selfOpt.value = ''; // Empty value explicitly defaults to SELF per requirement!
    selfOpt.textContent = `👤 ตัวเอง (${user.nickname}) — ค่าเริ่มต้น`;
    select.appendChild(selfOpt);

    getGuildMembers(guild).forEach((m) => {
      if (m.id === user.id) return;
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = `⚔️ ${m.nickname} (${m.rpgClass}) — เพื่อนในกิลด์`;
      select.appendChild(opt);
    });

    select.value = preselectAssigneeId && preselectAssigneeId !== user.id ? preselectAssigneeId : '';
    updateQuestAssistHint();

    $('qTitle').value = '';
    $('qDesc').value = '';
    $('qLocManualName').value = '';
    $('qLocManualUrl').value = '';
    $('qDate').value = todayDateStr();
    $('qTime').value = '10:00';
    $('qSyncCalendar').checked = true;
    clearPickedLocation();
    $('mapPickerPanel').classList.add('hidden');

    $('questModal').classList.remove('hidden');
  }

  function updateQuestAssistHint() {
    const assigneeId = $('qAssignee').value;
    const hint = $('qAssistHint');
    if (!assigneeId) {
      hint.textContent = '⭐ สร้างให้ตัวเอง: ทำเสร็จรับทันที +10 XP (ไม่ได้รับโบนัสผู้ช่วย +2 XP เพิ่ม)';
    } else {
      const m = getUserById(assigneeId);
      hint.textContent = `🤝 มอบให้ ${m?.nickname || 'เพื่อน'}: เพื่อนทำเสร็จรับ +10 XP และคุณได้รับโบนัสช่วยทำภารกิจ +2 XP ทันที!`;
    }
  }

  function setPickedLocation(loc) {
    state.pickedLocation = loc;
    $('pickedPlaceName').textContent = loc.name || 'สถานที่บน Google Maps';
    $('pickedPlaceAddr').textContent = loc.address || (loc.lat != null ? `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}` : '');
    $('pickedPlaceChip').classList.remove('hidden');
    if (loc.name) $('qLocManualName').value = loc.name;
    if (loc.mapsUrl) $('qLocManualUrl').value = loc.mapsUrl;
  }

  function clearPickedLocation() {
    state.pickedLocation = null;
    $('pickedPlaceChip').classList.add('hidden');
    if (mapPicker) mapPicker.resetMarker();
  }

  async function toggleGoogleMapPicker() {
    const panel = $('mapPickerPanel');
    const willOpen = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !willOpen);
    if (!willOpen) return;

    const cfg = AppConfigManager.get();
    if (!cfg.googleMapsApiKey) {
      $('mapsNoKeyNotice').classList.remove('hidden');
      $('mapsLiveBox').classList.add('hidden');
      return;
    }

    $('mapsNoKeyNotice').classList.add('hidden');
    $('mapsLiveBox').classList.remove('hidden');

    if (!mapPicker) {
      mapPicker = new GoogleIntegrations.QuestMapPicker({
        mapContainer: $('questGoogleMap'),
        autocompleteHost: $('placeAutocompleteHost'),
        onPlacePicked: (picked) => {
          Sound32.click();
          setPickedLocation(picked);
          toast(`📍 ปักหมุด: ${picked.name}`);
        },
        onError: (err) => {
          toast(`Google Maps แจ้งเตือน: ${err?.message || 'ตรวจสอบ API Key'}`, 'err');
        },
      });
    }

    const res = await mapPicker.init();
    if (!res.ok) {
      $('mapsNoKeyNotice').classList.remove('hidden');
      $('mapsLiveBox').classList.add('hidden');
    }
  }

  // --- Core Actions ---
  async function handleCompleteQuest(questId) {
    const user = getCurrentUser();
    if (!user) return;
    try {
      const res = await GuildStore.dispatch('completeQuest', {
        questId,
        actorUserId: user.id,
      });
      state.db = res.db;

      if (res.assigneeLeveledUp) {
        Sound32.levelUp();
        toast(`🎉 LEVEL UP! คุณเลเวลอัปเป็น LV.${res.assigneeNewLevel} (+${res.assigneeXp} XP) • 🏰 กิลด์ +${res.guildXpGained || 1} XP`, 'xp');
      } else {
        Sound32.questComplete();
        toast(`✅ เควสต์สำเร็จ! คุณรับ +${res.assigneeXp} XP • 🏰 กิลด์ +${res.guildXpGained || 1} XP`, 'xp');
      }

      if (res.guildLeveledUp) {
        setTimeout(() => {
          toast(`🏰 GUILD LEVEL UP! กิลด์เลเวลอัปเป็น LV.${res.guildNewLevel} แล้ว!`, 'xp');
        }, 250);
      }

      if (hallScene) {
        hallScene.spawnXpBurst(user.id, `+${res.assigneeXp} XP!`, '#ffca3a');
      }

      if (res.assistResult && res.assistResult.awarded) {
        setTimeout(() => {
          Sound32.assistBonus();
          toast(
            `🤝 โบนัสช่วยทำภารกิจ! ${res.assistResult.creatorName} (ผู้สร้างเควสต์) ได้รับ +${res.assistResult.xp} XP`,
            'assist'
          );
          if (hallScene) {
            hallScene.spawnXpBurst(res.assistResult.creatorId, `+${res.assistResult.xp} XP ASSIST!`, '#a78bfa');
          }
        }, 420);
      }

      renderAll();
    } catch (err) {
      toast(err.message || 'ทำเควสต์ไม่สำเร็จ', 'err');
    }
  }

  async function handleSyncQuestCalendar(quest) {
    const guild = getActiveGuild();
    const assignee = getUserById(quest.assigneeId);
    const creator = getUserById(quest.creatorId);

    // Path 1: Direct Google Calendar API if user signed in via Google OAuth
    if (GoogleIntegrations.hasValidCalendarToken()) {
      try {
        const apiRes = await GoogleIntegrations.createGoogleCalendarEventApi(
          quest,
          guild?.name,
          assignee?.nickname,
          creator?.nickname
        );
        if (apiRes.ok) {
          const syncRes = await GuildStore.dispatch('markCalendarSynced', {
            questId: quest.id,
            calendarLink: apiRes.htmlLink,
          });
          state.db = syncRes.db;
          Sound32.questAdd();
          renderAll();
          toast('📅 สร้างแจ้งเตือนนัดหมายใน Google Calendar สำเร็จแล้ว!', 'xp');
          return;
        }
      } catch (err) {
        toast(`ซิงค์ Calendar API ไม่สำเร็จ กำลังเปิดหน้า Google Calendar แทน (${err.message})`, 'err');
      }
    }

    // Path 2: Universal Google Calendar Event Template Deep Link (works on mobile & desktop!)
    const url = GoogleIntegrations.buildGoogleCalendarTemplateUrl(
      quest,
      guild?.name,
      assignee?.nickname,
      creator?.nickname
    );
    window.open(url, '_blank', 'noopener,noreferrer');
    const syncRes = await GuildStore.dispatch('markCalendarSynced', {
      questId: quest.id,
      calendarLink: url,
    });
    state.db = syncRes.db;
    renderAll();
    toast('📅 เปิดหน้าสร้างแจ้งเตือนนัดหมายใน Google Calendar แล้ว');
  }

  async function sendGuildInvite({ toUserId, target }) {
    const user = getCurrentUser();
    const guild = getActiveGuild();
    if (!user || !guild) return;
    try {
      const res = await GuildStore.dispatch('inviteUser', {
        guildId: guild.id,
        fromUserId: user.id,
        toUserId,
        target,
      });
      state.db = res.db;
      Sound32.invite();
      $('friendSearchInput').value = '';
      renderAll();
      toast(`✉️ ส่งคำเชิญเข้ากิลด์ให้ ${res.targetUser?.nickname || target || 'เพื่อน'} แล้ว!`);
    } catch (err) {
      toast(err.message || 'ส่งคำเชิญไม่สำเร็จ', 'err');
    }
  }

  async function respondInvite(inviteId, accept) {
    try {
      const res = await GuildStore.dispatch('respondInvite', { inviteId, accept });
      state.db = res.db;
      if (accept) {
        Sound32.levelUp();
        toast('🎉 เข้าร่วมกิลด์เรียบร้อยแล้ว! ตอนนี้เห็นตัวละครทุกคนในกิลด์แล้ว', 'xp');
        switchTab('guild');
      } else {
        Sound32.click();
        toast('ปฏิเสธคำเชิญแล้ว');
      }
      renderAll();
    } catch (err) {
      toast(err.message || 'ตอบรับคำเชิญไม่สำเร็จ', 'err');
    }
  }

  // --- Event Binding ---
  function bindEvents() {
    // Auth Tabs
    document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.authTab;
        document.querySelectorAll('[data-auth-tab]').forEach((b) => b.classList.toggle('active', b === btn));
        $('loginForm').classList.toggle('hidden', mode !== 'login');
        $('registerForm').classList.toggle('hidden', mode !== 'register');
        Sound32.click();
      });
    });

    // Google Sign-In Button
    $('btnGoogleLogin').addEventListener('click', async () => {
      Sound32.click();
      const cfg = AppConfigManager.get();
      if (!cfg.googleClientId) {
        $('modalGoogleClientId').value = '';
        $('googleFallbackModal').classList.remove('hidden');
        return;
      }
      await runRealGoogleSignIn();
    });

    $('closeGoogleModal').addEventListener('click', () => $('googleFallbackModal').classList.add('hidden'));

    $('modalClientIdForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const cid = $('modalGoogleClientId').value.trim();
      if (!cid) return toast('กรุณากรอก Google OAuth Client ID', 'err');
      AppConfigManager.save({ googleClientId: cid });
      $('googleFallbackModal').classList.add('hidden');
      await runRealGoogleSignIn();
    });

    $('simGoogleForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('simGoogleName').value.trim();
      const email = $('simGoogleEmail').value.trim();
      try {
        const res = await GuildStore.dispatch('authGoogle', {
          email,
          name,
          googleId: `sim_${Date.now()}`,
        });
        state.db = res.db;
        state.currentUserId = res.user.id;
        state.avatarDraft = null;
        GuildStore.setSessionUserId(res.user.id);
        $('googleFallbackModal').classList.add('hidden');
        Sound32.levelUp();
        renderAll();
        if (res.isNew) {
          switchTab('avatar');
          toast(`🎉 ยินดีต้อนรับ ${res.user.nickname}! ออกแบบตัวละคร 32-Bit ของคุณได้เลย`, 'xp');
        } else {
          toast(`ยินดีต้อนรับกลับ ${res.user.nickname}!`);
        }
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    // Email Login
    $('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await GuildStore.dispatch('login', {
          email: $('loginEmail').value,
          password: $('loginPassword').value,
        });
        state.db = res.db;
        state.currentUserId = res.user.id;
        state.avatarDraft = null;
        GuildStore.setSessionUserId(res.user.id);
        Sound32.questAdd();
        renderAll();
        toast(`ยินดีต้อนรับกลับ ${res.user.nickname}!`);
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    // Email Register
    $('registerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await GuildStore.dispatch('register', {
          name: $('regName').value,
          nickname: $('regNickname').value,
          email: $('regEmail').value,
          password: $('regPassword').value,
        });
        state.db = res.db;
        state.currentUserId = res.user.id;
        state.avatarDraft = null;
        GuildStore.setSessionUserId(res.user.id);
        Sound32.levelUp();
        renderAll();
        switchTab('avatar');
        toast(`✨ สร้างบัญชีสำเร็จ! แต่งตัวละคร 32-Bit แล้วตั้งชื่อกิลด์ของคุณได้เลย`, 'xp');
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    // Demo Quick Login
    $('btnDemoLogin').addEventListener('click', () => {
      const hero = state.db.users.find((u) => u.id === 'u_demo_hero') || state.db.users[0];
      if (!hero) return;
      state.currentUserId = hero.id;
      state.activeTab = 'guild';
      state.avatarDraft = null;
      GuildStore.setSessionUserId(hero.id);
      Sound32.questAdd();
      renderAll();
      toast(`🎮 เข้าสู่โหมดทดลองด้วยบัญชี ${hero.nickname} แล้ว!`);
    });

    // HUD Controls
    $('btnToggleTheme').addEventListener('click', () => {
      Sound32.click();
      applyTheme(state.theme === 'day' ? 'night' : 'day');
    });

    $('btnToggleSfx').addEventListener('click', () => {
      const on = Sound32.toggle();
      $('sfxBtnIcon').textContent = on ? '🔊' : '🔇';
    });

    $('btnInviteBell').addEventListener('click', () => switchTab('social'));
    $('hudGuildTap').addEventListener('click', () => {
      Sound32.click();
      if (state.activeTab !== 'guild') switchTab('guild');
      openGuildSettingsModal();
    });
    $('btnQuickEditGuild').addEventListener('click', () => {
      Sound32.click();
      openGuildSettingsModal();
    });
    $('closeGuildSettingsModal').addEventListener('click', () => {
      $('guildSettingsModal').classList.add('hidden');
    });
    $('btnGoInvite').addEventListener('click', () => switchTab('social'));
    $('btnHomeEditAvatar').addEventListener('click', () => switchTab('avatar'));
    $('btnHomeQuickQuest').addEventListener('click', () => {
      Sound32.click();
      openQuestModal();
    });

    // Bottom Navigation
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Quick Create / Join Guild (when user has no guild)
    $('quickCreateGuildForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      await createGuild($('quickGuildName').value);
      $('quickGuildName').value = '';
    });

    $('quickJoinGuildForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      await joinGuildByCode($('quickJoinCode').value);
      $('quickJoinCode').value = '';
    });

    // Social Tab: Rename Guild, Create New Guild, Join By Code, Search & Invite Friends
    $('renameGuildForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const user = getCurrentUser();
      const guild = getActiveGuild();
      if (!user || !guild) return;
      try {
        const res = await GuildStore.dispatch('renameGuild', {
          userId: user.id,
          guildId: guild.id,
          icon: state.selectedGuildIcon,
          name: $('editGuildNameInput').value,
          announcement: $('editGuildNoticeInput').value,
        });
        state.db = res.db;
        $('guildSettingsModal').classList.add('hidden');
        Sound32.questAdd();
        renderAll();
        toast(`🏰 บันทึกชื่อกิลด์ "${res.guild.name}" เรียบร้อย!`);
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    const copyGuildCodeHandler = () => {
      const guild = getActiveGuild();
      if (!guild) return;
      navigator.clipboard?.writeText(guild.code).catch(() => {});
      Sound32.click();
      toast(`📋 คัดลอกรหัสกิลด์ ${guild.code} แล้ว ส่งให้เพื่อนกรอกเข้าร่วมได้เลย!`);
    };
    $('btnCopyGuildCode').addEventListener('click', copyGuildCodeHandler);
    $('btnCopyInviteTabCode').addEventListener('click', copyGuildCodeHandler);

    $('friendSearchInput').addEventListener('input', () => {
      const guild = getActiveGuild();
      if (guild) renderRegisteredFriendsList(guild, $('friendSearchInput').value);
    });

    $('inviteBySearchForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const q = $('friendSearchInput').value.trim();
      if (!q) return toast('กรุณาพิมพ์อีเมลหรือชื่อเล่นเพื่อนที่สมัครแล้ว', 'err');
      await sendGuildInvite({ target: q });
    });

    $('btnLeaveGuild').addEventListener('click', async () => {
      const user = getCurrentUser();
      if (!user) return;
      try {
        const res = await GuildStore.dispatch('leaveGuild', { userId: user.id });
        state.db = res.db;
        $('guildSettingsModal').classList.add('hidden');
        Sound32.click();
        renderAll();
        toast('🚪 ออกจากกิลด์เรียบร้อยแล้ว สามารถเข้าร่วมกิลด์อื่นหรือสร้างกิลด์ใหม่ได้');
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    $('joinCodeForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      await joinGuildByCode($('joinCodeInput').value);
      $('joinCodeInput').value = '';
    });

    // Quest Filters & FAB
    document.querySelectorAll('[data-qfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.questFilter = btn.dataset.qfilter;
        document.querySelectorAll('[data-qfilter]').forEach((b) => b.classList.toggle('active', b === btn));
        Sound32.click();
        renderQuestsTab(getCurrentUser());
      });
    });

    $('fabAddQuest').addEventListener('click', () => {
      Sound32.click();
      openQuestModal();
    });

    $('closeQuestModal').addEventListener('click', () => $('questModal').classList.add('hidden'));
    $('qAssignee').addEventListener('change', updateQuestAssistHint);
    $('btnToggleMapPicker').addEventListener('click', toggleGoogleMapPicker);
    $('btnClearPlace').addEventListener('click', () => {
      clearPickedLocation();
      $('qLocManualName').value = '';
      $('qLocManualUrl').value = '';
    });

    $('btnGoMapsSettings').addEventListener('click', () => {
      $('questModal').classList.add('hidden');
      switchTab('profile');
      setTimeout(() => $('cfgMapsApiKey').focus(), 200);
    });

    $('btnUseMyLocation').addEventListener('click', async () => {
      if (!mapPicker) return;
      try {
        await mapPicker.panToCurrentPosition();
        toast('📍 ปักหมุดตำแหน่งปัจจุบันเรียบร้อย');
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    // Submit Create Quest Form
    $('createQuestForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const user = getCurrentUser();
      const guild = getActiveGuild();
      if (!user || !guild) return;

      const manualName = $('qLocManualName').value.trim();
      const manualUrl = $('qLocManualUrl').value.trim();
      let location = state.pickedLocation ? { ...state.pickedLocation } : null;
      if (!location && (manualName || manualUrl)) {
        location = {
          name: manualName || 'ตำแหน่งบน Google Maps',
          address: '',
          lat: null,
          lng: null,
          placeId: '',
          mapsUrl: manualUrl || GoogleIntegrations.buildGoogleMapsUrl({ name: manualName }),
        };
      } else if (location) {
        if (manualName) location.name = manualName;
        if (manualUrl) location.mapsUrl = manualUrl;
      }

      try {
        const res = await GuildStore.dispatch('createQuest', {
          guildId: guild.id,
          creatorId: user.id,
          assigneeId: $('qAssignee').value || '', // empty = self!
          title: $('qTitle').value,
          description: $('qDesc').value,
          location,
          dueDate: $('qDate').value,
          dueTime: $('qTime').value,
        });
        state.db = res.db;
        $('questModal').classList.add('hidden');
        Sound32.questAdd();
        renderAll();
        toast('📜 สร้างเควสต์ใหม่ (+10 XP) เรียบร้อยแล้ว!', 'xp');

        if ($('qSyncCalendar').checked && res.quest.dueDate) {
          await handleSyncQuestCalendar(res.quest);
        }
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    // Character Sheet Modal
    $('closeMemberModal').addEventListener('click', () => {
      $('memberModal').classList.add('hidden');
      state.inspectedMemberId = null;
    });

    $('btnAssignToMember').addEventListener('click', () => {
      const targetId = state.inspectedMemberId;
      $('memberModal').classList.add('hidden');
      openQuestModal(targetId);
    });

    // Avatar Editor Live Preview Controls
    const bindAvatarDraft = (id, key) => {
      $(id).addEventListener('input', (e) => {
        if (!state.avatarDraft) return;
        state.avatarDraft[key] = e.target.value;
      });
      $(id).addEventListener('change', (e) => {
        if (!state.avatarDraft) return;
        state.avatarDraft[key] = e.target.value;
        Sound32.click();
      });
    };
    bindAvatarDraft('avHairStyle', 'hairStyle');
    bindAvatarDraft('avOutfitStyle', 'outfitStyle');
    bindAvatarDraft('avAccessory', 'accessory');
    bindAvatarDraft('avSkinColor', 'skin');
    bindAvatarDraft('avHairColor', 'hairColor');
    bindAvatarDraft('avOutfitColor', 'outfitColor');
    bindAvatarDraft('avEyeColor', 'eyeColor');

    document.querySelectorAll('#avatarPoseBar [data-pose]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.avatarPose = btn.dataset.pose;
        document.querySelectorAll('#avatarPoseBar [data-pose]').forEach((b) => b.classList.toggle('active', b === btn));
        Sound32.click();
      });
    });

    $('btnRandomizeAvatar').addEventListener('click', () => {
      const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
      state.avatarDraft = {
        hairStyle: pick(['bob', 'spiky', 'twintails', 'long', 'curly', 'bun', 'parted', 'ponytail']),
        outfitStyle: pick(['hoodie', 'cardigan', 'overalls', 'blazer', 'striped', 'sweater', 'cloak', 'armor']),
        accessory: pick(['none', 'crown', 'wizard_hat', 'halo', 'hood', 'glasses', 'cat_headphones', 'beanie', 'beret', 'hairclip', 'headset', 'sprout']),
        skin: pick(['#ffe4d1', '#ffd7ba', '#f4c7a1', '#e6b08a', '#c98e6b']),
        hairColor: pick(['#2d2438', '#5c3d46', '#9b5de5', '#e07a5f', '#3d5a80', '#b56576', '#4e6e58']),
        outfitColor: pick(['#ff5c8a', '#6c5ce7', '#2ec4b6', '#ff9f1c', '#52c47c', '#4ea8de', '#e056fd']),
        eyeColor: pick(['#4c3a7a', '#2d6a9f', '#2f7d4d', '#8c3b5a', '#4a3f35']),
      };
      $('avHairStyle').value = state.avatarDraft.hairStyle;
      $('avOutfitStyle').value = state.avatarDraft.outfitStyle;
      $('avAccessory').value = state.avatarDraft.accessory;
      $('avSkinColor').value = state.avatarDraft.skin;
      $('avHairColor').value = state.avatarDraft.hairColor;
      $('avOutfitColor').value = state.avatarDraft.outfitColor;
      $('avEyeColor').value = state.avatarDraft.eyeColor;
      Sound32.click();
    });

    $('avatarEditorForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const user = getCurrentUser();
      if (!user) return;
      try {
        const res = await GuildStore.dispatch('updateProfile', {
          userId: user.id,
          nickname: $('avNickname').value,
          name: $('avFullName').value || user.name,
          rpgClass: $('avClass').value,
          status: $('avStatus').value,
          quote: $('avQuote').value,
          appearance: state.avatarDraft,
        });
        state.db = res.db;
        Sound32.questAdd();
        renderAll();
        toast('🎨 บันทึกตัวละคร 32-Bit ของคุณเรียบร้อย!', 'xp');
        switchTab('guild');
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    // API Settings Form
    $('apiSettingsForm').addEventListener('submit', (e) => {
      e.preventDefault();
      AppConfigManager.save({
        googleClientId: $('cfgGoogleClientId').value.trim(),
        googleMapsApiKey: $('cfgMapsApiKey').value.trim(),
        googleMapsMapId: $('cfgMapsMapId').value.trim() || 'DEMO_MAP_ID',
      });
      mapPicker = null; // allow re-initializing map with new key
      Sound32.questAdd();
      toast('⚙️ บันทึกการตั้งค่า Google API เรียบร้อยแล้ว!', 'xp');
    });

    // Google Drive Backup Button
    $('btnBackupDrive').addEventListener('click', async () => {
      Sound32.click();
      try {
        const res = await fetch('/api/backup-drive', { method: 'POST' });
        if (!res.ok) throw new Error('Backup endpoint unavailable');
        const data = await res.json();
        toast(
          data.driveSynced
            ? '☁️ ส่งข้อมูลแบคอัพไปที่ Google Drive / APP / PIXEL-GUILD-32BIT แล้ว!'
            : '💾 บันทึกไฟล์แบคอัพลงโฟลเดอร์ backups/ บนเครื่องแล้ว',
          'xp'
        );
      } catch {
        toast('💾 บันทึกข้อมูลล่าสุดไว้ในเบราว์เซอร์เรียบร้อย (เปิดผ่าน server.ps1 เพื่อซิงค์ Drive อัตโนมัติ)', 'info');
      }
    });

    // Reset Demo & Sign Out
    $('btnResetDemoData').addEventListener('click', async () => {
      const res = await GuildStore.dispatch('resetDemo');
      state.db = res.db;
      state.currentUserId = 'u_demo_hero';
      state.avatarDraft = null;
      GuildStore.setSessionUserId('u_demo_hero');
      Sound32.click();
      renderAll();
      toast('↺ รีเซ็ตข้อมูลตัวอย่างเรียบร้อยแล้ว');
    });

    $('btnSignOut').addEventListener('click', () => {
      GoogleIntegrations.clearGoogleSession();
      state.currentUserId = null;
      state.activeTab = 'guild';
      state.avatarDraft = null;
      GuildStore.setSessionUserId(null);
      Sound32.click();
      renderAll();
      toast('ออกจากระบบเรียบร้อยแล้ว');
    });
  }

  async function runRealGoogleSignIn() {
    try {
      const gRes = await GoogleIntegrations.signInWithGoogle();
      if (!gRes.ok) {
        $('googleFallbackModal').classList.remove('hidden');
        return;
      }
      const res = await GuildStore.dispatch('authGoogle', gRes.profile);
      state.db = res.db;
      state.currentUserId = res.user.id;
      state.avatarDraft = null;
      GuildStore.setSessionUserId(res.user.id);
      Sound32.levelUp();
      renderAll();
      if (res.isNew) {
        switchTab('avatar');
        toast(`🎉 ล็อกอิน Google สำเร็จ! ออกแบบตัวละคร 32-Bit ได้เลย`, 'xp');
      } else {
        toast(`✅ ล็อกอินด้วย Google (${res.user.email}) สำเร็จ พร้อมซิงค์ Google Calendar!`, 'xp');
      }
    } catch (err) {
      toast(err.message || 'Google Sign-In ไม่สำเร็จ', 'err');
    }
  }

  async function createGuild(name) {
    const user = getCurrentUser();
    if (!user) return;
    try {
      const res = await GuildStore.dispatch('createGuild', { userId: user.id, name });
      state.db = res.db;
      $('guildSettingsModal').classList.add('hidden');
      Sound32.levelUp();
      renderAll();
      switchTab('guild');
      toast(`🏰 ก่อตั้งกิลด์ "${res.guild.name}" สำเร็จ! (รหัสเชิญ: ${res.guild.code})`, 'xp');
    } catch (err) {
      toast(err.message, 'err');
    }
  }

  async function joinGuildByCode(code) {
    const user = getCurrentUser();
    if (!user) return;
    try {
      const res = await GuildStore.dispatch('joinByCode', { userId: user.id, code });
      state.db = res.db;
      Sound32.levelUp();
      renderAll();
      switchTab('guild');
      toast(`🎉 เข้าร่วมกิลด์ "${res.guild.name}" แล้ว!`, 'xp');
    } catch (err) {
      toast(err.message, 'err');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
