(() => {
  "use strict";

  // ---------------- config ----------------
  const ROUNDS = 5;
  const SECONDS = 30;      // time per prompt
  const FULL_SECONDS = 15; // answer within this for full points; after it, points fall linearly
  const MIN_SCORE = 0.1;   // a correct answer at the buzzer still earns 10% of its tier
  const TRIES = 3;
  const SUMMIT = 5000;
  const TIERS = {
    c: { name: "Common",   m: 200,  emoji: "⬜" },
    u: { name: "Uncommon", m: 450,  emoji: "🟦" },
    r: { name: "Rare",     m: 700,  emoji: "🟧" },
    z: { name: "Zebra",    m: 1000, emoji: "🦓" },
  };
  const RANKS = [
    [5000, "Summit Zebra"],
    [4000, "Ultrasound Director"],
    [3000, "POCUS Fellow"],
    [2000, "Credentialed Scanner"],
    [1000, "Probe Holder"],
    [0,    "Gel Warmer"],
  ];
  const PROMPTS = window.ECHO_PROMPTS;
  const byId = Object.fromEntries(PROMPTS.map(p => [p.id, p]));

  // ---------------- helpers ----------------
  const $ = s => document.querySelector(s);
  const fmt = n => n.toLocaleString("en-US");
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const todayKey = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  // share of a tier's points earned for answering after `t` seconds
  const speedMult = t => t <= FULL_SECONDS ? 1
    : Math.max(MIN_SCORE, 1 - (1 - MIN_SCORE) * (t - FULL_SECONDS) / (SECONDS - FULL_SECONDS));
  const scoreFor = (tier, t) => Math.round(TIERS[tier].m * speedMult(t) / 10) * 10;
  const rankFor = alt => RANKS.find(([min]) => alt >= min)[1];

  function mulberry32(a) {
    return () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashStr(s) { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function pickPrompts(rand) {
    const ids = PROMPTS.map(p => p.id);
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    // prefer category variety: greedily avoid repeating a category
    const out = [], seen = new Set();
    for (const id of ids) { if (out.length < ROUNDS && !seen.has(byId[id].cat)) { out.push(id); seen.add(byId[id].cat); } }
    for (const id of ids) { if (out.length < ROUNDS && !out.includes(id)) out.push(id); }
    return out;
  }

  // ---------------- daily rotation (no repeats) ----------------
  // The daily scan deals the whole bank like a deck: every prompt is used once before
  // any prompt comes back. Each cycle is a seeded shuffle of all prompts; days are dealt
  // from it in order, preferring five different categories. When a new cycle starts,
  // prompts seen in the last few days go to the back so nothing returns right away.
  // Prompts added to the bank later simply join the next cycles.
  // Each player's rotation starts on the day they first play, so everyone begins at day 1.
  const START_KEY = "echopeak-start";
  const keyUTC = key => { const [y, m, d] = key.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  function startDate(key) {
    let start = store.get(START_KEY, null);
    if (!start) { start = key; store.set(START_KEY, start); }
    return start;
  }
  const dayNum = key => Math.max(0, Math.round((keyUTC(key) - keyUTC(startDate(key))) / 864e5));
  function cycleOrder(cycle, queued, recent) {
    const order = PROMPTS.map(p => p.id).filter(id => !queued.has(id))
      .map(id => [hashStr(`echopeak-cycle${cycle}-${id}`), id])
      .sort((a, b) => a[0] - b[0]).map(x => x[1]);
    return order.filter(id => !recent.has(id)).concat(order.filter(id => recent.has(id)));
  }
  let rotation = null; // { day, queue, cycle, history } — dealt incrementally and cached
  function dailyPicks(key) {
    const target = dayNum(key);
    if (!rotation || rotation.day > target) rotation = { day: -1, queue: [], cycle: 0, history: [] };
    const gap = Math.max(1, Math.floor(PROMPTS.length / ROUNDS / 3)); // days kept away from the next cycle's front
    let picks = null;
    while (rotation.day < target) {
      const r = rotation;
      if (r.queue.length < ROUNDS) {
        const recent = new Set(r.history.slice(-gap).flat());
        r.queue = r.queue.concat(cycleOrder(r.cycle++, new Set(r.queue), recent));
      }
      // first pass: one prompt per category; second pass: top up from what's left in the cycle
      const out = [], cats = new Set();
      for (const id of r.queue) {
        if (out.length === ROUNDS) break;
        if (!cats.has(byId[id].cat)) { out.push(id); cats.add(byId[id].cat); }
      }
      for (const id of r.queue) { if (out.length === ROUNDS) break; if (!out.includes(id)) out.push(id); }
      r.queue = r.queue.filter(id => !out.includes(id));
      r.history.push(out);
      if (r.history.length > gap) r.history.shift();
      r.day++;
      picks = out;
    }
    return picks || rotation.history[rotation.history.length - 1];
  }

  // ---------------- answer matching ----------------
  const STOP = new Set(["the", "a", "an", "of", "on", "in", "with", "sign", "syndrome", "disease", "and", "or", "to", "from", "due", "for"]);
  function norm(s) {
    return s.toLowerCase()
      .replace(/[’']/g, "")
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter(t => t && !STOP.has(t))
      .map(t => (t.length > 4 && t.endsWith("s") && !t.endsWith("ss")) ? t.slice(0, -1) : t);
  }
  function lev(a, b) {
    if (a === b) return 0;
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }
  const tokOk = (a, b) => a === b || (b.length >= 5 && lev(a, b) <= 1) || (b.length >= 9 && lev(a, b) <= 2);
  const tol = len => len < 5 ? 0 : len < 9 ? 1 : len < 15 ? 2 : 3;

  function buildIndex(prompt) {
    const entries = [];
    prompt.a.forEach(([tier, display, aliases], idx) => {
      const forms = new Set([display, display.replace(/\(.*?\)/g, ""), ...aliases.split("|")]);
      const paren = display.match(/\((.*?)\)/);
      if (paren) forms.add(paren[1]);
      for (const f of forms) {
        const toks = norm(f);
        if (toks.length) entries.push({ idx, toks, str: toks.join(" ") });
      }
    });
    return entries;
  }

  function matchAnswer(prompt, input) {
    const itoks = norm(input);
    if (!itoks.length) return null;
    const istr = itoks.join(" ");
    const idx = prompt._index || (prompt._index = buildIndex(prompt));

    // 1. exact
    const exact = idx.find(e => e.str === istr);
    if (exact) return exact.idx;

    // 2. every alias token appears in the input (typo-tolerant); prefer the most specific alias
    let best = null;
    for (const e of idx) {
      if (e.str.length < 2) continue;
      if (e.toks.every(t => itoks.some(it => tokOk(it, t)))) {
        if (!best || e.toks.length > best.toks.length) best = e;
      }
    }
    if (best) return best.idx;

    // 3. input is a solid chunk of a multi-word alias
    //    (a lone word must be distinctive: 6+ letters, half the alias, and point to only one answer)
    const single = itoks.length === 1;
    if (!single || itoks[0].length >= 6) {
      const hits = new Set();
      for (const e of idx) {
        if (itoks.every(it => e.toks.some(t => tokOk(it, t))) && itoks.length / e.toks.length >= (single ? 0.5 : 0.6)) hits.add(e.idx);
      }
      if (hits.size === 1 || (!single && hits.size)) return [...hits][0];
    }

    // 4. whole-string fuzzy
    let fz = null;
    for (const e of idx) {
      const d = lev(istr, e.str);
      if (d <= tol(e.str.length) && (!fz || d < fz.d)) fz = { d, idx: e.idx };
    }
    return fz ? fz.idx : null;
  }

  // ---------------- storage ----------------
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  const STATS_KEY = "echopeak-stats";
  const defaultStats = () => ({ played: 0, dailyPlayed: 0, best: 0, total: 0, streak: 0, maxStreak: 0, lastDaily: null, dist: { c: 0, u: 0, r: 0, z: 0, x: 0 } });

  // ---------------- sound ----------------
  let soundOn = store.get("echopeak-sound", true);
  let actx = null;
  function beep(freqs, dur = 0.09, type = "sine", vol = 0.06) {
    if (!soundOn) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      let t = actx.currentTime;
      for (const f of freqs) {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = type; o.frequency.value = f;
        g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur);
        t += dur * 0.85;
      }
    } catch {}
  }
  const SFX = {
    c: () => beep([523, 659]),
    u: () => beep([523, 659, 784]),
    r: () => beep([523, 659, 784, 988]),
    z: () => beep([523, 659, 784, 1047, 1319], 0.1, "triangle", 0.08),
    x: () => beep([220, 180], 0.16, "square", 0.03),
    miss: () => beep([200], 0.08, "square", 0.025),
    tick: () => beep([880], 0.03, "sine", 0.02),
  };

  // ---------------- scan / mountain SVG ----------------
  const svg = $("#scanSvg");
  const NS = "http://www.w3.org/2000/svg";
  const TRAIL = [[290, 700], [440, 625], [170, 540], [410, 460], [230, 380], [360, 300], [280, 220], [310, 160], [300, 108]];
  const MTN = [[-10, 730], [-10, 715], [30, 690], [70, 640], [95, 600], [120, 575], [140, 520], [175, 470], [190, 430], [215, 380], [230, 330], [250, 290], [262, 240], [280, 190], [288, 150], [300, 100],
    [312, 140], [325, 180], [345, 215], [360, 260], [378, 300], [392, 345], [410, 385], [440, 430], [455, 480], [480, 520], [500, 565], [525, 610], [560, 650], [610, 700], [610, 730]];
  const pts = a => a.map(p => p.join(",")).join(" ");
  let trailEl, climbedEl, climberEl, markersEl, trailLen = 1;

  function sectorPath() {
    const ax = 300, ay = -30, r0 = 70, r1 = 780, h = 40 * Math.PI / 180;
    const P = (r, s) => [ax + s * r * Math.sin(h), ay + r * Math.cos(h)];
    const [a, b, c, d] = [P(r0, -1), P(r1, -1), P(r1, 1), P(r0, 1)];
    return `M${a} L${b} A${r1} ${r1} 0 0 0 ${c} L${d} A${r0} ${r0} 0 0 1 ${a} Z`;
  }

  function buildScan() {
    const sector = sectorPath();
    svg.innerHTML = `
      <defs>
        <clipPath id="sector"><path d="${sector}"/></clipPath>
        <filter id="speckle" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n"/>
          <feColorMatrix in="n" type="matrix" values="1.4 0 0 0 -.25  1.4 0 0 0 -.25  1.4 0 0 0 -.25  0 0 0 0 1" result="g"/>
          <feComposite in="g" in2="SourceGraphic" operator="in"/>
        </filter>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" result="b"/>
          <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
        <linearGradient id="mtnGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#9aa3ab"/>
          <stop offset=".35" stop-color="#5a636b"/>
          <stop offset="1" stop-color="#262c31"/>
        </linearGradient>
        <radialGradient id="atten" cx="50%" cy="0%" r="110%">
          <stop offset="0" stop-color="#000" stop-opacity="0"/>
          <stop offset=".75" stop-color="#000" stop-opacity=".15"/>
          <stop offset="1" stop-color="#000" stop-opacity=".65"/>
        </radialGradient>
      </defs>
      <g clip-path="url(#sector)">
        <rect width="600" height="720" fill="#0d1013"/>
        <rect width="600" height="720" fill="#fff" filter="url(#speckle)" opacity=".10"/>
        ${[170, 260, 350].map((y, i) => `<path d="M140 ${y} Q300 ${y + 18} 460 ${y}" stroke="#cfd6de" stroke-opacity="${0.09 - i * 0.025}" stroke-width="2" fill="none"/>`).join("")}
        <polygon points="-10,730 -10,520 60,470 120,430 170,470 220,560 260,640 300,730" fill="#1b2025"/>
        <polygon points="300,730 360,620 430,520 480,450 540,410 610,460 610,730" fill="#1b2025"/>
        <polygon points="${pts(MTN)}" fill="url(#mtnGrad)"/>
        <polygon points="${pts(MTN)}" fill="#fff" filter="url(#speckle)" opacity=".28"/>
        <polyline points="${pts(MTN.slice(2, -2))}" fill="none" stroke="#f2f5f7" stroke-width="3" stroke-linejoin="round" filter="url(#glow)" opacity=".9"/>
        <g id="contours"></g>
        <polyline id="trail" points="${pts(TRAIL)}" fill="none" stroke="#e6ebf0" stroke-opacity=".55" stroke-width="2" stroke-dasharray="3 6" stroke-linejoin="round"/>
        <polyline id="climbed" points="${pts(TRAIL)}" fill="none" stroke="var(--accent)" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" filter="url(#glow)"/>
        <g id="markers"></g>
        <g id="climber">
          <circle r="14" fill="var(--accent)" opacity=".18"><animate attributeName="r" values="10;18;10" dur="1.8s" repeatCount="indefinite"/></circle>
          <circle r="6" fill="var(--accent)" filter="url(#glow)"/>
          <line x1="-12" y1="-11" x2="12" y2="-11" stroke="#fff" stroke-width="2"/>
          <line x1="-12" y1="11" x2="12" y2="11" stroke="#fff" stroke-width="2"/>
        </g>
        <rect width="600" height="720" fill="url(#atten)"/>
      </g>
      <path d="${sector}" fill="none" stroke="#2a333d" stroke-width="1.5"/>
      <g id="summitFlag" transform="translate(300 100)">
        <line x1="0" y1="0" x2="0" y2="-34" stroke="#e6ebf0" stroke-width="2"/>
        <path d="M0 -34 L22 -28 L0 -22 Z" fill="var(--z)"/>
      </g>`;
    trailEl = $("#trail"); climbedEl = $("#climbed"); climberEl = $("#climber"); markersEl = $("#markers");
    trailLen = TRAIL_LEN;
    climbedEl.style.strokeDasharray = `${trailLen} ${trailLen}`;

    const cg = $("#contours");
    for (let a = 1000; a <= SUMMIT; a += 1000) {
      const p = pointAt(a);
      cg.insertAdjacentHTML("beforeend",
        `<line x1="${p.x}" y1="${p.y}" x2="575" y2="${p.y}" stroke="#8794a3" stroke-opacity=".25" stroke-dasharray="2 4"/>
         <text x="580" y="${p.y + 3}" fill="#8794a3" font-family="ui-monospace, Menlo, monospace" font-size="11" text-anchor="end" dy="-6">${a === SUMMIT ? "SUMMIT" : fmt(a)}</text>`);
    }
    setClimb(0);
  }

  // Trail geometry is computed in plain JS rather than with SVG getPointAtLength():
  // iPhone Safari throws on that while the scan is hidden (it is, on phones, during play),
  // which used to stop the game right after an answer was scored.
  const TRAIL_SEGS = TRAIL.slice(1).map((b, i) => { const a = TRAIL[i]; return { a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]) }; });
  const TRAIL_LEN = TRAIL_SEGS.reduce((n, g) => n + g.len, 0);
  function pointAt(alt) {
    let L = Math.max(0, Math.min(1, alt / SUMMIT)) * TRAIL_LEN;
    for (const g of TRAIL_SEGS) {
      if (L <= g.len) { const k = g.len ? L / g.len : 0; return { x: g.a[0] + (g.b[0] - g.a[0]) * k, y: g.a[1] + (g.b[1] - g.a[1]) * k }; }
      L -= g.len;
    }
    const e = TRAIL[TRAIL.length - 1]; return { x: e[0], y: e[1] };
  }
  function setClimb(alt) {
    const p = pointAt(alt);
    climberEl.setAttribute("transform", `translate(${p.x} ${p.y})`);
    climbedEl.style.strokeDashoffset = trailLen - (Math.min(alt, SUMMIT) / SUMMIT) * trailLen;
    $("#altValue").textContent = fmt(Math.round(alt));
    $("#altSub").textContent = fmt(Math.round(alt));
    $("#hudGain").textContent = `GAIN ${40 + Math.round(alt / 100)}`;
  }
  let anim = null;
  function animateClimb(from, to, ms = 1400) {
    cancelAnimationFrame(anim);
    const t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      setClimb(from + (to - from) * e);
      if (k < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }
  function drawMarkers(results) {
    markersEl.innerHTML = "";
    let alt = 0;
    results.forEach(r => {
      if (!r.tier) return;
      alt += r.gained;
      const p = pointAt(alt);
      const col = `var(--${r.tier})`;
      markersEl.insertAdjacentHTML("beforeend",
        `<g transform="translate(${p.x} ${p.y})">
          <rect x="-6" y="-6" width="12" height="12" transform="rotate(45)" fill="${col}" stroke="#000" stroke-width="1.5"/>
          <text x="${p.x > 300 ? -14 : 14}" y="4" fill="${col}" font-family="ui-monospace, Menlo, monospace" font-size="12" font-weight="700" text-anchor="${p.x > 300 ? "end" : "start"}">+${fmt(r.gained)}</text>
        </g>`);
    });
  }
  function drawDots() {
    const el = $("#roundDots");
    el.innerHTML = "";
    if (!game) return;
    for (let i = 0; i < ROUNDS; i++) {
      const r = game.results[i];
      const cls = r ? (r.tier || "x") : (i === game.round && screen === "play" ? "current" : "");
      el.insertAdjacentHTML("beforeend", `<div class="dot ${cls}" title="Prompt ${i + 1}"></div>`);
    }
  }

  // ---------------- game state ----------------
  let game = null;       // { mode, date, ids, round, alt, results }
  let screen = "home";
  // the page tags itself with the current screen so the phone layout can adapt (e.g. hide the scan while typing)
  function setScreen(s) {
    screen = s;
    document.body.dataset.screen = s;
    con.scrollTop = 0;
    if (window.matchMedia("(max-width: 700px)").matches) window.scrollTo(0, 0);
  }
  let timer = null;
  const con = $("#console");

  function newGame(mode) {
    const date = todayKey();
    if (mode === "daily") {
      const saved = store.get(`echopeak-daily-${date}`, null);
      if (saved) { game = saved; if (game.results.length >= ROUNDS) return showFinal(); }
      else game = { mode, date, ids: dailyPicks(date), round: 0, alt: 0, results: [] };
    } else {
      game = { mode, date, ids: pickPrompts(Math.random), round: 0, alt: 0, results: [] };
    }
    game.round = game.results.length;
    $("#hudMode").textContent = mode === "daily" ? "DAILY SCAN" : "PRACTICE";
    drawMarkers(game.results);
    setClimb(game.alt);
    startRound();
  }
  function saveDaily() {
    if (game && game.mode === "daily") store.set(`echopeak-daily-${game.date}`, game);
  }

  // ---------------- screens ----------------
  function showHome() {
    setScreen("home"); stopTimer();
    const date = todayKey();
    const done = store.get(`echopeak-daily-${date}`, null);
    const finished = done && done.results.length >= ROUNDS;
    const inProgress = done && !finished;
    const started = store.get(START_KEY, null);
    const scanDay = started ? Math.max(0, Math.round((keyUTC(date) - keyUTC(started)) / 864e5)) + 1 : 1;
    $("#hudMode").textContent = "STANDBY";
    if (!game) { setClimb(0); }
    con.innerHTML = `
      <div class="eyebrow">The Daily Scan · ${esc(date)} · Day ${fmt(scanDay)}</div>
      <h1>Five prompts. Thirty seconds.<br>Climb the peak.</h1>
      <div class="quote">“When you hear hoofbeats, think horses.” — but the summit belongs to the zebras.</div>
      <p class="lede">Each prompt asks you to name <b>one thing</b> seen, done, or diagnosed with point-of-care ultrasound.
      Any correct answer climbs the mountain — the rarer your answer, the higher you scan.</p>
      <ul class="rules">
        <li><b>5</b> new prompts a day. Every accepted answer is revealed in the summit report.</li>
        <li><b>${SECONDS}s</b> to type one answer per prompt. Full points in the first ${FULL_SECONDS}s, then they drop the longer you take. ${TRIES} tries if your answer isn't recognized.</li>
        <li><b>5k</b> metres to the summit. Only a run of zebras gets you there.</li>
      </ul>
      <div class="tiers">
        ${Object.entries(TIERS).map(([k, t]) => `<div class="tier ${k}"><div class="name">${t.name}</div><div class="m">up to +${fmt(t.m)} m</div></div>`).join("")}
      </div>
      <div class="btnrow">
        <button class="btn primary" id="playDaily">${finished ? "See today's result" : inProgress ? "Resume today's climb" : "Start today's climb"}<span class="kbd">↵</span></button>
        <button class="btn" id="playPractice">Practice climb</button>
      </div>
      <div class="foot">${PROMPTS.length} prompts in the bank · ${PROMPTS.reduce((s, p) => s + p.a.length, 0)} accepted answers.
      Rarity tiers are an educational judgement call about how often learners name each answer, not disease prevalence. Not medical advice.</div>`;
    $("#playDaily").onclick = () => newGame("daily");
    $("#playPractice").onclick = () => newGame("practice");
    drawDots();
  }

  // The play screen is built once per climb and reused between prompts, so the same
  // answer box stays focused and a phone keyboard stays open from one prompt to the next.
  let triesLeft = TRIES;
  let roundOver = false, advanceT = null;
  const FLASH_MS = 1300; // how long the verdict shows before the next prompt loads
  function playShell() {
    if ($("#answerForm")) return;
    con.innerHTML = `
      <div class="playhead">
        <div class="eyebrow" id="playEyebrow"></div>
        <div class="cat" id="playCat"></div>
      </div>
      <div class="prompt" id="playPrompt"></div>
      <div class="meta" id="playMeta"></div>
      <div class="timer" id="timer"><div id="timerFill"></div><span class="half" style="left:${(1 - FULL_SECONDS / SECONDS) * 100}%"></span></div>
      <div class="timerow"><span id="timerText">${SECONDS}.0 s</span><span id="speedText">Full points</span><span id="altText"></span></div>
      <form class="answer" id="answerForm" autocomplete="off">
        <input id="answerInput" placeholder="Type one answer…" spellcheck="false" autocapitalize="off" autocorrect="off" autocomplete="off" enterkeyhint="go">
        <button class="btn primary" type="submit">Scan<span class="kbd">↵</span></button>
      </form>
      <div class="flash" id="flash"></div>
      <div class="tries" id="tries"></div>
      <div class="miss" id="miss"></div>
      <div class="btnrow" style="margin-top:18px"><button class="btn ghost" type="button" id="giveUp">Pass</button></div>`;
    $("#answerForm").onsubmit = e => { e.preventDefault(); submitAnswer(); };
    $("#giveUp").onclick = () => resolveRound(null, "", false, elapsed());
  }
  const renderTries = () => {
    $("#tries").innerHTML = `Tries ${[...Array(TRIES)].map((_, i) => `<span class="pip ${i >= triesLeft ? "used" : ""}"></span>`).join("")}`;
  };

  function startRound() {
    setScreen("play");
    roundOver = false;
    const p = byId[game.ids[game.round]];
    playShell();
    $("#playEyebrow").textContent = `Prompt ${game.round + 1} of ${ROUNDS}`;
    $("#playCat").textContent = p.cat;
    $("#playPrompt").textContent = p.q;
    $("#playMeta").textContent = `${p.a.length} accepted answers · rarer answers climb higher`;
    $("#altText").textContent = `ALT ${fmt(game.alt)} m`;
    $("#miss").textContent = "";
    const flash = $("#flash"); flash.className = "flash"; flash.innerHTML = "";
    const input = $("#answerInput");
    input.value = ""; input.classList.remove("shake");
    triesLeft = TRIES;
    renderTries();
    input.focus();
    startTimer();
    drawDots();
  }

  function submitAnswer() {
    if (screen !== "play" || roundOver) return;
    const input = $("#answerInput");
    const val = input.value.trim();
    if (!val) return;
    const p = byId[game.ids[game.round]];
    const idx = matchAnswer(p, val);
    if (idx !== null) return resolveRound(idx, val, false, elapsed());
    triesLeft--;
    SFX.miss();
    renderTries();
    input.classList.remove("shake"); void input.offsetWidth; input.classList.add("shake");
    $("#miss").textContent = `“${val}” isn't in the climb log.${triesLeft ? " Try another." : ""}`;
    input.select();
    if (!triesLeft) resolveRound(null, val, false, elapsed());
  }

  let roundT0 = 0;
  const elapsed = () => Math.min(SECONDS, (performance.now() - roundT0) / 1000);
  function startTimer() {
    stopTimer();
    const t0 = roundT0 = performance.now();
    let lastSec = SECONDS;
    const tick = now => {
      const left = Math.max(0, SECONDS - (now - t0) / 1000);
      const fill = $("#timerFill"); if (!fill) return;
      fill.style.transform = `scaleX(${left / SECONDS})`;
      $("#timerText").textContent = `${left.toFixed(1)} s`;
      $("#timer").classList.toggle("low", left <= 5);
      $("#timer").classList.toggle("decay", SECONDS - left > FULL_SECONDS);
      const used = SECONDS - left;
      $("#speedText").textContent = used <= FULL_SECONDS
        ? `Full points · ${(FULL_SECONDS - used).toFixed(1)} s`
        : `Points ×${Math.round(speedMult(used) * 100)}%`;
      const s = Math.ceil(left);
      if (s < lastSec && s <= 5 && s > 0) SFX.tick();
      lastSec = s;
      if (left <= 0) { const v = $("#answerInput"); resolveRound(null, v ? v.value.trim() : "", true, SECONDS); return; }
      timer = requestAnimationFrame(tick);
    };
    timer = requestAnimationFrame(tick);
  }
  function stopTimer() { cancelAnimationFrame(timer); timer = null; clearTimeout(advanceT); }

  function resolveRound(idx, input, timedOut = false, secs = SECONDS) {
    if (screen !== "play" || roundOver) return;
    roundOver = true;
    stopTimer();
    const p = byId[game.ids[game.round]];
    const tier = idx === null ? null : p.a[idx][0];
    const gained = tier ? scoreFor(tier, secs) : 0;
    const from = game.alt;
    game.alt = Math.min(SUMMIT, game.alt + gained);
    game.results.push({ id: p.id, idx, tier, input, gained, timedOut, secs: Math.round(secs * 10) / 10 });
    game.round++;
    saveDaily();
    // the full climb log is held back until the summit report; just move on.
    // Scheduled first so a sound or drawing hiccup can never leave the game stuck.
    advanceT = setTimeout(() => game.round >= ROUNDS ? showFinal() : startRound(), FLASH_MS);
    showVerdict(p, idx, timedOut, input, gained);
    try { SFX[tier || "x"](); } catch {}
    try { drawMarkers(game.results); if (gained) animateClimb(from, game.alt); drawDots(); } catch (e) { console.error(e); }
  }

  function showVerdict(p, idx, timedOut, input, gained) {
    const tier = idx === null ? null : p.a[idx][0];
    const el = $("#flash");
    $("#miss").textContent = "";
    $("#answerInput").value = "";
    $("#altText").textContent = `ALT ${fmt(game.alt)} m`;
    el.className = `flash show ${tier || "x"}`;
    el.innerHTML = tier
      ? `<b style="color:var(--${tier})">${TIERS[tier].name}${tier === "z" ? " 🦓" : ""} · +${fmt(gained)} m</b><span>${esc(p.a[idx][1])}</span>`
      : `<b>${timedOut ? "Time's up" : input ? "Not recognized" : "Passed"} · +0 m</b>`;
  }

  function climbLog(p, idx) {
    return ["z", "r", "u", "c"].map(t => {
      const items = p.a.map((a, i) => [a, i]).filter(([a]) => a[0] === t);
      if (!items.length) return "";
      return `<div class="${t}"><h4>${TIERS[t].name} · +${fmt(TIERS[t].m)}</h4><ul>${items.map(([a, i]) => `<li class="${i === idx ? "mine" : ""}">${esc(a[1])}</li>`).join("")}</ul></div>`;
    }).join("");
  }

  function shareText() {
    const line = game.results.map(r => r.tier ? TIERS[r.tier].emoji : "⬛").join("");
    return `Echo Peak ${game.mode === "daily" ? game.date : "(practice)"}\n${line}  ${fmt(game.alt)} m\n${rankFor(game.alt)}`;
  }

  function recordStats() {
    if (game.recorded) return;
    const s = Object.assign(defaultStats(), store.get(STATS_KEY, {}));
    s.played++; s.total += game.alt; s.best = Math.max(s.best, game.alt);
    game.results.forEach(r => { s.dist[r.tier || "x"]++; });
    if (game.mode === "daily") {
      s.dailyPlayed++;
      const y = new Date(); y.setDate(y.getDate() - 1);
      const yKey = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, "0")}-${String(y.getDate()).padStart(2, "0")}`;
      s.streak = s.lastDaily === yKey ? s.streak + 1 : s.lastDaily === game.date ? s.streak : 1;
      s.maxStreak = Math.max(s.maxStreak, s.streak);
      s.lastDaily = game.date;
    }
    store.set(STATS_KEY, s);
    game.recorded = true;
    saveDaily();
  }

  function showFinal() {
    setScreen("final"); stopTimer();
    recordStats();
    drawMarkers(game.results);
    setClimb(game.alt);
    const summit = game.alt >= SUMMIT;
    const rows = game.results.map((r, i) => {
      const p = byId[r.id];
      const ans = r.tier ? p.a[r.idx][1] : (r.timedOut ? "Time's up" : r.input ? `“${r.input}” (not recognized)` : "Passed");
      const time = r.tier && r.secs != null ? ` · ${r.secs.toFixed(1)} s` : "";
      return `<div class="sblock">
        <div class="srow">
          <div class="dot ${r.tier || "x"}"></div>
          <div><div class="q">${i + 1}. ${esc(p.q)}</div><div class="a">${esc(ans)}<span class="t">${time}</span></div></div>
          <div class="m" style="color:${r.tier ? `var(--${r.tier})` : "var(--muted)"}">+${fmt(r.gained)}</div>
        </div>
        <div class="log">${climbLog(p, r.idx)}</div>
      </div>`;
    }).join("");
    con.innerHTML = `
      <div class="eyebrow">${game.mode === "daily" ? `Daily Scan · ${esc(game.date)}` : "Practice climb"} · summit report</div>
      <h1>${summit ? "Summit reached. 🦓" : `${fmt(game.alt)} m`}</h1>
      <p class="lede">Rank: <b style="color:var(--text)">${rankFor(game.alt)}</b>${summit ? "" : ` · ${fmt(SUMMIT - game.alt)} m short of the summit`}</p>
      <div class="summary">${rows}</div>
      <div class="share" id="shareBox">${esc(shareText())}</div>
      <div class="btnrow">
        <button class="btn primary" id="copyBtn">Copy result</button>
        <button class="btn" id="practiceBtn">Practice climb<span class="kbd">↵</span></button>
        <button class="btn ghost" id="homeBtn">Home</button>
      </div>`;
    $("#copyBtn").onclick = async () => {
      try {
        const mac = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.copy;
        if (mac) mac.postMessage(shareText()); else await navigator.clipboard.writeText(shareText());
        toast("Copied to clipboard");
      }
      catch { toast("Couldn't copy — select the text above"); }
    };
    $("#practiceBtn").onclick = () => newGame("practice");
    $("#homeBtn").onclick = showHome;
    $("#practiceBtn").focus();
    drawDots();
  }

  function showStats() {
    setScreen("stats"); stopTimer();
    const s = Object.assign(defaultStats(), store.get(STATS_KEY, {}));
    const finds = s.dist.c + s.dist.u + s.dist.r + s.dist.z;
    const all = finds + s.dist.x;
    con.innerHTML = `
      <div class="eyebrow">Your scan history</div>
      <h1>Stats</h1>
      <div class="statgrid">
        <div class="stat"><div class="v">${fmt(s.played)}</div><div class="k">Climbs</div></div>
        <div class="stat"><div class="v">${fmt(s.best)} m</div><div class="k">Best altitude</div></div>
        <div class="stat"><div class="v">${s.played ? fmt(Math.round(s.total / s.played)) : 0} m</div><div class="k">Avg altitude</div></div>
        <div class="stat"><div class="v">${s.streak}</div><div class="k">Daily streak</div></div>
        <div class="stat"><div class="v">${s.maxStreak}</div><div class="k">Best streak</div></div>
        <div class="stat"><div class="v">${s.dist.z}</div><div class="k">Zebras found</div></div>
      </div>
      <div class="eyebrow" style="color:var(--muted);margin-bottom:10px">Answer rarity</div>
      <div class="summary">
        ${[...Object.keys(TIERS), "x"].map(k => {
          const n = s.dist[k], pct = all ? Math.round(n / all * 100) : 0;
          return `<div class="srow"><div class="dot ${k}"></div><div class="a">${k === "x" ? "Missed" : TIERS[k].name}</div><div class="m">${n} · ${pct}%</div></div>`;
        }).join("")}
      </div>
      <div class="btnrow">
        <button class="btn primary" id="homeBtn">Home</button>
        <button class="btn ghost" id="resetBtn">Reset stats</button>
      </div>`;
    $("#homeBtn").onclick = showHome;
    $("#resetBtn").onclick = () => { if (confirm("Reset all Echo Peak stats?")) { store.set(STATS_KEY, defaultStats()); showStats(); } };
  }

  let toastT;
  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 1800);
  }

  // ---------------- wiring ----------------
  document.querySelectorAll("[data-nav]").forEach(b => b.onclick = () => {
    if (screen === "play" && !confirm("Leave this climb? The current prompt will be lost.")) return;
    if (screen === "play") { stopTimer(); setScreen("home"); }
    b.dataset.nav === "stats" ? showStats() : showHome();
  });
  const soundBtn = $("#soundBtn");
  const paintSound = () => {
    soundBtn.innerHTML = `<span class="ico" aria-hidden="true">${soundOn ? "🔊" : "🔇"}</span><span class="lbl">Sound: ${soundOn ? "on" : "off"}</span>`;
    soundBtn.setAttribute("aria-label", `Sound ${soundOn ? "on" : "off"}`);
  };
  soundBtn.onclick = () => { soundOn = !soundOn; store.set("echopeak-sound", soundOn); paintSound(); };
  paintSound();

  document.addEventListener("keydown", e => {
    if (e.key !== "Enter" || e.target.tagName === "INPUT" || e.target.tagName === "BUTTON") return;
    if (screen === "home") newGame("daily");
    else if (screen === "final") newGame("practice");
  });

  $("#hudDate").textContent = todayKey();
  buildScan();
  showHome();

  // expose matcher for quick console testing
  window.EchoPeak = { matchAnswer: (id, s) => { const p = byId[id]; const i = matchAnswer(p, s); return i === null ? null : p.a[i]; } };
})();
