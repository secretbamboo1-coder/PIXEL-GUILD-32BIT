/**
 * PIXEL GUILD 32-BIT — Client Data Store & Sync Engine
 * Supports local backend (/api/guild via server.ps1) with seamless localStorage fallback.
 */
(function (global) {
  'use strict';

  const DB_LOCAL_KEY = 'pixel_guild_32bit_db_v1';
  const SESSION_KEY = 'pixel_guild_32bit_session_v1';
  const FIXED_QUEST_XP = 10;
  const ASSIST_CREATOR_XP = 2;
  const GUILD_QUEST_XP = 1;
  const MAX_LEVEL = 100;
  const MAX_GUILD_LEVEL = 25;

  const RPG_CLASSES = {
    Adventurer: { icon: '⚔️', title: 'Adventurer', desc: 'นักผจญภัยรอบด้าน พร้อมลุยทุกภารกิจร่วมกับเพื่อนในกิลด์' },
    Chronomancer: { icon: '⏳', title: 'Chronomancer', desc: 'ผู้คุมกาลเวลา จัดการตารางนัดหมายและเดดไลน์ได้แม่นยำ' },
    Engineer: { icon: '⚙️', title: 'Engineer', desc: 'นักประดิษฐ์และวิศวกรสายลุย วางระบบและแก้ปัญหาเฉียบคม' },
    Seer: { icon: '🔮', title: 'Seer', desc: 'นักพยากรณ์ผู้มองการณ์ไกล วางแผนกลยุทธ์ให้ทีม' },
    Rogue: { icon: '🗡️', title: 'Rogue', desc: 'สายสืบความเร็วสูง เก็บข้อมูลและปิดเควสต์ไวเกินใคร' },
    Cleric: { icon: '✨', title: 'Cleric', desc: 'ผู้ฟื้นฟูและสายซัพพอร์ต คอยบัฟพลังใจให้สมาชิกกิลด์' },
  };

  const RANK_TIERS = [
    { minLevel: 100, id: 'god', label: 'GOD of GUILD', icon: '👑', tierClass: 'rank-god' },
    { minLevel: 90, id: 'legend', label: 'Legend', icon: '🌟', tierClass: 'rank-legend' },
    { minLevel: 75, id: 'grandmaster', label: 'Grandmaster', icon: '⚡', tierClass: 'rank-grandmaster' },
    { minLevel: 55, id: 'master', label: 'Master', icon: '💎', tierClass: 'rank-master' },
    { minLevel: 40, id: 'veteran', label: 'Veteran', icon: '🔥', tierClass: 'rank-veteran' },
    { minLevel: 25, id: 'adept', label: 'Adept', icon: '🛡️', tierClass: 'rank-adept' },
    { minLevel: 10, id: 'apprentice', label: 'Apprentice', icon: '⚔️', tierClass: 'rank-apprentice' },
    { minLevel: 1, id: 'novice', label: 'Novice', icon: '🌱', tierClass: 'rank-novice' },
  ];

  function normalizeGuildName(raw) {
    return String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 36);
  }

  function getRankBadge(level) {
    const lv = Math.max(1, Number(level) || 1);
    return RANK_TIERS.find((t) => lv >= t.minLevel) || RANK_TIERS[RANK_TIERS.length - 1];
  }

  function getXpToNext(level) {
    const lv = Math.max(1, Math.min(MAX_LEVEL, Number(level) || 1));
    if (lv >= MAX_LEVEL) return 1000;
    return 10 + lv * 10; // LV1->20, LV2->30, LV3->40 ... crisp RPG pacing for 10 XP quests!
  }

  function getGuildXpToNext(level) {
    const lv = Math.max(1, Math.min(MAX_GUILD_LEVEL, Number(level) || 1));
    if (lv >= MAX_GUILD_LEVEL) return 1000;
    return Math.round(10 * Math.pow(100, (lv - 1) / (MAX_GUILD_LEVEL - 2))); // LV1=10 .. LV24=1000
  }

  function applyGuildXpGain(guild, amount) {
    const gain = Math.max(0, Number(amount) || 0);
    if (!guild || gain <= 0) return { leveledUp: false, levelsGained: 0 };
    guild.level = Math.max(1, Math.min(MAX_GUILD_LEVEL, Number(guild.level) || 1));
    guild.xp = (Number(guild.xp) || 0) + gain;
    guild.totalXp = (Number(guild.totalXp) || 0) + gain;

    let levelsGained = 0;
    while (guild.level < MAX_GUILD_LEVEL) {
      const need = getGuildXpToNext(guild.level);
      if (guild.xp >= need) {
        guild.xp -= need;
        guild.level += 1;
        levelsGained += 1;
      } else {
        break;
      }
    }
    if (guild.level >= MAX_GUILD_LEVEL) {
      guild.xp = getGuildXpToNext(MAX_GUILD_LEVEL);
    }
    return { leveledUp: levelsGained > 0, levelsGained };
  }

  function applyXpGain(user, amount) {
    const gain = Math.max(0, Number(amount) || 0);
    if (!user || gain <= 0) return { leveledUp: false, levelsGained: 0 };
    user.level = Number(user.level) || 1;
    user.xp = (Number(user.xp) || 0) + gain;
    user.totalXp = (Number(user.totalXp) || 0) + gain;

    let levelsGained = 0;
    while (user.level < MAX_LEVEL) {
      const need = getXpToNext(user.level);
      if (user.xp >= need) {
        user.xp -= need;
        user.level += 1;
        levelsGained += 1;
      } else {
        break;
      }
    }
    if (user.level >= MAX_LEVEL) {
      user.xp = getXpToNext(MAX_LEVEL);
    }
    return { leveledUp: levelsGained > 0, levelsGained };
  }

  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function makeGuildCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = 'GLD-';
    for (let i = 0; i < 4; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  }

  function nowTimeLabel() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function todayDateStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function createSeedDb() {
    const today = todayDateStr();
    return {
      version: 1,
      users: [
        {
          id: 'u_demo_hero',
          email: 'hero@pixelguild.app',
          name: 'อเล็กซ์ นักผจญภัย',
          nickname: 'อเล็กซ์',
          provider: 'demo',
          password: 'demo',
          rpgClass: 'Adventurer',
          quote: 'วันนี้พร้อมลุยเควสต์กับเพื่อนในกิลด์!',
          status: 'idle',
          level: 2,
          xp: 10,
          totalXp: 30,
          questsCompleted: 3,
          assistsCount: 1,
          activeGuildId: 'g_starter',
          appearance: {
            skin: '#ffd7ba',
            hairColor: '#3b2d52',
            hairStyle: 'spiky',
            outfitColor: '#ff6b8b',
            outfitStyle: 'cloak',
            accessory: 'crown',
            eyeColor: '#4c3a7a',
          },
          createdAt: Date.now() - 86400000 * 3,
        },
        {
          id: 'u_demo_mina',
          email: 'mina@pixelguild.app',
          name: 'มีนา โครโน่',
          nickname: 'มีนา',
          provider: 'demo',
          password: 'demo',
          rpgClass: 'Chronomancer',
          quote: 'ลงตารางใน Google Calendar ไว้ให้ครบแล้วนะ!',
          status: 'quest',
          level: 3,
          xp: 12,
          totalXp: 62,
          questsCompleted: 5,
          assistsCount: 6,
          activeGuildId: 'g_starter',
          appearance: {
            skin: '#ffe0c8',
            hairColor: '#7b435b',
            hairStyle: 'long',
            outfitColor: '#6c5ce7',
            outfitStyle: 'blazer',
            accessory: 'hairclip',
            eyeColor: '#2d6a9f',
          },
          createdAt: Date.now() - 86400000 * 2,
        },
        {
          id: 'u_demo_kong',
          email: 'kong@pixelguild.app',
          name: 'ก้อง วิศวะ',
          nickname: 'ก้อง',
          provider: 'demo',
          password: 'demo',
          rpgClass: 'Engineer',
          quote: 'กาแฟพร้อม โค้ดพร้อม ลุยเลย!',
          status: 'break',
          level: 2,
          xp: 4,
          totalXp: 24,
          questsCompleted: 2,
          assistsCount: 2,
          activeGuildId: 'g_starter',
          appearance: {
            skin: '#f4c7a1',
            hairColor: '#25293a',
            hairStyle: 'parted',
            outfitColor: '#2ec4b6',
            outfitStyle: 'hoodie',
            accessory: 'headset',
            eyeColor: '#2a5c5a',
          },
          createdAt: Date.now() - 86400000 * 2,
        },
        {
          id: 'u_demo_fah',
          email: 'fah@pixelguild.app',
          name: 'ฟ้า สตาร์ไลท์',
          nickname: 'ฟ้า',
          provider: 'demo',
          password: 'demo',
          rpgClass: 'Seer',
          quote: 'รอเพื่อนชวนเข้ากิลด์อยู่น้า ✨',
          status: 'idle',
          level: 1,
          xp: 10,
          totalXp: 10,
          questsCompleted: 1,
          assistsCount: 0,
          activeGuildId: null,
          appearance: {
            skin: '#ffe3cc',
            hairColor: '#9b5de5',
            hairStyle: 'twintails',
            outfitColor: '#a78bfa',
            outfitStyle: 'sweater',
            accessory: 'wizard_hat',
            eyeColor: '#7238a8',
          },
          createdAt: Date.now() - 86400000,
        },
        {
          id: 'u_demo_ton',
          email: 'ton@pixelguild.app',
          name: 'ต้น ฮีลเลอร์',
          nickname: 'ต้น',
          provider: 'demo',
          password: 'demo',
          rpgClass: 'Cleric',
          quote: 'สายซัพพอร์ตพร้อมช่วยเพื่อนทำเควสต์!',
          status: 'idle',
          level: 1,
          xp: 0,
          totalXp: 0,
          questsCompleted: 0,
          assistsCount: 0,
          activeGuildId: null,
          appearance: {
            skin: '#f2c6a0',
            hairColor: '#4e6e58',
            hairStyle: 'curly',
            outfitColor: '#52c47c',
            outfitStyle: 'overalls',
            accessory: 'sprout',
            eyeColor: '#2f7d4d',
          },
          createdAt: Date.now() - 43200000,
        },
      ],
      guilds: [
        {
          id: 'g_starter',
          name: 'STARLIGHT 32-BIT',
          code: 'GLD-32BT',
          icon: 'shield',
          ownerId: 'u_demo_hero',
          memberIds: ['u_demo_hero', 'u_demo_mina', 'u_demo_kong'],
          level: 1,
          xp: 3,
          totalXp: 3,
          announcement: 'ยินดีต้อนรับสู่กิลด์ 32-Bit! ชวนเพื่อนที่สมัครแล้ว (เช่น ฟ้า หรือ ต้น) เข้ากิลด์และมอบหมายเควสต์รับ +10 XP / โบนัสผู้ช่วย +2 XP ได้เลย!',
          createdAt: Date.now() - 86400000 * 3,
        },
      ],
      invites: [],
      quests: [
        {
          id: 'q_seed_1',
          guildId: 'g_starter',
          creatorId: 'u_demo_mina',
          assigneeId: 'u_demo_hero',
          title: 'ซื้อกาแฟและขนมเข้าออฟฟิศตอนเช้า',
          description: 'สั่งอเมริกาโน่เย็น 2 แก้ว และครัวซองต์สำหรับประชุมทีม',
          location: {
            name: 'ร้านกาแฟใกล้จุดนัดพบ (แตะแก้ไขเพื่อเลือกใน Google Maps)',
            address: '',
            lat: null,
            lng: null,
            placeId: '',
            mapsUrl: '',
          },
          dueDate: today,
          dueTime: '10:00',
          calendarSynced: false,
          calendarLink: '',
          xp: FIXED_QUEST_XP,
          status: 'open',
          completedAt: null,
          assistAwardedTo: null,
          assistXpAwarded: 0,
          createdAt: Date.now() - 3600000,
        },
        {
          id: 'q_seed_2',
          guildId: 'g_starter',
          creatorId: 'u_demo_hero',
          assigneeId: 'u_demo_hero',
          title: 'สรุปแผนงานประจำสัปดาห์ของตัวเอง',
          description: 'เควสต์ที่สร้างให้ตัวเอง (ทำเสร็จได้ +10 XP ไม่ได้รับโบนัส +2 XP เพิ่ม)',
          location: null,
          dueDate: today,
          dueTime: '14:30',
          calendarSynced: false,
          calendarLink: '',
          xp: FIXED_QUEST_XP,
          status: 'open',
          completedAt: null,
          assistAwardedTo: null,
          assistXpAwarded: 0,
          createdAt: Date.now() - 1800000,
        },
      ],
      logs: [
        {
          id: 'log_seed_1',
          guildId: 'g_starter',
          time: '09:15',
          actorId: 'u_demo_mina',
          actorName: 'มีนา',
          message: '📜 มอบหมายเควสต์ "ซื้อกาแฟและขนมเข้าออฟฟิศตอนเช้า" ให้ อเล็กซ์ (+10 XP / ผู้สร้างได้ +2 XP เมื่อเสร็จ)',
          xpDelta: 0,
          type: 'quest_create',
        },
      ],
    };
  }

  function loadLocalDb() {
    try {
      const raw = localStorage.getItem(DB_LOCAL_KEY);
      if (!raw) {
        const seeded = createSeedDb();
        saveLocalDb(seeded);
        return seeded;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.users)) {
        const seeded = createSeedDb();
        saveLocalDb(seeded);
        return seeded;
      }
      return parsed;
    } catch {
      return createSeedDb();
    }
  }

  function saveLocalDb(db) {
    try {
      localStorage.setItem(DB_LOCAL_KEY, JSON.stringify(db));
    } catch {
      // ignore
    }
  }

  // --- Shared Pure Logic (runs locally when offline, mirrors server logic 1:1) ---
  function handleLocalAction(action, payload) {
    const db = loadLocalDb();

    if (action === 'getState') {
      return { ok: true, db };
    }

    if (action === 'authGoogle') {
      const email = String(payload.email || '').trim().toLowerCase();
      if (!email) throw new Error('ไม่พบอีเมลจากบัญชี Google');
      let user = db.users.find((u) => u.email.toLowerCase() === email || (payload.googleId && u.googleId === payload.googleId));
      let isNew = false;
      if (!user) {
        isNew = true;
        const name = String(payload.name || email.split('@')[0]).trim();
        user = {
          id: uid('u'),
          email,
          name,
          nickname: name.split(/\s+/)[0].slice(0, 14),
          provider: 'google',
          googleId: payload.googleId || '',
          picture: payload.picture || '',
          rpgClass: 'Adventurer',
          quote: 'พร้อมผจญภัยในกิลด์ 32-Bit แล้ว!',
          status: 'idle',
          level: 1,
          xp: 0,
          totalXp: 0,
          questsCompleted: 0,
          assistsCount: 0,
          activeGuildId: null,
          appearance: {
            skin: '#ffd7ba',
            hairColor: '#4a314d',
            hairStyle: 'bob',
            outfitColor: '#ff6b8b',
            outfitStyle: 'hoodie',
            accessory: 'hairclip',
            eyeColor: '#4c3a7a',
          },
          createdAt: Date.now(),
        };
        db.users.push(user);
        saveLocalDb(db);
      }
      return { ok: true, user, isNew, db };
    }

    if (action === 'register') {
      const email = String(payload.email || '').trim().toLowerCase();
      const name = String(payload.name || '').trim();
      const password = String(payload.password || '').trim();
      if (!email || !name || !password) throw new Error('กรุณากรอกชื่อ อีเมล และรหัสผ่านให้ครบ');
      if (db.users.some((u) => u.email.toLowerCase() === email)) {
        throw new Error('อีเมลนี้ถูกสมัครใช้งานแล้ว กรุณาเข้าสู่ระบบ');
      }
      const user = {
        id: uid('u'),
        email,
        name,
        nickname: (payload.nickname || name.split(/\s+/)[0]).trim().slice(0, 16),
        provider: 'email',
        password,
        rpgClass: payload.rpgClass || 'Adventurer',
        quote: 'สมาชิกใหม่พร้อมลุยเควสต์!',
        status: 'idle',
        level: 1,
        xp: 0,
        totalXp: 0,
        questsCompleted: 0,
        assistsCount: 0,
        activeGuildId: null,
        appearance: payload.appearance || {
          skin: '#ffd7ba',
          hairColor: '#4a314d',
          hairStyle: 'bob',
          outfitColor: '#6c5ce7',
          outfitStyle: 'hoodie',
          accessory: 'none',
          eyeColor: '#4c3a7a',
        },
        createdAt: Date.now(),
      };
      db.users.push(user);
      saveLocalDb(db);
      return { ok: true, user, isNew: true, db };
    }

    if (action === 'login') {
      const email = String(payload.email || '').trim().toLowerCase();
      const password = String(payload.password || '').trim();
      const user = db.users.find((u) => u.email.toLowerCase() === email);
      if (!user) throw new Error('ไม่พบบัญชีผู้ใช้นี้ในระบบ');
      if (user.provider === 'email' && user.password && user.password !== password) {
        throw new Error('รหัสผ่านไม่ถูกต้อง');
      }
      return { ok: true, user, db };
    }

    if (action === 'updateProfile') {
      const user = db.users.find((u) => u.id === payload.userId);
      if (!user) throw new Error('ไม่พบผู้ใช้');
      if (payload.name != null) user.name = String(payload.name).trim().slice(0, 40) || user.name;
      if (payload.nickname != null) user.nickname = String(payload.nickname).trim().slice(0, 16) || user.nickname;
      if (payload.rpgClass != null) user.rpgClass = String(payload.rpgClass).trim() || user.rpgClass;
      if (payload.quote != null) user.quote = String(payload.quote).trim().slice(0, 90);
      if (payload.status != null) user.status = payload.status;
      if (payload.appearance && typeof payload.appearance === 'object') {
        user.appearance = { ...user.appearance, ...payload.appearance };
      }
      saveLocalDb(db);
      return { ok: true, user, db };
    }

    if (action === 'createGuild') {
      const user = db.users.find((u) => u.id === payload.userId);
      if (!user) throw new Error('ไม่พบผู้ใช้');
      const existingGuild = db.guilds.find((g) => g.memberIds.includes(user.id));
      if (existingGuild) {
        throw new Error(`คุณอยู่ในกิลด์ "${existingGuild.name}" แล้ว (สามารถอยู่ได้เพียง 1 กิลด์เท่านั้น)`);
      }
      const name = normalizeGuildName(payload.name);
      if (!name) throw new Error('กรุณาตั้งชื่อกิลด์');
      const guild = {
        id: uid('g'),
        name,
        code: makeGuildCode(),
        icon: payload.icon || 'shield',
        ownerId: user.id,
        memberIds: [user.id],
        level: 1,
        xp: 0,
        totalXp: 0,
        announcement: `ยินดีต้อนรับสู่กิลด์ ${name}!`,
        createdAt: Date.now(),
      };
      db.guilds.push(guild);
      user.activeGuildId = guild.id;
      db.logs.unshift({
        id: uid('log'),
        guildId: guild.id,
        time: nowTimeLabel(),
        actorId: user.id,
        actorName: user.nickname || user.name,
        message: `🏰 ก่อตั้งกิลด์ใหม่ "${guild.name}" (รหัสเชิญ: ${guild.code})`,
        xpDelta: 0,
        type: 'guild',
      });
      saveLocalDb(db);
      return { ok: true, guild, db };
    }

    if (action === 'leaveGuild') {
      const user = db.users.find((u) => u.id === payload.userId);
      if (!user) throw new Error('ไม่พบผู้ใช้');
      db.guilds.forEach((g) => {
        if (g.memberIds.includes(user.id)) {
          g.memberIds = g.memberIds.filter((id) => id !== user.id);
          db.logs.unshift({
            id: uid('log'),
            guildId: g.id,
            time: nowTimeLabel(),
            actorId: user.id,
            actorName: user.nickname || user.name,
            message: `🚪 ${user.nickname || user.name} ออกจากกิลด์แล้ว`,
            xpDelta: 0,
            type: 'guild',
          });
        }
      });
      user.activeGuildId = null;
      saveLocalDb(db);
      return { ok: true, db };
    }

    if (action === 'renameGuild') {
      const guild = db.guilds.find((g) => g.id === payload.guildId);
      const user = db.users.find((u) => u.id === payload.userId);
      if (!guild || !user) throw new Error('ไม่พบกิลด์');
      if (!guild.memberIds.includes(user.id)) throw new Error('คุณไม่ได้อยู่ในกิลด์นี้');
      const newName = normalizeGuildName(payload.name);
      if (!newName) throw new Error('ชื่อกิลด์ห้ามว่าง');
      guild.name = newName;
      if (payload.icon) {
        guild.icon = String(payload.icon).trim();
      }
      if (payload.announcement != null) {
        guild.announcement = String(payload.announcement).trim().slice(0, 220);
      }
      db.logs.unshift({
        id: uid('log'),
        guildId: guild.id,
        time: nowTimeLabel(),
        actorId: user.id,
        actorName: user.nickname || user.name,
        message: `✏️ อัปเดตชื่อกิลด์เป็น "${guild.name}"`,
        xpDelta: 0,
        type: 'guild',
      });
      saveLocalDb(db);
      return { ok: true, guild, db };
    }

    if (action === 'switchGuild') {
      const user = db.users.find((u) => u.id === payload.userId);
      const guild = db.guilds.find((g) => g.id === payload.guildId);
      if (!user || !guild || !guild.memberIds.includes(user.id)) {
        throw new Error('ไม่สามารถสลับกิลด์ได้');
      }
      user.activeGuildId = guild.id;
      saveLocalDb(db);
      return { ok: true, guild, db };
    }

    if (action === 'joinByCode') {
      const user = db.users.find((u) => u.id === payload.userId);
      const code = String(payload.code || '').trim().toUpperCase();
      const guild = db.guilds.find((g) => g.code.toUpperCase() === code);
      if (!user) throw new Error('ไม่พบผู้ใช้');
      if (!guild) throw new Error(`ไม่พบกิลด์ที่มีรหัส "${code}"`);
      // Enforce 1-guild-per-user: leave any previous guild first
      db.guilds.forEach((g) => {
        if (g.id !== guild.id && g.memberIds.includes(user.id)) {
          g.memberIds = g.memberIds.filter((id) => id !== user.id);
          db.logs.unshift({
            id: uid('log'),
            guildId: g.id,
            time: nowTimeLabel(),
            actorId: user.id,
            actorName: user.nickname || user.name,
            message: `🚪 ${user.nickname || user.name} ย้ายไปกิลด์อื่นแล้ว`,
            xpDelta: 0,
            type: 'guild',
          });
        }
      });
      if (!guild.memberIds.includes(user.id)) {
        guild.memberIds.push(user.id);
      }
      user.activeGuildId = guild.id;
      db.logs.unshift({
        id: uid('log'),
        guildId: guild.id,
        time: nowTimeLabel(),
        actorId: user.id,
        actorName: user.nickname || user.name,
        message: `🎉 ${user.nickname || user.name} เข้าร่วมกิลด์ด้วยรหัสเชิญ!`,
        xpDelta: 0,
        type: 'invite',
      });
      saveLocalDb(db);
      return { ok: true, guild, db };
    }

    if (action === 'inviteUser') {
      const guild = db.guilds.find((g) => g.id === payload.guildId);
      const fromUser = db.users.find((u) => u.id === payload.fromUserId);
      const query = String(payload.target || '').trim().toLowerCase();
      const targetUser = db.users.find(
        (u) => u.id === payload.toUserId || u.email.toLowerCase() === query || u.nickname.toLowerCase() === query
      );
      if (!guild || !fromUser) throw new Error('ไม่พบกิลด์');
      if (!targetUser) throw new Error('ไม่พบเพื่อนที่สมัครบัญชีด้วยข้อมูลนี้');
      if (guild.memberIds.includes(targetUser.id)) throw new Error(`${targetUser.nickname} อยู่ในกิลด์นี้แล้ว`);
      const existing = db.invites.find(
        (inv) => inv.guildId === guild.id && inv.toUserId === targetUser.id && inv.status === 'pending'
      );
      if (existing) throw new Error(`ส่งคำเชิญถึง ${targetUser.nickname} ไปแล้ว (รอตอบรับ)`);

      const invite = {
        id: uid('inv'),
        guildId: guild.id,
        fromUserId: fromUser.id,
        toUserId: targetUser.id,
        status: 'pending',
        createdAt: Date.now(),
      };
      db.invites.unshift(invite);
      db.logs.unshift({
        id: uid('log'),
        guildId: guild.id,
        time: nowTimeLabel(),
        actorId: fromUser.id,
        actorName: fromUser.nickname || fromUser.name,
        message: `✉️ ส่งคำเชิญเข้ากิลด์ให้ ${targetUser.nickname} (${targetUser.email})`,
        xpDelta: 0,
        type: 'invite',
      });
      saveLocalDb(db);
      return { ok: true, invite, targetUser, db };
    }

    if (action === 'respondInvite') {
      const invite = db.invites.find((i) => i.id === payload.inviteId);
      if (!invite || invite.status !== 'pending') throw new Error('ไม่พบคำเชิญที่รอตอบรับ');
      const user = db.users.find((u) => u.id === invite.toUserId);
      const guild = db.guilds.find((g) => g.id === invite.guildId);
      if (!user || !guild) throw new Error('ข้อมูลคำเชิญไม่ครบถ้วน');

      if (payload.accept) {
        invite.status = 'accepted';
        // Enforce 1-guild-per-user: leave any previous guild first
        db.guilds.forEach((g) => {
          if (g.id !== guild.id && g.memberIds.includes(user.id)) {
            g.memberIds = g.memberIds.filter((id) => id !== user.id);
            db.logs.unshift({
              id: uid('log'),
              guildId: g.id,
              time: nowTimeLabel(),
              actorId: user.id,
              actorName: user.nickname || user.name,
              message: `🚪 ${user.nickname || user.name} ย้ายไปกิลด์อื่นแล้ว`,
              xpDelta: 0,
              type: 'guild',
            });
          }
        });
        if (!guild.memberIds.includes(user.id)) guild.memberIds.push(user.id);
        user.activeGuildId = guild.id;
        db.logs.unshift({
          id: uid('log'),
          guildId: guild.id,
          time: nowTimeLabel(),
          actorId: user.id,
          actorName: user.nickname || user.name,
          message: `🎉 ${user.nickname || user.name} ตอบรับคำเชิญเข้าร่วมกิลด์แล้ว!`,
          xpDelta: 0,
          type: 'invite',
        });
      } else {
        invite.status = 'declined';
      }
      saveLocalDb(db);
      return { ok: true, invite, db };
    }

    if (action === 'createQuest') {
      const guild = db.guilds.find((g) => g.id === payload.guildId);
      const creator = db.users.find((u) => u.id === payload.creatorId);
      if (!guild || !creator) throw new Error('กรุณาเข้ากิลด์ก่อนสร้างเควสต์');

      // RULE: If assignee not selected, default to creator (self)
      const assigneeId = payload.assigneeId && guild.memberIds.includes(payload.assigneeId)
        ? payload.assigneeId
        : creator.id;
      const assignee = db.users.find((u) => u.id === assigneeId);

      const title = String(payload.title || '').trim().slice(0, 90);
      if (!title) throw new Error('กรุณาระบุรายละเอียดเควสต์ (ทำอะไร)');

      const quest = {
        id: uid('q'),
        guildId: guild.id,
        creatorId: creator.id,
        assigneeId: assignee.id,
        title,
        description: String(payload.description || '').trim().slice(0, 300),
        location: payload.location && (payload.location.name || payload.location.address || payload.location.mapsUrl)
          ? {
              name: String(payload.location.name || '').trim(),
              address: String(payload.location.address || '').trim(),
              lat: typeof payload.location.lat === 'number' ? payload.location.lat : null,
              lng: typeof payload.location.lng === 'number' ? payload.location.lng : null,
              placeId: String(payload.location.placeId || ''),
              mapsUrl: String(payload.location.mapsUrl || ''),
            }
          : null,
        dueDate: String(payload.dueDate || ''),
        dueTime: String(payload.dueTime || ''),
        calendarSynced: Boolean(payload.calendarSynced),
        calendarLink: String(payload.calendarLink || ''),
        xp: FIXED_QUEST_XP, // STRICT RULE: Always 10 XP, cannot be customized!
        status: 'open',
        completedAt: null,
        assistAwardedTo: null,
        assistXpAwarded: 0,
        createdAt: Date.now(),
      };

      db.quests.unshift(quest);
      assignee.status = 'quest';

      const targetLabel = assignee.id === creator.id ? 'ตัวเอง' : assignee.nickname || assignee.name;
      const assistHint = assignee.id !== creator.id ? ' • โบนัสผู้สร้าง +2 XP เมื่อเสร็จ' : '';
      db.logs.unshift({
        id: uid('log'),
        guildId: guild.id,
        time: nowTimeLabel(),
        actorId: creator.id,
        actorName: creator.nickname || creator.name,
        message: `📜 สร้างเควสต์ "${quest.title}" ให้ ${targetLabel} (+${FIXED_QUEST_XP} XP${assistHint})`,
        xpDelta: 0,
        type: 'quest_create',
      });
      saveLocalDb(db);
      return { ok: true, quest, db };
    }

    if (action === 'markCalendarSynced') {
      const quest = db.quests.find((q) => q.id === payload.questId);
      if (quest) {
        quest.calendarSynced = true;
        if (payload.calendarLink) quest.calendarLink = payload.calendarLink;
        saveLocalDb(db);
      }
      return { ok: true, quest, db };
    }

    if (action === 'completeQuest') {
      const quest = db.quests.find((q) => q.id === payload.questId);
      if (!quest) throw new Error('ไม่พบเควสต์นี้');
      if (quest.status === 'done') throw new Error('เควสต์นี้ทำเสร็จไปแล้ว');
      if (payload.actorUserId !== quest.assigneeId) {
        const assignee = db.users.find((u) => u.id === quest.assigneeId);
        throw new Error(`เฉพาะผู้ที่ได้รับมอบหมาย (${assignee?.nickname || 'เจ้าของเควสต์'}) เท่านั้นที่กดเสร็จได้`);
      }

      const assignee = db.users.find((u) => u.id === quest.assigneeId);
      const creator = db.users.find((u) => u.id === quest.creatorId);
      const guild = db.guilds.find((g) => g.id === quest.guildId);
      if (!assignee) throw new Error('ไม่พบผู้รับมอบหมาย');

      quest.status = 'done';
      quest.completedAt = Date.now();
      quest.xp = FIXED_QUEST_XP; // enforce fixed 10 XP

      // 1) Assignee immediately receives +10 XP
      const assigneeResult = applyXpGain(assignee, FIXED_QUEST_XP);
      assignee.questsCompleted = (Number(assignee.questsCompleted) || 0) + 1;
      assignee.status = 'happy';

      // 2) Guild immediately receives +1 XP for every completed quest
      let guildResult = { leveledUp: false, levelsGained: 0 };
      if (guild) {
        guildResult = applyGuildXpGain(guild, GUILD_QUEST_XP);
      }

      db.logs.unshift({
        id: uid('log'),
        guildId: quest.guildId,
        time: nowTimeLabel(),
        actorId: assignee.id,
        actorName: assignee.nickname || assignee.name,
        message: `✅ ทำเควสต์ "${quest.title}" สำเร็จ! รับทันที +${FIXED_QUEST_XP} XP • 🏰 กิลด์ +${GUILD_QUEST_XP} XP${assigneeResult.leveledUp ? ` 🎉 LEVEL UP → LV.${assignee.level}!` : ''}${guildResult.leveledUp ? ` 🏰 กิลด์ LV.${guild.level}!` : ''}`,
        xpDelta: FIXED_QUEST_XP,
        type: 'quest_done',
      });

      // 3) Assist Bonus Rule:
      //    If created by SOMEONE ELSE -> creator gets +2 XP!
      //    If self-created -> NO +2 XP!
      let assistResult = { awarded: false, xp: 0, creatorId: null, creatorName: null, leveledUp: false };
      if (creator && creator.id !== assignee.id) {
        const cLvl = applyXpGain(creator, ASSIST_CREATOR_XP);
        creator.assistsCount = (Number(creator.assistsCount) || 0) + 1;
        quest.assistAwardedTo = creator.id;
        quest.assistXpAwarded = ASSIST_CREATOR_XP;
        assistResult = {
          awarded: true,
          xp: ASSIST_CREATOR_XP,
          creatorId: creator.id,
          creatorName: creator.nickname || creator.name,
          leveledUp: cLvl.leveledUp,
          newLevel: creator.level,
        };
        db.logs.unshift({
          id: uid('log'),
          guildId: quest.guildId,
          time: nowTimeLabel(),
          actorId: creator.id,
          actorName: creator.nickname || creator.name,
          message: `🤝 โบนัสช่วยทำภารกิจ! ${creator.nickname || creator.name} ได้รับ +${ASSIST_CREATOR_XP} XP จากเควสต์ที่มอบให้ ${assignee.nickname || assignee.name}${cLvl.leveledUp ? ` 🎉 LV.${creator.level}!` : ''}`,
          xpDelta: ASSIST_CREATOR_XP,
          type: 'assist_bonus',
        });
      } else {
        quest.assistAwardedTo = null;
        quest.assistXpAwarded = 0;
      }

      db.logs = db.logs.slice(0, 80);
      saveLocalDb(db);
      return {
        ok: true,
        quest,
        assigneeXp: FIXED_QUEST_XP,
        assigneeLeveledUp: assigneeResult.leveledUp,
        assigneeNewLevel: assignee.level,
        guildXpGained: guild ? GUILD_QUEST_XP : 0,
        guildLeveledUp: guildResult.leveledUp,
        guildNewLevel: guild ? guild.level : 1,
        assistResult,
        db,
      };
    }

    if (action === 'resetDemo') {
      const fresh = createSeedDb();
      saveLocalDb(fresh);
      return { ok: true, db: fresh };
    }

    throw new Error(`Unknown action: ${action}`);
  }

  // --- Network-first Dispatcher (hits /api/guild on server.ps1 or Netlify, falls back to local) ---
  let backendMode = 'detecting'; // 'cloud' | 'local'

  async function dispatch(action, payload = {}) {
    try {
      const res = await fetch('/api/guild', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, payload }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'คำสั่งไม่สำเร็จ');
        }
        backendMode = 'cloud';
        if (data.db) saveLocalDb(data.db);
        return data;
      }
      throw new Error('NO_JSON_BACKEND');
    } catch (err) {
      // Only fall back to localStorage if the backend endpoint itself doesn't exist/unreachable
      if (
        err.message === 'NO_JSON_BACKEND' ||
        err instanceof TypeError ||
        /Failed to fetch|NetworkError/i.test(err.message)
      ) {
        backendMode = 'local';
        return handleLocalAction(action, payload);
      }
      throw err;
    }
  }

  function getSessionUserId() {
    try {
      return localStorage.getItem(SESSION_KEY) || null;
    } catch {
      return null;
    }
  }

  function setSessionUserId(userId) {
    try {
      if (userId) localStorage.setItem(SESSION_KEY, userId);
      else localStorage.removeItem(SESSION_KEY);
    } catch {}
  }

  global.GuildStore = {
    FIXED_QUEST_XP,
    ASSIST_CREATOR_XP,
    GUILD_QUEST_XP,
    MAX_LEVEL,
    MAX_GUILD_LEVEL,
    RPG_CLASSES,
    RANK_TIERS,
    getRankBadge,
    getXpToNext,
    getGuildXpToNext,
    dispatch,
    getSessionUserId,
    setSessionUserId,
    getBackendMode: () => backendMode,
  };
})(window);
