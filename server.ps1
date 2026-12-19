param(
  [int]$Port = 8780
)

$root = [System.IO.Path]::GetFullPath($PSScriptRoot)
$dataDir = Join-Path $root 'data'
$backupsDir = Join-Path $root 'backups'
$dbFile = Join-Path $dataDir 'guild-db.json'
if (!(Test-Path $dataDir)) { New-Item -ItemType Directory -Path $dataDir -Force | Out-Null }
if (!(Test-Path $backupsDir)) { New-Item -ItemType Directory -Path $backupsDir -Force | Out-Null }

# Google Drive Backup Configuration (Folder: APP / PIXEL-GUILD-32BIT)
$DRIVE_APP_FOLDER_ID = '1pur58wj6ERCjTZTXN03-6Dq-E-ykSweQ'
$DRIVE_PROJ_FOLDER_ID = '1K9VLW1dXkSMgIwonoP6WXMCRqp17_DUl'
$DRIVE_BACKUPS_FOLDER_ID = '1gtgJLX5Dawh66kP-e4qsdfKJqmAym0ZB'
$DRIVE_DB_FILE_ID = '1dLgqZ7bOnkMXbNclEBChybcy6qSxDQ7P'
$gdriveCmd = (Get-Command gdrive -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source)

$driveBackupBlock = {
  param($DbPath, $BackupsDirPath, $GdriveExe, $DriveDbFileId, $DriveBackupsFolderId)
  try {
    if (!(Test-Path $DbPath)) { return }
    $dateKey = (Get-Date).ToString('yyyy-MM-dd')
    $dailyFile = Join-Path $BackupsDirPath "guild-32bit-backup-$dateKey.json"
    Copy-Item -Path $DbPath -Destination $dailyFile -Force

    if ($GdriveExe -and (Test-Path $GdriveExe)) {
      # 1) Update live guild-db.json in Google Drive / APP / PIXEL-GUILD-32BIT
      & $GdriveExe mutate update $DriveDbFileId $DbPath | Out-Null

      # 2) Update or upload daily snapshot in Google Drive / APP / PIXEL-GUILD-32BIT / backups
      $targetName = "guild-32bit-backup-$dateKey.json"
      $existingJson = & $GdriveExe readonly ls $DriveBackupsFolderId --json 2>$null
      $existingId = $null
      if ($existingJson) {
        $items = $existingJson | ConvertFrom-Json
        $found = $items | Where-Object { $_.name -eq $targetName } | Select-Object -First 1
        if ($found) { $existingId = $found.id }
      }
      if ($existingId) {
        & $GdriveExe mutate update $existingId $dailyFile | Out-Null
      } else {
        & $GdriveExe mutate upload $dailyFile --parent $DriveBackupsFolderId | Out-Null
      }
    }
  } catch {
    # Non-fatal background backup error
  }
}

function Invoke-DriveBackupAsync {
  $dateKey = (Get-Date).ToString('yyyy-MM-dd')
  $dailyFile = Join-Path $backupsDir "guild-32bit-backup-$dateKey.json"
  if (Test-Path $dbFile) {
    Copy-Item -Path $dbFile -Destination $dailyFile -Force
  }
  if ($gdriveCmd) {
    Start-Job -ScriptBlock $driveBackupBlock -ArgumentList @(
      $dbFile,
      $backupsDir,
      $gdriveCmd,
      $DRIVE_DB_FILE_ID,
      $DRIVE_BACKUPS_FOLDER_ID
    ) | Out-Null
    return $true
  }
  return $false
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$FIXED_QUEST_XP = 10
$ASSIST_CREATOR_XP = 2
$GUILD_QUEST_XP = 1
$MAX_LEVEL = 100
$MAX_GUILD_LEVEL = 25

function Get-XpToNext([int]$Level) {
  $lv = [Math]::Max(1, [Math]::Min($MAX_LEVEL, $Level))
  if ($lv -ge $MAX_LEVEL) { return 1000 }
  return 10 + ($lv * 10)
}

function New-Uid([string]$Prefix) {
  return "${Prefix}_$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())_$([Guid]::NewGuid().ToString('N').Substring(0,5))"
}

function New-GuildCode {
  $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  $out = 'GLD-'
  for ($i = 0; $i -lt 4; $i++) {
    $out += $chars[(Get-Random -Minimum 0 -Maximum $chars.Length)]
  }
  return $out
}

function Apply-XpGain($User, [int]$Amount) {
  $User.level = [int]($User.level)
  if ($User.level -lt 1) { $User.level = 1 }
  $User.xp = [int]($User.xp) + $Amount
  $User.totalXp = [int]($User.totalXp) + $Amount
  $gained = 0
  while ($User.level -lt $MAX_LEVEL) {
    $need = Get-XpToNext $User.level
    if ($User.xp -ge $need) {
      $User.xp -= $need
      $User.level += 1
      $gained += 1
    } else { break }
  }
  return @{ leveledUp = ($gained -gt 0); levelsGained = $gained }
}

function Format-GuildName([string]$Raw) {
  $clean = ($Raw -replace '\s+', ' ').Trim()
  if (-not $clean) { return '' }
  if ($clean.Length -gt 36) { $clean = $clean.Substring(0, 36) }
  return $clean
}

function Get-GuildXpToNext([int]$Level) {
  $lv = [Math]::Max(1, [Math]::Min($MAX_GUILD_LEVEL, $Level))
  if ($lv -ge $MAX_GUILD_LEVEL) { return 1000 }
  return [int][Math]::Round(10 * [Math]::Pow(100, ($lv - 1) / ($MAX_GUILD_LEVEL - 2)))
}

function Apply-GuildXpGain($Guild, [int]$Amount) {
  if (-not $Guild -or $Amount -le 0) { return @{ leveledUp = $false; levelsGained = 0 } }
  $curLv = if ($Guild.level) { [int]$Guild.level } else { 1 }
  $curXp = if ($Guild.xp) { [int]$Guild.xp } else { 0 }
  $curTotal = if ($Guild.totalXp) { [int]$Guild.totalXp } else { 0 }
  $Guild.level = [Math]::Max(1, [Math]::Min($MAX_GUILD_LEVEL, $curLv))
  $Guild.xp = $curXp + $Amount
  $Guild.totalXp = $curTotal + $Amount
  $gained = 0
  while ($Guild.level -lt $MAX_GUILD_LEVEL) {
    $need = Get-GuildXpToNext $Guild.level
    if ($Guild.xp -ge $need) {
      $Guild.xp -= $need
      $Guild.level += 1
      $gained += 1
    } else { break }
  }
  if ($Guild.level -ge $MAX_GUILD_LEVEL) {
    $Guild.xp = Get-GuildXpToNext $MAX_GUILD_LEVEL
  }
  return @{ leveledUp = ($gained -gt 0); levelsGained = $gained }
}

function New-SeedDb {
  $today = (Get-Date).ToString('yyyy-MM-dd')
  $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  return @{
    version = 1
    users = @(
      @{
        id = 'u_demo_hero'; email = 'hero@pixelguild.app'; name = 'อเล็กซ์ นักผจญภัย'; nickname = 'อเล็กซ์'
        provider = 'demo'; password = 'demo'; rpgClass = 'Adventurer'; quote = 'วันนี้พร้อมลุยเควสต์กับเพื่อนในกิลด์!'
        status = 'idle'; level = 2; xp = 10; totalXp = 30; questsCompleted = 3; assistsCount = 1; activeGuildId = 'g_starter'
        appearance = @{ skin = '#ffd7ba'; hairColor = '#3b2d52'; hairStyle = 'spiky'; outfitColor = '#ff6b8b'; outfitStyle = 'cloak'; accessory = 'crown'; eyeColor = '#4c3a7a' }
        createdAt = $nowMs - 259200000
      },
      @{
        id = 'u_demo_mina'; email = 'mina@pixelguild.app'; name = 'มีนา โครโน่'; nickname = 'มีนา'
        provider = 'demo'; password = 'demo'; rpgClass = 'Chronomancer'; quote = 'ลงตารางใน Google Calendar ไว้ให้ครบแล้วนะ!'
        status = 'quest'; level = 3; xp = 12; totalXp = 62; questsCompleted = 5; assistsCount = 6; activeGuildId = 'g_starter'
        appearance = @{ skin = '#ffe0c8'; hairColor = '#7b435b'; hairStyle = 'long'; outfitColor = '#6c5ce7'; outfitStyle = 'blazer'; accessory = 'hairclip'; eyeColor = '#2d6a9f' }
        createdAt = $nowMs - 172800000
      },
      @{
        id = 'u_demo_kong'; email = 'kong@pixelguild.app'; name = 'ก้อง วิศวะ'; nickname = 'ก้อง'
        provider = 'demo'; password = 'demo'; rpgClass = 'Engineer'; quote = 'กาแฟพร้อม โค้ดพร้อม ลุยเลย!'
        status = 'break'; level = 2; xp = 4; totalXp = 24; questsCompleted = 2; assistsCount = 2; activeGuildId = 'g_starter'
        appearance = @{ skin = '#f4c7a1'; hairColor = '#25293a'; hairStyle = 'parted'; outfitColor = '#2ec4b6'; outfitStyle = 'hoodie'; accessory = 'headset'; eyeColor = '#2a5c5a' }
        createdAt = $nowMs - 172800000
      },
      @{
        id = 'u_demo_fah'; email = 'fah@pixelguild.app'; name = 'ฟ้า สตาร์ไลท์'; nickname = 'ฟ้า'
        provider = 'demo'; password = 'demo'; rpgClass = 'Seer'; quote = 'รอเพื่อนชวนเข้ากิลด์อยู่น้า ✨'
        status = 'idle'; level = 1; xp = 10; totalXp = 10; questsCompleted = 1; assistsCount = 0; activeGuildId = $null
        appearance = @{ skin = '#ffe3cc'; hairColor = '#9b5de5'; hairStyle = 'twintails'; outfitColor = '#a78bfa'; outfitStyle = 'sweater'; accessory = 'wizard_hat'; eyeColor = '#7238a8' }
        createdAt = $nowMs - 86400000
      },
      @{
        id = 'u_demo_ton'; email = 'ton@pixelguild.app'; name = 'ต้น ฮีลเลอร์'; nickname = 'ต้น'
        provider = 'demo'; password = 'demo'; rpgClass = 'Cleric'; quote = 'สายซัพพอร์ตพร้อมช่วยเพื่อนทำเควสต์!'
        status = 'idle'; level = 1; xp = 0; totalXp = 0; questsCompleted = 0; assistsCount = 0; activeGuildId = $null
        appearance = @{ skin = '#f2c6a0'; hairColor = '#4e6e58'; hairStyle = 'curly'; outfitColor = '#52c47c'; outfitStyle = 'overalls'; accessory = 'sprout'; eyeColor = '#2f7d4d' }
        createdAt = $nowMs - 43200000
      }
    )
    guilds = @(
      @{
        id = 'g_starter'; name = 'STARLIGHT 32-BIT'; code = 'GLD-32BT'; icon = 'shield'; ownerId = 'u_demo_hero'
        memberIds = @('u_demo_hero', 'u_demo_mina', 'u_demo_kong')
        level = 1; xp = 3; totalXp = 3
        announcement = 'ยินดีต้อนรับสู่กิลด์ 32-Bit! ชวนเพื่อนเข้ากิลด์และลุยเควสต์รับ +10 XP / โบนัสผู้ช่วย +2 XP!'
        createdAt = $nowMs - 259200000
      }
    )
    invites = @()
    quests = @(
      @{
        id = 'q_seed_1'; guildId = 'g_starter'; creatorId = 'u_demo_mina'; assigneeId = 'u_demo_hero'
        title = 'ซื้อกาแฟและขนมเข้าออฟฟิศตอนเช้า'; description = 'สั่งอเมริกาโน่เย็น 2 แก้ว และครัวซองต์สำหรับประชุมทีม'
        location = $null; dueDate = $today; dueTime = '10:00'; calendarSynced = $false; calendarLink = ''
        xp = $FIXED_QUEST_XP; status = 'open'; completedAt = $null; assistAwardedTo = $null; assistXpAwarded = 0
        createdAt = $nowMs - 3600000
      },
      @{
        id = 'q_seed_2'; guildId = 'g_starter'; creatorId = 'u_demo_hero'; assigneeId = 'u_demo_hero'
        title = 'สรุปแผนงานประจำสัปดาห์ของตัวเอง'; description = 'เควสต์ที่สร้างให้ตัวเอง (ทำเสร็จได้ +10 XP ไม่ได้รับโบนัส +2 XP เพิ่ม)'
        location = $null; dueDate = $today; dueTime = '14:30'; calendarSynced = $false; calendarLink = ''
        xp = $FIXED_QUEST_XP; status = 'open'; completedAt = $null; assistAwardedTo = $null; assistXpAwarded = 0
        createdAt = $nowMs - 1800000
      }
    )
    logs = @(
      @{
        id = 'log_seed_1'; guildId = 'g_starter'; time = '09:15'; actorId = 'u_demo_mina'; actorName = 'มีนา'
        message = '📜 มอบหมายเควสต์ "ซื้อกาแฟและขนมเข้าออฟฟิศตอนเช้า" ให้ อเล็กซ์ (+10 XP / ผู้สร้างได้ +2 XP เมื่อเสร็จ)'
        xpDelta = 0; type = 'quest_create'
      }
    )
  }
}

function ConvertTo-Hashtable($Obj) {
  if ($null -eq $Obj) { return $null }
  if ($Obj -is [System.Collections.IDictionary]) {
    $ht = @{}
    foreach ($k in $Obj.Keys) { $ht[$k] = ConvertTo-Hashtable $Obj[$k] }
    return $ht
  }
  if ($Obj -is [System.Management.Automation.PSCustomObject]) {
    $ht = @{}
    foreach ($p in $Obj.PSObject.Properties) { $ht[$p.Name] = ConvertTo-Hashtable $p.Value }
    return $ht
  }
  if ($Obj -is [System.Collections.IEnumerable] -and -not ($Obj -is [string])) {
    $arr = New-Object System.Collections.ArrayList
    foreach ($item in $Obj) { [void]$arr.Add((ConvertTo-Hashtable $item)) }
    return ,$arr.ToArray()
  }
  return $Obj
}

function Load-Db {
  if (Test-Path $dbFile) {
    try {
      $raw = [System.IO.File]::ReadAllText($dbFile, $utf8NoBom)
      $parsed = ConvertTo-Hashtable ($raw | ConvertFrom-Json)
      if ($parsed -and $parsed.users) { return $parsed }
    } catch {}
  }
  $seed = New-SeedDb
  Save-Db $seed
  return $seed
}

function Save-Db($Db) {
  $json = $Db | ConvertTo-Json -Depth 14
  [System.IO.File]::WriteAllText($dbFile, $json, $utf8NoBom)
  Invoke-DriveBackupAsync | Out-Null
}

function Write-JsonResponse($Res, [int]$Status, $Obj) {
  $Res.StatusCode = $Status
  $Res.ContentType = 'application/json; charset=utf-8'
  $json = $Obj | ConvertTo-Json -Depth 14 -Compress
  $bytes = $utf8NoBom.GetBytes($json)
  $Res.ContentLength64 = $bytes.Length
  $Res.OutputStream.Write($bytes, 0, $bytes.Length)
  $Res.OutputStream.Close()
}

$mimeTypes = @{
  '.html' = 'text/html; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.js'   = 'application/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.svg'  = 'image/svg+xml'
  '.png'  = 'image/png'
  '.ico'  = 'image/x-icon'
}

$listener = New-Object System.Net.HttpListener
$prefix = "http://localhost:$Port/"
$listener.Prefixes.Add($prefix)
$listener.Start()
Write-Host "PIXEL GUILD 32-BIT server running at $prefix"

try {
  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $req = $context.Request
    $res = $context.Response
    $absPath = $req.Url.AbsolutePath

    if ($req.HttpMethod -eq 'POST' -and $absPath -eq '/api/backup-drive') {
      $queued = Invoke-DriveBackupAsync
      Write-JsonResponse $res 200 @{
        ok = $true
        driveSynced = $queued
        folderUrl = "https://drive.google.com/drive/folders/$DRIVE_PROJ_FOLDER_ID"
        appFolderUrl = "https://drive.google.com/drive/folders/$DRIVE_APP_FOLDER_ID"
        backedUpAt = (Get-Date).ToString('o')
      }
      continue
    }

    if ($req.HttpMethod -eq 'GET' -and $absPath -eq '/api/public-config') {
      Write-JsonResponse $res 200 @{
        googleClientId = if ($env:GOOGLE_OAUTH_CLIENT_ID) { $env:GOOGLE_OAUTH_CLIENT_ID } else { '' }
        googleMapsApiKey = if ($env:GOOGLE_MAPS_API_KEY) { $env:GOOGLE_MAPS_API_KEY } else { '' }
        googleMapsMapId = if ($env:GOOGLE_MAPS_MAP_ID) { $env:GOOGLE_MAPS_MAP_ID } else { 'DEMO_MAP_ID' }
      }
      continue
    }

    if ($req.HttpMethod -eq 'POST' -and $absPath -eq '/api/guild') {
      try {
        $reader = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
        $bodyText = $reader.ReadToEnd()
        $reader.Close()
        $body = ConvertTo-Hashtable ($bodyText | ConvertFrom-Json)
        $action = [string]$body.action
        $p = if ($body.payload) { $body.payload } else { @{} }
        $db = Load-Db
        $dirty = $false
        $extra = @{}

        if ($action -eq 'getState') {
          # no-op
        } elseif ($action -eq 'authGoogle') {
          $email = ([string]$p.email).Trim().ToLower()
          if ([string]::IsNullOrWhiteSpace($email)) { throw 'ไม่พบอีเมลจากบัญชี Google' }
          $user = $db.users | Where-Object { $_.email.ToLower() -eq $email } | Select-Object -First 1
          $isNew = $false
          if (-not $user) {
            $isNew = $true
            $name = ([string]$p.name).Trim()
            if (-not $name) { $name = $email.Split('@')[0] }
            $nick = ($name -split '\s+')[0]
            if ($nick.Length -gt 14) { $nick = $nick.Substring(0, 14) }
            $user = @{
              id = New-Uid 'u'; email = $email; name = $name; nickname = $nick
              provider = 'google'; googleId = [string]$p.googleId; picture = [string]$p.picture
              rpgClass = 'Adventurer'; quote = 'พร้อมผจญภัยในกิลด์ 32-Bit แล้ว!'; status = 'idle'
              level = 1; xp = 0; totalXp = 0; questsCompleted = 0; assistsCount = 0; activeGuildId = $null
              appearance = @{ skin = '#ffd7ba'; hairColor = '#4a314d'; hairStyle = 'bob'; outfitColor = '#ff6b8b'; outfitStyle = 'hoodie'; accessory = 'hairclip'; eyeColor = '#4c3a7a' }
              createdAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
            }
            $db.users = @($db.users) + @($user)
            $dirty = $true
          }
          $extra = @{ user = $user; isNew = $isNew }
        } elseif ($action -eq 'register') {
          $email = ([string]$p.email).Trim().ToLower()
          $name = ([string]$p.name).Trim()
          $pass = ([string]$p.password).Trim()
          if (-not $email -or -not $name -or -not $pass) { throw 'กรุณากรอกชื่อ อีเมล และรหัสผ่านให้ครบ' }
          if ($db.users | Where-Object { $_.email.ToLower() -eq $email }) { throw 'อีเมลนี้ถูกสมัครใช้งานแล้ว กรุณาเข้าสู่ระบบ' }
          $nick = if ($p.nickname) { ([string]$p.nickname).Trim() } else { ($name -split '\s+')[0] }
          $app = if ($p.appearance) { $p.appearance } else { @{ skin = '#ffd7ba'; hairColor = '#4a314d'; hairStyle = 'bob'; outfitColor = '#6c5ce7'; outfitStyle = 'hoodie'; accessory = 'none'; eyeColor = '#4c3a7a' } }
          $user = @{
            id = New-Uid 'u'; email = $email; name = $name; nickname = $nick
            provider = 'email'; password = $pass; rpgClass = if ($p.rpgClass) { [string]$p.rpgClass } else { 'Adventurer' }
            quote = 'สมาชิกใหม่พร้อมลุยเควสต์!'; status = 'idle'
            level = 1; xp = 0; totalXp = 0; questsCompleted = 0; assistsCount = 0; activeGuildId = $null
            appearance = $app; createdAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
          }
          $db.users = @($db.users) + @($user)
          $dirty = $true
          $extra = @{ user = $user; isNew = $true }
        } elseif ($action -eq 'login') {
          $email = ([string]$p.email).Trim().ToLower()
          $pass = ([string]$p.password).Trim()
          $user = $db.users | Where-Object { $_.email.ToLower() -eq $email } | Select-Object -First 1
          if (-not $user) { throw 'ไม่พบบัญชีผู้ใช้นี้ในระบบ' }
          if ($user.provider -eq 'email' -and $user.password -and $user.password -ne $pass) { throw 'รหัสผ่านไม่ถูกต้อง' }
          $extra = @{ user = $user }
        } elseif ($action -eq 'updateProfile') {
          $user = $db.users | Where-Object { $_.id -eq $p.userId } | Select-Object -First 1
          if (-not $user) { throw 'ไม่พบผู้ใช้' }
          if ($null -ne $p.name) { $user.name = ([string]$p.name).Trim() }
          if ($null -ne $p.nickname) { $user.nickname = ([string]$p.nickname).Trim() }
          if ($null -ne $p.rpgClass) { $user.rpgClass = ([string]$p.rpgClass).Trim() }
          if ($null -ne $p.quote) { $user.quote = ([string]$p.quote).Trim() }
          if ($null -ne $p.status) { $user.status = [string]$p.status }
          if ($p.appearance) {
            foreach ($k in $p.appearance.Keys) { $user.appearance[$k] = $p.appearance[$k] }
          }
          $dirty = $true
          $extra = @{ user = $user }
        } elseif ($action -eq 'createGuild') {
          $user = $db.users | Where-Object { $_.id -eq $p.userId } | Select-Object -First 1
          $gname = Format-GuildName ([string]$p.name)
          if (-not $user) { throw 'ไม่พบผู้ใช้' }
          $existingG = $db.guilds | Where-Object { $_.memberIds -contains $user.id } | Select-Object -First 1
          if ($existingG) { throw "คุณอยู่ในกิลด์ `"$($existingG.name)`" แล้ว (มีได้เพียง 1 กิลด์เท่านั้น)" }
          if (-not $gname) { throw 'กรุณาตั้งชื่อกิลด์' }
          $guild = @{
            id = New-Uid 'g'; name = $gname; code = New-GuildCode; icon = if ($p.icon) { [string]$p.icon } else { 'shield' }; ownerId = $user.id
            memberIds = @($user.id); level = 1; xp = 0; totalXp = 0; announcement = "ยินดีต้อนรับสู่กิลด์ $gname!"
            createdAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
          }
          $db.guilds = @($db.guilds) + @($guild)
          $user.activeGuildId = $guild.id
          $log = @{ id = New-Uid 'log'; guildId = $guild.id; time = (Get-Date -Format 'HH:mm'); actorId = $user.id; actorName = $user.nickname; message = "🏰 ก่อตั้งกิลด์ใหม่ `"$gname`" (รหัสเชิญ: $($guild.code))"; xpDelta = 0; type = 'guild' }
          $db.logs = @($log) + @($db.logs)
          $dirty = $true
          $extra = @{ guild = $guild }
        } elseif ($action -eq 'leaveGuild') {
          $user = $db.users | Where-Object { $_.id -eq $p.userId } | Select-Object -First 1
          if (-not $user) { throw 'ไม่พบผู้ใช้' }
          foreach ($g in $db.guilds) {
            if ($g.memberIds -contains $user.id) {
              $g.memberIds = @($g.memberIds | Where-Object { $_ -ne $user.id })
              $log = @{ id = New-Uid 'log'; guildId = $g.id; time = (Get-Date -Format 'HH:mm'); actorId = $user.id; actorName = $user.nickname; message = "🚪 $($user.nickname) ออกจากกิลด์แล้ว"; xpDelta = 0; type = 'guild' }
              $db.logs = @($log) + @($db.logs)
            }
          }
          $user.activeGuildId = $null
          $dirty = $true
        } elseif ($action -eq 'renameGuild') {
          $guild = $db.guilds | Where-Object { $_.id -eq $p.guildId } | Select-Object -First 1
          $user = $db.users | Where-Object { $_.id -eq $p.userId } | Select-Object -First 1
          if (-not $guild -or -not $user) { throw 'ไม่พบกิลด์' }
          $gname = Format-GuildName ([string]$p.name)
          if (-not $gname) { throw 'ชื่อกิลด์ห้ามว่าง' }
          $guild.name = $gname
          if ($null -ne $p.icon -and ([string]$p.icon).Trim()) { $guild.icon = ([string]$p.icon).Trim() }
          if ($null -ne $p.announcement) { $guild.announcement = ([string]$p.announcement).Trim() }
          $log = @{ id = New-Uid 'log'; guildId = $guild.id; time = (Get-Date -Format 'HH:mm'); actorId = $user.id; actorName = $user.nickname; message = "✏️ เปลี่ยนชื่อกิลด์เป็น `"$gname`""; xpDelta = 0; type = 'guild' }
          $db.logs = @($log) + @($db.logs)
          $dirty = $true
          $extra = @{ guild = $guild }
        } elseif ($action -eq 'switchGuild') {
          $user = $db.users | Where-Object { $_.id -eq $p.userId } | Select-Object -First 1
          $guild = $db.guilds | Where-Object { $_.id -eq $p.guildId } | Select-Object -First 1
          if (-not $user -or -not $guild) { throw 'ไม่พบกิลด์' }
          $user.activeGuildId = $guild.id
          $dirty = $true
          $extra = @{ guild = $guild }
        } elseif ($action -eq 'joinByCode') {
          $user = $db.users | Where-Object { $_.id -eq $p.userId } | Select-Object -First 1
          $code = ([string]$p.code).Trim().ToUpper()
          $guild = $db.guilds | Where-Object { $_.code.ToUpper() -eq $code } | Select-Object -First 1
          if (-not $user) { throw 'ไม่พบผู้ใช้' }
          if (-not $guild) { throw "ไม่พบกิลด์ที่มีรหัส `"$code`"" }
          foreach ($g in $db.guilds) {
            if ($g.id -ne $guild.id -and ($g.memberIds -contains $user.id)) {
              $g.memberIds = @($g.memberIds | Where-Object { $_ -ne $user.id })
              $l = @{ id = New-Uid 'log'; guildId = $g.id; time = (Get-Date -Format 'HH:mm'); actorId = $user.id; actorName = $user.nickname; message = "🚪 $($user.nickname) ย้ายไปกิลด์อื่นแล้ว"; xpDelta = 0; type = 'guild' }
              $db.logs = @($l) + @($db.logs)
            }
          }
          if ($guild.memberIds -notcontains $user.id) { $guild.memberIds = @($guild.memberIds) + @($user.id) }
          $user.activeGuildId = $guild.id
          $log = @{ id = New-Uid 'log'; guildId = $guild.id; time = (Get-Date -Format 'HH:mm'); actorId = $user.id; actorName = $user.nickname; message = "🎉 $($user.nickname) เข้าร่วมกิลด์ด้วยรหัสเชิญ!"; xpDelta = 0; type = 'invite' }
          $db.logs = @($log) + @($db.logs)
          $dirty = $true
          $extra = @{ guild = $guild }
        } elseif ($action -eq 'inviteUser') {
          $guild = $db.guilds | Where-Object { $_.id -eq $p.guildId } | Select-Object -First 1
          $fromUser = $db.users | Where-Object { $_.id -eq $p.fromUserId } | Select-Object -First 1
          $q = ([string]$p.target).Trim().ToLower()
          $target = $db.users | Where-Object { $_.id -eq $p.toUserId -or $_.email.ToLower() -eq $q -or $_.nickname.ToLower() -eq $q } | Select-Object -First 1
          if (-not $guild -or -not $fromUser) { throw 'ไม่พบกิลด์' }
          if (-not $target) { throw 'ไม่พบเพื่อนที่สมัครบัญชีด้วยข้อมูลนี้' }
          if ($guild.memberIds -contains $target.id) { throw "$($target.nickname) อยู่ในกิลด์นี้แล้ว" }
          if ($db.invites | Where-Object { $_.guildId -eq $guild.id -and $_.toUserId -eq $target.id -and $_.status -eq 'pending' }) { throw "ส่งคำเชิญถึง $($target.nickname) ไปแล้ว" }
          $inv = @{ id = New-Uid 'inv'; guildId = $guild.id; fromUserId = $fromUser.id; toUserId = $target.id; status = 'pending'; createdAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
          $db.invites = @($inv) + @($db.invites)
          $log = @{ id = New-Uid 'log'; guildId = $guild.id; time = (Get-Date -Format 'HH:mm'); actorId = $fromUser.id; actorName = $fromUser.nickname; message = "✉️ ส่งคำเชิญเข้ากิลด์ให้ $($target.nickname)"; xpDelta = 0; type = 'invite' }
          $db.logs = @($log) + @($db.logs)
          $dirty = $true
          $extra = @{ invite = $inv; targetUser = $target }
        } elseif ($action -eq 'respondInvite') {
          $inv = $db.invites | Where-Object { $_.id -eq $p.inviteId } | Select-Object -First 1
          if (-not $inv -or $inv.status -ne 'pending') { throw 'ไม่พบคำเชิญที่รอตอบรับ' }
          $user = $db.users | Where-Object { $_.id -eq $inv.toUserId } | Select-Object -First 1
          $guild = $db.guilds | Where-Object { $_.id -eq $inv.guildId } | Select-Object -First 1
          if ($p.accept) {
            $inv.status = 'accepted'
            foreach ($g in $db.guilds) {
              if ($g.id -ne $guild.id -and ($g.memberIds -contains $user.id)) {
                $g.memberIds = @($g.memberIds | Where-Object { $_ -ne $user.id })
                $l = @{ id = New-Uid 'log'; guildId = $g.id; time = (Get-Date -Format 'HH:mm'); actorId = $user.id; actorName = $user.nickname; message = "🚪 $($user.nickname) ย้ายไปกิลด์อื่นแล้ว"; xpDelta = 0; type = 'guild' }
                $db.logs = @($l) + @($db.logs)
              }
            }
            if ($guild.memberIds -notcontains $user.id) { $guild.memberIds = @($guild.memberIds) + @($user.id) }
            $user.activeGuildId = $guild.id
            $log = @{ id = New-Uid 'log'; guildId = $guild.id; time = (Get-Date -Format 'HH:mm'); actorId = $user.id; actorName = $user.nickname; message = "🎉 $($user.nickname) ตอบรับคำเชิญเข้าร่วมกิลด์แล้ว!"; xpDelta = 0; type = 'invite' }
            $db.logs = @($log) + @($db.logs)
          } else {
            $inv.status = 'declined'
          }
          $dirty = $true
          $extra = @{ invite = $inv }
        } elseif ($action -eq 'createQuest') {
          $guild = $db.guilds | Where-Object { $_.id -eq $p.guildId } | Select-Object -First 1
          $creator = $db.users | Where-Object { $_.id -eq $p.creatorId } | Select-Object -First 1
          if (-not $guild -or -not $creator) { throw 'กรุณาเข้ากิลด์ก่อนสร้างเควสต์' }
          $assigneeId = if ($p.assigneeId -and ($guild.memberIds -contains $p.assigneeId)) { [string]$p.assigneeId } else { $creator.id }
          $assignee = $db.users | Where-Object { $_.id -eq $assigneeId } | Select-Object -First 1
          $title = ([string]$p.title).Trim()
          if (-not $title) { throw 'กรุณาระบุรายละเอียดเควสต์' }
          $loc = if ($p.location -and ($p.location.name -or $p.location.address -or $p.location.mapsUrl)) { $p.location } else { $null }
          $quest = @{
            id = New-Uid 'q'; guildId = $guild.id; creatorId = $creator.id; assigneeId = $assignee.id
            title = $title; description = ([string]$p.description).Trim(); location = $loc
            dueDate = [string]$p.dueDate; dueTime = [string]$p.dueTime
            calendarSynced = [bool]$p.calendarSynced; calendarLink = [string]$p.calendarLink
            xp = $FIXED_QUEST_XP; status = 'open'; completedAt = $null; assistAwardedTo = $null; assistXpAwarded = 0
            createdAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
          }
          $db.quests = @($quest) + @($db.quests)
          $assignee.status = 'quest'
          $targetLabel = if ($assignee.id -eq $creator.id) { 'ตัวเอง' } else { $assignee.nickname }
          $log = @{ id = New-Uid 'log'; guildId = $guild.id; time = (Get-Date -Format 'HH:mm'); actorId = $creator.id; actorName = $creator.nickname; message = "📜 สร้างเควสต์ `"$title`" ให้ $targetLabel (+$FIXED_QUEST_XP XP)"; xpDelta = 0; type = 'quest_create' }
          $db.logs = @($log) + @($db.logs)
          $dirty = $true
          $extra = @{ quest = $quest }
        } elseif ($action -eq 'markCalendarSynced') {
          $quest = $db.quests | Where-Object { $_.id -eq $p.questId } | Select-Object -First 1
          if ($quest) {
            $quest.calendarSynced = $true
            if ($p.calendarLink) { $quest.calendarLink = [string]$p.calendarLink }
            $dirty = $true
          }
          $extra = @{ quest = $quest }
        } elseif ($action -eq 'completeQuest') {
          $quest = $db.quests | Where-Object { $_.id -eq $p.questId } | Select-Object -First 1
          if (-not $quest) { throw 'ไม่พบเควสต์นี้' }
          if ($quest.status -eq 'done') { throw 'เควสต์นี้ทำเสร็จไปแล้ว' }
          if ($p.actorUserId -ne $quest.assigneeId) { throw 'เฉพาะผู้ที่ได้รับมอบหมายเท่านั้นที่กดเสร็จได้' }
          $assignee = $db.users | Where-Object { $_.id -eq $quest.assigneeId } | Select-Object -First 1
          $creator = $db.users | Where-Object { $_.id -eq $quest.creatorId } | Select-Object -First 1
          $guild = $db.guilds | Where-Object { $_.id -eq $quest.guildId } | Select-Object -First 1
          $quest.status = 'done'
          $quest.completedAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
          $quest.xp = $FIXED_QUEST_XP
          $aRes = Apply-XpGain $assignee $FIXED_QUEST_XP
          $assignee.questsCompleted = [int]$assignee.questsCompleted + 1
          $assignee.status = 'happy'
          $gRes = @{ leveledUp = $false; levelsGained = 0 }
          if ($guild) { $gRes = Apply-GuildXpGain $guild $GUILD_QUEST_XP }
          $log1 = @{ id = New-Uid 'log'; guildId = $quest.guildId; time = (Get-Date -Format 'HH:mm'); actorId = $assignee.id; actorName = $assignee.nickname; message = "✅ ทำเควสต์ `"$($quest.title)`" สำเร็จ! รับทันที +$FIXED_QUEST_XP XP • 🏰 กิลด์ +$GUILD_QUEST_XP XP"; xpDelta = $FIXED_QUEST_XP; type = 'quest_done' }
          $db.logs = @($log1) + @($db.logs)

          $assistRes = @{ awarded = $false; xp = 0; creatorId = $null; creatorName = $null; leveledUp = $false }
          if ($creator -and $creator.id -ne $assignee.id) {
            $cRes = Apply-XpGain $creator $ASSIST_CREATOR_XP
            $creator.assistsCount = [int]$creator.assistsCount + 1
            $quest.assistAwardedTo = $creator.id
            $quest.assistXpAwarded = $ASSIST_CREATOR_XP
            $assistRes = @{ awarded = $true; xp = $ASSIST_CREATOR_XP; creatorId = $creator.id; creatorName = $creator.nickname; leveledUp = $cRes.leveledUp; newLevel = $creator.level }
            $log2 = @{ id = New-Uid 'log'; guildId = $quest.guildId; time = (Get-Date -Format 'HH:mm'); actorId = $creator.id; actorName = $creator.nickname; message = "🤝 โบนัสช่วยทำภารกิจ! $($creator.nickname) ได้รับ +$ASSIST_CREATOR_XP XP จากเควสต์ที่มอบให้ $($assignee.nickname)"; xpDelta = $ASSIST_CREATOR_XP; type = 'assist_bonus' }
            $db.logs = @($log2) + @($db.logs)
          }
          $db.logs = @($db.logs | Select-Object -First 80)
          $dirty = $true
          $extra = @{
            quest = $quest; assigneeXp = $FIXED_QUEST_XP; assigneeLeveledUp = $aRes.leveledUp; assigneeNewLevel = $assignee.level
            guildXpGained = if ($guild) { $GUILD_QUEST_XP } else { 0 }; guildLeveledUp = $gRes.leveledUp; guildNewLevel = if ($guild) { $guild.level } else { 1 }
            assistResult = $assistRes
          }
        } elseif ($action -eq 'resetDemo') {
          $db = New-SeedDb
          $dirty = $true
        } else {
          throw "Unknown action: $action"
        }

        if ($dirty) { Save-Db $db }
        $out = @{ ok = $true; db = $db }
        foreach ($k in $extra.Keys) { $out[$k] = $extra[$k] }
        Write-JsonResponse $res 200 $out
      } catch {
        Write-JsonResponse $res 400 @{ ok = $false; error = $_.Exception.Message }
      }
      continue
    }

    $reqPath = [System.Uri]::UnescapeDataString($absPath.TrimStart('/'))
    if ([string]::IsNullOrWhiteSpace($reqPath)) { $reqPath = 'index.html' }
    $fullPath = [System.IO.Path]::GetFullPath((Join-Path $root $reqPath))

    if ($fullPath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path $fullPath -PathType Leaf)) {
      $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
      $res.ContentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { 'application/octet-stream' }
      $res.StatusCode = 200
      $bytes = [System.IO.File]::ReadAllBytes($fullPath)
      $res.ContentLength64 = $bytes.Length
      $res.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $res.StatusCode = 404
      $msg = $utf8NoBom.GetBytes('404 Not Found')
      $res.ContentLength64 = $msg.Length
      $res.OutputStream.Write($msg, 0, $msg.Length)
    }
    $res.OutputStream.Close()
  }
} finally {
  $listener.Stop()
  $listener.Close()
}
