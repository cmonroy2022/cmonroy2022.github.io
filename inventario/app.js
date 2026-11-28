import { HOY, iso, deIso, sumarDias, lunes, diasEntre, PROVEEDORES, estadoInicial } from "./datos.js";
import { analizar, alertas, sugerencias, TIPOS_ALERTA, dias } from "./modelo.js";
import { lineas, barrasRiel, ecualizador, anillo, barraH, puntos, mosaico, ICONOS, COLORES, colorSolido } from "./graficos.js";

const CLAVE = "inventario-farmacia-v1";
const XLSX_URL = "https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs";
const VISTAS = ["panel", "registro", "analisis", "alertas", "revision", "seguimiento"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

// ---------- Estado ----------
function cargar() {
  try { const t = localStorage.getItem(CLAVE); if (t) { const s = JSON.parse(t); if (s.version === 1) return s; } } catch {}
  return estadoInicial();
}
let S = cargar();
const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(S)); } catch {} };
let A = [], AL = [], SG = { rep: [], venc: [], ajustes: [] };
let vista = VISTAS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "panel";
const ui = { texto: "", categoria: "", estado: "", alerta: "todas", analisis: null };

// ---------- Utilidades ----------
const $ = (s, el = document) => el.querySelector(s);
const h = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const u = (n) => Math.round(n).toLocaleString("es-CL");
const pesos = (n) => "$" + Math.round(n).toLocaleString("es-CL");
const fecha = (s) => deIso(s).toLocaleDateString("es-CL", { day: "numeric", month: "short" });
const fechaLarga = (s) => deIso(s).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" });
const pl = (n, uno, varios) => `${u(n)} ${n === 1 ? uno : varios}`;
const nuevoId = (pre) => `${pre}${S.sec++}`;
const proveedor = (k) => PROVEEDORES[k] || k;
const prod = (codigo) => S.productos.find(p => p.codigo === codigo);
const ana = (codigo) => A.find(x => x.p.codigo === codigo);
const esSup = () => S.rol === "supervisor";
const ROL = { auxiliar: "Auxiliar de bodega", supervisor: "Supervisor" };
const TIPO_MOV = { venta: "Venta", ingreso: "Ingreso", devolucion_cliente: "Devolución de cliente", devolucion_proveedor: "Devolución a proveedor", merma: "Baja", ajuste: "Ajuste" };
const SIGNO = { venta: -1, ingreso: 1, devolucion_cliente: 1, devolucion_proveedor: -1, merma: -1 };

let tAviso;
function aviso(t) { const el = $("#aviso"); el.textContent = t; clearTimeout(tAviso); tAviso = setTimeout(() => (el.textContent = ""), 4200); }
function decidir(tipo, codigo, detalle, resultado) {
  S.decisiones.push({ id: nuevoId("d"), cuando: new Date().toISOString(), fecha: iso(HOY), rol: S.rol, tipo, codigo, detalle, resultado });
}
function codigoLote() { return "L" + String(HOY.getFullYear()).slice(2) + String(Math.floor(1000 + Math.random() * 8999)); }

// ---------- Operaciones de stock ----------
function quitar(codigo, cantidad, { loteId = null, soloVigentes = false } = {}) {
  let lotes = S.lotes.filter(l => l.codigo === codigo && l.cantidad > 0 && (!loteId || l.id === loteId))
    .sort((a, b) => a.vence.localeCompare(b.vence));
  if (soloVigentes) lotes = lotes.filter(l => deIso(l.vence) >= HOY);
  const disp = lotes.reduce((s, l) => s + l.cantidad, 0);
  if (cantidad > disp) throw new Error(disp ? `Solo hay ${u(disp)} disponibles${loteId ? " en ese lote" : ""}.` : "No hay stock disponible para descontar.");
  const usados = [];
  let resta = cantidad;
  for (const l of lotes) {
    if (!resta) break;
    const q = Math.min(resta, l.cantidad);
    l.cantidad -= q; resta -= q; usados.push(l.lote);
  }
  return usados.join(", ");
}
function agregar(codigo, cantidad, { loteId, lote, vence } = {}) {
  let l = loteId ? S.lotes.find(x => x.id === loteId) : lote ? S.lotes.find(x => x.codigo === codigo && x.lote === lote) : null;
  if (!l && !lote) l = S.lotes.filter(x => x.codigo === codigo && deIso(x.vence) >= HOY).sort((a, b) => b.vence.localeCompare(a.vence))[0];
  if (!l) { l = { id: nuevoId("l"), codigo, lote: lote || codigoLote(), vence: vence || iso(sumarDias(HOY, 365)), cantidad: 0 }; S.lotes.push(l); }
  l.cantidad += cantidad;
  return l.lote;
}
function movimiento(m) {
  S.movimientos.push({ id: nuevoId("m"), fecha: iso(HOY), cuando: new Date().toISOString(), rol: S.rol, ...m });
}
function aplicarAjuste(codigo, delta, nota) {
  const lote = delta < 0 ? quitar(codigo, -delta) : agregar(codigo, delta);
  movimiento({ codigo, tipo: "ajuste", cantidad: delta, lote, nota });
}

// ---------- Render general ----------
function render() {
  A = analizar(S); AL = alertas(S, A); SG = sugerencias(S, A);
  $("#fecha").textContent = HOY.toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" });
  for (const b of document.querySelectorAll("[data-rol]")) b.setAttribute("aria-pressed", b.dataset.rol === S.rol);
  renderTitular();
  const nAl = AL.length, nRev = SG.rep.length + SG.venc.length + SG.ajustes.length;
  $("#c-alertas").textContent = nAl || ""; $("#c-alertas").hidden = !nAl;
  $("#c-revision").textContent = nRev || ""; $("#c-revision").hidden = !nRev;
  for (const b of document.querySelectorAll(".paso")) b.dataset.vista === vista ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  $("#vista").innerHTML = { panel: vPanel, registro: vRegistro, analisis: vAnalisis, alertas: vAlertas, revision: vRevision, seguimiento: vSeguimiento }[vista]();
  if (vista === "registro") pintarTabla();
  const fl = $("#flujo"), act = $(".paso[aria-current]");
  if (act && fl.scrollWidth > fl.clientWidth) fl.scrollLeft += act.getBoundingClientRect().left - fl.getBoundingClientRect().left - 16;
}
function actualizar() { guardar(); render(); }

function renderTitular() {
  const sin = A.filter(x => x.util === 0).length;
  const bajo = A.filter(x => x.util > 0 && x.util <= x.p.min).length;
  const riesgo = SG.venc.reduce((s, v) => s + v.valor, 0);
  const partes = [];
  if (sin) partes.push(`<b class="rojo">${pl(sin, "producto sin stock", "productos sin stock")}</b>`);
  if (bajo) partes.push(`<b class="rojo">${u(bajo)} bajo el mínimo</b>`);
  if (riesgo) partes.push(`<b class="ambar">${pesos(riesgo)}</b> en riesgo de vencer`);
  $("#titular").innerHTML = partes.length
    ? `Hoy hay ${partes.length > 1 ? partes.slice(0, -1).join(", ") + " y " + partes.at(-1) : partes[0]}.`
    : "Hoy el inventario está al día: nada sin stock, nada bajo el mínimo.";
  const nRev = SG.rep.length + SG.venc.length + SG.ajustes.length;
  const semanas = Math.max(...A.map(x => x.f.semanas));
  $("#subtitular").textContent = `${nRev ? `${pl(nRev, "sugerencia espera", "sugerencias esperan")} revisión. ` : "No hay sugerencias pendientes. "}La predicción usa ${u(semanas)} semanas de ventas y se recalcula con cada movimiento.`;
}

function cambiarVista(v, extra) {
  if (!VISTAS.includes(v)) return;
  const hacer = () => { vista = v; if (extra) Object.assign(ui, extra); history.replaceState(null, "", "#" + v); render(); };
  if (document.startViewTransition && v !== vista) document.startViewTransition(hacer); else hacer();
  document.getElementById("flujo").scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

// ---------- Etiquetas de estado ----------
function etiquetas(x) {
  const t = [];
  if (x.util === 0) t.push(`<span class="tag rojo">Sin stock</span>`);
  else if (x.util <= x.p.min) t.push(`<span class="tag rojo-suave">Bajo el mínimo</span>`);
  else if (x.cobertura < x.p.lead + 2) t.push(`<span class="tag ambar">Reponer pronto</span>`);
  if (x.vencidos.length) t.push(`<span class="tag rojo-suave">Lote vencido</span>`);
  else if (x.riesgo.some(l => l.dias <= 90)) t.push(`<span class="tag ambar">Por vencer</span>`);
  if (x.stock > 0 && x.semanasSinVenta >= 8) t.push(`<span class="tag gris">Sin movimiento</span>`);
  if (x.pendiente) t.push(`<span class="tag azul">${u(x.pendiente)} en camino</span>`);
  return t.length ? t.join(" ") : `<span class="tag verde">Al día</span>`;
}
const atencion = (x) => x.util <= x.p.min || x.cobertura < x.p.lead + 2 || x.vencidos.length || x.riesgo.length || (x.stock > 0 && x.semanasSinVenta >= 8);

// =====================================================================
// 1. Registro: control digital de inventario
// =====================================================================
function vRegistro() {
  const cats = [...new Set(S.productos.map(p => p.categoria))].sort();
  const movs = [...S.movimientos].sort((a, b) => (b.cuando || b.fecha).localeCompare(a.cuando || a.fecha)).slice(0, 12);
  return `
  <div class="encabezado">
    <div><h2>Control de inventario</h2><p>Stock por producto y lote, ubicación en bodega y para cuántos días alcanza según la demanda estimada.</p></div>
    <div class="acciones">
      <button class="btn primario" data-accion="mov">Registrar movimiento</button>
      <button class="btn" data-accion="conteo">Conteo físico</button>
      <button class="btn" data-accion="importar">Importar Excel</button>
      <button class="btn" data-accion="exportar">Exportar Excel</button>
    </div>
  </div>
  <section class="hoja" aria-label="Productos">
      <div class="filtros">
        <label class="oculto" for="f-texto">Buscar producto</label>
        <input type="search" id="f-texto" placeholder="Buscar por nombre, código o ubicación" value="${h(ui.texto)}" autocomplete="off">
        <label class="oculto" for="f-cat">Categoría</label>
        <select id="f-cat"><option value="">Todas las categorías</option>${cats.map(c => `<option ${c === ui.categoria ? "selected" : ""}>${h(c)}</option>`).join("")}</select>
        <label class="oculto" for="f-estado">Estado</label>
        <select id="f-estado">
          ${[["", "Todos los estados"], ["atencion", "Requieren atención"], ["sin", "Sin stock"], ["bajo", "Bajo el mínimo"], ["vence", "Por vencer o vencidos"]]
            .map(([v, t]) => `<option value="${v}" ${v === ui.estado ? "selected" : ""}>${t}</option>`).join("")}
        </select>
      </div>
      <div class="tabla-env"><table>
        <thead><tr><th>Producto</th><th>Ubicación</th><th class="n">Stock</th><th class="n">Mínimo</th><th class="n">Alcanza para</th><th>Próximo vencimiento</th><th>Estado</th></tr></thead>
        <tbody id="tabla-prod"></tbody>
      </table></div>
  </section>
  <section class="hoja" aria-label="Últimos movimientos">
    <h3>Últimos movimientos</h3>
    <ul class="movs columnas">${movs.map(itemMov).join("") || `<li class="vacio">Aún no hay movimientos.</li>`}</ul>
  </section>`;
}
function itemMov(m) {
  const p = prod(m.codigo);
  const q = m.tipo === "ajuste" ? m.cantidad : (SIGNO[m.tipo] || 1) * m.cantidad;
  return `<li><span>${h(p?.nombre || m.codigo)}</span><span class="q ${q > 0 ? "mas" : "menos"}">${q > 0 ? "+" : "−"}${u(Math.abs(q))}</span>
    <small>${TIPO_MOV[m.tipo]}${m.lote ? `, lote ${h(m.lote)}` : ""}, ${fecha(m.fecha)}${m.rol ? `, ${ROL[m.rol]}` : ""}${m.nota ? `. ${h(m.nota)}` : ""}</small></li>`;
}
function pintarTabla() {
  const tb = $("#tabla-prod"); if (!tb) return;
  const q = ui.texto.trim().toLowerCase();
  const filas = A.filter(x => {
    if (ui.categoria && x.p.categoria !== ui.categoria) return false;
    if (q && !`${x.p.nombre} ${x.p.codigo} ${x.p.ubicacion}`.toLowerCase().includes(q)) return false;
    if (ui.estado === "sin") return x.util === 0;
    if (ui.estado === "bajo") return x.util > 0 && x.util <= x.p.min;
    if (ui.estado === "vence") return x.vencidos.length || x.riesgo.length;
    if (ui.estado === "atencion") return atencion(x);
    return true;
  });
  tb.innerHTML = filas.map(x => {
    const prox = x.lotes[0];
    const vence = prox ? `${fecha(prox.vence)}${deIso(prox.vence) < HOY ? " (vencido)" : ` <small style="color:var(--gris)">en ${diasEntre(HOY, deIso(prox.vence))} d</small>`}` : "—";
    return `<tr class="clic" data-producto="${x.p.codigo}" tabindex="0">
      <td><div class="prod">${h(x.p.nombre)}<small>${h(x.p.codigo)}, ${h(x.p.categoria)}</small></div></td>
      <td>${h(x.p.ubicacion)}</td>
      <td class="n"><b>${u(x.stock)}</b></td>
      <td class="n">${u(x.p.min)}</td>
      <td class="n">${dias(x.cobertura)}</td>
      <td>${vence}</td>
      <td>${etiquetas(x)}</td></tr>`;
  }).join("") || `<tr><td colspan="7" class="vacio">Ningún producto coincide con la búsqueda.</td></tr>`;
}

// =====================================================================
// 2. Análisis: predicción inteligente de demanda
// =====================================================================
function vAnalisis() {
  const orden = [...A].sort((a, b) => (b.cambio ?? -9) - (a.cambio ?? -9));
  if (!ui.analisis || !ana(ui.analisis)) ui.analisis = orden[0]?.p.codigo;
  const x = ana(ui.analisis);
  const lista = orden.map(o => {
    const c = o.cambio;
    const tag = c == null ? `<span class="tag gris">sin datos</span>` : `<span class="tag ${c > 0.1 ? "azul" : "gris"}">${c > 0 ? "+" : "−"}${Math.abs(Math.round(c * 100))}%</span>`;
    return `<li><button data-analisis="${o.p.codigo}" ${o.p.codigo === ui.analisis ? 'aria-current="true"' : ""}><span>${h(o.p.nombre)}</span>${tag}</button></li>`;
  }).join("");
  return `
  <div class="encabezado"><div><h2>Predicción de demanda</h2><p>Para cada producto se estima la venta de las próximas 8 semanas a partir del historial, la estacionalidad de cada mes y la tendencia reciente. La lista está ordenada por cuánto cambia la demanda que viene.</p></div></div>
  <div class="dos ancha">
    <section class="hoja" aria-label="Productos por cambio de demanda">
      <h3>Cambio próximas 4 semanas</h3>
      <p class="bajada">Contra las últimas 4 semanas reales.</p>
      <ul class="lista-prod">${lista}</ul>
    </section>
    <div>${x ? detalleAnalisis(x) : ""}</div>
  </div>`;
}
function detalleAnalisis(x) {
  const { p, f } = x;
  const hist = x.serie.slice(-52);
  const cambio = x.cambio == null ? "" : ` (${x.cambio >= 0 ? "+" : "−"}${Math.abs(Math.round(x.cambio * 100))}% contra las últimas 4)`;
  const texto = f.sinHistorial
    ? `Este producto no tiene historial suficiente. Mientras se acumulan ventas, la reposición se calcula con el stock mínimo (${u(p.min)}).`
    : `En las próximas 4 semanas se esperan unas ${u(f.demSemana * 4)} unidades${cambio}. Con ${u(x.util)} en stock${x.pendiente ? ` y ${u(x.pendiente)} en camino` : ""}, alcanza para ${dias(x.cobertura)} y el proveedor tarda ${p.lead} días.
      ${x.sugerido ? ` Por eso se sugiere pedir ${u(x.sugerido)} unidades.` : " No hace falta reponer por ahora."}`;
  return `
  <section class="hoja oscuro">
    <h3>${h(p.nombre)}</h3>
    <p class="bajada">Ventas semanales del último año y proyección de 8 semanas.</p>
    <div class="relleno" style="padding-bottom:6px">${lineas({ series: [{ color: "naranja", colorFut: "azul", hist, fut: f.futuro }], area: true, banda: true, titulo: `Ventas y pronóstico de ${p.nombre}` })}</div>
    <div class="leyenda"><span><i style="background:${colorSolido("naranja")}"></i>Ventas reales</span><span><i style="background:${colorSolido("azul")}"></i>Pronóstico</span><span><i style="background:${colorSolido("azul")};opacity:.3;height:10px"></i>Rango probable (80%)</span></div>
    <dl class="cifras" style="margin:0">
      <div><dt>Próximas 4 semanas</dt><dd>${u(f.demSemana * 4)} <small>unid.</small></dd></div>
      <div><dt>Últimas 4 semanas</dt><dd>${u(f.ultimas4 * 4)} <small>unid.</small></dd></div>
      <div><dt>Stock alcanza para</dt><dd>${dias(x.cobertura)}</dd></div>
      <div><dt>Error del modelo</dt><dd>${f.error == null ? "—" : Math.round(f.error * 100) + "%"} <small>últ. 12 sem.</small></dd></div>
    </dl>
    <p class="explica">${texto} ${x.sugerido ? `<button class="btn chico primario" data-ir="revision" style="margin-left:6px">Revisar sugerencia</button>` : ""}</p>
  </section>
  ${f.sinHistorial ? "" : `<section class="hoja oscuro">
    <h3>Estacionalidad aprendida</h3>
    <p class="bajada">Venta típica de cada mes respecto a una semana promedio (100 = normal). En naranja, el mes actual.</p>
    <div class="relleno">${barrasRiel({ datos: f.estacional.map((v, m) => ({ etq: MESES[m], v: v * 100, color: m === HOY.getMonth() ? "naranja" : "azul", resaltar: m === HOY.getMonth() })), titulo: "Estacionalidad mensual", W: 760, H: 200 })}</div>
  </section>`}
  <section class="hoja"><h3>Cómo se calcula</h3>
    <p class="bajada" style="margin-bottom:18px">El modelo separa cuánto se vende normalmente en cada mes (estacionalidad) del nivel y la tendencia de las últimas semanas, y combina ambos para proyectar. El rango probable sale de los errores que el modelo cometió en el último semestre. Con cada venta registrada, la estimación se ajusta sola. La reposición sugerida cubre la demanda esperada durante el tiempo de entrega más una semana, con un margen de seguridad para un 95% de disponibilidad.</p>
  </section>`;
}

// =====================================================================
// 3. Alertas inteligentes
// =====================================================================
function vAlertas() {
  const cuenta = {};
  for (const a of AL) cuenta[a.tipo] = (cuenta[a.tipo] || 0) + 1;
  if (ui.alerta !== "todas" && !cuenta[ui.alerta]) ui.alerta = "todas";
  const lista = AL.filter(a => ui.alerta === "todas" || a.tipo === ui.alerta);
  const chips = [`<button class="chip" data-filtro-alerta="todas" aria-pressed="${ui.alerta === "todas"}">Todas<b>${AL.length}</b></button>`]
    .concat(Object.keys(TIPOS_ALERTA).filter(t => cuenta[t]).map(t => `<button class="chip" data-filtro-alerta="${t}" aria-pressed="${ui.alerta === t}">${TIPOS_ALERTA[t]}<b>${cuenta[t]}</b></button>`));
  return `
  <div class="encabezado"><div><h2>Alertas</h2><p>Stock crítico, quiebres probables, vencimientos, baja rotación, cambios de demanda y diferencias de conteo. Primero lo más urgente.</p></div></div>
  <div class="chips" role="group" aria-label="Filtrar alertas">${chips.join("")}</div>
  <section class="hoja">
    <ul class="alertas">${lista.map(a => `
      <li class="alerta ${a.nivel}">
        <div><h3>${h(a.titulo)} <span class="tag ${a.nivel === "alta" ? "rojo-suave" : "ambar"}">${TIPOS_ALERTA[a.tipo]}</span></h3><p>${h(a.detalle)}</p></div>
        <div class="acciones">
          <button class="btn chico" data-producto="${a.codigo}">Ver producto</button>
          ${a.revisar ? `<button class="btn chico oscuro" data-ir="revision">Revisar</button>` : ""}
        </div>
      </li>`).join("") || `<li class="vacio">No hay alertas activas.</li>`}
    </ul>
  </section>`;
}

// =====================================================================
// 4. Revisión: sugerencias de abastecimiento y validación humana
// =====================================================================
function vRevision() {
  const prio = { urgente: `<span class="tag rojo">Urgente</span>`, pronto: `<span class="tag ambar">Esta semana</span>`, normal: `<span class="tag gris">Planificado</span>` };
  const urgentes = SG.rep.filter(x => x.prioridad === "urgente").length;
  const sup = esSup();
  const soloSup = sup ? "" : `disabled title="Lo autoriza un supervisor"`;
  return `
  <div class="encabezado"><div><h2>Revisión y validación</h2><p>El sistema propone; las personas deciden. Cada decisión queda registrada con fecha y rol.</p></div>
    ${urgentes ? `<div class="acciones"><button class="btn oscuro" data-accion="aprobar-urgentes">Aprobar las ${urgentes} urgentes</button></div>` : ""}</div>
  <p class="nota-rol">${sup ? "Como supervisor puedes aprobar todas las sugerencias, incluidos ajustes, bajas y devoluciones."
    : "Como auxiliar de bodega puedes aprobar reposiciones y priorizar ventas. Ajustes, bajas y devoluciones los autoriza un supervisor."}</p>

  <section class="hoja">
    <h3>Reposición sugerida</h3>
    <p class="bajada">Cubre la demanda estimada durante la entrega más una semana, con margen de seguridad. Puedes cambiar la cantidad antes de aprobar; lo aprobado pasa a un pedido en borrador.</p>
    <div class="tabla-env" style="margin-top:10px"><table>
      <thead><tr><th>Producto</th><th>Por qué</th><th>Prioridad</th><th class="n">Cantidad</th><th>Proveedor</th><th class="n"><span class="oculto">Decisión</span></th></tr></thead>
      <tbody>${SG.rep.map(x => `
        <tr>
          <td><div class="prod">${h(x.p.nombre)}<small>${h(x.p.codigo)}</small></div></td>
          <td class="motivo">Se estiman ${u(x.f.demSemana)} por semana. Hay ${u(x.util)}${x.pendiente ? ` y ${u(x.pendiente)} en camino` : ""}; alcanza para ${dias(x.cobertura)} y la entrega tarda ${x.p.lead} días.</td>
          <td>${prio[x.prioridad]}</td>
          <td class="n"><label class="oculto" for="q-${x.p.codigo}">Cantidad a pedir</label><input class="cant" type="number" id="q-${x.p.codigo}" min="1" step="${x.p.multiplo}" value="${x.sugerido}"><br><small style="color:var(--gris)">${pesos(x.sugerido * x.p.costo)}</small></td>
          <td>${h(proveedor(x.p.proveedor))}</td>
          <td><div class="decision"><button class="btn chico primario" data-aprobar="${x.p.codigo}">Aprobar</button><button class="btn chico" data-posponer="${x.p.codigo}">Posponer</button></div></td>
        </tr>`).join("") || `<tr><td colspan="6" class="vacio">No hay reposiciones pendientes: el stock cubre la demanda estimada.</td></tr>`}</tbody>
    </table></div>
  </section>

  <section class="hoja">
    <h3>Productos por vencer</h3>
    <p class="bajada">Lotes que, al ritmo de venta estimado, no alcanzarían a venderse antes de vencer, y lotes ya vencidos.</p>
    <div class="tabla-env" style="margin-top:10px"><table>
      <thead><tr><th>Producto y lote</th><th>Situación</th><th class="n">Valor en riesgo</th><th class="n"><span class="oculto">Decisión</span></th></tr></thead>
      <tbody>${SG.venc.map(v => `
        <tr>
          <td><div class="prod">${h(v.x.p.nombre)}<small>Lote ${h(v.l.lote)}, ubicación ${h(v.x.p.ubicacion)}</small></div></td>
          <td class="motivo">${v.vencido ? `<b style="color:var(--rojo)">Venció hace ${pl(-v.dias, "día", "días")}.</b> ${u(v.l.cantidad)} unidades deben salir de la venta.`
            : `Vence el ${fecha(v.l.vence)} (${v.dias} días). Se venderían unas ${u(v.l.vendible)} de ${u(v.l.cantidad)}; sobrarían ${u(v.sobra)}.`}</td>
          <td class="n"><b>${pesos(v.valor)}</b></td>
          <td><div class="decision">
            ${v.vencido ? "" : `<button class="btn chico primario" data-venc="priorizar" data-lote="${v.l.id}">Priorizar venta</button>`}
            <button class="btn chico" data-venc="devolver" data-lote="${v.l.id}" ${soloSup}>Devolver a proveedor</button>
            <button class="btn chico" data-venc="baja" data-lote="${v.l.id}" ${soloSup}>Dar de baja</button>
          </div></td>
        </tr>`).join("") || `<tr><td colspan="4" class="vacio">Ningún lote en riesgo de vencer.</td></tr>`}</tbody>
    </table></div>
  </section>

  <section class="hoja">
    <h3>Ajustes de inventario</h3>
    <p class="bajada">Diferencias de conteo físico y ajustes solicitados por bodega. Al aprobar, el stock del sistema se corrige.</p>
    <div class="tabla-env" style="margin-top:10px"><table>
      <thead><tr><th>Producto</th><th class="n">Diferencia</th><th>Origen</th><th class="n"><span class="oculto">Decisión</span></th></tr></thead>
      <tbody>${SG.ajustes.map(a => { const p = prod(a.codigo); return `
        <tr>
          <td><div class="prod">${h(p?.nombre)}<small>${h(a.codigo)}, ${h(p?.ubicacion)}</small></div></td>
          <td class="n"><b style="color:${a.delta < 0 ? "var(--rojo)" : "var(--verde)"}">${a.delta > 0 ? "+" : "−"}${u(Math.abs(a.delta))}</b><br><small style="color:var(--gris)">${pesos(Math.abs(a.delta) * (p?.costo || 0))}</small></td>
          <td class="motivo">${a.origen === "conteo" ? `Conteo físico del ${fecha(a.fecha)}: sistema ${u(a.sistema)}, contado ${u(a.contado)}.` : `${h(a.motivo || "Ajuste")}, ${fecha(a.fecha)}.`} Solicitado por ${ROL[a.rol]}.</td>
          <td><div class="decision"><button class="btn chico primario" data-ajuste="aprobar" data-id="${a.id}" ${soloSup}>Aprobar ajuste</button><button class="btn chico" data-ajuste="rechazar" data-id="${a.id}" ${soloSup}>Rechazar</button></div></td>
        </tr>`; }).join("") || `<tr><td colspan="4" class="vacio">No hay ajustes pendientes.</td></tr>`}</tbody>
    </table></div>
  </section>`;
}

function aprobarReposicion(codigo, cantidad) {
  const p = prod(codigo);
  let ped = S.pedidos.find(x => x.estado === "borrador" && x.proveedor === p.proveedor);
  if (!ped) { ped = { id: nuevoId("p"), proveedor: p.proveedor, estado: "borrador", creado: iso(HOY), items: [] }; S.pedidos.push(ped); }
  const it = ped.items.find(i => i.codigo === codigo);
  it ? (it.cantidad += cantidad) : ped.items.push({ codigo, cantidad });
  decidir("reposicion", codigo, `${u(cantidad)} unidades a ${proveedor(p.proveedor)}`, "aprobada");
}

// =====================================================================
// Panel de monitoreo (portada) y 5. Seguimiento
// =====================================================================
function indicadores() {
  const hace = (n) => iso(sumarDias(HOY, -n));
  const costo = (m) => m.cantidad * (prod(m.codigo)?.costo || 0);
  const mermas = S.movimientos.filter(m => m.tipo === "merma");
  const recibidos = S.pedidos.filter(p => p.estado === "recibido" && p.recibido >= hace(90));
  const aTiempo = recibidos.filter(p => p.recibido <= p.esperado).length;
  let pesoErr = 0, sumErr = 0;
  for (const x of A) if (x.f.error != null) { sumErr += x.f.error * x.f.demSemana; pesoErr += x.f.demSemana; }
  return {
    valor: A.reduce((s, x) => s + x.stock * x.p.costo, 0),
    unidades: A.reduce((s, x) => s + x.stock, 0),
    conStock: A.filter(x => x.util > 0).length,
    servicio: A.filter(x => x.cobertura >= x.p.lead).length,
    perdida30: mermas.filter(m => m.fecha >= hace(30)).reduce((s, m) => s + costo(m), 0),
    perdida180: mermas.filter(m => m.fecha >= hace(180)).reduce((s, m) => s + costo(m), 0),
    riesgo: SG.venc.reduce((s, v) => s + v.valor, 0),
    recibidos: recibidos.length, aTiempo,
    precision: pesoErr ? 1 - sumErr / pesoErr : null,
    mermas, costo,
  };
}
const milesPesos = (v) => v >= 1e6 ? "$" + (v / 1e6).toLocaleString("es-CL", { maximumFractionDigits: 1 }) + " M" : v >= 1000 ? "$" + Math.round(v / 1000) + " mil" : pesos(v);

function vPanel() {
  const I = indicadores(), n = A.length;
  // Ventas por categoría: las 4 que más se mueven en el año
  const cats = new Map();
  for (const x of A) {
    const c = cats.get(x.p.categoria) || cats.set(x.p.categoria, { hist: new Map(), fut: new Map() }).get(x.p.categoria);
    for (const p of x.serie.slice(-30)) c.hist.set(p.semana, (c.hist.get(p.semana) || 0) + p.y);
    for (const p of x.f.futuro) c.fut.set(p.semana, (c.fut.get(p.semana) || 0) + p.y);
  }
  const dispersion = (m) => { const v = [...m.values()], med = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((s, y) => s + (y - med) ** 2, 0) / v.length); };
  const top = [...cats].filter(([, c]) => c.hist.size).sort((a, b) => dispersion(b[1].hist) - dispersion(a[1].hist)).slice(0, 4);
  const series = top.map(([nombre, c], i) => ({ nombre, color: COLORES[i],
    hist: [...c.hist].sort().map(([semana, y]) => ({ semana, y })), fut: [...c.fut].sort().map(([semana, y]) => ({ semana, y })) }));

  // Pérdidas por vencimiento, 6 meses
  const meses = Array.from({ length: 6 }, (_, i) => { const d = new Date(HOY.getFullYear(), HOY.getMonth() - 5 + i, 1); return { k: iso(d).slice(0, 7), etq: MESES[d.getMonth()], v: 0 }; });
  for (const m of I.mermas) { const b = meses.find(x => x.k === m.fecha.slice(0, 7)); if (b) b.v += I.costo(m); }

  // Valor del stock por categoría y cobertura promedio
  const porCat = new Map();
  for (const x of A) {
    const c = porCat.get(x.p.categoria) || porCat.set(x.p.categoria, { valor: 0, util: 0, dem: 0 }).get(x.p.categoria);
    c.valor += x.stock * x.p.costo; c.util += x.util; c.dem += x.demDia;
  }
  const catValor = [...porCat].sort((a, b) => b[1].valor - a[1].valor);
  const ecu = catValor.slice(0, 7).map(([nombre, c]) => {
    const d = c.dem > 0.02 ? c.util / c.dem : 99;
    return { etq: nombre.slice(0, 5) + (nombre.length > 5 ? "." : ""), titulo: nombre, v: Math.min(d, 60), max: 60, valor: d >= 99 ? "—" : Math.round(d) + " d", color: d < 10 ? "rosa" : "rosa" };
  });
  const cuenta = {};
  for (const a of AL) cuenta[a.tipo] = (cuenta[a.tipo] || 0) + 1;
  const tipos = Object.keys(TIPOS_ALERTA);
  const nRev = SG.rep.length + SG.venc.length + SG.ajustes.length;
  const enCamino = S.pedidos.filter(p => p.estado === "enviado").length;
  const porVencer = A.reduce((s, x) => s + x.riesgo.length + x.vencidos.length, 0);

  return `
  <div class="encabezado"><div><h2>Panel de monitoreo</h2><p>Indicadores, tendencias y alertas del inventario en una sola vista. Toca un indicador para ir al detalle.</p></div>
    <div class="acciones"><button class="btn" data-vista="registro">Ver inventario</button><button class="btn primario" data-vista="alertas">Ver alertas (${AL.length})</button></div></div>
  <div class="tablero"><div class="rejilla">

    <section class="hoja c7">
      <div class="titulo-panel"><h3>Ventas semanales por categoría</h3><p>Últimos 7 meses y proyección de 8 semanas (línea punteada)</p></div>
      <div class="relleno">${lineas({ series, titulo: "Ventas semanales por categoría", H: 260 })}</div>
      <div class="leyenda" style="justify-content:center">${series.map(s => `<span><i style="background:${colorSolido(s.color)};height:8px;width:8px;border-radius:50%"></i>${h(s.nombre)}</span>`).join("")}</div>
    </section>

    <div class="c5" style="display:grid;gap:18px;align-content:start">
      <section class="hoja lado">
        <div><span class="acento">Pérdidas por vencimiento</span><p>${pesos(I.perdida30)} en 30 días y ${pesos(I.perdida180)} en 6 meses. Hoy hay ${pesos(I.riesgo)} en riesgo.</p></div>
        ${barrasRiel({ datos: meses, titulo: "Pérdidas por mes", formato: milesPesos, W: 300, H: 190 })}
      </section>
      <div style="padding:0 4px">
        ${barraH({ etq: "Entregas de proveedores a tiempo", valor: I.recibidos ? I.aTiempo / I.recibidos : 0, texto: I.recibidos ? Math.round(I.aTiempo / I.recibidos * 100) + "%" : "—", color: "naranja" })}
        ${barraH({ etq: "Productos con stock para el tiempo de entrega", valor: I.servicio / n, texto: Math.round(I.servicio / n * 100) + "%", color: "verde" })}
      </div>
    </div>

    <section class="hoja c4 heroe">
      <div><h3>Inventario</h3><div class="sub">Valor a costo de lo que hay en bodega</div></div>
      <div class="heroe-fila">
        <span class="medalla">${ICONOS.caja}</span>
        <div><div class="grande">${milesPesos(I.valor)}</div>
          <div class="pildoras"><span class="pildora">${u(I.conStock)}/${u(n)}<small>con stock</small></span><span class="pildora">${u(I.unidades)}<small>unid.</small></span></div></div>
      </div>
      ${barraH({ etq: "Disponibilidad de productos", valor: I.conStock / n, texto: Math.round(I.conStock / n * 100) + "%", color: "rosa" })}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;align-items:end">
        ${barrasRiel({ datos: catValor.slice(0, 6).map(([nombre, c], i) => ({ etq: "", v: c.valor, color: COLORES[i % 4] })), titulo: "Valor por categoría", formato: () => "", W: 200, H: 150 })}
        <div><span class="acento" style="color:#ff5c93!important">Por categoría</span><p style="margin:6px 0 0;font-size:13px;color:#cdd2df">${catValor.slice(0, 3).map(([nombre, c]) => `${h(nombre)}: ${milesPesos(c.valor)}`).join("<br>")}</p></div>
      </div>
    </section>

    <section class="hoja c4"><div class="anillos">
      ${anillo({ valor: I.conStock / n, color: "rosa", texto: Math.round(I.conStock / n * 100) + "%", etq: "Disponibilidad", detalle: `${n - I.conStock} sin stock` })}
      ${anillo({ valor: I.recibidos ? I.aTiempo / I.recibidos : 0, color: "naranja", texto: I.recibidos ? Math.round(I.aTiempo / I.recibidos * 100) + "%" : "—", etq: "Entregas a tiempo", detalle: `${I.aTiempo} de ${I.recibidos}` })}
      ${anillo({ valor: I.precision ?? 0, color: "verde", texto: I.precision == null ? "—" : Math.round(I.precision * 100) + "%", etq: "Precisión predicción", detalle: "últimas 12 semanas" })}
      ${anillo({ valor: I.servicio / n, color: "azul", texto: Math.round(I.servicio / n * 100) + "%", etq: "Nivel de servicio", detalle: "cubren la entrega" })}
    </div></section>

    <section class="hoja c4" style="padding:18px">
      <span class="acento">Cobertura por categoría</span>
      <p style="margin:6px 0 10px;font-size:13px;color:#cdd2df">Días que alcanza el stock con la demanda estimada. La manija más baja es la categoría más cerca de quebrar.</p>
      <div style="text-align:right;font-size:12px;color:#9aa1b5;margin-bottom:4px"><b style="color:#ffb52e">60 días</b> tope de escala</div>
      ${ecualizador({ datos: ecu, titulo: "Cobertura en días por categoría" })}
    </section>

    <section class="hoja c12" style="padding:14px 20px">
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,350px),1fr));column-gap:40px">
        ${tipos.map((t, i) => puntos({ etq: TIPOS_ALERTA[t], n: cuenta[t] || 0, color: COLORES[i % 4], texto: String(cuenta[t] || 0) })).join("")}
      </div>
    </section>

    <div class="c12 mosaicos cuatro">
      <button class="mosaico-btn" data-vista="revision">${mosaico({ icono: "calendario", color: "rosa", valor: u(porVencer), etq: "Lotes por vencer o vencidos" })}</button>
      <button class="mosaico-btn" data-vista="seguimiento">${mosaico({ icono: "reloj", color: "naranja", valor: u(enCamino), etq: "Pedidos en camino" })}</button>
      <button class="mosaico-btn" data-vista="revision">${mosaico({ icono: "estrella", color: "verde", valor: u(nRev), etq: "Sugerencias por revisar" })}</button>
      <button class="mosaico-btn" data-vista="analisis">${mosaico({ icono: "barras", color: "azul", valor: u(Math.max(...A.map(x => x.f.semanas))), etq: "Semanas analizadas" })}</button>
    </div>
  </div></div>`;
}

function vSeguimiento() {
  const I = indicadores();
  const dec = S.decisiones;
  const borradores = S.pedidos.filter(p => p.estado === "borrador" && p.items.length);
  const enviados = S.pedidos.filter(p => p.estado === "enviado");
  const ultimos = S.pedidos.filter(p => p.estado === "recibido").sort((a, b) => b.recibido.localeCompare(a.recibido)).slice(0, 4);
  const totalPedido = (p) => p.items.reduce((s, i) => s + i.cantidad * (prod(i.codigo)?.costo || 0), 0);
  const items = (p) => `<ul>${p.items.map(i => `<li>${h(prod(i.codigo)?.nombre || i.codigo)}: <b>${u(i.cantidad)}</b></li>`).join("")}</ul>`;
  const resueltas = dec.filter(d => d.tipo === "reposicion" || d.tipo === "vencimiento" || d.tipo === "ajuste");
  const aprobadas = resueltas.filter(d => d.resultado !== "pospuesta" && d.resultado !== "rechazado").length;
  return `
  <div class="encabezado"><div><h2>Ejecución y seguimiento</h2><p>Pedidos aprobados, recepción de mercadería y registro de cada decisión.</p></div></div>
  <div class="tablero"><div class="rejilla">
    <section class="hoja c7"><h3>Pedidos</h3>
      ${borradores.length || enviados.length ? "" : `<p class="vacio">No hay pedidos abiertos. Los que apruebes en Revisión aparecen aquí.</p>`}
      ${borradores.map(p => `<div class="pedido"><header><h4>${h(proveedor(p.proveedor))} <span class="tag gris">Borrador</span></h4>
        <div class="acciones"><button class="btn chico" data-pedido="descartar" data-id="${p.id}">Descartar</button><button class="btn chico primario" data-pedido="enviar" data-id="${p.id}">Enviar pedido</button></div></header>
        ${items(p)}<p style="margin:6px 0 0;font-size:13px">Total estimado ${pesos(totalPedido(p))}</p></div>`).join("")}
      ${enviados.map(p => `<div class="pedido"><header><h4>${h(proveedor(p.proveedor))} <span class="tag azul">En camino</span></h4>
        <div class="acciones"><button class="btn chico oscuro" data-pedido="recibir" data-id="${p.id}">Registrar recepción</button></div></header>
        ${items(p)}<p style="margin:6px 0 0;font-size:13px">Enviado el ${fecha(p.enviado)}, llega cerca del ${fecha(p.esperado)}${p.esperado < iso(HOY) ? `, <b style="color:#ff5c93">atrasado</b>` : ""}.</p></div>`).join("")}
      ${ultimos.length ? `<div class="pedido"><h4 style="margin-bottom:6px">Recibidos recientemente</h4>${ultimos.map(p => {
        const atraso = diasEntre(deIso(p.esperado), deIso(p.recibido));
        return `<div style="display:flex;justify-content:space-between;gap:10px;font-size:14px;padding:4px 0"><span>${h(proveedor(p.proveedor))}, ${fecha(p.recibido)}</span>${atraso > 0 ? `<span class="tag ambar">${pl(atraso, "día", "días")} de atraso</span>` : `<span class="tag verde">A tiempo</span>`}</div>`;
      }).join("")}</div>` : ""}
    </section>
    <div class="c5" style="display:grid;gap:18px;align-content:start">
      <div class="hoja" style="padding:18px">
        ${barraH({ etq: "Entregas a tiempo, 90 días", valor: I.recibidos ? I.aTiempo / I.recibidos : 0, texto: `${I.aTiempo} de ${I.recibidos}`, color: "naranja" })}
        ${barraH({ etq: "Sugerencias aprobadas", valor: resueltas.length ? aprobadas / resueltas.length : 0, texto: `${aprobadas} de ${resueltas.length}`, color: "verde" })}
        ${barraH({ etq: "Pedidos abiertos recibidos", valor: (I.recibidos + enviados.length) ? I.recibidos / (I.recibidos + enviados.length) : 0, texto: `${enviados.length} en camino`, color: "azul" })}
      </div>
      <section class="hoja"><h3>Historial de decisiones</h3>
        <ul class="movs">${[...dec].reverse().slice(0, 10).map(d => `<li><span>${h(prod(d.codigo)?.nombre || d.detalle)}</span><span class="tag ${d.resultado === "pospuesta" || d.resultado === "rechazado" ? "gris" : "verde"}">${h(d.resultado)}</span><small>${h(d.detalle)}. ${ROL[d.rol]}, ${new Date(d.cuando).toLocaleString("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</small></li>`).join("")
          || `<li class="vacio">Todavía no hay decisiones. Se registran al aprobar o posponer en Revisión.</li>`}</ul>
      </section>
    </div>
  </div></div>`;
}

// ---------- Ficha de producto ----------
function abrirProducto(codigo) {
  const x = ana(codigo); if (!x) return;
  const { p } = x;
  const movs = S.movimientos.filter(m => m.codigo === codigo).sort((a, b) => (b.cuando || b.fecha).localeCompare(a.cuando || a.fecha)).slice(0, 6);
  $("#prod-cuerpo").innerHTML = `
    <div><h2 style="padding-right:40px">${h(p.nombre)}</h2>
      <p style="margin:4px 0 8px;color:var(--gris)">${h(p.codigo)}, ${h(p.categoria)}. Ubicación ${h(p.ubicacion)}. Proveedor ${h(proveedor(p.proveedor))}, entrega en ${p.lead} días.</p>
      <div>${etiquetas(x)}</div></div>
    <dl class="cifras" style="margin:0;border:1px solid var(--linea);border-radius:10px;overflow:hidden">
      <div><dt>Stock</dt><dd>${u(x.stock)}</dd></div>
      <div><dt>Mínimo</dt><dd>${u(p.min)}</dd></div>
      <div><dt>Alcanza para</dt><dd>${dias(x.cobertura)}</dd></div>
      <div><dt>Demanda estimada</dt><dd>${u(x.f.demSemana)} <small>por semana</small></dd></div>
    </dl>
    <div class="oscuro" style="padding:8px 10px">${lineas({ series: [{ color: "naranja", colorFut: "azul", hist: x.serie.slice(-26), fut: x.f.futuro }], area: true, banda: true, titulo: `Ventas y pronóstico de ${p.nombre}`, H: 220 })}</div>
    <div class="tabla-env"><table><thead><tr><th>Lote</th><th>Vence</th><th class="n">Unidades</th><th>Estado</th></tr></thead><tbody>
      ${x.lotes.map(l => { const d = diasEntre(HOY, deIso(l.vence)); return `<tr><td>${h(l.lote)}</td><td>${fechaLarga(l.vence)}</td><td class="n">${u(l.cantidad)}</td>
        <td>${d < 0 ? `<span class="tag rojo-suave">Vencido</span>` : d <= 90 ? `<span class="tag ambar">Vence en ${d} días</span>` : `<span class="tag verde">Vigente</span>`}${l.decision === "priorizar" ? ` <span class="tag azul">Venta priorizada</span>` : ""}</td></tr>`; }).join("")
        || `<tr><td colspan="4" class="vacio">Sin lotes con stock.</td></tr>`}
    </tbody></table></div>
    ${movs.length ? `<div><h3 style="font-size:15px;margin-bottom:4px">Últimos movimientos</h3><ul class="movs" style="padding:0">${movs.map(itemMov).join("").replaceAll('<li>', '<li style="padding-inline:0">')}</ul></div>` : ""}
    <div class="pie">
      <button class="btn" data-ver-analisis="${p.codigo}">Ver predicción</button>
      <button class="btn" data-accion="conteo" data-codigo="${p.codigo}">Conteo físico</button>
      <button class="btn primario" data-accion="mov" data-codigo="${p.codigo}">Registrar movimiento</button>
    </div>`;
  abrir("#dlg-prod");
}

// ---------- Diálogos ----------
function abrir(sel) { const d = $(sel); if (!d.open) d.showModal(); }
function cerrar(sel) { const d = $(sel); if (d.open) d.close(); }
const opcionesProductos = (sel) => [...S.productos].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
  .map(p => `<option value="${p.codigo}" ${p.codigo === sel ? "selected" : ""}>${h(p.nombre)}</option>`).join("");

function abrirMovimiento(codigo) {
  cerrar("#dlg-prod");
  const f = $("#form-mov"); f.reset();
  $("#mov-codigo").innerHTML = opcionesProductos(codigo || S.productos[0].codigo);
  $("#mov-error").textContent = "";
  syncMov();
  abrir("#dlg-mov");
}
function syncMov() {
  const tipo = $("#mov-tipo").value, codigo = $("#mov-codigo").value;
  const nuevo = tipo === "ingreso";
  $("#mov-lote-nuevo").hidden = !nuevo;
  $("#mov-lote-sel-campo").hidden = nuevo;
  if (nuevo) { if (!$("#mov-lote").value) $("#mov-lote").value = codigoLote(); if (!$("#mov-vence").value) $("#mov-vence").value = iso(sumarDias(HOY, 540)); }
  const lotes = S.lotes.filter(l => l.codigo === codigo && l.cantidad > 0).sort((a, b) => a.vence.localeCompare(b.vence));
  $("#mov-lote-sel").innerHTML = `<option value="">${tipo === "devolucion_cliente" || tipo === "ajuste" ? "El más reciente" : "Automático (primero el que vence antes)"}</option>`
    + lotes.map(l => `<option value="${l.id}">${h(l.lote)}, vence ${fecha(l.vence)}, ${u(l.cantidad)} u.</option>`).join("");
  const aj = tipo === "ajuste";
  $("#mov-cant-etq").textContent = aj ? "Diferencia (usa − para restar)" : "Cantidad";
  $("#mov-cant").min = aj ? "" : "1";
  $("#mov-ok").textContent = aj && !esSup() ? "Enviar ajuste a revisión" : "Registrar movimiento";
}
function enviarMovimiento(e) {
  e.preventDefault();
  const fd = new FormData(e.target);
  const tipo = fd.get("tipo"), codigo = fd.get("codigo"), nota = String(fd.get("nota") || "").trim();
  const cant = Number(fd.get("cantidad")), loteId = fd.get("loteId") || null;
  const err = (t) => { $("#mov-error").textContent = t; };
  if (!Number.isInteger(cant) || cant === 0 || (tipo !== "ajuste" && cant < 0)) return err(tipo === "ajuste" ? "Escribe una diferencia distinta de cero, por ejemplo −3 o 5." : "Escribe una cantidad entera mayor que cero.");
  try {
    if (tipo === "ingreso") {
      const lote = String(fd.get("lote") || "").trim(), vence = fd.get("vence");
      if (!lote) return err("Escribe el código del lote.");
      if (!vence) return err("Indica la fecha de vencimiento.");
      if (vence <= iso(HOY)) return err("La fecha de vencimiento ya pasó. Revisa el lote.");
      agregar(codigo, cant, { lote, vence });
      movimiento({ codigo, tipo, cantidad: cant, lote, nota });
    } else if (tipo === "devolucion_cliente") {
      const lote = agregar(codigo, cant, { loteId });
      movimiento({ codigo, tipo, cantidad: cant, lote, nota });
    } else if (tipo === "ajuste") {
      if (esSup()) { aplicarAjuste(codigo, cant, nota || "Ajuste del supervisor"); decidir("ajuste", codigo, `Ajuste directo de ${cant > 0 ? "+" : ""}${cant}`, "ejecutado"); }
      else S.ajustes.push({ id: nuevoId("a"), codigo, delta: cant, origen: "solicitud", motivo: nota || "Ajuste solicitado por bodega", fecha: iso(HOY), rol: S.rol, estado: "pendiente" });
    } else {
      const lote = quitar(codigo, cant, { loteId, soloVigentes: tipo === "venta" });
      movimiento({ codigo, tipo, cantidad: cant, lote, nota });
    }
  } catch (ex) { return err(ex.message); }
  cerrar("#dlg-mov");
  actualizar();
  aviso(tipo === "ajuste" && !esSup() ? "Ajuste enviado a revisión del supervisor." : `${TIPO_MOV[tipo]} registrada: ${prod(codigo).nombre}.`.replace("Ingreso registrada", "Ingreso registrado").replace("Ajuste registrada", "Ajuste registrado"));
}

function abrirConteo(codigo) {
  cerrar("#dlg-prod");
  $("#form-conteo").reset();
  $("#conteo-codigo").innerHTML = opcionesProductos(codigo || S.productos[0].codigo);
  $("#conteo-error").textContent = "";
  syncConteo();
  abrir("#dlg-conteo");
}
function syncConteo() { const x = ana($("#conteo-codigo").value); $("#conteo-sistema").textContent = `Ubicación ${x.p.ubicacion}.`; }
function enviarConteo(e) {
  e.preventDefault();
  const fd = new FormData(e.target);
  const codigo = fd.get("codigo"), raw = String(fd.get("contado")).trim(), contado = Number(raw);
  if (raw === "" || !Number.isInteger(contado) || contado < 0) { $("#conteo-error").textContent = "Escribe las unidades contadas (0 o más)."; return; }
  const x = ana(codigo);
  cerrar("#dlg-conteo");
  if (contado === x.stock) { decidir("conteo", codigo, `Conteo de ${u(contado)} coincide con el sistema`, "ejecutado"); actualizar(); aviso("El conteo coincide con el sistema."); return; }
  S.ajustes = S.ajustes.filter(a => !(a.codigo === codigo && a.origen === "conteo" && a.estado === "pendiente"));
  S.ajustes.push({ id: nuevoId("a"), codigo, delta: contado - x.stock, origen: "conteo", sistema: x.stock, contado, motivo: "Conteo físico", fecha: iso(HOY), rol: S.rol, estado: "pendiente" });
  actualizar();
  aviso(`Diferencia de ${contado - x.stock > 0 ? "+" : ""}${contado - x.stock} registrada. Queda en Revisión.`);
}

function abrirRecepcion(id) {
  const p = S.pedidos.find(x => x.id === id);
  $("#rec-titulo").textContent = `Recepción de ${proveedor(p.proveedor)}`;
  $("#form-recepcion").dataset.id = id;
  $("#rec-error").textContent = "";
  $("#rec-items").innerHTML = p.items.map((i, k) => `<tr>
    <td><div class="prod">${h(prod(i.codigo)?.nombre)}</div></td><td class="n">${u(i.cantidad)}</td>
    <td class="n"><label class="oculto" for="rq${k}">Unidades recibidas</label><input class="cant" type="number" min="0" step="1" id="rq${k}" name="q${k}" value="${i.cantidad}"></td>
    <td><label class="oculto" for="rl${k}">Lote</label><input type="text" id="rl${k}" name="l${k}" value="${codigoLote()}" style="min-width:110px"></td>
    <td><label class="oculto" for="rv${k}">Vencimiento</label><input type="date" id="rv${k}" name="v${k}" value="${iso(sumarDias(HOY, 540))}"></td></tr>`).join("");
  abrir("#dlg-recepcion");
}
function enviarRecepcion(e) {
  e.preventDefault();
  const p = S.pedidos.find(x => x.id === e.target.dataset.id);
  const fd = new FormData(e.target);
  const filas = p.items.map((i, k) => ({ ...i, q: Number(fd.get("q" + k)), lote: String(fd.get("l" + k) || "").trim(), vence: fd.get("v" + k) }));
  const mala = filas.find(f => !Number.isInteger(f.q) || f.q < 0 || (f.q > 0 && (!f.lote || !f.vence || f.vence <= iso(HOY))));
  if (mala) { $("#rec-error").textContent = `Revisa ${prod(mala.codigo).nombre}: cantidad entera, lote y vencimiento futuro.`; return; }
  for (const f of filas) if (f.q > 0) { agregar(f.codigo, f.q, { lote: f.lote, vence: f.vence }); movimiento({ codigo: f.codigo, tipo: "ingreso", cantidad: f.q, lote: f.lote, nota: `Pedido a ${proveedor(p.proveedor)}` }); }
  const faltan = filas.filter(f => f.q < f.cantidad).length;
  p.estado = "recibido"; p.recibido = iso(HOY);
  decidir("recepcion", filas[0]?.codigo, `Pedido de ${proveedor(p.proveedor)} recibido${faltan ? `, ${faltan} línea(s) incompletas` : " completo"}`, "ejecutado");
  cerrar("#dlg-recepcion");
  actualizar();
  aviso("Recepción registrada. El stock ya está actualizado.");
}

// ---------- Excel ----------
let xlsx;
async function cargarXLSX() { return (xlsx ??= await import(XLSX_URL)); }
const norm = (k) => String(k).normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
function leerFecha(v) {
  if (v instanceof Date && !isNaN(v)) return iso(v);
  if (typeof v === "number" && v > 20000) return iso(new Date(Math.round((v - 25569) * 864e5) + new Date().getTimezoneOffset() * 6e4));
  const s = String(v || "").trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); if (m) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}
const num = (v) => { if (typeof v === "number") return v; const s = String(v ?? "").replace(/\$|\s/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", "."); return s === "" ? NaN : Number(s); };

async function importar(file) {
  const out = $("#import-resultado");
  out.innerHTML = `<p style="margin:0;color:var(--gris)">Leyendo ${h(file.name)}…</p>`;
  try {
    const X = await cargarXLSX();
    const wb = X.read(await file.arrayBuffer(), { cellDates: true });
    const nombreInv = wb.SheetNames.find(n => norm(n) === "inventario") || wb.SheetNames[0];
    const filas = X.utils.sheet_to_json(wb.Sheets[nombreInv], { defval: "" }).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [norm(k), v])));
    const errores = []; const porCodigo = new Map();
    filas.forEach((r, i) => {
      const codigo = String(r.codigo || r.sku || "").trim();
      if (!codigo) { if (Object.values(r).some(v => v !== "")) errores.push(`Fila ${i + 2}: falta el código.`); return; }
      (porCodigo.get(codigo) || porCodigo.set(codigo, []).get(codigo)).push({ r, fila: i + 2 });
    });
    let nuevos = 0, actualizados = 0, lotesN = 0;
    for (const [codigo, rs] of porCodigo) {
      const r0 = rs[0].r;
      let p = prod(codigo);
      if (!p) {
        if (!String(r0.nombre || "").trim()) { errores.push(`Fila ${rs[0].fila}: ${codigo} es nuevo y no tiene nombre.`); continue; }
        p = { codigo, nombre: "", categoria: "Sin categoría", ubicacion: "—", base: 0, perfil: "plano", proveedor: "Sin proveedor", lead: 7, costo: 0, precio: 0, multiplo: 1, min: 0 };
        S.productos.push(p); nuevos++;
      } else actualizados++;
      const setTxt = (k, v) => { if (String(v ?? "").trim()) p[k] = String(v).trim(); };
      const setNum = (k, v) => { const n = num(v); if (!isNaN(n) && n >= 0) p[k] = n; };
      setTxt("nombre", r0.nombre); setTxt("categoria", r0.categoria); setTxt("ubicacion", r0.ubicacion);
      if (String(r0.proveedor || "").trim()) { const nom = String(r0.proveedor).trim(); p.proveedor = Object.keys(PROVEEDORES).find(k => PROVEEDORES[k].toLowerCase() === nom.toLowerCase()) || nom; }
      setNum("min", r0.stock_minimo ?? r0.minimo); setNum("lead", r0.dias_reposicion ?? r0.dias_entrega); setNum("costo", r0.costo); setNum("precio", r0.precio);
      const mult = num(r0.multiplo ?? r0.multiplo_compra); if (mult >= 1) p.multiplo = Math.round(mult);
      const nuevosLotes = [];
      for (const { r, fila } of rs) {
        const q = num(r.stock ?? r.cantidad);
        if (isNaN(q) || q < 0) { errores.push(`Fila ${fila}: stock no válido.`); continue; }
        const vence = leerFecha(r.vencimiento ?? r.vence ?? r.fecha_vencimiento);
        if (!vence && q > 0) { errores.push(`Fila ${fila}: falta la fecha de vencimiento.`); continue; }
        if (q > 0) nuevosLotes.push({ id: nuevoId("l"), codigo, lote: String(r.lote || "").trim() || codigoLote(), vence, cantidad: Math.round(q) });
      }
      S.lotes = S.lotes.filter(l => l.codigo !== codigo).concat(nuevosLotes);
      lotesN += nuevosLotes.length;
    }
    // Historial de ventas opcional
    let semanasV = 0;
    const hojaV = wb.SheetNames.find(n => norm(n) === "ventas");
    if (hojaV) {
      const acum = new Map();
      for (const r0 of X.utils.sheet_to_json(wb.Sheets[hojaV], { defval: "" })) {
        const r = Object.fromEntries(Object.entries(r0).map(([k, v]) => [norm(k), v]));
        const codigo = String(r.codigo || "").trim(), f = leerFecha(r.fecha), q = num(r.cantidad);
        if (!codigo || !f || isNaN(q) || !prod(codigo)) continue;
        const sem = iso(lunes(deIso(f)));
        if (sem >= iso(lunes(HOY))) continue;
        const m = acum.get(codigo) || acum.set(codigo, new Map()).get(codigo);
        m.set(sem, (m.get(sem) || 0) + q);
      }
      for (const [codigo, m] of acum) {
        const sems = [...m.keys()].sort(); const out2 = [];
        for (let d = deIso(sems[0]); iso(d) < iso(lunes(HOY)); d = sumarDias(d, 7)) out2.push({ semana: iso(d), y: m.get(iso(d)) || 0 });
        S.historialImportado[codigo] = out2; semanasV += out2.length;
      }
    }
    decidir("importacion", "", `Importación de ${file.name}: ${nuevos} nuevos, ${actualizados} actualizados`, "ejecutado");
    actualizar();
    out.innerHTML = `<p style="margin:0;padding:12px 14px;border-radius:10px;background:var(--verde-claro);color:var(--verde);font-weight:600">Listo: ${pl(actualizados, "producto actualizado", "productos actualizados")}, ${pl(nuevos, "producto nuevo", "productos nuevos")}, ${pl(lotesN, "lote", "lotes")}${hojaV ? `, ${u(semanasV)} semanas de ventas` : ""}.</p>`
      + (errores.length ? `<p style="margin:10px 0 4px;font-weight:600">Filas que no se pudieron leer (${errores.length}):</p><ul style="margin:0;padding-left:18px;font-size:14px;color:var(--rojo)">${errores.slice(0, 8).map(t => `<li>${h(t)}</li>`).join("")}</ul>` : "");
  } catch (ex) {
    console.error(ex);
    out.innerHTML = `<p class="error-form">No se pudo leer el archivo. Revisa que sea .xlsx, .xls o .csv y que la primera fila tenga los nombres de las columnas.</p>`;
  }
}
const COLS = ["codigo", "nombre", "categoria", "ubicacion", "lote", "vencimiento", "stock", "stock_minimo", "proveedor", "dias_reposicion", "costo", "precio", "multiplo"];
async function descargarPlantilla() {
  const X = await cargarXLSX();
  const wb = X.utils.book_new();
  const ej = S.lotes.slice(0, 3).map(l => { const p = prod(l.codigo); return [p.codigo, p.nombre, p.categoria, p.ubicacion, l.lote, l.vence, l.cantidad, p.min, proveedor(p.proveedor), p.lead, p.costo, p.precio, p.multiplo]; });
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([COLS, ...ej]), "inventario");
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["codigo", "fecha", "cantidad"], ["FAR-0001", iso(sumarDias(HOY, -8)), 12], ["FAR-0001", iso(sumarDias(HOY, -7)), 9]]), "ventas");
  X.writeFile(wb, "plantilla-inventario.xlsx");
}
async function exportar() {
  try {
    const X = await cargarXLSX();
    const wb = X.utils.book_new();
    const inv = [COLS.concat(["estado"])];
    for (const l of [...S.lotes].filter(l => l.cantidad > 0).sort((a, b) => a.codigo.localeCompare(b.codigo))) {
      const p = prod(l.codigo);
      inv.push([p.codigo, p.nombre, p.categoria, p.ubicacion, l.lote, l.vence, l.cantidad, p.min, proveedor(p.proveedor), p.lead, p.costo, p.precio, p.multiplo, deIso(l.vence) < HOY ? "vencido" : "vigente"]);
    }
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(inv), "inventario");
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["codigo", "nombre", "stock", "minimo", "demanda_semanal_estimada", "dias_cobertura", "en_camino", "sugerido"],
      ...A.map(x => [x.p.codigo, x.p.nombre, x.stock, x.p.min, Math.round(x.f.demSemana * 10) / 10, isFinite(x.cobertura) ? Math.floor(x.cobertura) : "", x.pendiente, x.sugerido])]), "analisis");
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["fecha", "codigo", "tipo", "cantidad", "lote", "nota", "rol"],
      ...S.movimientos.map(m => [m.fecha, m.codigo, TIPO_MOV[m.tipo], m.cantidad, m.lote || "", m.nota || "", ROL[m.rol] || ""])]), "movimientos");
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["fecha", "rol", "tipo", "codigo", "detalle", "resultado"],
      ...S.decisiones.map(d => [d.fecha, ROL[d.rol], d.tipo, d.codigo, d.detalle, d.resultado])]), "decisiones");
    X.writeFile(wb, `inventario-${iso(HOY)}.xlsx`);
  } catch (ex) { console.error(ex); aviso("No se pudo generar el Excel. Revisa tu conexión a internet."); }
}

// ---------- Eventos ----------
document.addEventListener("click", (e) => {
  const t = e.target.closest("button, tr[data-producto]");
  if (!t) return;
  const d = t.dataset;
  if (t.matches("[data-cerrar]")) return t.closest("dialog").close();
  if (d.vista) return cambiarVista(d.vista);
  if (d.ir) { document.querySelectorAll("dialog[open]").forEach(x => x.close()); return cambiarVista(d.ir); }
  if (d.rol) { S.rol = d.rol; actualizar(); return aviso(`Ahora trabajas como ${ROL[d.rol].toLowerCase()}.`); }
  if (d.producto) return abrirProducto(d.producto);
  if (d.verAnalisis) { cerrar("#dlg-prod"); return cambiarVista("analisis", { analisis: d.verAnalisis }); }
  if (d.analisis) { ui.analisis = d.analisis; return render(); }
  if (d.filtroAlerta) { ui.alerta = d.filtroAlerta; return render(); }
  if (d.accion === "mov") return abrirMovimiento(d.codigo);
  if (d.accion === "conteo") return abrirConteo(d.codigo);
  if (d.accion === "importar") { $("#archivo").value = ""; $("#import-resultado").innerHTML = ""; return abrir("#dlg-importar"); }
  if (d.accion === "exportar") return exportar();
  if (d.accion === "aprobar-urgentes") {
    const urg = SG.rep.filter(x => x.prioridad === "urgente");
    for (const x of urg) aprobarReposicion(x.p.codigo, Math.max(1, Number($("#q-" + x.p.codigo)?.value) || x.sugerido));
    actualizar(); return aviso(`${pl(urg.length, "reposición aprobada", "reposiciones aprobadas")}. Están en Seguimiento como borrador.`);
  }
  if (d.aprobar) {
    const q = Number($("#q-" + d.aprobar).value);
    if (!Number.isInteger(q) || q < 1) { $("#q-" + d.aprobar).focus(); return aviso("Escribe una cantidad entera mayor que cero."); }
    aprobarReposicion(d.aprobar, q); actualizar();
    return aviso(`Aprobado: ${u(q)} de ${prod(d.aprobar).nombre}. Quedó en el pedido borrador.`);
  }
  if (d.posponer) {
    S.pospuestos["rep-" + d.posponer] = iso(sumarDias(HOY, 7));
    decidir("reposicion", d.posponer, "Reposición pospuesta 7 días", "pospuesta"); actualizar();
    return aviso("Pospuesta por 7 días.");
  }
  if (d.venc) {
    const l = S.lotes.find(x => x.id === d.lote); const p = prod(l.codigo);
    if (d.venc !== "priorizar" && !esSup()) return aviso("Esta acción la autoriza un supervisor.");
    if (d.venc === "priorizar") { l.decision = "priorizar"; decidir("vencimiento", l.codigo, `Lote ${l.lote}: priorizar venta`, "aprobada"); }
    else {
      const q = l.cantidad; const tipo = d.venc === "baja" ? "merma" : "devolucion_proveedor";
      l.cantidad = 0; l.decision = d.venc;
      movimiento({ codigo: l.codigo, tipo, cantidad: q, lote: l.lote, nota: d.venc === "baja" ? "Baja por vencimiento" : `Devuelto a ${proveedor(p.proveedor)}` });
      decidir("vencimiento", l.codigo, `Lote ${l.lote}: ${d.venc === "baja" ? "dado de baja" : "devuelto a proveedor"} (${u(q)} u.)`, "ejecutado");
    }
    actualizar(); return aviso("Decisión registrada.");
  }
  if (d.ajuste) {
    if (!esSup()) return aviso("Los ajustes los autoriza un supervisor.");
    const a = S.ajustes.find(x => x.id === d.id);
    if (d.ajuste === "aprobar") {
      try { aplicarAjuste(a.codigo, a.delta, a.origen === "conteo" ? "Corrección por conteo físico" : a.motivo); }
      catch (ex) { return aviso(ex.message); }
      a.estado = "aprobado"; decidir("ajuste", a.codigo, `Ajuste de ${a.delta > 0 ? "+" : ""}${a.delta}`, "ejecutado");
    } else { a.estado = "rechazado"; decidir("ajuste", a.codigo, `Ajuste de ${a.delta > 0 ? "+" : ""}${a.delta} rechazado`, "rechazado"); }
    actualizar(); return aviso(d.ajuste === "aprobar" ? "Ajuste aprobado y aplicado al stock." : "Ajuste rechazado.");
  }
  if (d.pedido) {
    const p = S.pedidos.find(x => x.id === d.id);
    if (d.pedido === "recibir") return abrirRecepcion(p.id);
    if (d.pedido === "enviar") {
      const lead = Math.max(...p.items.map(i => prod(i.codigo)?.lead || 7));
      Object.assign(p, { estado: "enviado", enviado: iso(HOY), esperado: iso(sumarDias(HOY, lead)) });
      decidir("pedido", p.items[0]?.codigo, `Pedido enviado a ${proveedor(p.proveedor)} (${p.items.length} productos)`, "ejecutado");
      actualizar(); return aviso(`Pedido enviado a ${proveedor(p.proveedor)}.`);
    }
    if (d.pedido === "descartar") {
      p.estado = "descartado"; decidir("pedido", p.items[0]?.codigo, `Borrador para ${proveedor(p.proveedor)} descartado`, "rechazado");
      actualizar(); return aviso("Borrador descartado. Las sugerencias vuelven a Revisión.");
    }
  }
});
document.addEventListener("keydown", (e) => {
  const tr = e.target.closest?.("tr[data-producto]");
  if (tr && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); abrirProducto(tr.dataset.producto); }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "f-texto") { ui.texto = e.target.value; pintarTabla(); }
});
document.addEventListener("change", (e) => {
  const id = e.target.id;
  if (id === "f-cat") { ui.categoria = e.target.value; pintarTabla(); }
  if (id === "f-estado") { ui.estado = e.target.value; pintarTabla(); }
  if (id === "mov-tipo" || id === "mov-codigo") syncMov();
  if (id === "conteo-codigo") syncConteo();
  if (id === "archivo" && e.target.files[0]) importar(e.target.files[0]);
});
$("#form-mov").addEventListener("submit", enviarMovimiento);
$("#form-conteo").addEventListener("submit", enviarConteo);
$("#form-recepcion").addEventListener("submit", enviarRecepcion);
$("#plantilla").addEventListener("click", () => descargarPlantilla().catch(() => aviso("No se pudo descargar la plantilla. Revisa tu conexión.")));
$("#reiniciar").addEventListener("click", () => {
  if (!confirm("Se borrará lo registrado en este navegador y se cargarán los datos de ejemplo. ¿Continuar?")) return;
  S = estadoInicial(); ui.analisis = null; actualizar(); aviso("Datos de ejemplo restablecidos.");
});
window.addEventListener("hashchange", () => { const v = location.hash.slice(1); if (VISTAS.includes(v) && v !== vista) cambiarVista(v); });

render();
setTimeout(() => $("#flujo").classList.remove("inicio"), 1600);
