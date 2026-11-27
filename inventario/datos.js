// Datos de ejemplo: catálogo, historial de ventas y estado inicial de la bodega.
// Todo es ficticio y se genera de forma determinista a partir de la fecha de hoy.

export const HOY = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; })();

export function sumarDias(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
export function iso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function deIso(s) { const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d); }
export function lunes(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return sumarDias(x, -((x.getDay() + 6) % 7)); }
export function diasEntre(a, b) { return Math.round((b - a) / 864e5); }

export const PROVEEDORES = {
  DSUR: "Droguería del Sur",
  LAND: "Laboratorio Andino",
  INSC: "Insumos Médicos Cautín",
  DPAC: "Dermocosmética Pacífico",
};

// Estacionalidad mensual (ene..dic) para el hemisferio sur
const INVIERNO = [0.6, 0.6, 0.8, 1.0, 1.4, 1.9, 2.1, 1.8, 1.2, 0.9, 0.7, 0.6];
export const PERFILES = {
  plano: Array(12).fill(1),
  invierno: INVIERNO,
  invierno_suave: INVIERNO.map(v => 1 + (v - 1) * 0.35),
  verano: [2.0, 1.8, 1.2, 0.7, 0.4, 0.3, 0.3, 0.4, 0.6, 0.9, 1.4, 1.9],
  alergia: [0.8, 0.7, 0.8, 0.8, 0.7, 0.6, 0.6, 0.9, 1.5, 1.9, 1.8, 1.1],
};

// codigo, nombre, categoría, ubicación, ventas base/semana, perfil, proveedor, días de reposición,
// costo, precio, múltiplo de compra, stock mínimo, semanas de cobertura inicial, extras
const C = (codigo, nombre, categoria, ubicacion, base, perfil, proveedor, lead, costo, precio, multiplo, min, cob, extra = {}) =>
  ({ codigo, nombre, categoria, ubicacion, base, perfil, proveedor, lead, costo, precio, multiplo, min, cob, ...extra });

export const CATALOGO = [
  C("FAR-0001", "Paracetamol 500 mg, 16 comprimidos", "Analgésicos", "A-01", 60, "invierno_suave", "DSUR", 4, 450, 1290, 24, 80, 1.6),
  C("FAR-0002", "Ibuprofeno 400 mg, 20 comprimidos", "Analgésicos", "A-02", 45, "plano", "DSUR", 4, 620, 1790, 20, 60, 3.5),
  C("FAR-0003", "Amoxicilina 500 mg, 21 cápsulas", "Antibióticos", "B-01", 18, "invierno_suave", "LAND", 7, 1850, 4990, 10, 25, 3, { lotes: [[20, 40], [430, 15]] }),
  C("FAR-0004", "Losartán 50 mg, 30 comprimidos", "Cardiovascular", "C-01", 35, "plano", "LAND", 7, 980, 3290, 10, 45, 4),
  C("FAR-0005", "Metformina 850 mg, 30 comprimidos", "Diabetes", "C-02", 30, "plano", "LAND", 7, 760, 2490, 10, 40, 0.9),
  C("FAR-0006", "Omeprazol 20 mg, 30 cápsulas", "Digestivo", "B-03", 28, "plano", "DSUR", 4, 690, 2290, 10, 35, 4, { conteo: -6 }),
  C("FAR-0007", "Atorvastatina 20 mg, 30 comprimidos", "Cardiovascular", "C-03", 22, "plano", "LAND", 7, 1150, 3990, 10, 30, 5),
  C("FAR-0008", "Enalapril 10 mg, 20 comprimidos", "Cardiovascular", "C-04", 20, "plano", "LAND", 7, 420, 1490, 10, 25, 4),
  C("FAR-0009", "Levotiroxina 100 mcg, 50 comprimidos", "Hormonas", "C-05", 14, "plano", "LAND", 10, 1680, 4590, 6, 18, 4),
  C("FAR-0010", "Sertralina 50 mg, 30 comprimidos", "Salud mental", "C-06", 12, "plano", "LAND", 10, 1390, 4290, 6, 15, 5),
  C("FAR-0011", "Salbutamol inhalador 100 mcg", "Respiratorio", "B-04", 16, "invierno_suave", "DSUR", 5, 2450, 6490, 6, 20, 0, { lotes: [] }),
  C("FAR-0012", "Loratadina 10 mg, 30 comprimidos", "Alergias", "A-05", 26, "alergia", "DSUR", 4, 510, 1990, 20, 30, 0.6),
  C("FAR-0013", "Cetirizina 10 mg, 20 comprimidos", "Alergias", "A-06", 18, "alergia", "DSUR", 4, 560, 2190, 20, 25, 3),
  C("FAR-0014", "Antigripal día y noche, 10 sobres", "Resfrío", "A-07", 40, "invierno", "DSUR", 4, 980, 3490, 20, 30, 0, { lotes: [[50, 220], [520, 40]] }),
  C("FAR-0015", "Jarabe para la tos dextrometorfano 120 ml", "Resfrío", "A-08", 12, "invierno", "DSUR", 5, 1450, 3990, 12, 15, 0, { lotes: [[60, 90], [490, 30]] }),
  C("FAR-0016", "Vitamina C 1 g, 10 efervescentes", "Vitaminas", "D-01", 22, "invierno_suave", "LAND", 7, 890, 2990, 12, 20, 0, { lotes: [[45, 60], [610, 30]] }),
  C("FAR-0017", "Sales de rehidratación oral, 4 sobres", "Digestivo", "B-05", 15, "verano", "DSUR", 4, 380, 1290, 24, 20, 1.2),
  C("FAR-0018", "Bloqueador solar FPS 50, 120 ml", "Dermatología", "D-03", 25, "verano", "DPAC", 10, 4200, 10990, 6, 25, 1),
  C("FAR-0019", "Repelente de insectos 120 ml", "Dermatología", "D-04", 10, "verano", "DPAC", 10, 2100, 5490, 6, 10, 5),
  C("FAR-0020", "Clotrimazol crema 1%, 20 g", "Dermatología", "D-05", 9, "plano", "LAND", 7, 720, 2490, 10, 10, 0, { lotes: [[-5, 6], [420, 30]] }),
  C("FAR-0021", "Diclofenaco gel 1%, 50 g", "Analgésicos", "A-03", 14, "plano", "DSUR", 4, 1300, 3790, 12, 15, 4),
  C("FAR-0022", "Alcohol gel 70%, 500 ml", "Insumos", "E-01", 20, "invierno_suave", "INSC", 3, 1450, 3290, 12, 20, 4),
  C("FAR-0023", "Mascarillas desechables, 50 unidades", "Insumos", "E-02", 12, "invierno", "INSC", 3, 2300, 5990, 10, 10, 5),
  C("FAR-0024", "Gasa estéril 10 x 10 cm, 10 unidades", "Insumos", "E-03", 16, "plano", "INSC", 3, 450, 1190, 50, 20, 4),
  C("FAR-0025", "Jeringa 3 ml con aguja", "Insumos", "E-04", 30, "plano", "INSC", 3, 110, 390, 100, 50, 5),
  C("FAR-0026", "Test de embarazo", "Insumos", "E-05", 8, "plano", "INSC", 5, 1100, 3490, 10, 8, 4),
  C("FAR-0027", "Termómetro digital", "Insumos", "E-06", 4, "plano", "INSC", 5, 2600, 6990, 6, 4, 6),
  C("FAR-0028", "Pañal adulto talla XL, 10 unidades", "Higiene", "E-07", 2, "plano", "INSC", 5, 5200, 11990, 4, 4, 0, { lotes: [[540, 26]], sinVentas: 11 }),
  C("FAR-0029", "Ácido fólico 1 mg, 30 comprimidos", "Vitaminas", "D-02", 10, "plano", "LAND", 7, 450, 1690, 10, 10, 4),
  C("FAR-0030", "Clorfenamina jarabe 100 ml", "Alergias", "A-09", 9, "invierno", "DSUR", 5, 980, 2790, 12, 8, 5),
];

// ---------- Aleatoriedad reproducible ----------
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function gauss(r) { return Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()); }

export const SEMANAS_HISTORIA = 116;
const mesDeSemana = (lun) => sumarDias(lun, 3).getMonth();

// Ventas semanales completas (lunes a domingo) hasta la semana pasada
export function historialGenerado(p) {
  const r = mulberry32(hash(p.codigo));
  const tendencia = -0.08 + r() * 0.3;
  const perfil = PERFILES[p.perfil] || PERFILES.plano;
  const inicio = sumarDias(lunes(HOY), -7 * SEMANAS_HISTORIA);
  const out = [];
  for (let i = 0; i < SEMANAS_HISTORIA; i++) {
    const semana = sumarDias(inicio, 7 * i);
    let y = p.base * perfil[mesDeSemana(semana)] * (1 + tendencia * (i / SEMANAS_HISTORIA)) * (1 + 0.17 * gauss(r));
    if (p.sinVentas && i >= SEMANAS_HISTORIA - p.sinVentas) y = 0;
    out.push({ semana: iso(semana), y: Math.max(0, Math.round(y)) });
  }
  return out;
}

function codigoLote(r) { return "L" + String(HOY.getFullYear()).slice(2) + String(1000 + Math.floor(r() * 8999)); }

export function estadoInicial() {
  const productos = [], lotes = [], movimientos = [], pedidos = [], ajustes = [];
  let n = 1;
  const id = (pre) => `${pre}${n++}`;
  const mesHoy = HOY.getMonth();

  for (const c of CATALOGO) {
    const { lotes: lotesFijos, cob, conteo, ...p } = c;
    productos.push(p);
    const r = mulberry32(hash(p.codigo + "lotes"));
    if (lotesFijos) {
      for (const [dias, qty] of lotesFijos) lotes.push({ id: id("l"), codigo: p.codigo, lote: codigoLote(r), vence: iso(sumarDias(HOY, dias)), cantidad: qty });
    } else {
      const total = Math.round(p.base * (PERFILES[p.perfil] || PERFILES.plano)[mesHoy] * cob);
      const a = Math.round(total * 0.7), b = total - a;
      if (a > 0) lotes.push({ id: id("l"), codigo: p.codigo, lote: codigoLote(r), vence: iso(sumarDias(HOY, 240 + Math.floor(r() * 480))), cantidad: a });
      if (b > 0) lotes.push({ id: id("l"), codigo: p.codigo, lote: codigoLote(r), vence: iso(sumarDias(HOY, 130 + Math.floor(r() * 240))), cantidad: b });
    }
    if (conteo) {
      const stock = lotes.filter(l => l.codigo === p.codigo).reduce((s, l) => s + l.cantidad, 0);
      ajustes.push({ id: id("a"), codigo: p.codigo, delta: conteo, origen: "conteo", sistema: stock, contado: stock + conteo,
        motivo: "Conteo físico en bodega", fecha: iso(sumarDias(HOY, -2)), rol: "auxiliar", estado: "pendiente" });
    }
  }

  // Pedidos ya enviados que aún no llegan
  pedidos.push({ id: id("p"), proveedor: "DSUR", estado: "enviado", creado: iso(sumarDias(HOY, -2)), enviado: iso(sumarDias(HOY, -2)),
    esperado: iso(sumarDias(HOY, 2)), items: [{ codigo: "FAR-0001", cantidad: 240 }, { codigo: "FAR-0021", cantidad: 24 }] });

  // Historial de pedidos recibidos (para medir cumplimiento)
  const r = mulberry32(hash("pedidos"));
  const provs = Object.keys(PROVEEDORES);
  for (let i = 0; i < 16; i++) {
    const enviado = sumarDias(HOY, -100 + i * 6 + Math.floor(r() * 3));
    const prov = provs[i % provs.length];
    const lead = { DSUR: 4, LAND: 7, INSC: 3, DPAC: 10 }[prov];
    const atraso = r() < 0.15 ? 2 + Math.floor(r() * 3) : 0;
    const items = CATALOGO.filter(c => c.proveedor === prov).sort(() => r() - 0.5).slice(0, 2 + Math.floor(r() * 3))
      .map(c => ({ codigo: c.codigo, cantidad: c.multiplo * (1 + Math.floor(r() * 4)) }));
    pedidos.push({ id: id("p"), proveedor: prov, estado: "recibido", creado: iso(enviado), enviado: iso(enviado),
      esperado: iso(sumarDias(enviado, lead)), recibido: iso(sumarDias(enviado, lead + atraso)), items });
  }

  // Mermas por vencimiento de los últimos 6 meses
  for (let m = 6; m >= 1; m--) {
    const veces = 2 + Math.floor(r() * 3);
    for (let k = 0; k < veces; k++) {
      const c = CATALOGO[Math.floor(r() * CATALOGO.length)];
      const fecha = sumarDias(HOY, -m * 30 + Math.floor(r() * 28));
      movimientos.push({ id: id("m"), fecha: iso(fecha), codigo: c.codigo, tipo: "merma", cantidad: 2 + Math.floor(r() * 14),
        lote: codigoLote(r), nota: "Vencido, dado de baja", rol: "supervisor" });
    }
  }
  // Movimientos de los últimos días (ya reflejados en el stock y en el historial)
  const recientes = [["FAR-0001", "venta", 14], ["FAR-0004", "venta", 6], ["FAR-0012", "venta", 9], ["FAR-0024", "ingreso", 50],
    ["FAR-0018", "venta", 7], ["FAR-0002", "venta", 11], ["FAR-0013", "devolucion_cliente", 1], ["FAR-0007", "venta", 4], ["FAR-0005", "venta", 8]];
  recientes.forEach(([codigo, tipo, cantidad], i) => {
    const l = lotes.find(x => x.codigo === codigo);
    movimientos.push({ id: id("m"), fecha: iso(sumarDias(HOY, -Math.floor(i / 3))), cuando: new Date(sumarDias(HOY, -Math.floor(i / 3)).getTime() + (17 - i) * 36e5).toISOString(),
      codigo, tipo, cantidad, lote: l?.lote, nota: tipo === "ingreso" ? "Pedido a Insumos Médicos Cautín" : "", rol: i % 2 ? "auxiliar" : "supervisor", historico: true });
  });
  movimientos.sort((a, b) => a.fecha.localeCompare(b.fecha));

  return { version: 1, creado: iso(HOY), rol: "supervisor", productos, lotes, movimientos, pedidos, ajustes,
    decisiones: [], pospuestos: {}, historialImportado: {}, sec: n };
}
