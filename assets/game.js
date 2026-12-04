/* =====================================================================
   NEON PULSE — assets/game.js
   1분 컷 반응속도·닷지 아케이드 (Canvas 2D, 60fps)

   구조
   - MONETIZATION : 수익화 설정 단일 관리 지점 (쿠팡 파트너스 / AdSense / AdFit)
   - Audio        : Web Audio API 합성 효과음 (음소거 토글)
   - Game         : 상태머신(title → playing → dying → over), 물리·충돌·연출
   ===================================================================== */
(function () {
  'use strict';

  /* ===================================================================
     1. 수익화 설정 — 여기만 고치면 됩니다.
     =================================================================== */
  var MONETIZATION = {
    coupang: {
      enabled: true,
      affiliateId: 'AF7326873',
      // 결과 화면 하단 추천 카드 (여러 개면 매판 무작위로 하나 노출)
      products: [
        {
          title: '무선 블루투스 이어폰',
          desc: '커널형 블루투스 5.4 · 저지연 모드. 소리 켜고 하면 더 재밌어요.',
          thumb: '♫',
          link: 'https://link.coupang.com/a/jdnL8EjeTY'
        }
      ],
      disclosure:
        '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.'
    },
    // Google AdSense: 심사 통과 후 enabled: true, client/slot 입력
    adsense: { enabled: false, client: '', slot: '' },
    // Kakao AdFit: 심사 통과 후 enabled: true, unit 입력
    adfit: { enabled: false, unit: '' }
  };

  /* ===================================================================
     2. 유틸
     =================================================================== */
  var TAU = Math.PI * 2;
  var $ = function (id) { return document.getElementById(id); };
  var rand = function (a, b) { return a + Math.random() * (b - a); };
  var randInt = function (a, b) { return Math.floor(rand(a, b + 1)); };
  var clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var dist2 = function (ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
  var TAU2 = Math.PI * 2;

  function rgba(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  // 원-선분 충돌 (선분 위 최근접점까지 거리)
  function segCircle(ax, ay, bx, by, cx, cy, r) {
    var dx = bx - ax, dy = by - ay;
    var len2 = dx * dx + dy * dy;
    var t = len2 === 0 ? 0 : clamp(((cx - ax) * dx + (cy - ay) * dy) / len2, 0, 1);
    var px = ax + dx * t, py = ay + dy * t;
    return dist2(px, py, cx, cy) <= r * r;
  }

  var reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ===================================================================
     3. 저장 (최고 기록 · 사운드)
     =================================================================== */
  var STORE = {
    best: 'neonpulse.best.v1',
    sound: 'neonpulse.sound.v1'
  };

  function loadBest() {
    try {
      var raw = localStorage.getItem(STORE.best);
      if (!raw) return null;
      var v = JSON.parse(raw);
      if (v && typeof v.time === 'number' && isFinite(v.time)) return v;
    } catch (e) { /* 저장소를 못 쓰는 환경 */ }
    return null;
  }
  function saveBest(rec) {
    try { localStorage.setItem(STORE.best, JSON.stringify(rec)); } catch (e) {}
  }
  function loadSound() {
    try { return localStorage.getItem(STORE.sound) !== '0'; } catch (e) { return true; }
  }
  function saveSound(on) {
    try { localStorage.setItem(STORE.sound, on ? '1' : '0'); } catch (e) {}
  }

  /* ===================================================================
     4. 오디오 — Web Audio API 합성
     =================================================================== */
  var Audio = {
    ctx: null,
    master: null,
    noise: null,
    muted: !loadSound(),
    ready: false,

    init: function () {
      if (this.ctx) return;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.5;
        this.master.connect(this.ctx.destination);
        // 노이즈 버퍼 (타격·그레이즈용)
        var len = Math.floor(this.ctx.sampleRate * 0.6);
        var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        var d = buf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
        this.noise = buf;
        this.ready = true;
      } catch (e) { this.ready = false; }
    },

    resume: function () {
      this.init();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    },

    setMuted: function (m) {
      this.muted = m;
      saveSound(!m);
      if (this.master) {
        var t = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues(t);
        this.master.gain.setTargetAtTime(m ? 0 : 0.5, t, 0.02);
      }
    },

    tone: function (o) {
      if (!this.ready || this.muted) return;
      var c = this.ctx, t0 = c.currentTime + (o.delay || 0);
      var osc = c.createOscillator();
      var g = c.createGain();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.freq, t0);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + (o.dur || 0.15));
      var vol = (o.vol == null ? 0.18 : o.vol);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.dur || 0.15));
      osc.connect(g); g.connect(this.master);
      osc.start(t0); osc.stop(t0 + (o.dur || 0.15) + 0.02);
    },

    burst: function (o) {
      if (!this.ready || this.muted || !this.noise) return;
      var c = this.ctx, t0 = c.currentTime + (o.delay || 0);
      var src = c.createBufferSource();
      src.buffer = this.noise;
      var f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(o.freq || 900, t0);
      f.frequency.exponentialRampToValueAtTime(Math.max(80, o.to || 200), t0 + (o.dur || 0.25));
      f.Q.value = o.q || 1.1;
      var g = c.createGain();
      g.gain.setValueAtTime(o.vol == null ? 0.22 : o.vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.dur || 0.25));
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t0); src.stop(t0 + (o.dur || 0.25) + 0.02);
    },

    start: function () {
      this.tone({ freq: 523.25, to: 783.99, dur: 0.16, type: 'triangle', vol: 0.16 });
      this.tone({ freq: 1046.5, dur: 0.22, type: 'sine', vol: 0.09, delay: 0.09 });
    },
    coin: function (combo) {
      var base = 880 * Math.pow(1.06, Math.min(combo, 8));
      this.tone({ freq: base, to: base * 1.5, dur: 0.1, type: 'sine', vol: 0.12 });
      this.tone({ freq: base * 2, dur: 0.07, type: 'triangle', vol: 0.05, delay: 0.03 });
    },
    graze: function () {
      this.burst({ freq: 2600, to: 700, dur: 0.16, vol: 0.1, q: 1.6 });
    },
    tier: function () {
      var notes = [659.25, 830.61, 987.77];
      for (var i = 0; i < notes.length; i++) {
        this.tone({ freq: notes[i], dur: 0.24, type: 'triangle', vol: 0.11, delay: i * 0.075 });
      }
    },
    hit: function () {
      this.burst({ freq: 1200, to: 60, dur: 0.5, vol: 0.4, q: 0.7 });
      this.tone({ freq: 220, to: 38, dur: 0.55, type: 'sawtooth', vol: 0.22 });
      this.tone({ freq: 90, to: 30, dur: 0.7, type: 'sine', vol: 0.3 });
    },
    over: function () {
      var notes = [523.25, 415.3, 329.63, 261.63];
      for (var i = 0; i < notes.length; i++) {
        this.tone({ freq: notes[i], dur: 0.42, type: 'sine', vol: 0.1, delay: 0.35 + i * 0.12 });
      }
    }
  };

  /* ===================================================================
     5. 상수
     =================================================================== */
  var MILESTONES = [0, 10, 20, 30, 45, 60, 90, 120, 180, 300];
  var TIER_COLORS = ['#7df9ff', '#9d8bff', '#ff7ac6', '#ffd166', '#ff3b5c', '#d8d8e4', '#d8d8e4', '#d8d8e4', '#d8d8e4'];
  var TIER_CALL = ['', '10초 돌파', '20초 — 감이 왔어', '30초 — SECTOR 4', '45초 — 상위 5%', '60초 — 전설의 시작', '90초 — 무슨 일이야', '120초 — 사람 맞아?', '180초 — 신의 영역', '300초 — 게임 클리어'];

  var RANKS = [
    { min: 120, rank: 'SSS+', note: '이 기록은 반칙 아닌가요?' },
    { min: 85, rank: 'SSS', note: '전설 등극. 인정합니다.' },
    { min: 60, rank: 'SS', note: '인간의 반사신경이 아님' },
    { min: 45, rank: 'S', note: '이건 재능입니다' },
    { min: 32, rank: 'A', note: '반응속도 상위권' },
    { min: 22, rank: 'B', note: '꽤 버텼는데?' },
    { min: 15, rank: 'C', note: '감이 오고 있어' },
    { min: 10, rank: 'D', note: '10초가 첫 관문' },
    { min: 5, rank: 'E', note: '조금만 더!' },
    { min: 0, rank: 'F', note: '손가락이 아직 준비 안 됐어' }
  ];

  function rankOf(time) {
    for (var i = 0; i < RANKS.length; i++) {
      if (time >= RANKS[i].min) return RANKS[i];
    }
    return RANKS[RANKS.length - 1];
  }

  /* ===================================================================
     6. DOM
     =================================================================== */
  var canvas = $('game');
  var ctx = canvas.getContext('2d', { alpha: false });

  var el = {
    hud: $('hud'),
    hudTime: $('hud-time'),
    hudScore: $('hud-score'),
    hudCoins: $('hud-coins'),
    hudTier: $('hud-tier'),
    meter: $('meter-fill'),
    title: $('screen-title'),
    over: $('screen-over'),
    bestLine: $('best-line'),
    bestTime: $('best-time'),
    rankLetter: $('rank-letter'),
    rankNote: $('rank-note'),
    newRecord: $('new-record'),
    overTime: $('over-time'),
    overScore: $('over-score'),
    overCoins: $('over-coins'),
    bestCompare: $('best-compare'),
    overBest: $('over-best'),
    btnStart: $('btn-start'),
    btnAgain: $('btn-again'),
    btnShare: $('btn-share'),
    btnSound: $('btn-sound'),
    callout: $('callout'),
    toast: $('toast'),
    affCard: $('affiliate-card'),
    affLink: $('affiliate-link'),
    affThumb: $('affiliate-thumb'),
    affTitle: $('affiliate-title'),
    affDesc: $('affiliate-desc'),
    affDisclosure: $('affiliate-disclosure')
  };

  /* ===================================================================
     7. 캔버스 · 레이아웃
     =================================================================== */
  var W = 0, H = 0, DPR = 1, SCALE = 1, AREA_MUL = 1;
  var bgCache = document.createElement('canvas');
  var spriteDart = null, spriteHunter = null, spriteCoin = null;

  function buildBackgroundCache() {
    bgCache.width = Math.max(1, Math.round(W * DPR));
    bgCache.height = Math.max(1, Math.round(H * DPR));
    var c = bgCache.getContext('2d');
    c.setTransform(DPR, 0, 0, DPR, 0, 0);

    c.fillStyle = '#050506';
    c.fillRect(0, 0, W, H);

    var g = c.createRadialGradient(W * 0.5, H * 0.42, 0, W * 0.5, H * 0.42, Math.max(W, H) * 0.78);
    g.addColorStop(0, 'rgba(30,30,42,0.95)');
    g.addColorStop(0.5, 'rgba(11,11,15,0.7)');
    g.addColorStop(1, 'rgba(3,3,5,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);

    // 격자 (한 번만 그려 캐시)
    var s = 48;
    c.strokeStyle = 'rgba(255,255,255,0.045)';
    c.lineWidth = 1;
    c.beginPath();
    for (var x = 0.5; x < W; x += s) { c.moveTo(x, 0); c.lineTo(x, H); }
    for (var y = 0.5; y < H; y += s) { c.moveTo(0, y); c.lineTo(W, y); }
    c.stroke();

    // 상·하단 비네트
    var vg = c.createLinearGradient(0, 0, 0, H);
    vg.addColorStop(0, 'rgba(0,0,0,0.55)');
    vg.addColorStop(0.25, 'rgba(0,0,0,0)');
    vg.addColorStop(0.78, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.6)');
    c.fillStyle = vg;
    c.fillRect(0, 0, W, H);
  }

  // 적·코인 스프라이트를 미리 그려두고 매 프레임 drawImage 로만 처리 (모바일 60fps)
  function buildSprites() {
    spriteDart = makeDartSprite('#ff4d6d', false);
    spriteHunter = makeDartSprite('#ff8a3d', true);
    spriteCoin = makeCoinSprite();
  }

  function makeDartSprite(color, hunter) {
    var L = 74;
    var cv = document.createElement('canvas');
    cv.width = Math.round(L * DPR);
    cv.height = Math.round(L * DPR);
    var c = cv.getContext('2d');
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    c.translate(L / 2, L / 2);

    var r = 9;
    if (hunter) {
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(r * 1.25, 0);
      c.lineTo(-r * 0.75, r * 0.95);
      c.lineTo(-r * 0.35, 0);
      c.lineTo(-r * 0.75, -r * 0.95);
      c.closePath();
      c.fill();
    } else {
      var g = c.createLinearGradient(-r * 1.4, 0, r * 1.2, 0);
      g.addColorStop(0, 'rgba(255,59,92,0.05)');
      g.addColorStop(1, color);
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(r * 1.5, 0);
      c.lineTo(-r * 0.2, r * 0.78);
      c.lineTo(-r * 1.0, 0);
      c.lineTo(-r * 0.2, -r * 0.78);
      c.closePath();
      c.fill();

      c.strokeStyle = 'rgba(255,77,109,0.32)';
      c.lineWidth = Math.max(1, r * 0.24);
      c.beginPath();
      c.moveTo(-r * 1.1, 0);
      c.lineTo(-r * 2.6, 0);
      c.stroke();
    }
    c.fillStyle = '#fff';
    c.beginPath();
    c.arc(r * 0.55, 0, Math.max(1.1, r * 0.22), 0, TAU);
    c.fill();
    return { cv: cv, size: L };
  }

  function makeCoinSprite() {
    var L = 84;
    var cv = document.createElement('canvas');
    cv.width = Math.round(L * DPR);
    cv.height = Math.round(L * DPR);
    var c = cv.getContext('2d');
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    c.translate(L / 2, L / 2);
    var r = 8.5;

    var g = c.createRadialGradient(0, 0, 0, 0, 0, r * 4.2);
    g.addColorStop(0, 'rgba(220,214,192,0.30)');
    g.addColorStop(1, 'rgba(220,214,192,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, r * 4.2, 0, TAU);
    c.fill();

    c.strokeStyle = 'rgba(220,214,192,0.45)';
    c.lineWidth = 1;
    c.beginPath();
    c.arc(0, 0, r * 1.85, 0, TAU);
    c.stroke();

    c.fillStyle = '#dcd6c0';
    c.beginPath();
    c.moveTo(0, -r); c.lineTo(r * 0.72, 0);
    c.lineTo(0, r); c.lineTo(-r * 0.72, 0);
    c.closePath();
    c.fill();

    c.fillStyle = 'rgba(255,255,255,0.95)';
    c.beginPath();
    c.moveTo(0, -r * 0.48); c.lineTo(r * 0.34, 0);
    c.lineTo(0, r * 0.48); c.lineTo(-r * 0.34, 0);
    c.closePath();
    c.fill();
    return { cv: cv, size: L, r: r };
  }

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth || window.innerWidth;
    H = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    SCALE = clamp(Math.min(W, H) / 420, 0.78, 1.35);
    // 와이드 화면에서는 넓어진 만큼 장애물 밀도를 올린다
    AREA_MUL = clamp(Math.sqrt((W * H) / (420 * 760)), 1, 1.45);
    buildBackgroundCache();
    buildSprites();

    if (G.player) {
      G.player.r = 13 * SCALE;
      G.player.x = clamp(G.player.x, G.player.r + 8, W - G.player.r - 8);
      G.player.y = clamp(G.player.y, G.player.r + 8, H - G.player.r - 8);
      G.player.tx = clamp(G.player.tx, G.player.r + 8, W - G.player.r - 8);
      G.player.ty = clamp(G.player.ty, G.player.r + 8, H - G.player.r - 8);
    }
  }

  /* ===================================================================
     8. 게임 상태
     =================================================================== */
  var G = {
    state: 'title',        // title | playing | dying | over
    t: 0,                  // 생존 시간
    score: 0, coins: 0, grazes: 0, combo: 0, comboT: 0,
    player: null,
    enemies: [], coinsArr: [], parts: [], waves: [], dust: [],
    spawnAcc: 0, coinAcc: 0,
    tier: 0,
    shake: 0, flash: 0, hitFlash: 0,
    timeScale: 1,
    grace: 0,
    nearCooldown: 0,
    best: loadBest(),
    lastRun: null,
    deathTimer: 0,
    runToken: 0,
    accent: TIER_COLORS[0],
    frame: 0
  };

  function makePlayer() {
    return {
      x: W / 2, y: H / 2, tx: W / 2, ty: H / 2,
      vx: 0, vy: 0, r: 13 * SCALE,
      trail: [], spin: 0, pulse: 0, alive: true
    };
  }

  function resetRun() {
    G.t = 0; G.score = 0; G.coins = 0; G.grazes = 0; G.combo = 0; G.comboT = 0;
    G.enemies.length = 0; G.coinsArr.length = 0; G.parts.length = 0; G.waves.length = 0;
    G.spawnAcc = 0; G.coinAcc = 0; G.tier = 0;
    G.shake = 0; G.flash = 0; G.hitFlash = 0; G.timeScale = 1;
    G.grace = 1.1; G.nearCooldown = 0; G.deathTimer = 0;
    G.player = makePlayer();
    setAccent(0);
    el.hudTime.dataset.v = '0.0';
    el.hudTime.innerHTML = '0.0<span class="unit">s</span>';
    el.hudScore.textContent = '0';
    el.hudCoins.textContent = '◆ 0';
    el.hudTier.textContent = 'SECTOR 01';
    el.meter.style.width = '0%';
  }

  function setAccent(idx) {
    var c = TIER_COLORS[clamp(idx, 0, TIER_COLORS.length - 1)];
    G.accent = c;
    document.documentElement.style.setProperty('--accent', c);
    document.documentElement.style.setProperty('--accent-soft', rgba(c, 0.16));
  }

  /* ===================================================================
     9. 입력
     =================================================================== */
  var keys = Object.create(null);
  var pointer = { active: false, id: null, offX: 0, offY: 0, kind: 'mouse', lx: 0, ly: 0, moved: false };

  function touchOffset() {
    return pointer.kind === 'touch' ? 46 * SCALE : 0;
  }

  function pointerPos(e) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left),
      y: (e.clientY - rect.top)
    };
  }

  function onDown(e) {
    if (G.state === 'title' || G.state === 'over') return;
    if (G.state !== 'playing') return;
    var p = pointerPos(e);
    pointer.active = true;
    pointer.id = e.pointerId;
    pointer.kind = e.pointerType || 'mouse';
    pointer.lx = p.x; pointer.ly = p.y; pointer.moved = false;

    var pl = G.player;
    var d = Math.hypot(p.x - pl.x, p.y - pl.y);
    if (pointer.kind === 'touch' && d > 130 * SCALE) {
      // 멀리 탭하면 그 지점으로 이동 (손가락에 코어가 가리지 않게 위로)
      pointer.offX = 0;
      pointer.offY = -touchOffset();
    } else {
      // 코어 근처를 잡으면 그립 오프셋 유지
      pointer.offX = pl.x - p.x;
      pointer.offY = pl.y - p.y;
    }
    pl.tx = clamp(p.x + pointer.offX, pl.r + 6, W - pl.r - 6);
    pl.ty = clamp(p.y + pointer.offY, pl.r + 6, H - pl.r - 6);
    if (e.pointerId != null && canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    }
  }

  function onMove(e) {
    var p = pointerPos(e);
    pointer.kind = e.pointerType || pointer.kind;
    if (pointer.active && pointer.id === e.pointerId) {
      pointer.moved = true;
      var pl = G.player;
      if (!pl) return;
      var ox = pointer.offX, oy = pointer.offY;
      if (pointer.kind === 'touch') {
        // 이동 중에도 손가락이 코어를 가리지 않게 최소 오프셋 보장
        if (oy > -20 * SCALE) oy = -20 * SCALE;
      }
      pl.tx = clamp(p.x + ox, pl.r + 6, W - pl.r - 6);
      pl.ty = clamp(p.y + oy, pl.r + 6, H - pl.r - 6);
    } else if (!pointer.active && G.state === 'playing' && e.pointerType !== 'touch') {
      // 데스크톱: 마우스를 그냥 움직여도 따라옴
      var q = G.player;
      if (q) {
        q.tx = clamp(p.x, q.r + 6, W - q.r - 6);
        q.ty = clamp(p.y, q.r + 6, H - q.r - 6);
      }
    }
  }

  function onUp(e) {
    if (pointer.id === e.pointerId) {
      pointer.active = false;
      pointer.id = null;
    }
  }

  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  window.addEventListener('keydown', function (e) {
    var k = e.key.toLowerCase();
    keys[k] = true;
    if (k === ' ' || k === 'enter') {
      if (G.state === 'title') { e.preventDefault(); startRun(); }
      else if (G.state === 'over') { e.preventDefault(); startRun(); }
    }
    if ((k === 'r') && G.state === 'over') startRun();
    if (k === 'm') toggleSound();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].indexOf(k) >= 0) e.preventDefault();
  });
  window.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });
  window.addEventListener('blur', function () { pointer.active = false; for (var k in keys) keys[k] = false; });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && G.state === 'playing') {
      // 탭을 떠나면 잠깐 멈춘 것처럼 시간을 흘려보내지 않는다 (dt 클램프로 충분)
      lastTime = performance.now();
    }
  });

  /* ===================================================================
     10. 스폰
     =================================================================== */
  function spawnRate() {
    // 첫 8초는 워밍업 — 10초를 넘기는 맛을 먼저 보여준다
    var warm = G.t < 8 ? 0.58 + G.t * 0.0525 : 1;
    return Math.min(6.2, (1.45 + G.t * 0.085) * warm) * AREA_MUL;
  }
  function baseSpeed() {
    return (176 + Math.min(G.t * 8.4, 330)) * SCALE;
  }

  function spawnEnemy() {
    var t = G.t;
    var r = rand(8, 10.5) * SCALE;
    var speed = baseSpeed() * rand(0.86, 1.16);
    var m = 46 * SCALE;
    var edge = randInt(0, 3);
    var x, y;
    if (edge === 0) { x = rand(-m * 0.4, W + m * 0.4); y = -m; }
    else if (edge === 1) { x = W + m; y = rand(-m * 0.4, H + m * 0.4); }
    else if (edge === 2) { x = rand(-m * 0.4, W + m * 0.4); y = H + m; }
    else { x = -m; y = rand(-m * 0.4, H + m * 0.4); }

    var pl = G.player;
    var ang = Math.atan2(pl.y - y, pl.x - x) + rand(-0.16, 0.16);

    // t 40초 이후: 추격형
    var hunter = t > 40 && Math.random() < 0.16;

    G.enemies.push({
      type: hunter ? 'hunter' : 'dart',
      x: x, y: y,
      vx: Math.cos(ang) * speed * (hunter ? 0.66 : 1),
      vy: Math.sin(ang) * speed * (hunter ? 0.66 : 1),
      r: hunter ? r * 1.15 : r,
      a: ang,
      spin: rand(-3, 3),
      rot: 0,
      born: t,
      near: false,
      len: rand(22, 30) * SCALE,
      life: 0
    });

    // 20초 이후 가끔 2연발
    if (t > 20 && Math.random() < Math.min(0.4, 0.12 + t * 0.003)) {
      var ang2 = ang + rand(-0.32, 0.32);
      G.enemies.push({
        type: 'dart',
        x: x, y: y,
        vx: Math.cos(ang2) * speed * 0.92,
        vy: Math.sin(ang2) * speed * 0.92,
        r: r * 0.9, a: ang2, spin: rand(-3, 3), rot: 0, born: t,
        near: false, len: rand(20, 26) * SCALE, life: 0
      });
    }
  }

  function spawnBar() {
    var pl = G.player;
    var vertical = Math.random() < 0.5;
    var len = Math.min((vertical ? H : W) * 0.34, 210 * SCALE);
    var cx, cy, ax, ay, vx, vy;
    if (vertical) {
      // 좌/우에서 세로 막대가 들어옴
      var fromLeft = Math.random() < 0.5;
      cx = fromLeft ? -30 : W + 30;
      cy = clamp(pl.y + rand(-H * 0.16, H * 0.16), len / 2 + 30, H - len / 2 - 30);
      ax = 0; ay = 1;
      vx = fromLeft ? 150 * SCALE : -150 * SCALE; vy = 0;
    } else {
      var fromTop = Math.random() < 0.5;
      cy = fromTop ? -30 : H + 30;
      cx = clamp(pl.x + rand(-W * 0.16, W * 0.16), len / 2 + 30, W - len / 2 - 30);
      ax = 1; ay = 0;
      vx = 0; vy = fromTop ? 150 * SCALE : -150 * SCALE;
    }
    G.enemies.push({
      type: 'bar',
      x: cx, y: cy, vx: vx, vy: vy,
      r: 7 * SCALE, len: len, ax: ax, ay: ay,
      warn: 0.85, a: 0, spin: 0, rot: 0, born: G.t, near: false, life: 0,
      gone: false
    });
  }

  function spawnCoin() {
    var pl = G.player;
    var margin = 44 * SCALE + pl.r;
    var x, y, tries = 0;
    do {
      x = rand(margin, W - margin);
      y = rand(margin + 40, H - margin);
      tries++;
    } while (tries < 14 && dist2(x, y, pl.x, pl.y) < Math.pow(110 * SCALE, 2));

    G.coinsArr.push({
      x: x, y: y, r: 8.5 * SCALE,
      life: 6.5, max: 6.5, phase: rand(0, TAU), born: 0
    });
  }

  /* ===================================================================
     11. 파티클 · 연출
     =================================================================== */
  function burst(x, y, n, color, spd, size, life) {
    if (reduceMotion) n = Math.ceil(n * 0.35);
    for (var i = 0; i < n; i++) {
      if (G.parts.length > 340) G.parts.shift();
      var a = rand(0, TAU), s = rand(spd * 0.25, spd);
      G.parts.push({
        x: x, y: y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: life || rand(0.35, 0.8), max: life || 0.8,
        size: size || rand(1.4, 3.2), color: color
      });
    }
  }

  function ring(x, y, color, r0, r1, life) {
    G.waves.push({ x: x, y: y, color: color, r: r0, to: r1, life: life, max: life });
  }

  function callout(text) {
    el.callout.textContent = text;
    el.callout.classList.remove('show');
    void el.callout.offsetWidth;
    el.callout.classList.add('show');
  }

  var toastTimer = null;
  function toast(text) {
    el.toast.textContent = text;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 2200);
  }

  /* ===================================================================
     12. 진행
     =================================================================== */
  function startRun() {
    Audio.resume();
    G.runToken++;
    G.state = 'playing';
    resetRun();
    el.title.classList.add('fade-out');
    el.over.hidden = true;
    el.over.classList.remove('fade-out');
    el.hud.classList.add('on');
    el.hud.setAttribute('aria-hidden', 'false');
    el.callout.classList.remove('show');
    Audio.start();
    // 시작 안내
    setTimeout(function () {
      if (G.state === 'playing' && G.t < 1.4) callout('10초를 버텨라');
    }, 120);
  }

  function endRun() {
    if (G.state !== 'playing') return;
    G.state = 'dying';
    G.deathTimer = 0;
    G.endTime = G.t;
    var pl = G.player;
    pl.alive = false;

    G.shake = reduceMotion ? 6 : 22;
    G.flash = 0.9;
    G.timeScale = 0.18;
    burst(pl.x, pl.y, 46, '#ffffff', 620 * SCALE, 3.4, 0.9);
    burst(pl.x, pl.y, 30, '#ff3b5c', 460 * SCALE, 2.6, 1.0);
    ring(pl.x, pl.y, '#ffffff', pl.r, 190 * SCALE, 0.7);
    ring(pl.x, pl.y, '#ff3b5c', pl.r, 120 * SCALE, 0.5);
    Audio.hit();
    Audio.over();
    el.hud.classList.remove('on');
    el.hud.setAttribute('aria-hidden', 'true');
  }

  function showOver() {
    G.state = 'over';
    var time = G.endTime != null ? G.endTime : G.t;
    var sc = Math.floor(G.score);
    var rk = rankOf(time);

    el.rankLetter.textContent = rk.rank;
    el.rankLetter.classList.toggle('is-top', rk.rank === 'SSS' || rk.rank === 'SSS+' || rk.rank === 'SS');
    el.rankNote.textContent = rk.note;
    el.overTime.innerHTML = time.toFixed(1) + '<span class="unit">s</span>';    el.overScore.textContent = sc.toLocaleString('ko-KR');
    el.overCoins.textContent = String(G.coins);

    // 최고 기록 갱신
    var prev = G.best;
    var isNew = !prev || time > prev.time + 0.05;
    el.newRecord.hidden = !isNew;
    if (isNew) {
      G.best = { time: time, rank: rk.rank, at: Date.now() };
      saveBest(G.best);
    }
    el.bestCompare.textContent = prev
      ? (isNew
        ? '이전 최고 ' + prev.time.toFixed(1) + 's → +' + (time - prev.time).toFixed(1) + 's'
        : '최고 기록까지 ' + (prev.time - time).toFixed(1) + 's')
      : '첫 기록이 저장됐어요';

    var bestTxt = G.best ? G.best.time.toFixed(1) + 's' : '—';
    el.overBest.textContent = bestTxt;
    el.bestTime.textContent = bestTxt;
    el.bestLine.hidden = false;

    G.lastRun = { time: time, score: sc, coins: G.coins, rank: rk.rank };
    renderAffiliate();

    el.over.hidden = false;
    el.over.classList.remove('fade-out');
    // 새 배경 연출
    ring(W / 2, H * 0.42, G.accent, 10, Math.max(W, H) * 0.6, 1.2);
  }

  /* ===================================================================
     13. 업데이트
     =================================================================== */
  function updatePlayer(dt) {
    var p = G.player;
    if (!p.alive) return;

    // 키보드
    var kx = 0, ky = 0;
    if (keys['a'] || keys['arrowleft']) kx -= 1;
    if (keys['d'] || keys['arrowright']) kx += 1;
    if (keys['w'] || keys['arrowup']) ky -= 1;
    if (keys['s'] || keys['arrowdown']) ky += 1;
    if (kx || ky) {
      var l = Math.hypot(kx, ky) || 1;
      p.tx += (kx / l) * 520 * SCALE * dt;
      p.ty += (ky / l) * 520 * SCALE * dt;
    }

    p.tx = clamp(p.tx, p.r + 6, W - p.r - 6);
    p.ty = clamp(p.ty, p.r + 6, H - p.r - 6);

    var prevX = p.x, prevY = p.y;
    var s = 1 - Math.exp(-dt * 19);
    p.x += (p.tx - p.x) * s;
    p.y += (p.ty - p.y) * s;
    p.vx = (p.x - prevX) / Math.max(dt, 0.0001);
    p.vy = (p.y - prevY) / Math.max(dt, 0.0001);
    p.spin += dt * (1.4 + Math.hypot(p.vx, p.vy) * 0.006);
    if (p.pulse > 0) p.pulse = Math.max(0, p.pulse - dt * 3.2);

    // 잔상
    p.trail.push({ x: p.x, y: p.y, life: 1 });
    if (p.trail.length > 16) p.trail.shift();
    for (var i = 0; i < p.trail.length; i++) p.trail[i].life -= dt * 3.0;

    return { px: prevX, py: prevY };
  }

  function updateEnemies(dt) {
    var p = G.player;
    var arr = G.enemies;
    for (var i = arr.length - 1; i >= 0; i--) {
      var e = arr[i];
      e.life += dt;

      if (e.type === 'bar') {
        if (e.warn > 0) {
          e.warn -= dt;
          // 예고 중엔 움직이지 않음
        } else {
          e.x += e.vx * dt;
          e.y += e.vy * dt;
        }
        var halfx = e.ax * e.len / 2, halfy = e.ay * e.len / 2;
        if (e.x < -e.len || e.x > W + e.len || e.y < -e.len || e.y > H + e.len) {
          arr.splice(i, 1);
          continue;
        }
        continue;
      }

      if (e.type === 'hunter' && p.alive) {
        var want = Math.atan2(p.y - e.y, p.x - e.x);
        var cur = Math.atan2(e.vy, e.vx);
        var diff = ((want - cur + Math.PI * 3) % TAU) - Math.PI;
        var turn = clamp(diff, -1.5 * dt, 1.5 * dt);
        var spd = Math.hypot(e.vx, e.vy);
        var na = cur + turn;
        e.vx = Math.cos(na) * spd;
        e.vy = Math.sin(na) * spd;
        e.a = na;
      } else if (e.type === 'dart') {
        e.a = Math.atan2(e.vy, e.vx);
      }

      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.rot += e.spin * dt;

      var m = 130 * SCALE;
      if (e.x < -m || e.x > W + m || e.y < -m || e.y > H + m) {
        arr.splice(i, 1);
        continue;
      }
      // 추격형은 너무 오래 살면 정리
      if (e.type === 'hunter' && e.life > 9) arr.splice(i, 1);
    }
  }

  function updateCoins(dt) {
    var p = G.player;
    for (var i = G.coinsArr.length - 1; i >= 0; i--) {
      var c = G.coinsArr[i];
      c.life -= dt;
      c.phase += dt * 2.4;
      if (c.life <= 0) { G.coinsArr.splice(i, 1); continue; }
      if (!p.alive) continue;
      var rr = c.r + p.r * 0.9;
      if (dist2(c.x, c.y, p.x, p.y) < rr * rr) {
        G.coinsArr.splice(i, 1);
        G.coins++;
        G.combo = Math.min(G.combo + 1, 12);
        G.comboT = 3.2;
        G.score += 120 + G.combo * 15;
        p.pulse = 1;
        burst(c.x, c.y, 10, '#dcd6c0', 240 * SCALE, 2.2, 0.55);
        ring(c.x, c.y, '#dcd6c0', c.r, c.r * 4.2, 0.42);
        Audio.coin(G.combo);
      }
    }

    if (G.comboT > 0) {
      G.comboT -= dt;
      if (G.comboT <= 0) G.combo = 0;
    }
  }

  function updateParticles(dt) {
    for (var i = G.parts.length - 1; i >= 0; i--) {
      var q = G.parts[i];
      q.life -= dt;
      if (q.life <= 0) { G.parts.splice(i, 1); continue; }
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vx *= 1 - Math.min(1, dt * 2.4);
      q.vy *= 1 - Math.min(1, dt * 2.4);
    }
    for (var j = G.waves.length - 1; j >= 0; j--) {
      var w = G.waves[j];
      w.life -= dt;
      if (w.life <= 0) { G.waves.splice(j, 1); continue; }
      var k = 1 - w.life / w.max;
      w.r = lerp(w.r, w.to, 1 - Math.exp(-dt * 7));
    }
  }

  function checkCollisions(prevX, prevY) {
    var p = G.player;
    if (!p.alive) return;
    if (G.grace > 0) return;

    for (var i = 0; i < G.enemies.length; i++) {
      var e = G.enemies[i];
      if (e.warn > 0) continue;
      var hit = false;

      if (e.type === 'bar') {
        var hx = e.ax * e.len / 2, hy = e.ay * e.len / 2;
        hit = segCircle(e.x - hx, e.y - hy, e.x + hx, e.y + hy, p.x, p.y, p.r + e.r);
        // 스윕(이전 위치)도 확인
        if (!hit) hit = segCircle(e.x - hx, e.y - hy, e.x + hx, e.y + hy, prevX, prevY, p.r + e.r);
      } else {
        var rr = p.r + e.r * 0.92;
        hit = dist2(e.x, e.y, p.x, p.y) < rr * rr;
        if (!hit && (Math.abs(e.vx) + Math.abs(e.vy)) > 520 * SCALE) {
          // 고속 이동 시 터널링 방지
          hit = segCircle(prevX, prevY, p.x, p.y, e.x, e.y, rr);
        }
      }

      if (hit) { endRun(); return; }

      // 그레이즈 (아슬아슬 회피)
      if (e.type !== 'bar' && !e.near) {
        var gd = p.r + e.r + 24 * SCALE;
        if (dist2(e.x, e.y, p.x, p.y) < gd * gd) {
          e.near = true;
          G.grazes++;
          G.score += 18;
          if (G.nearCooldown <= 0) {
            Audio.graze();
            G.nearCooldown = 0.14;
            burst(p.x, p.y, 3, G.accent, 150 * SCALE, 1.6, 0.35);
          }
        }
      }
    }
  }

  function updateHud() {
    var tStr = G.t.toFixed(1);
    if (el.hudTime.dataset.v !== tStr) {
      el.hudTime.dataset.v = tStr;
      el.hudTime.innerHTML = tStr + '<span class="unit">s</span>';
    }
    var sStr = String(Math.floor(G.score));
    if (el.hudScore.textContent !== sStr) el.hudScore.textContent = sStr;
    var cStr = '◆ ' + G.coins;
    if (el.hudCoins.textContent !== cStr) el.hudCoins.textContent = cStr;

    // 마일스톤 진행
    var lo = 0, hi = MILESTONES[MILESTONES.length - 1];
    for (var i = 0; i < MILESTONES.length - 1; i++) {
      if (G.t >= MILESTONES[i] && G.t < MILESTONES[i + 1]) { lo = MILESTONES[i]; hi = MILESTONES[i + 1]; break; }
      if (G.t >= MILESTONES[MILESTONES.length - 1]) { lo = MILESTONES[MILESTONES.length - 1]; hi = lo + 100; }
    }
    var pct = clamp((G.t - lo) / (hi - lo), 0, 1) * 100;
    el.meter.style.width = pct.toFixed(1) + '%';

    // 티어
    var tier = 0;
    for (var j = 0; j < MILESTONES.length; j++) if (G.t >= MILESTONES[j]) tier = j;
    if (tier !== G.tier) {
      G.tier = tier;
      setAccent(tier);
      if (tier > 0) {
        el.hudTier.textContent = 'SECTOR ' + String(tier + 1).padStart(2, '0');
        var msg = TIER_CALL[Math.min(tier, TIER_CALL.length - 1)] || (MILESTONES[tier] + '초 돌파');
        callout(msg);
        Audio.tier();
        ring(G.player.x, G.player.y, G.accent, 12, Math.max(W, H) * 0.55, 0.9);
        G.score += 260;
        G.flash = 0.35;
      }
    }
  }

  function update(dt) {
    G.frame++;

    // 배경 먼지 (타이틀에서도 흐름)
    if (G.dust.length === 0) {
      for (var d = 0; d < 26; d++) {
        G.dust.push({ x: rand(0, W), y: rand(0, H), r: rand(0.5, 1.6), v: rand(4, 16), a: rand(0.05, 0.22) });
      }
    }
    for (var i = 0; i < G.dust.length; i++) {
      var du = G.dust[i];
      du.y -= du.v * dt;
      if (du.y < -6) { du.y = H + 6; du.x = rand(0, W); }
    }

    if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 60);
    if (G.flash > 0) G.flash = Math.max(0, G.flash - dt * 2.6);
    if (G.hitFlash > 0) G.hitFlash = Math.max(0, G.hitFlash - dt * 2.2);
    if (G.nearCooldown > 0) G.nearCooldown -= dt;

    updateParticles(dt);

    if (G.state === 'playing') {
      var ts = G.timeScale;
      var gdt = dt * ts;
      G.t += gdt;
      G.score += gdt * 100;
      if (G.grace > 0) G.grace -= dt;

      var prev = updatePlayer(gdt);
      updateEnemies(gdt);
      updateCoins(gdt);

      // 스폰
      G.spawnAcc += gdt * 1;
      var rate = spawnRate();
      var step = 1 / rate;
      while (G.spawnAcc >= step) {
        G.spawnAcc -= step;
        spawnEnemy();
      }
      // 막대 장애물: 25초 이후 9% 확률/초
      if (G.t > 25 && Math.random() < 0.09 * gdt) spawnBar();

      // 코인
      G.coinAcc += gdt;
      var coinEvery = 1.55 + Math.random() * 0.5;
      if (G.coinAcc > coinEvery && G.coinsArr.length < 4) {
        G.coinAcc = 0;
        spawnCoin();
      }

      checkCollisions(prev ? prev.px : G.player.x, prev ? prev.py : G.player.y);
      updateHud();

    } else if (G.state === 'dying') {
      G.deathTimer += dt;
      G.timeScale = lerp(G.timeScale, 1, dt * 1.6);
      G.t += dt * 0.05;
      if (G.deathTimer > 0.85) {
        showOver();
      }
    } else if (G.state === 'over') {
      updateEnemies(dt);
    } else if (G.state === 'title') {
      // 타이틀: 앰비언트 파편
      if (G.state === 'title') {
        if (Math.random() < dt * 2.2) {
          var edge = randInt(0, 3);
          var sx = edge === 0 ? -30 : edge === 1 ? W + 30 : rand(0, W);
          var sy = edge === 2 ? H + 30 : edge === 3 ? -30 : rand(0, H);
          var ang = Math.atan2(H / 2 - sy, W / 2 - sx) + rand(-0.5, 0.5);
          var sp = rand(40, 90);
          G.enemies.push({
            type: 'dart', x: sx, y: sy,
            vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
            r: rand(5, 9) * SCALE, a: ang, spin: rand(-2, 2), rot: 0,
            born: 0, near: false, len: rand(16, 24) * SCALE, life: 0, ghost: true
          });
        }
        updateEnemies(dt);
        // 타이틀 파편은 즉시 사라지도록
        for (var k = G.enemies.length - 1; k >= 0; k--) {
          if (G.enemies[k].life > 6) G.enemies.splice(k, 1);
        }
      }
    }
  }

  /* ===================================================================
     14. 렌더
     =================================================================== */
  function drawBackground(now) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bgCache, 0, 0);
    ctx.restore();

    // 먼지
    for (var i = 0; i < G.dust.length; i++) {
      var d = G.dust[i];
      ctx.fillStyle = 'rgba(220,220,235,' + d.a + ')';
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, TAU);
      ctx.fill();
    }
  }

  function drawFrameLines() {
    var pad = 10;
    ctx.strokeStyle = 'rgba(255,255,255,0.055)';
    ctx.lineWidth = 1;
    ctx.strokeRect(pad + 0.5, pad + 0.5, W - pad * 2 - 1, H - pad * 2 - 1);

    // 코너 틱
    var L = 16, o = pad;
    ctx.strokeStyle = rgba(G.accent, 0.5);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(o, o + L); ctx.lineTo(o, o); ctx.lineTo(o + L, o);
    ctx.moveTo(W - o - L, o); ctx.lineTo(W - o, o); ctx.lineTo(W - o, o + L);
    ctx.moveTo(o, H - o - L); ctx.lineTo(o, H - o); ctx.lineTo(o + L, H - o);
    ctx.moveTo(W - o - L, H - o); ctx.lineTo(W - o, H - o); ctx.lineTo(W - o, H - o - L);
    ctx.stroke();
  }

  function drawEnemy(e) {
    if (e.type === 'bar') {
      var hx = e.ax * e.len / 2, hy = e.ay * e.len / 2;
      if (e.warn > 0) {
        var blink = 0.35 + 0.45 * Math.abs(Math.sin(e.warn * 16));
        ctx.strokeStyle = rgba('#ff3b5c', blink);
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 9]);
        ctx.beginPath();
        ctx.moveTo(e.x - hx, e.y - hy);
        ctx.lineTo(e.x + hx, e.y + hy);
        ctx.stroke();
        ctx.setLineDash([]);
        // 경고 테두리
        ctx.strokeStyle = rgba('#ff3b5c', 0.14);
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(e.x - hx, e.y - hy);
        ctx.lineTo(e.x + hx, e.y + hy);
        ctx.stroke();
        return;
      }
      // 본체
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255,59,92,0.18)';
      ctx.lineWidth = e.r * 4.4;
      ctx.beginPath();
      ctx.moveTo(e.x - hx, e.y - hy);
      ctx.lineTo(e.x + hx, e.y + hy);
      ctx.stroke();

      ctx.strokeStyle = '#ff4d6d';
      ctx.lineWidth = e.r * 2;
      ctx.beginPath();
      ctx.moveTo(e.x - hx, e.y - hy);
      ctx.lineTo(e.x + hx, e.y + hy);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = Math.max(1, e.r * 0.35);
      ctx.beginPath();
      ctx.moveTo(e.x - hx * 0.96, e.y - hy * 0.96);
      ctx.lineTo(e.x + hx * 0.96, e.y + hy * 0.96);
      ctx.stroke();
      return;
    }

    var ghost = e.ghost ? 0.32 : 1;
    var spr = e.type === 'hunter' ? spriteHunter : spriteDart;
    if (!spr) return;
    var k = (e.r / 9) * (e.type === 'hunter' ? 1.15 : 1);
    var sz = spr.size * k;
    ctx.save();
    ctx.globalAlpha = ghost;
    ctx.translate(e.x, e.y);
    ctx.rotate(e.a);
    ctx.drawImage(spr.cv, -sz / 2, -sz / 2, sz, sz);
    ctx.restore();
  }

  function drawCoin(c, now) {
    if (!spriteCoin) return;
    var a = c.life < 1.2 ? clamp(c.life / 1.2, 0, 1) : 1;
    var pulse = 1 + Math.sin(c.phase) * 0.08;
    var k = (c.r / spriteCoin.r) * pulse;
    var sz = spriteCoin.size * k;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(c.x, c.y);
    ctx.rotate(Math.sin(c.phase * 0.8) * 0.25 + now * 0.0005);
    ctx.drawImage(spriteCoin.cv, -sz / 2, -sz / 2, sz, sz);
    ctx.restore();
  }

  function drawPlayer(now) {
    var p = G.player;
    if (!p) return;
    var accent = G.accent;

    if (!p.alive) return;

    // 잔상
    for (var i = 0; i < p.trail.length; i++) {
      var q = p.trail[i];
      if (q.life <= 0) continue;
      var k = i / p.trail.length;
      ctx.globalAlpha = Math.max(0, q.life) * 0.16 * k;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(q.x, q.y, p.r * (0.3 + 0.62 * k), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 글로우
    var gw = p.r * (5.2 + p.pulse * 3);
    var g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, gw);
    g.addColorStop(0, rgba(accent, 0.34 + p.pulse * 0.2));
    g.addColorStop(0.45, rgba(accent, 0.12));
    g.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, gw, 0, TAU);
    ctx.fill();

    // 회전 링 3개
    for (var rIdx = 0; rIdx < 3; rIdx++) {
      var rad = p.r * (1.5 + rIdx * 0.55);
      var start = p.spin * (rIdx % 2 === 0 ? 1 : -1.35) + rIdx * 2.1;
      ctx.strokeStyle = rgba(accent, 0.5 - rIdx * 0.12);
      ctx.lineWidth = 1.4 - rIdx * 0.25;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, start, start + Math.PI * (0.55 - rIdx * 0.08));
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, start + Math.PI, start + Math.PI * (1.45 - rIdx * 0.08));
      ctx.stroke();
    }

    // 코어
    var coreG = ctx.createRadialGradient(p.x - p.r * 0.3, p.y - p.r * 0.35, p.r * 0.1, p.x, p.y, p.r);
    coreG.addColorStop(0, '#ffffff');
    coreG.addColorStop(0.62, '#e9f9ff');
    coreG.addColorStop(1, rgba(accent, 0.95));
    ctx.fillStyle = coreG;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = rgba(accent, 0.9);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r + 0.8, 0, TAU);
    ctx.stroke();

    // 안쪽 십자
    ctx.strokeStyle = 'rgba(10,10,14,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p.x - p.r * 0.4, p.y); ctx.lineTo(p.x + p.r * 0.4, p.y);
    ctx.moveTo(p.x, p.y - p.r * 0.4); ctx.lineTo(p.x, p.y + p.r * 0.4);
    ctx.stroke();

    // 콤보 표시
    if (G.combo > 1) {
      ctx.font = '600 ' + (11 * SCALE).toFixed(0) + 'px "IBM Plex Mono", monospace';
      ctx.fillStyle = rgba('#dcd6c0', 0.85);
      ctx.textAlign = 'center';
      ctx.fillText('x' + G.combo, p.x, p.y - p.r * 3.1);
    }
  }

  function drawParticles() {
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < G.parts.length; i++) {
      var q = G.parts[i];
      var a = clamp(q.life / q.max, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = q.color;
      ctx.beginPath();
      ctx.arc(q.x, q.y, q.size * a, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    for (var j = 0; j < G.waves.length; j++) {
      var w = G.waves[j];
      var k = clamp(w.life / w.max, 0, 1);
      ctx.globalAlpha = k * 0.5;
      ctx.strokeStyle = w.color;
      ctx.lineWidth = 1.5 * k + 0.4;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function render(now) {
    var sx = 0, sy = 0;
    if (G.shake > 0.2 && !reduceMotion) {
      sx = rand(-G.shake, G.shake) * 0.5;
      sy = rand(-G.shake, G.shake) * 0.5;
    }

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.save();
    ctx.translate(sx, sy);

    drawBackground(now);
    drawFrameLines();

    for (var i = 0; i < G.coinsArr.length; i++) drawCoin(G.coinsArr[i], now);
    for (var j = 0; j < G.enemies.length; j++) drawEnemy(G.enemies[j]);

    if (G.state === 'playing' || G.state === 'dying') {
      // 플레이어 주변 위험 근접 표시
      drawPlayer(now);
    }

    drawParticles();
    ctx.restore();

    // 피격 플래시
    if (G.flash > 0) {
      ctx.fillStyle = 'rgba(255,255,255,' + (G.flash * 0.42) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  /* ===================================================================
     15. UI 연결
     =================================================================== */
  function renderAffiliate() {
    var cfg = MONETIZATION.coupang;
    if (!cfg || !cfg.enabled || !cfg.products || !cfg.products.length) {
      el.affCard.hidden = true;
      return;
    }
    var p = cfg.products[Math.floor(Math.random() * cfg.products.length)];
    el.affLink.href = p.link;
    el.affThumb.textContent = p.thumb || '◆';
    el.affTitle.textContent = p.title;
    el.affDesc.textContent = p.desc;
    el.affDisclosure.textContent = cfg.disclosure;
    el.affCard.hidden = false;

    // AdSense / AdFit 슬롯은 설정이 켜지면 코드가 들어갈 자리만 노출
    var slot = $('ad-slot-infeed');
    if (slot) {
      if (MONETIZATION.adsense.enabled || MONETIZATION.adfit.enabled) {
        slot.hidden = false;
      }
    }
  }

  function updateBestUi() {
    var b = G.best;
    el.bestTime.textContent = b ? b.time.toFixed(1) + 's' : '—';
    el.bestLine.hidden = false;
  }

  function toggleSound() {
    Audio.resume();
    Audio.setMuted(!Audio.muted);
    el.btnSound.setAttribute('aria-pressed', Audio.muted ? 'false' : 'true');
    el.btnSound.setAttribute('aria-label', Audio.muted ? '소리 켜기' : '소리 끄기');
    if (!Audio.muted) Audio.tone({ freq: 660, dur: 0.1, type: 'triangle', vol: 0.12 });
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  function shareRun() {
    var r = G.lastRun || { time: G.t, rank: rankOf(G.t).rank };
    var url = location.origin + location.pathname;
    var line = 'NEON PULSE — 나 ' + Number(r.time).toFixed(1) + '초 버팀! (' + r.rank + ') 너도 해봐';
    var full = line + '\n' + url;

    // 1) 항상 클립보드에 복사하고 안내 (데스크톱·구형 브라우저 포함)
    copyText(full).then(function (ok) {
      if (ok) toast('복사했어요 · 붙여넣기만 하면 돼요');
      else toast('주소를 길게 눌러 복사해 주세요');

      // 2) 모바일에서는 네이티브 공유 시트도 함께 띄움
      var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      if (ok && coarse && navigator.share) {
        navigator.share({ title: 'NEON PULSE', text: line, url: url }).catch(function () {});
      }
    });
  }

  el.btnStart.addEventListener('click', function (e) { e.stopPropagation(); startRun(); });
  el.btnAgain.addEventListener('click', function (e) { e.stopPropagation(); startRun(); });
  el.btnShare.addEventListener('click', function (e) { e.stopPropagation(); shareRun(); });
  el.btnSound.addEventListener('click', function (e) { e.stopPropagation(); toggleSound(); });

  // 타이틀 화면 아무 곳이나 탭해도 시작 (버튼·링크 제외)
  el.title.addEventListener('pointerdown', function (e) {
    if (e.target.closest('button, a')) return;
    startRun();
  });

  el.over.addEventListener('pointerdown', function (e) {
    // 결과 화면은 스크롤·버튼 조작을 방해하지 않음
  });

  // 첫 터치에서 오디오 활성화
  window.addEventListener('pointerdown', function once() {
    Audio.resume();
    window.removeEventListener('pointerdown', once);
  }, { once: true });

  /* ===================================================================
     16. 부트
     =================================================================== */
  var lastTime = performance.now();

  function frame(now) {
    var dt = (now - lastTime) / 1000;
    lastTime = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 1 / 30);

    update(dt);
    render(now);
    requestAnimationFrame(frame);
  }

  resize();
  G.player = makePlayer();
  updateBestUi();
  renderAffiliate();
  el.btnSound.setAttribute('aria-pressed', Audio.muted ? 'false' : 'true');
  window.addEventListener('resize', resize);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);

  // 디버그 훅 (자동 검증용 — 화면에는 영향 없음)
  window.__NEON__ = {
    G: G,
    start: startRun,
    rankOf: rankOf,
    state: function () { return G.state; },
    forceTime: function (t) { G.t = t; }
  };

  requestAnimationFrame(function (t) { lastTime = t; frame(t); });
})();
