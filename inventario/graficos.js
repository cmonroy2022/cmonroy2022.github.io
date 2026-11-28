// Gráficos SVG estilo panel oscuro con acentos neón.
const NEON = {
  rosa: ["#ff5c93", "#c2185b"],
  naranja: ["#ffb52e", "#f26b0a"],
  verde: ["#b8e43c", "#4f9a1c"],
  azul: ["#2ee6f5", "#1e6fe0"],
};
export const COLORES = ["rosa", "naranja", "verde", "azul"];
export const colorSolido = (c) => NEON[c][0];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const TXT = "#9aa1b5", RIEL = "#363b50", GRILLA = "#2e3346";
let gid = 0;
const r1 = (v) => Math.round(v * 10) / 10;
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const u = (n) => Math.round(n).toLocaleString("es-CL");
const deIso = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };

function defs(id) {
  return "<defs>" + Object.entries(NEON).map(([k, [a, b]]) =>
    `<linearGradient id="${id}-${k}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${b}"/><stop offset="1" stop-color="${a}"/></linearGradient>` +
    `<linearGradient id="${id}-${k}-h" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${b}"/><stop offset="1" stop-color="${a}"/></linearGradient>` +
    `<linearGradient id="${id}-${k}-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}" stop-opacity=".28"/><stop offset="1" stop-color="${a}" stop-opacity="0"/></linearGradient>`).join("") +
    `<filter id="${id}-brillo" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;
}
function escala(max) {
  if (max <= 0) return { max: 4, paso: 1 };
  const bruto = max / 4, p = 10 ** Math.floor(Math.log10(bruto)), m = bruto / p;
  const paso = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
  return { max: Math.ceil(max / paso) * paso, paso };
}

// Curva monótona (no se pasa de los puntos reales)
function suave(pts) {
  const n = pts.length;
  if (n < 3) return "M" + pts.map(p => p.map(r1).join(",")).join("L");
  const dx = [], m = [], t = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0] || 1e-6; m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i]; }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  let d = `M${r1(pts[0][0])},${r1(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3, [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    d += `C${r1(x0 + h)},${r1(y0 + t[i] * h)} ${r1(x1 - h)},${r1(y1 - t[i + 1] * h)} ${r1(x1)},${r1(y1)}`;
  }
  return d;
}

// Líneas: series [{nombre, color, hist:[{semana,y}], fut:[{semana,y,lo,hi}]}]
export function lineas({ series, titulo, W = 760, H = 280, area = false, banda = false }) {
  const id = "g" + ++gid;
  const m = { l: 44, r: 16, t: 18, b: 30 };
  const fechas = [...new Set(series.flatMap(s => [...s.hist, ...(s.fut || [])].map(p => p.semana)))].sort();
  const x0 = +deIso(fechas[0]), x1 = +deIso(fechas.at(-1));
  const X = (s) => m.l + ((+deIso(s) - x0) / (x1 - x0 || 1)) * (W - m.l - m.r);
  const top = Math.max(1, ...series.flatMap(s => [...s.hist.map(p => p.y), ...(s.fut || []).map(p => banda ? p.hi : p.y)]));
  const { max, paso } = escala(top * 1.05);
  const Y = (v) => H - m.b - (v / max) * (H - m.t - m.b);
  let out = `<svg class="grafico" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titulo)}">${defs(id)}`;
  for (let v = 0; v <= max + 1e-9; v += paso)
    out += `<line x1="${m.l}" x2="${W - m.r}" y1="${r1(Y(v))}" y2="${r1(Y(v))}" stroke="${GRILLA}" stroke-dasharray="${v ? "3 5" : "0"}"/><text x="${m.l - 10}" y="${r1(Y(v) + 4)}" text-anchor="end" fill="${TXT}">${u(v)}</text>`;
  let mesPrev = -1, xPrev = -99;
  for (const s of fechas) {
    const c = deIso(s); c.setDate(c.getDate() + 3);
    if (c.getMonth() === mesPrev) continue;
    mesPrev = c.getMonth();
    const x = X(s);
    if (x - xPrev < 40 || x > W - m.r - 10) continue;
    xPrev = x;
    out += `<text x="${r1(x)}" y="${H - 8}" text-anchor="middle" fill="${TXT}">${MESES[c.getMonth()]}${c.getMonth() === 0 ? " " + String(c.getFullYear()).slice(2) : ""}</text>`;
  }
  const hoy = series.find(s => s.fut?.length)?.fut[0].semana;
  if (hoy) { const xh = r1(X(hoy)); out += `<line x1="${xh}" x2="${xh}" y1="${m.t}" y2="${H - m.b}" stroke="#5a6078" stroke-dasharray="2 4"/><text x="${xh + 6}" y="${m.t + 8}" fill="${TXT}">Hoy</text>`; }
  for (const s of series) {
    const ph = s.hist.map(p => [X(p.semana), Y(p.y)]);
    if (banda && s.fut?.length) {
      const arriba = s.fut.map(p => `${r1(X(p.semana))},${r1(Y(p.hi))}`), abajo = [...s.fut].reverse().map(p => `${r1(X(p.semana))},${r1(Y(p.lo))}`);
      out += `<polygon points="${arriba.concat(abajo).join(" ")}" fill="${colorSolido(s.colorFut || s.color)}" opacity=".14"/>`;
    }
    if (area && ph.length) out += `<path d="${suave(ph)}L${r1(ph.at(-1)[0])},${H - m.b}L${r1(ph[0][0])},${H - m.b}Z" fill="url(#${id}-${s.color}-area)"/>`;
    out += `<path class="trazo" d="${suave(ph)}" fill="none" stroke="url(#${id}-${s.color}-h)" stroke-width="2.6" stroke-linecap="round" filter="url(#${id}-brillo)"/>`;
    if (s.fut?.length) {
      const pf = (ph.length ? [ph.at(-1)] : []).concat(s.fut.map(p => [X(p.semana), Y(p.y)]));
      out += `<path d="${suave(pf)}" fill="none" stroke="${colorSolido(s.colorFut || s.color)}" stroke-width="2.4" stroke-dasharray="6 6" stroke-linecap="round"/>`;
      const fin = pf.at(-1);
      out += `<circle cx="${r1(fin[0])}" cy="${r1(fin[1])}" r="4" fill="${colorSolido(s.colorFut || s.color)}"/>`;
    }
  }
  return out + "</svg>";
}

// Barras verticales dentro de un riel, como ecualizador de volumen
export function barrasRiel({ datos, titulo, formato = u, W = 420, H = 210, ejes = false }) {
  const id = "g" + ++gid;
  const m = { l: ejes ? 34 : 6, r: 6, t: 8, b: 40 };
  const top = Math.max(1, ...datos.map(d => d.v));
  const { max, paso } = ejes ? escala(top) : { max: top * 1.08, paso: 0 };
  const ancho = (W - m.l - m.r) / datos.length;
  const alto = H - m.t - m.b;
  let s = `<svg class="grafico" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titulo)}">${defs(id)}`;
  if (ejes) for (let v = 0; v <= max + 1e-9; v += paso) s += `<text x="${m.l - 8}" y="${r1(H - m.b - (v / max) * alto + 4)}" text-anchor="end" fill="${TXT}">${formato(v)}</text>`;
  datos.forEach((d, i) => {
    const w = Math.min(34, ancho * 0.62), x = r1(m.l + i * ancho + (ancho - w) / 2);
    const bh = r1(Math.max(2, (d.v / max) * alto));
    const color = d.color || (d.resaltar ? "naranja" : COLORES[i % 4]);
    s += `<rect x="${x}" y="${m.t}" width="${r1(w)}" height="${alto}" rx="3" fill="${RIEL}"/>`;
    s += `<rect class="sube" style="--i:${i}" x="${x}" y="${r1(H - m.b - bh)}" width="${r1(w)}" height="${bh}" rx="3" fill="url(#${id}-${color})"/>`;
    s += `<text x="${r1(x + w / 2)}" y="${H - m.b + 15}" text-anchor="middle" fill="${d.resaltar ? "#fff" : TXT}" style="font-size:11px;font-weight:${d.resaltar ? 700 : 500}">${esc(formato(d.v))}</text>`;
    s += `<text x="${r1(x + w / 2)}" y="${H - 6}" text-anchor="middle" fill="${d.resaltar ? "#fff" : TXT}">${esc(d.etq)}</text>`;
  });
  return s + "</svg>";
}

// Ecualizador: riel con relleno y manija naranja
export function ecualizador({ datos, titulo, W = 380, H = 200 }) {
  const id = "g" + ++gid;
  const m = { t: 8, b: 34 };
  const alto = H - m.t - m.b, ancho = W / datos.length;
  let s = `<svg class="grafico" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titulo)}">${defs(id)}`;
  datos.forEach((d, i) => {
    const cx = r1(i * ancho + ancho / 2), w = 14;
    const f = Math.max(0.04, Math.min(1, d.v / d.max)), y = r1(m.t + alto * (1 - f));
    s += `<title>${esc(d.titulo || d.etq)}</title>`;
    s += `<rect x="${r1(cx - w / 2)}" y="${m.t}" width="${w}" height="${alto}" rx="7" fill="none" stroke="#c2185b" stroke-opacity=".55" stroke-width="1.6"/>`;
    s += `<rect x="${r1(cx - w / 2 + 3)}" y="${y}" width="${w - 6}" height="${r1(m.t + alto - y - 3)}" rx="4" fill="url(#${id}-${d.color || "rosa"})"/>`;
    s += `<g transform="translate(${cx},${y})"><rect x="-9" y="-12" width="18" height="24" rx="3" fill="url(#${id}-naranja)"/>` +
      `<path d="M-4 -5h8M-4 0h8M-4 5h8" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></g>`;
    s += `<text x="${cx}" y="${H - 18}" text-anchor="middle" fill="#fff" style="font-size:11px;font-weight:600">${esc(d.valor)}</text>`;
    s += `<text x="${cx}" y="${H - 4}" text-anchor="middle" fill="${TXT}" style="font-size:10.5px">${esc(d.etq)}</text>`;
  });
  return s + "</svg>";
}

// Anillo de progreso con perilla
export function anillo({ valor, color, texto, etq, detalle }) {
  const id = "g" + ++gid;
  const v = Math.max(0, Math.min(1, valor ?? 0));
  const R = 46, C = 2 * Math.PI * R, ang = (v * 360 - 90) * Math.PI / 180;
  const kx = r1(60 + R * Math.cos(ang)), ky = r1(60 + R * Math.sin(ang));
  return `<figure class="anillo">
    <svg viewBox="0 0 120 120" role="img" aria-label="${esc(etq)}: ${esc(texto)}">${defs(id)}
      <linearGradient id="${id}-arco" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${NEON[color][1]}"/><stop offset="1" stop-color="${NEON[color][0]}"/></linearGradient>
      <circle cx="60" cy="60" r="57" fill="none" stroke="${RIEL}" stroke-width="1.5"/>
      <circle cx="60" cy="60" r="${R}" fill="none" stroke="${RIEL}" stroke-width="2"/>
      <circle cx="60" cy="60" r="35" fill="none" stroke="${RIEL}" stroke-width="1"/>
      <circle class="arco" cx="60" cy="60" r="${R}" fill="none" stroke="url(#${id}-arco)" stroke-width="8" stroke-linecap="round"
        stroke-dasharray="${r1(C * v)} ${r1(C)}" style="--largo:${r1(C * v)}" transform="rotate(-90 60 60)" filter="url(#${id}-brillo)"/>
      ${v > 0 ? `<circle cx="${kx}" cy="${ky}" r="8" fill="url(#${id}-${color})" stroke="#1e2232" stroke-width="2"/>` : ""}
      <text x="60" y="66" text-anchor="middle" fill="#fff" style="font-size:19px;font-weight:700">${esc(texto)}</text>
    </svg>
    <figcaption>${esc(etq)}${detalle ? `<small>${esc(detalle)}</small>` : ""}</figcaption>
  </figure>`;
}

// Barra horizontal de progreso
export function barraH({ etq, valor, texto, color = "naranja" }) {
  const v = Math.max(0, Math.min(1, valor ?? 0));
  const [a, b] = NEON[color];
  return `<div class="barra-h"><div class="barra-h-top"><span>${esc(etq)}</span><b>${esc(texto)}</b></div>
    <div class="riel" role="progressbar" aria-valuenow="${Math.round(v * 100)}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(etq)}"><i style="width:${r1(v * 100)}%;background:linear-gradient(90deg,${b},${a});box-shadow:0 0 10px ${a}66"></i></div></div>`;
}

// Fila de puntos (de 10)
export function puntos({ etq, n, total = 10, color, texto }) {
  const lleno = Math.min(total, n);
  return `<div class="puntos"><span class="puntos-etq">${esc(etq)}</span>
    <span class="puntos-fila" aria-hidden="true">${Array.from({ length: total }, (_, i) =>
      `<i style="${i < lleno ? `background:${NEON[color][0]};box-shadow:0 0 6px ${NEON[color][0]}aa` : ""}"></i>`).join("")}</span>
    <b>${esc(texto)}</b></div>`;
}

// Íconos de mosaico
export const ICONOS = {
  calendario: `<svg viewBox="0 0 40 40" fill="none" stroke-width="2.6"><rect x="6" y="9" width="28" height="25" rx="3"/><path d="M6 16h28M13 5v7M27 5v7"/><path d="M12 21h3M18.5 21h3M25 21h3M12 27h3M18.5 27h3M25 27h3" stroke-linecap="round"/></svg>`,
  reloj: `<svg viewBox="0 0 40 40" fill="none" stroke-width="2.8"><circle cx="20" cy="20" r="14"/><path d="M20 12v8l-4 4" stroke-linecap="round"/></svg>`,
  estrella: `<svg viewBox="0 0 40 40" fill="none" stroke-width="2.6" stroke-linejoin="round"><path d="M20 5l4.6 9.6 10.4 1.4-7.6 7.3 1.9 10.4L20 28.6l-9.3 5.1 1.9-10.4L5 16l10.4-1.4z"/></svg>`,
  barras: `<svg viewBox="0 0 40 40" fill="none" stroke-width="4" stroke-linecap="round"><path d="M9 33v-7M17 33V20M25 33V13M33 33V7"/></svg>`,
  caja: `<svg viewBox="0 0 40 40" fill="none" stroke-width="2.6" stroke-linejoin="round"><path d="M6 13l14-7 14 7v15l-14 7-14-7z"/><path d="M6 13l14 7 14-7M20 20v15"/></svg>`,
};
export function mosaico({ icono, color, valor, etq }) {
  return `<div class="mosaico" style="--c:${NEON[color][0]}"><span class="mosaico-icono" style="stroke:${NEON[color][0]}">${ICONOS[icono]}</span><b>${esc(valor)}</b><span>${esc(etq)}</span></div>`;
}
