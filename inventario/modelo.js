// Análisis: pronóstico de demanda, alertas y sugerencias de abastecimiento.
import { HOY, iso, deIso, lunes, sumarDias, diasEntre, historialGenerado, CATALOGO } from "./datos.js";

const REVISION = 7;      // días entre revisiones de pedido
const Z = 1.65;          // nivel de servicio ~95 %
const HORIZONTE = 8;     // semanas a proyectar
const mes = (s) => sumarDias(deIso(s), 3).getMonth();
const media = (a) => a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0;

// ---------- Serie semanal ----------
const cacheHist = new Map();
export function serieSemanal(S, codigo) {
  const base = S.historialImportado?.[codigo]
    ?? (CATALOGO.some(c => c.codigo === codigo) ? (cacheHist.get(codigo) ?? cacheHist.set(codigo, historialGenerado(S.productos.find(p => p.codigo === codigo))).get(codigo)) : []);
  const mapa = new Map(base.map(p => [p.semana, p.y]));
  // Ventas registradas en el sistema (solo semanas completas)
  const actual = iso(lunes(HOY));
  for (const m of S.movimientos) {
    if (m.codigo !== codigo || m.tipo !== "venta" || m.historico) continue;
    const sem = iso(lunes(deIso(m.fecha)));
    if (sem >= actual) continue;
    mapa.set(sem, (mapa.get(sem) || 0) + m.cantidad);
  }
  return [...mapa].sort((a, b) => a[0].localeCompare(b[0])).map(([semana, y]) => ({ semana, y }));
}

// ---------- Pronóstico: estacionalidad mensual + nivel y tendencia amortiguada (Holt) ----------
export function pronosticar(serie) {
  const n = serie.length;
  const sigLunes = iso(lunes(HOY));
  const futuroVacio = (v, sigma = 0) => Array.from({ length: HORIZONTE }, (_, k) => {
    const semana = iso(sumarDias(deIso(sigLunes), 7 * k));
    return { semana, y: v, lo: Math.max(0, v - 1.28 * sigma), hi: v + 1.28 * sigma };
  });
  const ys = serie.map(p => p.y);
  const total = ys.reduce((s, v) => s + v, 0);
  if (n < 6 || total === 0) {
    const v = n ? media(ys) : 0;
    return { sinHistorial: n < 6, ajuste: ys.map(() => null), futuro: futuroVacio(v), sigma: 0, error: null,
      demSemana: v, demDia: v / 7, sigmaDia: 0, ultimas4: media(ys.slice(-4)), estacional: Array(12).fill(1), semanas: n };
  }

  const ms = serie.map(p => mes(p.semana));
  const global = media(ys);
  let idx = Array.from({ length: 12 }, (_, m) => {
    const v = ys.filter((_, i) => ms[i] === m);
    return v.length ? 1 + 0.85 * (media(v) / global - 1) : 1;
  });
  idx = idx.map((v, m) => Math.max(0.15, (idx[(m + 11) % 12] + 2 * v + idx[(m + 1) % 12]) / 4));

  const a = 0.35, b = 0.08, phi = 0.9;
  const d = ys.map((y, i) => y / idx[ms[i]]);
  let L = media(d.slice(0, 4)), T = 0;
  const ajuste = [];
  for (let t = 0; t < n; t++) {
    ajuste.push(Math.max(0, (L + phi * T) * idx[ms[t]]));
    const Lp = L;
    L = a * d[t] + (1 - a) * (Lp + phi * T);
    T = b * (L - Lp) + (1 - b) * phi * T;
  }
  const desde = Math.max(4, n - 26);
  const err = ys.slice(desde).map((y, i) => y - ajuste[desde + i]);
  const sigma = Math.sqrt(media(err.map(e => e * e)));
  const ult = Math.max(4, n - 12);
  const sumY = ys.slice(ult).reduce((s, v) => s + v, 0);
  const error = sumY > 0 ? ys.slice(ult).reduce((s, y, i) => s + Math.abs(y - ajuste[ult + i]), 0) / sumY : null;

  let amort = 0;
  const futuro = [];
  for (let k = 1; k <= HORIZONTE; k++) {
    amort += phi ** k;
    const semana = iso(sumarDias(deIso(sigLunes), 7 * (k - 1)));
    const y = Math.max(0, (L + amort * T) * idx[mes(semana)]);
    const banda = 1.28 * sigma * Math.sqrt(1 + 0.2 * (k - 1));
    futuro.push({ semana, y, lo: Math.max(0, y - banda), hi: y + banda });
  }
  const demSemana = media(futuro.slice(0, 4).map(f => f.y));
  return { ajuste, futuro, sigma, error, demSemana, demDia: demSemana / 7, sigmaDia: sigma / Math.sqrt(7),
    ultimas4: media(ys.slice(-4)), estacional: idx, semanas: n };
}

// ---------- Estado por producto ----------
export function analizar(S) {
  const pendientes = new Map();
  for (const p of S.pedidos) if (p.estado === "borrador" || p.estado === "enviado")
    for (const it of p.items) pendientes.set(it.codigo, (pendientes.get(it.codigo) || 0) + it.cantidad);

  return S.productos.map(p => {
    const lotes = S.lotes.filter(l => l.codigo === p.codigo && l.cantidad > 0).sort((a, b) => a.vence.localeCompare(b.vence));
    const vencidos = lotes.filter(l => deIso(l.vence) < HOY);
    const vigentes = lotes.filter(l => deIso(l.vence) >= HOY);
    const stock = lotes.reduce((s, l) => s + l.cantidad, 0);
    const util = vigentes.reduce((s, l) => s + l.cantidad, 0);
    const serie = serieSemanal(S, p.codigo);
    const f = pronosticar(serie);
    const demDia = f.sinHistorial ? Math.max(f.demDia, p.min / 14) : f.demDia;
    const cobertura = demDia > 0.02 ? util / demDia : Infinity;
    const pendiente = pendientes.get(p.codigo) || 0;
    const horizonte = p.lead + REVISION;
    const objetivo = Math.max(p.min, demDia * horizonte + Z * f.sigmaDia * Math.sqrt(horizonte));
    const falta = objetivo - util - pendiente;
    const sugerido = falta > 0 ? Math.ceil(falta / p.multiplo) * p.multiplo : 0;
    let prioridad = "normal";
    if (util === 0 || cobertura < p.lead) prioridad = "urgente";
    else if (cobertura < horizonte || util <= p.min) prioridad = "pronto";

    let semanasSinVenta = 0;
    for (let i = serie.length - 1; i >= 0 && serie[i].y === 0; i--) semanasSinVenta++;

    // Riesgo de vencimiento con salida FEFO (primero vence, primero sale)
    let antes = 0;
    const riesgo = vigentes.map(l => {
      const dias = diasEntre(HOY, deIso(l.vence));
      const vendible = Math.max(0, demDia * dias - antes);
      antes += l.cantidad;
      const sobra = Math.max(0, Math.round(l.cantidad - vendible));
      return { ...l, dias, vendible: Math.round(Math.min(vendible, l.cantidad)), sobra, valor: sobra * p.costo };
    }).filter(l => l.dias <= 90);

    return { p, lotes, vencidos, stock, util, serie, f, demDia, cobertura, pendiente, objetivo, sugerido, prioridad,
      semanasSinVenta, riesgo, cambio: f.ultimas4 > 0 ? f.demSemana / f.ultimas4 - 1 : null };
  });
}

// ---------- Alertas ----------
export const TIPOS_ALERTA = {
  quiebre: "Sin stock",
  critico: "Bajo el mínimo",
  quiebre_probable: "Quiebre probable",
  vencido: "Vencido",
  por_vencer: "Próximo a vencer",
  tendencia: "Demanda al alza",
  baja_rotacion: "Baja rotación",
  discrepancia: "Diferencia en conteo",
};

const u = (n) => Math.round(n).toLocaleString("es-CL");
const pesos = (n) => "$" + Math.round(n).toLocaleString("es-CL");
const fecha = (s) => deIso(s).toLocaleDateString("es-CL", { day: "numeric", month: "short" });
export const dias = (c) => !isFinite(c) ? "sin ventas" : c < 1 ? "menos de 1 día" : `${Math.floor(c)} ${Math.floor(c) === 1 ? "día" : "días"}`;

export function alertas(S, A) {
  const out = [];
  const add = (a) => out.push(a);
  for (const x of A) {
    const { p } = x;
    const camino = x.pendiente ? ` Hay ${u(x.pendiente)} en camino.` : " No hay pedido en camino.";
    if (x.util === 0) add({ tipo: "quiebre", nivel: "alta", codigo: p.codigo,
      titulo: `${p.nombre} sin stock`, detalle: `Se venden unas ${u(x.f.demSemana)} por semana.${camino}`, revisar: !!x.sugerido });
    else if (x.util <= p.min) add({ tipo: "critico", nivel: "alta", codigo: p.codigo,
      titulo: `${p.nombre} bajo el mínimo`, detalle: `Quedan ${u(x.util)} (mínimo ${u(p.min)}). Alcanza para ${dias(x.cobertura)}.${camino}`, revisar: !!x.sugerido });
    else if (x.cobertura < p.lead + 2 && !x.pendiente) add({ tipo: "quiebre_probable", nivel: "media", codigo: p.codigo,
      titulo: `${p.nombre} podría quedar sin stock`, detalle: `Alcanza para ${dias(x.cobertura)} y el proveedor tarda ${p.lead} días.`, revisar: !!x.sugerido });

    for (const l of x.vencidos) add({ tipo: "vencido", nivel: "alta", codigo: p.codigo, lote: l.id,
      titulo: `Lote ${l.lote} de ${p.nombre} vencido`, detalle: `Venció el ${fecha(l.vence)}: ${u(l.cantidad)} unidades. Hay que retirarlo de la venta.`, revisar: !l.decision });
    for (const l of x.riesgo) {
      if (l.decision) continue;
      add({ tipo: "por_vencer", nivel: l.dias <= 30 || l.sobra > 0 ? "alta" : "media", codigo: p.codigo, lote: l.id,
        titulo: `Lote ${l.lote} de ${p.nombre} vence en ${l.dias} días`,
        detalle: l.sobra > 0 ? `Al ritmo actual se venderán unas ${u(l.vendible)} de ${u(l.cantidad)}. Podrían perderse ${u(l.sobra)} (${pesos(l.valor)}).`
          : `Son ${u(l.cantidad)} unidades y al ritmo actual alcanzan a venderse antes del ${fecha(l.vence)}.`, revisar: l.sobra > 0 });
    }
    if (x.cambio != null && x.cambio > 0.3 && x.cobertura < 35 && x.util > p.min) add({ tipo: "tendencia", nivel: "media", codigo: p.codigo,
      titulo: `Sube la demanda de ${p.nombre}`, detalle: `Se esperan unas ${u(x.f.demSemana * 4)} en las próximas 4 semanas, ${Math.round(x.cambio * 100)}% más que en las últimas 4.`, revisar: !!x.sugerido });
    if (x.stock > 0 && (x.semanasSinVenta >= 8 || x.cobertura > 180)) add({ tipo: "baja_rotacion", nivel: "media", codigo: p.codigo,
      titulo: `${p.nombre} casi no se vende`, detalle: x.semanasSinVenta >= 8 ? `${x.semanasSinVenta} semanas sin ventas con ${u(x.stock)} en bodega (${pesos(x.stock * p.costo)} inmovilizados).`
        : `El stock actual alcanza para ${dias(x.cobertura)}.` });
  }
  for (const a of S.ajustes) if (a.estado === "pendiente" && a.origen === "conteo") {
    const p = S.productos.find(p => p.codigo === a.codigo);
    add({ tipo: "discrepancia", nivel: Math.abs(a.delta) * p.costo > 20000 ? "alta" : "media", codigo: a.codigo,
      titulo: `Diferencia en el conteo de ${p.nombre}`, detalle: `El sistema dice ${u(a.sistema)} y en bodega se contaron ${u(a.contado)} (${a.delta > 0 ? "+" : ""}${a.delta}).`, revisar: true });
  }
  const orden = { alta: 0, media: 1 };
  return out.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
}

// ---------- Sugerencias para revisión humana ----------
export function sugerencias(S, A) {
  const hoy = iso(HOY);
  const pos = S.pospuestos || {};
  const rep = A.filter(x => x.sugerido > 0 && !(pos["rep-" + x.p.codigo] > hoy))
    .sort((a, b) => ({ urgente: 0, pronto: 1, normal: 2 }[a.prioridad] - { urgente: 0, pronto: 1, normal: 2 }[b.prioridad]) || a.cobertura - b.cobertura);
  const venc = [];
  for (const x of A) {
    for (const l of x.vencidos) if (!l.decision) venc.push({ x, l, vencido: true, dias: diasEntre(HOY, deIso(l.vence)), sobra: l.cantidad, valor: l.cantidad * x.p.costo });
    for (const l of x.riesgo) if (!l.decision && l.sobra > 0) venc.push({ x, l, vencido: false, dias: l.dias, sobra: l.sobra, valor: l.valor });
  }
  venc.sort((a, b) => a.dias - b.dias);
  const ajustes = S.ajustes.filter(a => a.estado === "pendiente");
  return { rep, venc, ajustes };
}
