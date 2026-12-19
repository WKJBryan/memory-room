(function () {
  const KEY = "archive.chips.v1";
  const KINDS = [
    ["all", "All"],
    ["Rick", "Ricks"],
    ["Morty", "Mortys"],
    ["Family", "Family"],
    ["Other", "Others"]
  ];
  const BANNED = /\b(sex|sexual|nude|naked|porn|affair)\b/i;
  const MAX_WALL_REELS = 2;
  const TINT = {
    Rick: "#ff3f52",
    Morty: "#36b6ff",
    Family: "#be52ff",
    Other: "#4be87a"
  };
  const OTHER_TINTS = ["#36b6ff", "#be52ff", "#ff3f52", "#4be87a", "#ffd84a", "#36b6ff", "#be52ff", "#ff3f52"];
  const rack = {
    rows: 1,
    cols: 1,
    step: 0,
    flat: true,
    vialW: 66,
    vialH: 100,
    pitch: 78,
    rowPitch: 110,
    radius: 0,
    maxAngle: 70,
    phone: false
  };

  let catalogCache = null;
  let idMapCache = null;
  const beatsCache = new Map();
  let chipNodes = [];

  const stage = document.getElementById("stage");
  const scene = document.getElementById("scene");
  const orbit = document.getElementById("orbit");
  const empty = document.getElementById("empty");
  const countEl = document.getElementById("count");
  const filtersEl = document.getElementById("filters");
  const queryInput = document.getElementById("q");
  const read = document.getElementById("read");
  const shelves = document.getElementById("shelves");
  const sheet = document.getElementById("sheet");
  const adder = document.getElementById("adder");
  const formError = document.getElementById("form-error");

  const state = {
    spin: 0,
    kind: "all",
    query: "",
    openId: null,
    openerId: null,
    beat: 0,
    frontId: null,
    yours: loadYours(),
    dragging: false,
    dist: 0,
    pressChip: null,
    pointerId: null,
    lastX: 0,
    lastY: 0,
    lastT: 0,
    vel: 0,
    snapTimer: 0,
    searchTimer: 0,
    unveilTimer: 0,
    wallTimer: 0,
    anim: 0,
    suppressClick: false,
    wheelLock: 0,
    liveId: null,
    muted: false,
    unlocked: false,
    visorSaid: "",
    frames: [],
    frame: 0,
    frameTimer: 0,
    speakTimer: 0,
    crackTimer: 0,
    audio: null
  };

  const spill = document.getElementById("spill");
  const spillImg = document.getElementById("spill-img");
  const spillVid = document.getElementById("spill-vid");
  const whisper = document.getElementById("whisper");
  const voicesBtn = document.getElementById("voices");
  const shuffleBtn = document.getElementById("shuffle");
  const sheetTitle = document.getElementById("sheet-title") || (adder && adder.querySelector("h2"));
  const sheetSubmit = document.getElementById("sheet-submit") || (adder && adder.querySelector('button[type="submit"]'));
  const exportBtn = document.getElementById("export-tubes");
  const importBtn = document.getElementById("import-tubes");
  const importFile = document.getElementById("import-file");

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[ch]));
  }

  function loadYours() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || "[]");
      if (!Array.isArray(raw)) return [];
      return raw.filter(validChip);
    } catch (err) {
      return [];
    }
  }

  function validChip(chip) {
    return chip
      && typeof chip.id === "string"
      && /^[a-z0-9-]+$/i.test(chip.id)
      && typeof chip.name === "string"
      && typeof chip.story === "string"
      && ["Rick", "Morty", "Family", "Other"].includes(chip.kind);
  }

  function invalidateCatalog() {
    catalogCache = null;
    idMapCache = null;
  }

  function buildCatalog() {
    const packs = [
      window.ARCHIVE,
      window.RESEARCH_EARLY,
      window.RESEARCH_MID,
      window.RESEARCH_LATE,
      window.RESEARCH_RECENT
    ];
    const seen = new Map();
    const catalog = [];
    packs.forEach((pack) => {
      if (!Array.isArray(pack)) return;
      pack.forEach((chip) => {
        if (!validChip(chip) || seen.has(chip.id)) return;
        seen.set(chip.id, chip);
        catalog.push(chip);
      });
    });
    state.yours.forEach((chip) => {
      if (!validChip(chip) || seen.has(chip.id)) return;
      seen.set(chip.id, chip);
      catalog.push(chip);
    });
    catalogCache = catalog;
    idMapCache = seen;
  }

  function allChips() {
    if (!catalogCache) buildCatalog();
    return catalogCache;
  }

  function byId(id) {
    if (!id) return null;
    if (!idMapCache) buildCatalog();
    return idMapCache.get(id) || null;
  }

  function visible() {
    const query = state.query.trim().toLowerCase();
    return allChips().filter((chip) => {
      if (state.kind !== "all" && chip.kind !== state.kind) return false;
      if (!query) return true;
      return [chip.name, chip.short, chip.kind, chip.line, chip.story]
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
  }

  function reducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function wrap(deg) {
    let angle = ((deg % 360) + 360) % 360;
    if (angle > 180) angle -= 360;
    return angle;
  }

  function solveCamera(width, projW, halfDeg) {
    const t = Math.max(0.02, projW / width);
    const sinH = Math.sin(halfDeg * Math.PI / 180);
    let best = null;
    for (let edge = 26; edge <= 66; edge += 1) {
      const e = edge * Math.PI / 180;
      const sinE = Math.sin(e);
      const cosE = Math.cos(e);
      const num = sinH - t * sinE;
      const den = t * sinE - sinH * cosE;
      if (Math.abs(den) < 1e-5) continue;
      const k = num / den;
      if (k < 0.24 || k > 1.3) continue;
      const score = Math.abs(Math.log(k / 0.62)) + Math.abs(edge - 52) / 38;
      if (!best || score < best.score) best = { k, edge };
    }
    return best || { k: 0.58, edge: 48 };
  }

  function rackSize(count) {
    const width = Math.max(320, stage.clientWidth || 960);
    const height = Math.max(280, stage.clientHeight || 640);
    const phone = width < 820;
    const n = Math.max(1, count || 1);
    const reserve = Math.round(Math.min(height * 0.34, phone ? 136 : 182));
    const topPad = phone ? 88 : 16;
    const safeH = Math.max(160, height - reserve - topPad);
    if (n === 1) {
      const vialH = Math.round(Math.min(safeH * 0.78, phone ? 156 : 230));
      const vialW = Math.round(vialH / 2.2);
      return {
        rows: 1, cols: 1, step: 0, flat: true, packed: false, origin: 0,
        vialW, vialH, rowPitch: vialH, radius: 0, persp: 1400, k: 0.5,
        slot: vialW, tilt: 0, phone, reserve, topPad
      };
    }
    let rows;
    if (n <= 4) rows = 1;
    else if (n <= 12) rows = 2;
    else if (n <= 24 || !phone || safeH < 440) rows = 3;
    else rows = 4;
    rows = Math.max(1, Math.min(rows, n));
    const cols = Math.ceil(n / rows);
    const packed = cols >= 10;
    const step = packed ? 360 / cols : Math.min(16, 70 / Math.max(1, cols - 1));
    const origin = packed ? 0 : (cols - 1) / 2;
    const half = Math.min(step * 0.47, 4.9);
    const projWant = Math.max(28, Math.min(phone ? 46 : 74, width / (phone ? 8.2 : 16)));
    const cam = solveCamera(width, projWant, half);
    const e = cam.edge * Math.PI / 180;
    const persp = (width / 2) * (1 + cam.k * Math.cos(e)) / (cam.k * Math.sin(e));
    const radius = cam.k * persp;
    const slot = 2 * radius * Math.sin((step * Math.PI / 180) / 2);
    const vialW = Math.max(26, Math.round(2 * radius * Math.sin(half * Math.PI / 180)));
    const scale = 1 / (1 + cam.k);
    const maxRowPitch = Math.floor((safeH * 0.94) / rows / scale);
    let vialH = Math.min(Math.round(vialW * 2.25), Math.round(maxRowPitch * 0.84));
    vialH = Math.max(54, vialH);
    const rowPitch = Math.min(Math.round(vialH * 1.24), maxRowPitch);
    return {
      rows, cols, step, flat: false, packed, origin,
      vialW, vialH, rowPitch, radius, persp, k: cam.k,
      slot, tilt: phone ? 4 : 6, phone, reserve, topPad
    };
  }

  function mixOf(id) {
    let hash = 0;
    const text = String(id || "");
    for (let i = 0; i < text.length; i += 1) hash = (hash * 33 + text.charCodeAt(i)) >>> 0;
    return hash;
  }

  function tubeTint(chip) {
    if (!chip) return TINT.Other;
    const mix = mixOf(chip.id);
    if (chip.kind === "Rick") return TINT.Rick;
    if (chip.kind === "Family") return TINT.Family;
    if (chip.kind === "Morty") return mix % 7 === 0 ? "#ffd84a" : TINT.Morty;
    return OTHER_TINTS[mix % OTHER_TINTS.length];
  }

  function handTurn(pixels) {
    const radius = rack.radius || 360;
    const k = rack.k || 0.6;
    const pxPerDeg = (radius / (1 + k)) * Math.PI / 180;
    return pixels / Math.max(1.2, pxPerDeg) * 1.15;
  }

  function columnSlot(col) {
    if (rack.flat || !rack.packed) return col - (rack.origin || 0);
    const back = Math.round(rack.cols / 2);
    const shift = back - (rack.cols - 1);
    return ((col + shift) % rack.cols + rack.cols) % rack.cols;
  }

  function stopMotion() {
    cancelAnimationFrame(state.anim);
    clearTimeout(state.snapTimer);
  }

  function renderFilters() {
    filtersEl.innerHTML = KINDS.map(([id, label]) => (
      `<button type="button" role="tab" data-kind="${id}" aria-selected="${state.kind === id ? "true" : "false"}">${label}</button>`
    )).join("");
  }

  function paintCount(shown) {
    const total = allChips().length;
    const base = state.kind === "all" && !state.query.trim()
      ? `${total} tubes`
      : `${shown} of ${total}`;
    const slotted = byId(state.openId);
    const front = byId(state.frontId);
    if (slotted) countEl.textContent = `${base}, ${slotted.short || slotted.name} in the helmet`;
    else countEl.textContent = front ? `${base}, ${front.short || front.name} up` : base;
  }

  function stampStyle(label, inner) {
    const words = String(label).split(" ");
    const longest = Math.max(...words.map((word) => word.length), 1);
    const size = Math.max(7, Math.min(12, Math.floor(inner / (longest * 0.48))));
    const wrap = words.length > 1 ? "normal" : "nowrap";
    return `font-size:${size}px;letter-spacing:0;white-space:${wrap}`;
  }

  function cleanupOrbit() {
    clearInterval(state.wallTimer);
    state.wallTimer = 0;
    chipNodes.forEach(({ el }) => {
      if (el._frameTimer) {
        clearInterval(el._frameTimer);
        el._frameTimer = 0;
      }
      const reel = el.querySelector(".reel");
      if (reel) {
        reel.pause();
        if (reel.getAttribute("src")) {
          reel.removeAttribute("src");
          reel.load();
        }
      }
    });
    chipNodes = [];
  }

  function renderOrbit() {
    cleanupOrbit();
    const list = visible();
    empty.hidden = list.length > 0;
    const metrics = rackSize(list.length);
    const chips = list.map((chip) => {
      const tint = tubeTint(chip);
      const label = chip.short || chip.name;
      const frames = window.MEMORY_ART && window.MEMORY_ART.frames ? window.MEMORY_ART.frames(chip) : [];
      const shot = frames[0] || (window.MEMORY_ART ? window.MEMORY_ART.src(chip, 0) : "");
      const motion = window.MEMORY_ART && window.MEMORY_ART.video ? window.MEMORY_ART.video(chip) : "";
      const mix = mixOf(chip.id);
      const lag = ((mix % 46) / 100).toFixed(2);
      const drift = (3.2 + (mix % 30) / 10).toFixed(2);
      const labelTilt = ((((mix % 7) - 3) * 0.65)).toFixed(2);
      const focus = ["center 28%", "42% 36%", "58% 40%", "center 48%", "34% 52%"][mix % 5];
      return `<button type="button" class="chip" data-id="${esc(chip.id)}" style="--tint:${tint};--lag:${lag}s;--drift:${drift}s;--label-tilt:${labelTilt}deg" aria-label="${esc(chip.name)}" title="${esc(chip.name)}">
        <span class="plate"></span>
        <span class="ledge"></span>
        <span class="vial">
          <span class="cap"></span>
          <span class="liquid">
            ${shot ? `<img class="shot" alt="" data-src="${esc(shot)}"${frames.length > 1 ? ` data-frames="${esc(frames.join("|"))}"` : ""} style="object-position:${focus}">` : ""}
            ${motion ? `<video class="reel" muted playsinline loop preload="none" data-src="${esc(motion)}"></video>` : ""}
            <span class="arc" aria-hidden="true"></span>
            <span class="arc b" aria-hidden="true"></span>
            <strong style="${stampStyle(label, Math.round(metrics.vialW * 0.78))}">${esc(label)}</strong>
          </span>
          <span class="base-cap"></span>
        </span>
      </button>`;
    }).join("");
    orbit.innerHTML = chips;
    chipNodes = [...orbit.querySelectorAll(".chip")].map((el) => ({
      el,
      col: 0,
      row: 0,
      yaw: 0,
      y: 0,
      logical: 0,
      id: el.dataset.id
    }));
    layout();
    ensureWallTimer();
    if (state.openId && !list.some((chip) => chip.id === state.openId)) closeRead();
    else if (state.openId) paintRead();
  }

  function measureRack() {
    const count = chipNodes.length;
    Object.assign(rack, rackSize(count));
    const root = document.documentElement;
    root.style.setProperty("--vw", `${rack.vialW}px`);
    root.style.setProperty("--vh", `${rack.vialH}px`);
    root.style.setProperty("--slot", `${Math.max(1, Math.round(rack.slot))}px`);
    root.style.setProperty("--span", `${Math.max(1, Math.round(rack.rowPitch))}px`);
    const height = Math.max(280, stage.clientHeight || 640);
    const topPad = rack.topPad || 28;
    const safeH = Math.max(160, height - rack.reserve - topPad);
    const orbitY = Math.round(topPad + safeH / 2);
    root.style.setProperty("--reserve", `${rack.reserve}px`);
    root.style.setProperty("--orbit-y", `${orbitY}px`);
    if (scene) {
      scene.style.perspective = `${Math.round(rack.persp)}px`;
      scene.style.perspectiveOrigin = `50% ${orbitY}px`;
    }
    if (shelves) shelves.innerHTML = "";

    chipNodes.forEach((node, index) => {
      const col = Math.floor(index / rack.rows);
      const row = index % rack.rows;
      const y = (row - (rack.rows - 1) / 2) * rack.rowPitch;
      node.col = col;
      node.row = row;
      node.y = y;
      if (rack.flat || !rack.radius) {
        const x = (col - (rack.cols - 1) / 2) * (rack.vialW + 18);
        node.yaw = 0;
        node.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0px)`;
      } else {
        const yaw = -(columnSlot(col) * rack.step);
        node.yaw = yaw;
        node.el.style.transform = `rotateY(${yaw.toFixed(3)}deg) translateY(${y.toFixed(1)}px) translateZ(${(-rack.radius).toFixed(1)}px)`;
      }
      node.el.style.opacity = "";
      node.el.style.zIndex = "";
    });
  }

  function updateSpin() {
    const count = chipNodes.length;
    orbit.style.transform = `rotateX(${rack.tilt || 0}deg) rotateY(${(-state.spin).toFixed(3)}deg)`;

    let frontCol = 0;
    let frontAbs = Infinity;
    chipNodes.forEach((node) => {
      const logical = rack.flat || !rack.step
        ? 0
        : wrap(columnSlot(node.col) * rack.step + state.spin);
      node.logical = logical;
      if (!rack.flat && Math.abs(logical) < frontAbs) {
        frontAbs = Math.abs(logical);
        frontCol = node.col;
      }
    });

    const mid = Math.floor((rack.rows - 1) / 2);
    let frontEl = null;
    let mediaDirty = false;
    const prevFrontId = state.frontId;
    chipNodes.forEach((node) => {
      const { el, col, row, logical, id } = node;
      const hidden = !rack.flat && Math.abs(logical) > 104;
      el.style.visibility = hidden ? "hidden" : "visible";
      el.style.pointerEvents = hidden ? "none" : "auto";
      if (!hidden) {
        const spec = Math.max(-1, Math.min(1, logical / 60));
        el.style.setProperty("--spec", spec.toFixed(2));
      }
      const onFront = col === frontCol && !hidden;
      const near = !hidden && (rack.flat || Math.abs(logical) < 42);
      const wasNear = el.classList.contains("is-near");
      el.classList.toggle("is-near", near);
      if (near !== wasNear) {
        armMedia(el, near);
        mediaDirty = true;
      }
      el.classList.toggle("is-front", onFront);
      el.classList.toggle("is-open", state.openId === id);
      el.setAttribute("aria-expanded", state.openId === id ? "true" : "false");
      const focused = onFront && row === mid;
      el.classList.toggle("is-live", focused);
      el.setAttribute("aria-current", focused ? "true" : "false");
      if (focused) frontEl = el;
    });
    state.frontId = frontEl ? frontEl.dataset.id : null;
    if (mediaDirty || state.frontId !== prevFrontId) syncWallReels();
    paintCount(count);
    stage.dataset.front = state.frontId || "";
  }

  function layout() {
    measureRack();
    updateSpin();
  }

  function animateSpin(target, done) {
    stopMotion();
    parkSpill();
    const from = state.spin;
    const change = target - from;
    const finish = () => {
      if (done) done();
      if (!state.openId) unveilFront(true);
    };
    if (reducedMotion() || Math.abs(change) < 0.4) {
      state.spin = target;
      updateSpin();
      finish();
      return;
    }
    const started = performance.now();
    const duration = 320;
    function frame(now) {
      const t = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      state.spin = from + change * eased;
      updateSpin();
      if (t < 1) state.anim = requestAnimationFrame(frame);
      else finish();
    }
    state.anim = requestAnimationFrame(frame);
  }

  function snapToNearest() {
    if (!rack.step) {
      state.spin = 0;
      updateSpin();
      unveilFront(true);
      return;
    }
    animateSpin(Math.round(state.spin / rack.step) * rack.step);
  }

  function scheduleSnap() {
    clearTimeout(state.snapTimer);
    state.snapTimer = setTimeout(snapToNearest, 140);
  }

  function glide() {
    if (reducedMotion()) {
      snapToNearest();
      return;
    }
    let velocity = state.vel;
    let last = performance.now();
    function frame(now) {
      const dt = Math.min(34, now - last);
      last = now;
      velocity *= Math.pow(0.9, dt / 16);
      state.spin += velocity * dt;
      updateSpin();
      if (Math.abs(velocity) > 0.015) state.anim = requestAnimationFrame(frame);
      else snapToNearest();
    }
    state.anim = requestAnimationFrame(frame);
  }

  function spinBy(delta) {
    parkSpill();
    stopMotion();
    state.spin += delta;
    updateSpin();
    scheduleSnap();
  }

  function spinTo(id, open) {
    if (!byId(id)) return;
    const present = chipNodes.some((node) => node.id === id);
    if (!present) {
      clearTimeout(state.searchTimer);
      state.searchTimer = 0;
      state.kind = "all";
      state.query = "";
      queryInput.value = "";
      renderFilters();
      renderOrbit();
    }
    const index = chipNodes.findIndex((node) => node.id === id);
    if (index < 0) return;
    if (open && state.openId !== id) state.beat = 0;
    if (open) state.openId = id;
    if (!rack.step) {
      if (open) {
        paintRead();
        updateSpin();
        remember(id);
      }
      return;
    }
    const col = Math.floor(index / rack.rows);
    const base = -columnSlot(col) * rack.step;
    const turns = Math.round((state.spin - base) / 360);
    animateSpin(base + turns * 360, () => {
      if (open) {
        state.openId = id;
        paintRead();
        updateSpin();
        remember(id);
      }
    });
    if (open) {
      paintRead();
      stage.classList.add("reading");
      remember(id);
    }
  }

  function remember(id) {
    const chip = byId(id);
    document.title = chip ? chip.name : "Memory room";
    try {
      const next = `${location.pathname}${location.search}#${encodeURIComponent(id)}`;
      if (`${location.pathname}${location.search}${location.hash}` !== next) {
        history.replaceState(null, "", next);
      }
    } catch (err) {
      /* file pages sometimes refuse history updates */
    }
  }

  function memoryBeats(text) {
    const key = String(text || "");
    if (beatsCache.has(key)) return beatsCache.get(key);
    const parts = key
      .replace(/\b(Dr|Mr|Mrs|Ms|Jr|Sr|St|M)\./g, "$1\u0000")
      .split(/(?<=[.!?])\s+/)
      .map((part) => part.replace(/\u0000/g, ".").trim())
      .filter((part) => part.length > 1)
      .slice(0, 6);
    beatsCache.set(key, parts);
    return parts;
  }

  function lifeStops(chip) {
    const own = partLines(chip);
    const stops = (own.length ? own : [chip.line || chip.name]).map((text) => ({
      text,
      withName: "",
      jump: ""
    }));
    (Array.isArray(chip.with) ? chip.with : []).forEach((id) => {
      const other = byId(id);
      if (!other) return;
      const bit = other.line || memoryBeats(other.story)[0] || other.name;
      stops.push({
        text: bit,
        withName: other.short || other.name,
        jump: other.id
      });
    });
    return stops;
  }

  function frameSrc(chip, stops, beat) {
    const stop = stops[beat];
    if (stop && stop.jump) {
      const other = byId(stop.jump);
      if (other && window.MEMORY_ART) return window.MEMORY_ART.src(other, 0);
    }
    const ownIndex = stops.slice(0, beat).filter((item) => !item.jump).length;
    return window.MEMORY_ART ? window.MEMORY_ART.src(chip, ownIndex) : "";
  }

  function paintRead() {
    const chip = byId(state.openId);
    if (!chip) {
      closeRead();
      return;
    }
    const wasClosed = read.hidden;
    if (wasClosed) {
      state.openerId = state.openId;
      clearInterval(state.wallTimer);
      state.wallTimer = 0;
    }
    const stops = lifeStops(chip);
    const beat = Math.max(0, Math.min(state.beat, stops.length - 1));
    state.beat = beat;
    const stop = stops[beat];
    const links = (Array.isArray(chip.with) ? chip.with : [])
      .map(byId)
      .filter(Boolean);
    const mine = state.yours.some((item) => item.id === chip.id);
    read.hidden = false;
    read.style.setProperty("--tint", tubeTint(chip));
    stage.classList.add("reading");
    const src = frameSrc(chip, stops, beat);
    const motion = beat === 0 && window.MEMORY_ART && window.MEMORY_ART.video ? window.MEMORY_ART.video(chip) : "";
    speakVisor(stop.text, stop.withName || chip.short || chip.name, chip.id + ":" + beat);
    const focus = ["50% 46%", "50% 28%", "42% 50%", "62% 40%", "50% 62%"][beat % 5];
    const caption = stop.withName || chip.name;
    const dots = stops.map((_, i) => (
      `<button type="button" class="beat-dot" data-beat="${i}" role="tab" aria-selected="${i === beat ? "true" : "false"}" aria-label="Stop ${i + 1}"></button>`
    )).join("");
    const faces = links.map((link) => {
      const face = window.MEMORY_ART ? window.MEMORY_ART.src(link, 0) : "";
      return `<button type="button" class="face" data-jump="${esc(link.id)}" aria-label="${esc(link.name)}"><img src="${esc(face)}" alt=""><span>${esc(link.short || link.name)}</span></button>`;
    }).join("");
    read.innerHTML = `
      <figure class="seen">
        ${motion ? `<video src="${esc(motion)}" muted playsinline autoplay loop></video>` : (src ? `<img src="${esc(src)}" alt="${esc(caption)}" style="object-position:${focus}">` : "")}
      </figure>
      <div class="flash" aria-hidden="true"></div>
      <div class="bezel" aria-hidden="true"></div>
      <div class="crown" aria-hidden="true">
        <span class="beam"></span>
        <span class="crown-vial">
          <span class="cap"></span>
          <span class="liquid"></span>
          <span class="base-cap"></span>
        </span>
      </div>
      <div class="memory">
        <p class="step">${beat + 1} / ${stops.length}</p>
        <h2>${esc(caption)}</h2>
        <p class="story">${esc(stop.text)}</p>
        ${stops.length > 1 ? `<div class="beat-dots" role="tablist" aria-label="Story stops">${dots}</div>` : ""}
        <div class="mem-nav">
          <button type="button" class="glass-btn" id="mem-prev">Back</button>
          <button type="button" class="glass-btn solid" id="mem-next">Next</button>
        </div>
        ${faces ? `<div class="links">${faces}</div>` : ""}
        ${mine ? `<div class="sheet-actions jump-row"><button type="button" class="glass-btn" id="edit-tube">Edit this tube</button><button type="button" class="glass-btn" id="take-out">Wipe this tube</button></div>` : ""}
      </div>
      <button type="button" class="glass-btn take-off" id="read-close">Take the helmet off</button>
    `;
    if (wasClosed) {
      const closeBtn = document.getElementById("read-close");
      if (closeBtn) closeBtn.focus();
    }
  }

  function stepLife(dir) {
    const chip = byId(state.openId);
    if (!chip) return;
    const total = lifeStops(chip).length || 1;
    state.beat = (state.beat + dir + total) % total;
    paintRead();
  }

  function closeRead() {
    const openerId = state.openerId;
    state.openId = null;
    state.openerId = null;
    state.beat = 0;
    state.visorSaid = "";
    state.liveId = null;
    read.hidden = true;
    read.innerHTML = "";
    stage.classList.remove("reading");
    document.title = "Memory room";
    try {
      if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    } catch (err) {
      /* ignore */
    }
    updateSpin();
    ensureWallTimer();
    if (openerId) {
      const opener = chipNodes.find((node) => node.id === openerId);
      if (opener && opener.el.style.visibility !== "hidden") opener.el.focus();
    }
    unveilFront(true);
  }

  function clipSay(text) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return "";
    if (BANNED.test(clean)) return "";
    if (clean.length <= 170) return clean;
    const cut = clean.slice(0, 167);
    const space = cut.lastIndexOf(" ");
    return (space > 80 ? cut.slice(0, space) : cut).trim() + ".";
  }

  function partLines(chip) {
    return memoryBeats(chip.story).filter((part) => !BANNED.test(part));
  }

  function storyText(chip) {
    const beats = partLines(chip);
    if (beats.length) return beats.join(" ");
    const line = String(chip.line || "").replace(/\s+/g, " ").trim();
    if (line && !BANNED.test(line)) return line;
    return "";
  }

  function spokenBits(chip) {
    const bits = [];
    const push = (text, who) => {
      const line = clipSay(text);
      if (line.length < 8) return;
      if (bits.some((bit) => bit.text === line)) return;
      bits.push({ text: line, who: who || chip.short || chip.name });
    };
    push(chip.line, chip.short || chip.name);
    memoryBeats(chip.story).slice(0, 3).forEach((beat) => push(beat, chip.short || chip.name));
    (Array.isArray(chip.with) ? chip.with : []).slice(0, 2).forEach((id) => {
      const other = byId(id);
      if (other) push(other.line, other.short || other.name);
    });
    return bits.slice(0, 4);
  }

  function voiceList() {
    if (!window.speechSynthesis) return [];
    const all = speechSynthesis.getVoices();
    const english = all.filter((voice) => /^en/i.test(voice.lang));
    return (english.length ? english : all).slice(0, 8);
  }

  function unlockAudio() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx && !state.audio) {
      try {
        const ctx = new Ctx();
        const gain = ctx.createGain();
        gain.gain.value = 0;
        gain.connect(ctx.destination);
        state.audio = { ctx, gain, src: null };
        ctx.resume();
      } catch (err) {
        state.audio = null;
      }
    } else if (state.audio) {
      state.audio.ctx.resume();
    }
    if (!state.unlocked && window.speechSynthesis) {
      state.unlocked = true;
      const prime = new SpeechSynthesisUtterance("");
      prime.volume = 0;
      speechSynthesis.speak(prime);
    }
  }

  function startCrackle() {
    if (state.muted || !state.audio) return;
    const { ctx, gain } = state.audio;
    if (!state.audio.src) {
      const length = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 900;
      src.connect(filter).connect(gain);
      src.start();
      state.audio.src = src;
    }
    gain.gain.value = 0.018;
    clearInterval(state.crackTimer);
    state.crackTimer = setInterval(() => {
      if (!state.audio || state.muted) return;
      state.audio.gain.gain.value = Math.random() > 0.72 ? 0.05 : 0.012;
    }, 140);
  }

  function hush() {
    clearTimeout(state.speakTimer);
    clearInterval(state.crackTimer);
    if (window.speechSynthesis) speechSynthesis.cancel();
    if (state.audio) state.audio.gain.gain.value = 0;
  }

  function parkSpill() {
    hush();
    clearTimeout(state.unveilTimer);
    state.unveilTimer = 0;
    clearInterval(state.frameTimer);
    if (spillVid) spillVid.pause();
    if (!spill) return;
    spill.classList.remove("is-open");
    spill.setAttribute("aria-hidden", "true");
  }

  function frameList(shot) {
    if (!shot) return [];
    if (shot.dataset.frames) return shot.dataset.frames.split("|").filter(Boolean);
    return shot.dataset.src ? [shot.dataset.src] : [];
  }

  function playReel(reel) {
    if (!reel || !reel.dataset.src) return;
    reel.hidden = false;
    if (!reel.getAttribute("src")) {
      reel.preload = "metadata";
      reel.src = reel.dataset.src;
    }
    const kick = () => {
      if (reel.hidden || reel.dataset.wantPlay !== "1") return;
      if (!reel.dataset.primed && Number.isFinite(reel.duration) && reel.duration > 0.4) {
        reel.currentTime = Math.random() * reel.duration * 0.85;
        reel.dataset.primed = "1";
      }
      reel.play().catch(() => {});
    };
    if (reel.readyState >= 1) kick();
    else reel.addEventListener("loadedmetadata", kick, { once: true });
  }

  function syncWallReels() {
    const candidates = [];
    const allowPlay = !state.openId && !reducedMotion();
    chipNodes.forEach((node) => {
      const reel = node.el.querySelector(".reel");
      if (!reel) return;
      const near = node.el.classList.contains("is-near");
      if (allowPlay && near && reel.dataset.src && reel.dataset.wantPlay === "1") {
        candidates.push({ node, reel });
      } else {
        if (!reel.paused) reel.pause();
        if (!near || reel.dataset.wantPlay !== "1") reel.hidden = true;
      }
    });
    if (!allowPlay || !candidates.length) return;
    candidates.sort((a, b) => {
      const aLive = a.node.el.classList.contains("is-live") ? 0 : 1;
      const bLive = b.node.el.classList.contains("is-live") ? 0 : 1;
      if (aLive !== bLive) return aLive - bLive;
      const aFront = a.node.el.classList.contains("is-front") ? 0 : 1;
      const bFront = b.node.el.classList.contains("is-front") ? 0 : 1;
      if (aFront !== bFront) return aFront - bFront;
      return Math.abs(a.node.logical) - Math.abs(b.node.logical);
    });
    candidates.forEach(({ reel }, i) => {
      if (i < MAX_WALL_REELS) {
        playReel(reel);
      } else {
        if (!reel.paused) reel.pause();
      }
    });
  }

  function showTubeFrame(el, index) {
    const shot = el.querySelector(".shot");
    const reel = el.querySelector(".reel");
    const frames = frameList(shot);
    if (!shot || !frames.length || !el.classList.contains("is-near")) return;
    const at = ((index % frames.length) + frames.length) % frames.length;
    const src = frames[at];
    if (shot.getAttribute("src") !== src) {
      shot.addEventListener("error", () => shot.removeAttribute("src"), { once: true });
      shot.src = src;
    }
    if (!reel) return;
    if (at === 0 && reel.dataset.src) {
      reel.dataset.wantPlay = "1";
    } else {
      reel.dataset.wantPlay = "";
      if (!reel.paused) reel.pause();
      reel.hidden = true;
    }
  }

  function ensureWallTimer() {
    clearInterval(state.wallTimer);
    state.wallTimer = 0;
    if (reducedMotion() || state.openId) return;
    state.wallTimer = setInterval(() => {
      if (state.openId || reducedMotion()) {
        clearInterval(state.wallTimer);
        state.wallTimer = 0;
        return;
      }
      const now = performance.now();
      let dirty = false;
      for (let i = 0; i < chipNodes.length; i += 1) {
        const node = chipNodes[i];
        const el = node.el;
        if (!el.classList.contains("is-near")) continue;
        const frames = frameList(el.querySelector(".shot"));
        if (frames.length <= 1) continue;
        const stepMs = 2600 + (mixOf(node.id) % 16) * 110;
        if (!el._nextFrameAt) {
          el._nextFrameAt = now + stepMs;
          continue;
        }
        if (now >= el._nextFrameAt) {
          el._nextFrameAt = now + stepMs;
          const next = (Number(el.dataset.frame) || 0) + 1;
          el.dataset.frame = String(next);
          showTubeFrame(el, next);
          dirty = true;
        }
      }
      if (dirty) syncWallReels();
    }, 500);
  }

  function armMedia(el, near) {
    const shot = el.querySelector(".shot");
    const reel = el.querySelector(".reel");
    if (!near) {
      el._nextFrameAt = 0;
      if (reel) {
        reel.dataset.wantPlay = "";
        if (!reel.paused) reel.pause();
        reel.hidden = true;
      }
      return;
    }
    const frames = frameList(shot);
    if (shot && frames.length && !shot.getAttribute("src")) {
      const start = frames.length > 1 && !reducedMotion() ? Math.floor(Math.random() * frames.length) : 0;
      el.dataset.frame = String(start);
    }
    if (frames.length) {
      showTubeFrame(el, Number(el.dataset.frame) || 0);
    } else if (reel && reel.dataset.src) {
      reel.dataset.wantPlay = "1";
    }
    if (frames.length > 1 && !reducedMotion()) {
      el._nextFrameAt = performance.now() + 2600 + (mixOf(el.dataset.id) % 16) * 110;
    }
  }

  function framesFor(chip) {
    if (window.MEMORY_ART && window.MEMORY_ART.frames) {
      const list = window.MEMORY_ART.frames(chip);
      if (list && list.length) return list;
    }
    const src = window.MEMORY_ART ? window.MEMORY_ART.src(chip, 0) : "";
    return src ? [src] : [];
  }

  function paintFrame() {
    if (!spillImg || !state.frames.length) return;
    const glass = spill && spill.querySelector(".spill-glass");
    const at = ((state.frame % state.frames.length) + state.frames.length) % state.frames.length;
    const src = state.frames[at];
    const lines = state.partLines || [];
    if (whisper) whisper.textContent = state.frames.length > 1 && lines[at] ? lines[at] : "";
    const motion = at === 0 ? state.spillMotion : "";
    if (motion && spillVid) {
      if (spillImg.getAttribute("src") !== state.frames[0]) spillImg.src = state.frames[0];
      spillImg.hidden = true;
      spillVid.hidden = false;
      if (glass) glass.hidden = false;
      if (spillVid.getAttribute("src") !== motion) {
        spillVid.src = motion;
        spillVid.dataset.primed = "";
      }
      const kick = () => {
        if (spillVid.hidden) return;
        if (!spillVid.dataset.primed && Number.isFinite(spillVid.duration) && spillVid.duration > 0.4) {
          spillVid.currentTime = Math.random() * spillVid.duration * 0.8;
          spillVid.dataset.primed = "1";
        }
        spillVid.play().catch(() => {});
      };
      if (spillVid.readyState >= 1) kick();
      else spillVid.addEventListener("loadedmetadata", kick, { once: true });
      return;
    }
    if (spillVid) {
      spillVid.pause();
      spillVid.hidden = true;
    }
    spillImg.hidden = false;
    if (glass) glass.hidden = false;
    spillImg.onerror = () => {
      spillImg.hidden = true;
      if (glass) glass.hidden = true;
    };
    if (spillImg.getAttribute("src") !== src) spillImg.src = src;
  }

  function openSpill(chip) {
    if (!spill) return;
    state.frames = framesFor(chip);
    state.frame = 0;
    state.partLines = partLines(chip);
    state.spillMotion = window.MEMORY_ART && window.MEMORY_ART.video ? window.MEMORY_ART.video(chip) : "";
    spill.hidden = false;
    const liveEl = orbit.querySelector(".chip.is-live");
    const tube = liveEl && liveEl.style.getPropertyValue("--tint");
    spill.style.setProperty("--tint", tube || TINT[chip.kind] || TINT.Other);
    spill.setAttribute("aria-hidden", "false");
    spill.classList.add("is-open");
    if (spillImg) spillImg.alt = chip.name;
    const taleName = document.getElementById("tale-name");
    const taleStory = document.getElementById("tale-story");
    if (taleName) taleName.textContent = chip.name;
    if (taleStory) {
      taleStory.textContent = state.frames.length > 1 && chip.line && !BANNED.test(chip.line)
        ? chip.line
        : storyText(chip);
    }
    clearInterval(state.frameTimer);
    paintFrame();
    if (state.frames.length > 1 && !reducedMotion()) {
      state.frameTimer = setInterval(() => {
        if (!spill || !spill.classList.contains("is-open") || state.openId) return;
        state.frame += 1;
        paintFrame();
      }, 3200);
    }
  }

  function sayBits(id, bits) {
    if (state.muted || !window.speechSynthesis || !bits.length) return;
    let at = 0;
    const step = () => {
      if (state.muted || state.liveId !== id || state.openId) return;
      const bit = bits[at];
      const index = at;
      if (!bit) return;
      const utterance = new SpeechSynthesisUtterance(bit.text);
      const voices = voiceList();
      if (voices.length) utterance.voice = voices[index % voices.length];
      utterance.pitch = [0.82, 1.08, 0.68, 1.18][index % 4];
      utterance.rate = 1.02;
      utterance.onstart = () => {
        state.heard = true;
      };
      at += 1;
      utterance.onend = () => step();
      speechSynthesis.speak(utterance);
    };
    clearTimeout(state.speakTimer);
    state.speakTimer = setTimeout(step, 90);
    startCrackle();
  }

  function readAloud(chip) {
    if (!chip || state.muted) return;
    hush();
    sayBits(chip.id, spokenBits(chip));
  }

  function speakVisor(text, who, key) {
    if (state.visorSaid === key) return;
    state.visorSaid = key;
    hush();
    const line = clipSay(text);
    if (!line || state.muted || !window.speechSynthesis) return;
    const utterance = new SpeechSynthesisUtterance(line);
    const voices = voiceList();
    if (voices.length) utterance.voice = voices[0];
    utterance.rate = 1;
    utterance.pitch = 0.94;
    speechSynthesis.speak(utterance);
  }

  function unveilFront(speak) {
    if (state.openId) return;
    const id = state.frontId;
    const chip = id && byId(id);
    if (!chip) {
      parkSpill();
      return;
    }
    const changed = state.liveId !== id;
    state.liveId = id;
    openSpill(chip);
    if (speak && (changed || !state.heard)) readAloud(chip);
  }

  function queueUnveil() {
    clearTimeout(state.unveilTimer);
    state.unveilTimer = setTimeout(() => unveilFront(true), 480);
  }

  function shortName(name) {
    const clean = name.trim().replace(/\s+/g, " ");
    if (clean.length <= 16) return clean;
    const first = clean.split(" ")[0];
    return first.length <= 16 ? first : clean.slice(0, 16).trim();
  }

  function leadLine(story) {
    const sentence = (story.split(/[.!?]/)[0] || story).trim();
    return sentence.length > 110 ? sentence.slice(0, 107).trim() : sentence;
  }

  function saveYours() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state.yours));
      return true;
    } catch (err) {
      return false;
    }
  }

  filtersEl.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-kind]");
    if (!button || button.dataset.kind === state.kind) return;
    clearTimeout(state.searchTimer);
    state.searchTimer = 0;
    state.kind = button.dataset.kind;
    state.spin = 0;
    state.liveId = null;
    stopMotion();
    parkSpill();
    renderFilters();
    renderOrbit();
    queueUnveil();
  });

  queryInput.addEventListener("input", () => {
    clearTimeout(state.searchTimer);
    state.searchTimer = setTimeout(() => {
      state.searchTimer = 0;
      state.query = queryInput.value;
      state.spin = 0;
      state.liveId = null;
      stopMotion();
      parkSpill();
      renderOrbit();
      queueUnveil();
    }, 120);
  });

  orbit.addEventListener("click", (event) => {
    if (state.suppressClick) {
      state.suppressClick = false;
      return;
    }
    const chip = event.target.closest(".chip");
    if (!chip) return;
    activate(chip.dataset.id);
  });

  function ensureIdField() {
    if (!adder) return null;
    let field = adder.elements.id;
    if (!field) {
      field = document.createElement("input");
      field.type = "hidden";
      field.name = "id";
      adder.appendChild(field);
    }
    return field;
  }

  function resetAdderForm() {
    if (!adder) return;
    adder.reset();
    const idField = ensureIdField();
    if (idField) idField.value = "";
    if (sheetTitle) sheetTitle.textContent = "File a tube";
    if (sheetSubmit) sheetSubmit.textContent = "File it";
    formError.textContent = "";
  }

  function openEditSheet(chip) {
    if (!chip || !adder || !sheet) return;
    const idField = ensureIdField();
    if (idField) idField.value = chip.id;
    adder.elements.name.value = chip.name;
    adder.elements.kind.value = chip.kind;
    adder.elements.story.value = chip.story;
    if (sheetTitle) sheetTitle.textContent = "Edit tube";
    if (sheetSubmit) sheetSubmit.textContent = "Save changes";
    formError.textContent = "";
    sheet.showModal();
    adder.elements.name.focus();
  }

  read.addEventListener("click", (event) => {
    if (event.target.closest("#read-close")) {
      closeRead();
      return;
    }
    if (event.target.closest("#mem-next")) {
      stepLife(1);
      return;
    }
    if (event.target.closest("#mem-prev")) {
      stepLife(-1);
      return;
    }
    const dot = event.target.closest("[data-beat]");
    if (dot) {
      state.beat = Number(dot.dataset.beat) || 0;
      paintRead();
      return;
    }
    if (event.target.closest("#edit-tube")) {
      const chip = state.yours.find((item) => item.id === state.openId);
      if (chip) openEditSheet(chip);
      return;
    }
    if (event.target.closest("#take-out")) {
      const id = state.openId;
      const prev = state.yours;
      state.yours = state.yours.filter((chip) => chip.id !== id);
      if (!saveYours()) {
        state.yours = prev;
        return;
      }
      invalidateCatalog();
      closeRead();
      renderOrbit();
      return;
    }
    const jump = event.target.closest("[data-jump]");
    if (jump) {
      spinTo(jump.dataset.jump, true);
      return;
    }
    if (event.target.closest("button")) return;
    stepLife(1);
  });

  stage.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    if (sheet.open) return;
    unlockAudio();
    parkSpill();
    stopMotion();
    state.dragging = true;
    state.dist = 0;
    state.pressChip = event.target.closest(".chip");
    state.vel = 0;
    state.pointerId = event.pointerId;
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    state.lastT = performance.now();
    stage.classList.add("dragging");
    stage.setPointerCapture(event.pointerId);
  });

  stage.addEventListener("pointermove", (event) => {
    if (!state.dragging || event.pointerId !== state.pointerId) return;
    const dx = event.clientX - state.lastX;
    const dy = event.clientY - state.lastY;
    const now = performance.now();
    const dt = Math.max(16, now - state.lastT);
    const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    state.dist += Math.abs(dx) + Math.abs(dy);
    const change = handTurn(delta);
    state.spin += change;
    state.vel = change / dt;
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    state.lastT = now;
    updateSpin();
  });

  function endDrag(event) {
    if (!state.dragging || (event && event.pointerId !== state.pointerId)) return;
    state.dragging = false;
    stage.classList.remove("dragging");
    const pressed = state.pressChip;
    state.pressChip = null;
    const moved = state.dist > 8;
    if (moved && Math.abs(state.vel) > 0.04) glide();
    else scheduleSnap();
    if (moved || pressed) {
      state.suppressClick = true;
      setTimeout(() => {
        state.suppressClick = false;
      }, 0);
    }
    if (!moved && pressed) activate(pressed.dataset.id);
  }

  function activate(id) {
    if (state.openId === id) stepLife(1);
    else spinTo(id, true);
  }

  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);

  stage.addEventListener("wheel", (event) => {
    if (sheet.open || state.openId) return;
    unlockAudio();
    event.preventDefault();
    const raw = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
    const delta = Math.max(-160, Math.min(160, raw));
    spinBy(handTurn(delta) * 0.72);
  }, { passive: false });

  read.addEventListener("wheel", (event) => {
    if (read.hidden || sheet.open) return;
    event.preventDefault();
    const now = performance.now();
    if (now - state.wheelLock < 320) return;
    const raw = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
    if (Math.abs(raw) < 2) return;
    state.wheelLock = now;
    stepLife(raw > 0 ? 1 : -1);
  }, { passive: false });

  if (shuffleBtn) {
    shuffleBtn.addEventListener("click", () => {
      const list = visible();
      if (!list.length) return;
      const pool = list.length > 1
        ? list.filter((chip) => chip.id !== state.frontId)
        : list;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (pick) spinTo(pick.id, false);
    });
  }

  if (exportBtn) {
    exportBtn.addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(state.yours, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "memory-room-tubes.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });
  }

  if (importBtn && importFile) {
    importBtn.addEventListener("click", () => {
      formError.textContent = "";
      importFile.value = "";
      importFile.click();
    });
    importFile.addEventListener("change", () => {
      const file = importFile.files && importFile.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ""));
          if (!Array.isArray(parsed)) {
            formError.textContent = "Import file must contain a JSON array of tubes.";
            return;
          }
          const valid = parsed.filter(validChip);
          if (!valid.length) {
            formError.textContent = "No valid tubes found in that file.";
            return;
          }
          const next = state.yours.slice();
          let added = 0;
          let updated = 0;
          valid.forEach((chip) => {
            const existing = next.findIndex((item) => item.id === chip.id);
            if (existing >= 0) {
              next[existing] = chip;
              updated += 1;
            } else {
              next.push(chip);
              added += 1;
            }
          });
          const prev = state.yours;
          state.yours = next;
          if (!saveYours()) {
            state.yours = prev;
            formError.textContent = "This browser would not keep the imported tubes.";
            return;
          }
          invalidateCatalog();
          renderOrbit();
          formError.textContent = `Imported ${added} new, updated ${updated}.`;
        } catch (err) {
          formError.textContent = "Could not read that JSON file.";
        }
      };
      reader.onerror = () => {
        formError.textContent = "Could not read that file.";
      };
      reader.readAsText(file);
    });
  }

  document.getElementById("put").addEventListener("click", () => {
    resetAdderForm();
    sheet.showModal();
    adder.elements.name.focus();
  });

  document.getElementById("cancel").addEventListener("click", () => {
    resetAdderForm();
    sheet.close();
  });

  adder.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(adder);
    const editId = String(data.get("id") || "").trim();
    const name = String(data.get("name") || "").trim().replace(/\s+/g, " ");
    const story = String(data.get("story") || "").trim();
    const kind = String(data.get("kind") || "Other");
    if (!name || !story) {
      formError.textContent = "A tube needs a name and a memory.";
      return;
    }
    if (!["Rick", "Morty", "Family", "Other"].includes(kind)) {
      formError.textContent = "Pick a kind from the list.";
      return;
    }
    if (editId) {
      const idx = state.yours.findIndex((item) => item.id === editId);
      if (idx >= 0) {
        const prev = state.yours[idx];
        const nextChip = {
          ...prev,
          name: name.slice(0, 48),
          short: shortName(name.slice(0, 48)),
          kind,
          line: leadLine(story),
          story: story.slice(0, 1400)
        };
        state.yours[idx] = nextChip;
        if (!saveYours()) {
          state.yours[idx] = prev;
          formError.textContent = "This browser would not keep the changes.";
          return;
        }
        invalidateCatalog();
        resetAdderForm();
        sheet.close();
        renderOrbit();
        if (state.openId === editId) paintRead();
        return;
      }
    }
    const chip = {
      id: `y-${Date.now().toString(36)}`,
      name: name.slice(0, 48),
      short: shortName(name.slice(0, 48)),
      kind,
      line: leadLine(story),
      story: story.slice(0, 1400),
      with: []
    };
    state.yours.push(chip);
    if (!saveYours()) {
      state.yours.pop();
      formError.textContent = "This browser would not keep the tube.";
      return;
    }
    invalidateCatalog();
    resetAdderForm();
    sheet.close();
    clearTimeout(state.searchTimer);
    state.searchTimer = 0;
    state.kind = "all";
    state.query = "";
    queryInput.value = "";
    state.spin = 0;
    renderFilters();
    renderOrbit();
    spinTo(chip.id, true);
  });

  document.addEventListener("keydown", (event) => {
    if (sheet.open) return;
    const field = event.target.closest("input, textarea, select");
    if (field) return;
    unlockAudio();
    if (state.openId) {
      if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        event.preventDefault();
        stepLife(1);
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        event.preventDefault();
        stepLife(-1);
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeRead();
      }
      return;
    }
    if ((event.key === "Enter" || event.key === " ") && !event.target.closest("button")) {
      if (state.frontId) {
        event.preventDefault();
        activate(state.frontId);
      }
      return;
    }
    const count = chipNodes.length;
    if (!count || !rack.step) return;
    const step = rack.step;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      stopMotion();
      animateSpin(Math.round(state.spin / step) * step + step);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      stopMotion();
      animateSpin(Math.round(state.spin / step) * step - step);
    }
  });

  window.addEventListener("resize", () => layout());

  voicesBtn.addEventListener("click", () => {
    state.muted = !state.muted;
    voicesBtn.setAttribute("aria-pressed", state.muted ? "false" : "true");
    voicesBtn.textContent = state.muted ? "Voices off" : "Voices on";
    if (state.muted) {
      hush();
      return;
    }
    unlockAudio();
    if (state.openId) {
      state.visorSaid = "";
      const chip = byId(state.openId);
      if (!chip) return;
      const stop = lifeStops(chip)[state.beat];
      if (stop) speakVisor(stop.text, stop.withName || chip.short || chip.name, chip.id + ":" + state.beat);
      return;
    }
    if (state.liveId) readAloud(byId(state.liveId));
  });

  if (window.speechSynthesis) {
    speechSynthesis.addEventListener("voiceschanged", () => voiceList());
  }

  renderFilters();
  renderOrbit();
  const hashId = decodeURIComponent(location.hash.replace(/^#/, ""));
  if (hashId && byId(hashId)) spinTo(hashId, true);
  else unveilFront(true);
})();
