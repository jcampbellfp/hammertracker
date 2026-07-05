/* HammerTracker — collection, paints, colour wheel, deck */
"use strict";

// ───────────────────────── state ─────────────────────────
const STATUSES = ["On Sprue", "Built", "Painted"];
const LS = {
  minis: "ht_minis",
  owned: "ht_owned",
  custom: "ht_custom",
  schemes: "ht_schemes",
};
const load = (k, fb) => {
  try { return JSON.parse(localStorage.getItem(k)) ?? fb; } catch { return fb; }
};
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

let minis = load(LS.minis, []);
let owned = new Set(load(LS.owned, []));
let customPaints = load(LS.custom, []);
let schemes = load(LS.schemes, []);

const allPaints = () => PAINT_DB.concat(customPaints);
const paintKey = (p) => `${p.b}|${p.n}`;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);

// ───────────────────────── colour maths ─────────────────────────
function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360; s /= 100; l /= 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] :
    h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m].map((v) => Math.round(v * 255));
}
const rgbToHex = (r, g, b) =>
  "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
const hslToHex = (h, s, l) => rgbToHex(...hslToRgb(h, s, l));
function hexToRgb(hex) {
  const m = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16));
}
function colourDist(hex1, hex2) {
  const [r1, g1, b1] = hexToRgb(hex1), [r2, g2, b2] = hexToRgb(hex2);
  const rm = (r1 + r2) / 2;
  // weighted "redmean" distance — decent perceptual match without full Lab
  return Math.sqrt(
    (2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 +
    (2 + (255 - rm) / 256) * (b1 - b2) ** 2
  );
}
function nearestPaints(hex, { ownedOnly = true, count = 2 } = {}) {
  let pool = allPaints();
  if (ownedOnly) pool = pool.filter((p) => owned.has(paintKey(p)));
  return pool
    .map((p) => ({ p, d: colourDist(hex, p.h) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, count);
}
const textOn = (hex) => {
  const [r, g, b] = hexToRgb(hex);
  return (r * 299 + g * 587 + b * 114) / 1000 > 140 ? "#1d1a14" : "#f5f2ea";
};

// ───────────────────────── tabs ─────────────────────────
$$("nav.tabs button").forEach((btn) =>
  btn.addEventListener("click", () => {
    $$("nav.tabs button").forEach((b) => b.classList.toggle("on", b === btn));
    $$("section.tab").forEach((s) =>
      s.classList.toggle("on", s.id === "tab-" + btn.dataset.tab));
  }));

// ───────────────────────── collection ─────────────────────────
let filterText = "";
const miniDialog = $("#miniDialog");
const miniForm = $("#miniForm");

function renderCollection() {
  const totalModels = minis.reduce((n, m) => n + (m.qty || 1), 0);
  const painted = minis.filter((m) => m.status === "Painted")
    .reduce((n, m) => n + (m.qty || 1), 0);
  const pct = totalModels ? Math.round((painted / totalModels) * 100) : 0;
  $("#statUnits").textContent = minis.length;
  $("#statModels").textContent = totalModels;
  $("#statPainted").textContent = painted;
  $("#shameFill").style.width = pct + "%";
  $("#shameLbl").textContent = totalModels
    ? `${pct}% of models painted — ${totalModels - painted} still shaming you from the shelf`
    : "Add your first kit below to start the tally";

  const q = filterText.toLowerCase();
  for (const status of STATUSES) {
    const col = $(`.column[data-status="${CSS.escape(status)}"]`);
    const items = minis.filter((m) => m.status === status &&
      (!q || (m.name + " " + (m.faction || "")).toLowerCase().includes(q)));
    col.querySelector(".cnt").textContent = items.length;
    const body = col.querySelector(".colbody");
    body.innerHTML = items.length ? "" : `<div class="empty">${
      status === "Painted" ? "Nothing painted yet. For shame." : "Empty"}</div>`;
    for (const m of items) {
      const el = document.createElement("div");
      el.className = "mini";
      const meta = [m.faction, m.qty > 1 ? m.qty + " models" : "1 model",
        m.points ? m.points + " pts" : ""].filter(Boolean).join(" · ");
      el.innerHTML = `
        <div class="t">${esc(m.name)}</div>
        <div class="m">${esc(meta)}</div>
        ${m.notes ? `<div class="m">${esc(m.notes)}</div>` : ""}
        <div class="row">
          <button class="btn small" data-act="back" ${status === STATUSES[0] ? "disabled" : ""}>◀</button>
          <button class="btn small" data-act="fwd" ${status === STATUSES[2] ? "disabled" : ""}>▶</button>
          <span class="grow"></span>
          <button class="btn small ghost" data-act="edit">✎</button>
          <button class="btn small ghost" data-act="del">✕</button>
        </div>`;
      el.addEventListener("click", (e) => {
        const act = e.target.dataset?.act;
        if (!act) return;
        const idx = STATUSES.indexOf(m.status);
        if (act === "fwd") m.status = STATUSES[Math.min(idx + 1, 2)];
        if (act === "back") m.status = STATUSES[Math.max(idx - 1, 0)];
        if (act === "del" && confirm(`Remove "${m.name}" from the collection?`))
          minis = minis.filter((x) => x.id !== m.id);
        if (act === "edit") return openMiniDialog(m);
        save(LS.minis, minis);
        renderCollection();
      });
      body.appendChild(el);
    }
  }
}

function openMiniDialog(m) {
  miniForm.reset();
  $("#miniDialogTitle").textContent = m ? "Edit unit" : "Add to the pile";
  miniForm.elements.id.value = m?.id || "";
  if (m) {
    miniForm.elements.name.value = m.name;
    miniForm.elements.faction.value = m.faction || "";
    miniForm.elements.qty.value = m.qty || 1;
    miniForm.elements.points.value = m.points || "";
    miniForm.elements.status.value = m.status;
    miniForm.elements.notes.value = m.notes || "";
  }
  miniDialog.showModal();
}
$("#addMiniBtn").addEventListener("click", () => openMiniDialog(null));
miniForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = miniForm.elements;
  if (!f.name.value.trim()) return;
  const data = {
    name: f.name.value.trim(),
    faction: f.faction.value.trim(),
    qty: Math.max(1, +f.qty.value || 1),
    points: +f.points.value || 0,
    status: f.status.value,
    notes: f.notes.value.trim(),
  };
  const existing = minis.find((m) => m.id === f.id.value);
  if (existing) Object.assign(existing, data);
  else minis.push({ id: uid(), added: Date.now(), ...data });
  save(LS.minis, minis);
  miniDialog.close();
  renderCollection();
});
$("#miniCancel").addEventListener("click", () => miniDialog.close());
$("#miniSearch").addEventListener("input", (e) => {
  filterText = e.target.value;
  renderCollection();
});

// ───────────────────────── paints ─────────────────────────
let brandFilter = "All";
let paintSearch = "";
let ownedOnly = false;

const brandTabs = $("#brandTabs");
["All", ...PAINT_BRANDS].forEach((b) => {
  const btn = document.createElement("button");
  btn.textContent = b === "AK" ? "AK Interactive" : b;
  btn.dataset.brand = b;
  if (b === "All") btn.classList.add("on");
  btn.addEventListener("click", () => {
    brandFilter = b;
    $$("button", brandTabs).forEach((x) => x.classList.toggle("on", x === btn));
    renderPaints();
  });
  brandTabs.appendChild(btn);
});

function renderPaints() {
  const q = paintSearch.toLowerCase();
  const list = allPaints().filter((p) =>
    (brandFilter === "All" || p.b === brandFilter) &&
    (!ownedOnly || owned.has(paintKey(p))) &&
    (!q || (p.n + " " + p.r + " " + p.b).toLowerCase().includes(q)));

  const counts = PAINT_BRANDS.map((b) => {
    const n = allPaints().filter((p) => p.b === b && owned.has(paintKey(p))).length;
    return n ? `${b} ${n}` : null;
  }).filter(Boolean).join(" · ");
  $("#ownedSummary").textContent =
    `${owned.size} paint${owned.size === 1 ? "" : "s"} in your rack` +
    (counts ? ` — ${counts}` : "") +
    ". Swatches are close approximations of bottle colours.";

  const grid = $("#paintGrid");
  grid.innerHTML = list.length ? "" :
    `<div class="empty">No paints match${ownedOnly ? " (owned filter is on)" : ""}.</div>`;
  for (const p of list) {
    const key = paintKey(p);
    const el = document.createElement("div");
    el.className = "paint" + (owned.has(key) ? " owned" : "");
    el.innerHTML = `
      <span class="sw" style="background:${p.h}"></span>
      <span><span class="nm">${esc(p.n)}</span><br>
      <span class="rg">${esc(p.b)} · ${esc(p.r)}</span></span>
      <span class="tick">✔</span>`;
    el.addEventListener("click", () => {
      owned.has(key) ? owned.delete(key) : owned.add(key);
      save(LS.owned, [...owned]);
      renderPaints();
      renderWheel();
    });
    grid.appendChild(el);
  }
}
$("#paintSearch").addEventListener("input", (e) => {
  paintSearch = e.target.value; renderPaints();
});
$("#ownedToggle").addEventListener("change", (e) => {
  ownedOnly = e.target.checked; renderPaints();
});
$("#addPaintForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target.elements;
  const name = f.pname.value.trim();
  if (!name) return;
  const p = { b: f.pbrand.value, r: "Custom", n: name, h: f.pcolor.value };
  customPaints.push(p);
  owned.add(paintKey(p));
  save(LS.custom, customPaints);
  save(LS.owned, [...owned]);
  e.target.reset();
  renderPaints();
});

// ───────────────────────── colour wheel ─────────────────────────
const HARMONIES = {
  "Complementary": [0, 180],
  "Analogous": [0, -30, 30],
  "Triadic": [0, 120, 240],
  "Split-Complementary": [0, 150, 210],
  "Tetradic": [0, 60, 180, 240],
  "Square": [0, 90, 180, 270],
};
const ROLE_NAMES = ["Primary (≈60%)", "Secondary (≈30%)", "Accent (≈10%)", "Accent 2", "Spot colour"];
let wheel = { h: 8, s: 80, l: 45, harmony: "Split-Complementary" };

const canvas = $("#wheel");
const ctx = canvas.getContext("2d");
const W = canvas.width, R = W / 2;

function drawWheelBase() {
  const img = ctx.createImageData(W, W);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x - R, dy = y - R;
      const dist = Math.hypot(dx, dy);
      if (dist > R) continue;
      const hue = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
      const sat = Math.min(100, (dist / R) * 100);
      const [r, g, b] = hslToRgb(hue, sat, wheel.l);
      const i = (y * W + x) * 4;
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b;
      img.data[i + 3] = dist > R - 1.5 ? 255 * Math.max(0, R - dist) : 255;
    }
  }
  ctx.clearRect(0, 0, W, W);
  ctx.putImageData(img, 0, 0);
}
function hueSatToXY(h, s) {
  const a = ((h - 90) * Math.PI) / 180;
  const d = (s / 100) * R;
  return [R + Math.cos(a) * d, R + Math.sin(a) * d];
}
function currentScheme() {
  return HARMONIES[wheel.harmony].map((off, i) => ({
    role: ROLE_NAMES[Math.min(i, ROLE_NAMES.length - 1)],
    h: (wheel.h + off + 360) % 360,
    s: wheel.s,
    l: wheel.l,
    hex: hslToHex(wheel.h + off, wheel.s, wheel.l),
  }));
}
function renderWheel() {
  drawWheelBase();
  const scheme = currentScheme();
  scheme.forEach((c, i) => {
    const [x, y] = hueSatToXY(c.h, c.s);
    ctx.beginPath();
    ctx.arc(x, y, i === 0 ? 11 : 8, 0, Math.PI * 2);
    ctx.fillStyle = c.hex;
    ctx.fill();
    ctx.lineWidth = i === 0 ? 3.5 : 2.5;
    ctx.strokeStyle = "#fff";
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(0,0,0,.55)";
    ctx.stroke();
  });

  const out = $("#schemeOut");
  out.innerHTML = "";
  for (const c of scheme) {
    const matches = nearestPaints(c.hex, { ownedOnly: true, count: 2 });
    const anyMatch = nearestPaints(c.hex, { ownedOnly: false, count: 1 })[0];
    const matchHtml = matches.length
      ? "Your paints: " + matches.map((m) =>
          `<span class="dot" style="background:${m.p.h}"></span><b>${esc(m.p.n)}</b> <span>(${esc(m.p.b)})</span>`
        ).join(" · ")
      : anyMatch
        ? `Closest in database: <span class="dot" style="background:${anyMatch.p.h}"></span><b>${esc(anyMatch.p.n)}</b> (${esc(anyMatch.p.b)}) — not in your rack yet`
        : "";
    const row = document.createElement("div");
    row.className = "schemerow";
    row.innerHTML = `
      <span class="big" style="background:${c.hex}"></span>
      <span>
        <span class="role">${esc(c.role)}</span> <span class="hx">${c.hex}</span><br>
        <span class="match">${matchHtml}</span>
      </span>`;
    out.appendChild(row);
  }
}
function pickFromEvent(e) {
  const rect = canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / rect.width) * W;
  const y = ((e.clientY - rect.top) / rect.height) * W;
  const dx = x - R, dy = y - R;
  const dist = Math.hypot(dx, dy);
  if (dist > R + 6) return;
  wheel.h = ((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360;
  wheel.s = Math.round(Math.min(100, (dist / R) * 100));
  renderWheel();
}
let dragging = false;
canvas.addEventListener("pointerdown", (e) => { dragging = true; canvas.setPointerCapture(e.pointerId); pickFromEvent(e); });
canvas.addEventListener("pointermove", (e) => dragging && pickFromEvent(e));
canvas.addEventListener("pointerup", () => (dragging = false));

$("#lightness").addEventListener("input", (e) => {
  wheel.l = +e.target.value;
  renderWheel();
});
const harmPick = $("#harmPick");
Object.keys(HARMONIES).forEach((name) => {
  const btn = document.createElement("button");
  btn.textContent = name;
  if (name === wheel.harmony) btn.classList.add("on");
  btn.addEventListener("click", () => {
    wheel.harmony = name;
    $$("button", harmPick).forEach((x) => x.classList.toggle("on", x === btn));
    renderWheel();
  });
  harmPick.appendChild(btn);
});
$("#randomBase").addEventListener("click", () => {
  wheel.h = Math.floor(Math.random() * 360);
  wheel.s = 55 + Math.floor(Math.random() * 45);
  renderWheel();
});
$("#saveScheme").addEventListener("click", () => {
  const name = prompt("Name this scheme (e.g. the army it's for):",
    wheel.harmony + " scheme");
  if (!name) return;
  schemes.push({
    id: uid(), name, src: "Colour wheel · " + wheel.harmony,
    colours: currentScheme().map((c) => c.hex),
  });
  save(LS.schemes, schemes);
  renderSchemes();
});

function renderSchemes() {
  const box = $("#savedList");
  box.innerHTML = schemes.length ? "" :
    `<div class="empty">No saved schemes yet — build one on the wheel or draw from the deck.</div>`;
  for (const s of schemes) {
    const el = document.createElement("div");
    el.className = "saved";
    el.innerHTML = `
      <span class="chips">${s.colours.map((h) =>
        `<span class="chip" style="background:${h}" title="${h}"></span>`).join("")}</span>
      <span><span class="nm">${esc(s.name)}</span><br><span class="m">${esc(s.src)}</span></span>
      <span class="grow"></span>
      <button class="btn small ghost">✕</button>`;
    el.querySelector("button").addEventListener("click", () => {
      schemes = schemes.filter((x) => x.id !== s.id);
      save(LS.schemes, schemes);
      renderSchemes();
    });
    box.appendChild(el);
  }
}

// ───────────────────────── deck of many colours ─────────────────────────
const DECK = [
  { n: "Blood Crimson", h: "#8e1620", fl: "For the Blood God, or just a nice cloak." },
  { n: "Scarlet", h: "#c22030", fl: "Loud, proud, and impossible to hide on the table." },
  { n: "Ember Orange", h: "#e05a1c", fl: "OSL practice incoming." },
  { n: "Rust", h: "#9a4a20", fl: "Every Ork vehicle's true colour." },
  { n: "Amber", h: "#e89020", fl: "Warm like lamplight on power armour." },
  { n: "Sunburst Yellow", h: "#f2c318", fl: "Yes, yellow over black. You can do this." },
  { n: "Ochre", h: "#b98a34", fl: "The desert claims all." },
  { n: "Toxic Chartreuse", h: "#9ab818", fl: "Nurgle sends his regards." },
  { n: "Goblin Green", h: "#4a9a3c", fl: "A classic base rim colour returns for vengeance." },
  { n: "Forest Green", h: "#2c6a3a", fl: "Sons of the woods and stealthy cloaks." },
  { n: "Dark Emerald", h: "#0e5240", fl: "Rich, regal, slightly sinister." },
  { n: "Jade", h: "#2a9a7a", fl: "Carved idol of a forgotten god." },
  { n: "Verdigris", h: "#4aa294", fl: "Ancient bronze gone beautifully wrong." },
  { n: "Teal", h: "#0e7a8a", fl: "The thinking painter's blue." },
  { n: "Turquoise", h: "#20a8b8", fl: "Somewhere between sea and sorcery." },
  { n: "Ice Blue", h: "#8cc4dc", fl: "Cold as a Fenrisian winter." },
  { n: "Sky Blue", h: "#3a92cc", fl: "Optimistic. Suspiciously optimistic." },
  { n: "Cobalt", h: "#2456a8", fl: "The courage of a thousand chapters." },
  { n: "Ultramarine", h: "#1c3a8e", fl: "You know exactly whose colour this is." },
  { n: "Midnight Navy", h: "#16224c", fl: "We have such sights to show you. In the dark." },
  { n: "Indigo", h: "#3a2e7e", fl: "Twilight sorcery hour." },
  { n: "Royal Purple", h: "#5c2a86", fl: "Fit for an emperor's children. Ahem." },
  { n: "Amethyst", h: "#7c4aa4", fl: "Gemstone glow, warp-adjacent." },
  { n: "Magenta", h: "#b02470", fl: "Bold choice. The deck respects bold." },
  { n: "Dusky Rose", h: "#c66a86", fl: "Softness on a battlefield." },
  { n: "Hot Pink", h: "#e0468c", fl: "Slaanesh approved, tournament legal." },
  { n: "Crimson Wine", h: "#5e1428", fl: "Aged in a Bloodthirster's cellar." },
  { n: "Umber Brown", h: "#5a3a22", fl: "Mud, leather, and honest work." },
  { n: "Tan Leather", h: "#a87848", fl: "Straps, satchels and scabbards." },
  { n: "Bone", h: "#d8c898", fl: "The Legions of the dead approve." },
  { n: "Cream", h: "#ece0c4", fl: "Clean robes that will not stay clean." },
  { n: "Ash Grey", h: "#9aa0a0", fl: "The colour of sensible basing." },
  { n: "Storm Grey", h: "#5a6672", fl: "Overcast skies over Cadia." },
  { n: "Charcoal", h: "#2e3032", fl: "Almost black. Blacker than black is next." },
  { n: "Jet Black", h: "#1a1a1c", fl: "Ravens, guardsmen, and undercoats." },
  { n: "Pure White", h: "#f4f4f0", fl: "Godspeed, brave painter." },
  { n: "Antique Gold", h: "#c09a40", fl: "Metallic! Trim every edge. Every. Edge.", metal: true },
  { n: "Cold Silver", h: "#c2c8cc", fl: "Metallic! Blades, bolters, bare steel.", metal: true },
  { n: "Old Copper", h: "#a2643a", fl: "Metallic! Pipes and mechanicus bits.", metal: true },
  { n: "Wildcard", h: null, fl: "Painter's choice — any colour you dare.", wild: true },
];
let currentDraw = []; // [{card, locked}]

function drawDeck() {
  const n = +$("#drawCount").value;
  const inPlay = new Set(currentDraw.filter((d) => d.locked).map((d) => d.card.n));
  const pool = DECK.filter((c) => !inPlay.has(c.n));
  const next = [];
  for (let i = 0; i < n; i++) {
    const prev = currentDraw[i];
    if (prev?.locked) { next.push(prev); continue; }
    const pick = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
    next.push({ card: pick, locked: false });
  }
  currentDraw = next.slice(0, n);
  renderDeck(true);
}

function renderDeck(animate = false) {
  const box = $("#cards");
  box.innerHTML = "";
  currentDraw.forEach((d, i) => {
    const c = d.card;
    const role = ROLE_NAMES[Math.min(i, ROLE_NAMES.length - 1)];
    const hex = c.h;
    const match = hex ? nearestPaints(hex, { ownedOnly: true, count: 1 })[0] : null;
    const fallback = hex && !match ? nearestPaints(hex, { ownedOnly: false, count: 1 })[0] : null;
    const slot = document.createElement("div");
    slot.className = "cardslot";
    slot.innerHTML = `
      <div class="card">
        <div class="face back"><div class="sig">✦</div><div class="ttl">Deck of Many Colours</div></div>
        <div class="face front">
          <div class="colour" style="background:${hex ??
            "conic-gradient(#c22030,#e89020,#f2c318,#4a9a3c,#20a8b8,#2456a8,#7c4aa4,#c22030)"}"></div>
          <div class="info">
            <div class="role">${esc(role)}</div>
            <div class="cn">${esc(c.n)}</div>
            <div class="fl">${esc(c.fl)}</div>
            ${match ? `<div class="mt">Reach for <b>${esc(match.p.n)}</b> (${esc(match.p.b)})</div>`
              : fallback ? `<div class="mt">Closest paint: <b>${esc(fallback.p.n)}</b> (${esc(fallback.p.b)})</div>`
              : ""}
          </div>
        </div>
      </div>
      <div class="lockrow"><button class="btn small ${d.locked ? "locked" : ""}">${d.locked ? "🔒 Locked" : "🔓 Lock"}</button></div>`;
    const cardEl = slot.querySelector(".card");
    if (animate && !d.locked) {
      setTimeout(() => cardEl.classList.add("flipped"), 120 + i * 220);
    } else {
      cardEl.classList.add("flipped");
    }
    cardEl.addEventListener("click", () => cardEl.classList.toggle("flipped"));
    slot.querySelector(".lockrow button").addEventListener("click", () => {
      d.locked = !d.locked;
      renderDeck(false);
    });
    box.appendChild(slot);
  });
  $("#deckActions").style.display = currentDraw.length ? "" : "none";
}
$("#drawBtn").addEventListener("click", drawDeck);
$("#saveDraw").addEventListener("click", () => {
  if (!currentDraw.length) return;
  const name = prompt("Name this scheme:", "Deck draw — " +
    currentDraw.map((d) => d.card.n).join(" / "));
  if (!name) return;
  schemes.push({
    id: uid(), name, src: "Deck of Many Colours",
    colours: currentDraw.map((d) => d.card.h || "#888888"),
  });
  save(LS.schemes, schemes);
  renderSchemes();
});

// ───────────────────────── import / export ─────────────────────────
$("#exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({
    minis, owned: [...owned], customPaints, schemes, exported: new Date().toISOString(),
  }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "hammertracker-backup.json";
  a.click();
  URL.revokeObjectURL(a.href);
});
$("#importBtn").addEventListener("click", () => $("#importFile").click());
$("#importFile").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!confirm("Replace current data with this backup?")) return;
    minis = data.minis ?? [];
    owned = new Set(data.owned ?? []);
    customPaints = data.customPaints ?? [];
    schemes = data.schemes ?? [];
    save(LS.minis, minis); save(LS.owned, [...owned]);
    save(LS.custom, customPaints); save(LS.schemes, schemes);
    renderCollection(); renderPaints(); renderWheel(); renderSchemes();
  } catch {
    alert("That file doesn't look like a HammerTracker backup.");
  }
  e.target.value = "";
});

// ───────────────────────── boot ─────────────────────────
renderCollection();
renderPaints();
renderWheel();
renderSchemes();
