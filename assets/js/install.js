/* © 2026 Simulador de Sistemas Fotovoltaicos (simuladorfotovoltaico.online). Todos los derechos reservados. Prohibida su copia, modificación o redistribución sin autorización escrita. */
/* =====================================================================
   Normativa e instalación: ley de Honduras, montaje 3D, diagrama unifilar,
   dimensionamiento de protecciones y conductores, y equipos sugeridos
   ===================================================================== */
(function () {
  'use strict';
  const EXT = window.PAGES_EXT = window.PAGES_EXT || {};
  const A = () => window.APP, L = (es, en) => A().L(es, en), $ = id => document.getElementById(id), fx = (x, d) => A().fx(x, d);
  let SLD_OUT = null;   // destino alterno del diagrama (informe PDF)
  const BRK = [15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 110, 125, 150, 175, 200, 225, 250, 300, 350, 400, 450, 500, 600, 800, 1000, 1200];
  const EGC = [[15, '14'], [20, '12'], [60, '10'], [100, '8'], [200, '6'], [300, '4'], [400, '3'], [500, '2'], [600, '1'], [800, '1/0'], [1000, '2/0'], [1200, '3/0']];   // NEC 250.122
  const MM2 = { '14': 2.08, '12': 3.31, '10': 5.26, '8': 8.37, '6': 13.3, '4': 21.2, '3': 26.7, '2': 33.6, '1': 42.4, '1/0': 53.5, '2/0': 67.4, '3/0': 85, '4/0': 107, '250 kcmil': 127, '350 kcmil': 177, '500 kcmil': 253 };
  const brk = I => BRK.find(b => b >= I) || BRK[BRK.length - 1];

  /* ---------- Ampacidad con factores de corrección (NEC 2023) ----------
     AMP: cobre, columnas de 75 °C y 90 °C de la tabla 310.16 (A).
     Ft: corrección por temperatura ambiente, columna de 90 °C, tabla 310.15(B)(1)(1) (base 30 °C).
     Fa: ajuste por más de 3 conductores portadores de corriente, tabla 310.15(C)(1).
     Techo: +33 °C a la temperatura ambiente si la tubería expuesta al sol está a menos de 23 mm del techo, 310.15(B)(2).
     Límite de protección de conductores pequeños: 240.4(D). */
  // tablas y factores NEC compartidos con el sistema aislado (system.js → SYS.ELEC)
  const { AMP, AMP_ORDER, SMALL, ftOf, faOf } = window.SYS.ELEC;
  const ENV = { Ta: null, roof: false, nDC: null };
  const fuseOf = (strPar, I156) => strPar >= 3 ? Math.max(15, Math.ceil(I156 / 5) * 5) : 0;   // datos de instalación editables
  // Calibre mínimo: (1) 75 °C sin corrección ≥ 1.25 × I (110.14(C), 690.8(B)(1) / 210.19);
  // (2) 90 °C × Ft × Fa ≥ I (690.8(B)(2)); (3) protegido por la protección (240.4(B) y (D))
  function sizeCond(I, ocpd, Ta, n) {
    const Ft = ftOf(Ta), Fa = faOf(n);
    for (const g of AMP_ORDER) {   // orden explícito: las claves numéricas de un objeto no conservan el orden
      const [a75, a90] = AMP[g], corr = a90 * Ft * Fa;
      const okA = a75 >= 1.25 * I, okB = corr >= I;
      const okP = !ocpd || ((!SMALL[g] || ocpd <= SMALL[g]) && (Math.min(corr, a75) >= ocpd || (ocpd <= 800 && BRK.find(b => b >= Math.min(corr, a75)) >= ocpd)));
      if (okA && okB && okP) return { g, a75, a90, Ft, Fa, corr, I, ocpd, Ta, n };
    }
    return { g: '500 kcmil', a75: 380, a90: 430, Ft, Fa, corr: 430 * Ft * Fa, I, ocpd, Ta, n, over: true };
  }
  const egc = I => (EGC.find(([a]) => I <= a) || EGC[EGC.length - 1])[1];

  /* ---------- Dimensionamiento eléctrico (criterios NEC 690 / 705 / 250) ---------- */
  function design(c) {
    const m = c.m, inv = c.inv, micro = inv.type === 'micro', ph3 = inv.ph === 3;
    const Isc = m.Isc, I156 = 1.56 * Isc;                                // NEC 690.8: 1,25 × 1,25 × Isc
    const s = c.strings || { s: c.perInv, ns: 1, VocC: (m.Voc + m.bV * (c.Tmin - 27)) * c.perInv };
    const VocMax = micro ? m.Voc + m.bV * (c.Tmin - 27) : s.VocC;
    const strPar = micro ? 0 : s.ns;
    const fuse = strPar >= 3 ? Math.max(15, Math.ceil(I156 / 5) * 5) : 0;    // NEC 690.9: fusibles con 3 o más strings en paralelo
    // ambiente de diseño: máxima horaria del año típico (editable); techo: +33 °C (310.15(B)(2))
    const TaBase = ENV.Ta ?? Math.ceil(c.Tmax ?? 35), TaDC = TaBase + (ENV.roof ? 33 : 0);
    const nDC = ENV.nDC ?? Math.max(2, 2 * Math.max(1, strPar));
    const condDC = micro ? null : sizeCond(1.25 * Isc * 1, fuseOf(strPar, I156), TaDC, nDC);
    const dcAwg = micro ? '—' : condDC.g;
    const Iac = ph3 ? inv.Paco / (Math.sqrt(3) * inv.Vac) : inv.Paco / inv.Vac;
    const IacTot = Iac * c.nInv;
    let branch = null;
    if (micro) { const per = Math.floor(16 / Iac); branch = { per, n: Math.ceil(c.n / per) }; }
    const ocpd = micro ? 20 : brk(1.25 * Iac);                            // NEC 690.9 / 705.12
    const mainOcpd = brk(1.25 * IacTot), nAC = ph3 ? 3 : 2;
    // salida del inversor: corriente continua máxima de salida (690.8(A)(3)); en micros, la del circuito completo
    const Ibr = micro ? Math.min(c.n, branch.per) * Iac : Iac;
    const condAC = sizeCond(Ibr, ocpd, TaBase, nAC), condMain = sizeCond(IacTot, mainOcpd, TaBase, nAC);
    const acAwg = micro ? (AMP_ORDER.indexOf(condAC.g) <= 1 ? '12' : condAC.g) : condAC.g, mainAwg = condMain.g;
    const SPDdc = Math.ceil(VocMax * 1.2 / 50) * 50;
    // DPS CA (UL 1449 / NEC 242): tensión máxima de operación continua (MCOV) por modo de protección
    const SPDac = ph3 ? { ln: 320, ll: 550, sys: '277/480 V' } : { ln: 150, ll: 275, sys: '120/240 V' };
    // microinversores: 12 AWG mínimo en el tramo al tablero para limitar la elevación de tensión (recomendación del fabricante)
    const mainAwgF = micro && AMP_ORDER.indexOf(mainAwg) < 1 ? '12' : mainAwg;
    // conductor del electrodo de puesta a tierra (GEC): para varillas no necesita ser mayor de 6 AWG Cu; 8 AWG solo protegido (NEC 250.66(A), 250.64(B))
    const gec = '6';
    // circuito de baterías (híbrido): corriente CC a la potencia nominal del inversor y tensión de corte del banco
    let bat = null;
    if (c.bes) {
      const Vn = c.bes.ns * c.bes.b.V, Vmin = c.bes.ns * (c.bes.b.Vcut || c.bes.b.V * 0.85), P = c.nInv * inv.Paco;
      const I = P / (0.95 * Vmin), ocpdB = brk(1.25 * I);
      bat = { Vn, Vmin, P, I, ocpd: ocpdB, cond: sizeCond(I, ocpdB, ENV.Ta ?? Math.ceil(c.Tmax ?? 35), 2), egc: egc(ocpdB) };
    }
    return { micro, ph3, Isc, I156, VocMax, strPar, s, fuse, dcAwg, Iac, IacTot, ocpd, acAwg, mainOcpd, mainAwg: mainAwgF, mainAwgMin: mainAwg, branch, SPDdc, SPDac, gec, egcAc: egc(ocpd), egcMain: mainAwgF !== mainAwg ? mainAwgF : egc(mainOcpd), condDC, condAC, condMain, TaBase, TaDC, nDC, nAC, Ibr, bat, hybrid: inv.type === 'hybrid' || !!c.bes, dcIso: { V: Math.ceil(VocMax / 100) * 100 + (VocMax > 600 ? 0 : 0), I: Math.ceil(I156 * Math.max(1, strPar) / 5) * 5 } };
  }

  /* ---------- Equipos sugeridos ---------- */
  function brands() {
    return {
      panels: [
        ['AIKO', L('Neostar / Z Series (ABC, 54 celdas)', 'Neostar / Z Series (ABC, 54 cells)'), L('hasta ≈ 500 W · 25,0 %', 'up to ≈ 500 W · 25.0 %')],
        ['Trina Solar', 'Vertex S+ G3', L('hasta ≈ 515 W · 24,7 %', 'up to ≈ 515 W · 24.7 %')],
        ['LONGi', 'Hi‑MO X10 (HPBC 2.0)', L('≈ 495–500 W · 24,3–24,5 %', '≈ 495–500 W · 24.3–24.5 %')],
        ['JinkoSolar', 'Tiger Neo 3.0 (N‑type TOPCon)', L('≈ 490–520 W · 24,0–24,5 %', '≈ 490–520 W · 24.0–24.5 %')],
        ['JA Solar · Canadian Solar', 'DeepBlue · TOPBiHiKu', L('también son fabricantes de primer nivel; consulta la ficha vigente', 'also tier‑1 manufacturers; check the current datasheet')]
      ],
      bos: [
        [L('Cable solar CC', 'DC solar cable'), L('Cobre estañado con doble aislamiento: H1Z2Z2‑K (EN 50618) o PV Wire (UL 4703), 1 500 V CC, resistente a UV', 'Tinned copper, double insulated: H1Z2Z2‑K (EN 50618) or PV Wire (UL 4703), 1,500 V DC, UV resistant'), 'Prysmian, Nexans, Lapp, Helukabel'],
        [L('Conectores', 'Connectors'), L('MC4 originales de la misma marca en ambos lados (no mezclar marcas)', 'Genuine MC4 of the same brand on both sides (do not mix brands)'), 'Stäubli (MC4), Amphenol'],
        [L('Fusibles CC', 'DC fuses'), L('Tipo gPV (IEC 60269‑6), 1 000–1 500 V CC, en portafusibles seccionables', 'gPV type (IEC 60269‑6), 1,000–1,500 V DC, in disconnectable holders'), 'Mersen, Littelfuse, Eaton Bussmann'],
        [L('Seccionador CC', 'DC isolator'), L('Interruptor‑seccionador CC bajo carga (IEC 60947‑3, DC‑PV2)', 'DC load-break switch-disconnector (IEC 60947‑3, DC‑PV2)'), 'ABB, Schneider Electric, Santon'],
        [L('Protección contra sobretensiones', 'Surge protection'), L('DPS tipo 2 en CC (IEC 61643‑31) y tipo 1 o 2 en CA (UL 1449 / IEC 61643‑11), con MCOV según la tensión fase‑neutro (150 V en 120/240 V)', 'Type 2 SPD on DC (IEC 61643‑31) and type 1 or 2 on AC (UL 1449 / IEC 61643‑11), with MCOV per line‑neutral voltage (150 V on 120/240 V)'), 'DEHN, Phoenix Contact, Citel, OBO'],
        [L('Interruptor CA y diferencial', 'AC breaker and RCD'), L('Termomagnético para la salida del inversor; diferencial tipo A o B según el inversor', 'Thermal-magnetic breaker for the inverter output; type A or B RCD per inverter'), 'Schneider Electric, ABB, Siemens, Eaton'],
        [L('Cable CA', 'AC cable'), L('THHN/THWN‑2 en tubería (conduit) EMT o PVC', 'THHN/THWN‑2 in EMT or PVC conduit'), 'Phelps Dodge, Viakon, Southwire'],
        [L('Puesta a tierra', 'Grounding'), L('Dos varillas copperweld de 5/8" × 8 pies separadas al menos 1,8 m, conductor de electrodo 6 AWG de cobre desnudo y unión equipotencial de marcos y estructura, conectado a la tierra existente de la casa', 'Two 5/8" × 8 ft copper-clad rods at least 6 ft apart, 6 AWG bare copper electrode conductor and bonding of frames and racking, tied to the existing building ground'), 'Erico (nVent), Galvan'],
        [L('Estructura', 'Racking'), L('Aluminio anodizado y tornillería de acero inoxidable', 'Anodized aluminum and stainless-steel hardware'), 'K2 Systems, IronRidge, Unirac, Schletter'],
        [L('Monitoreo y medición', 'Monitoring and metering'), L('Monitoreo del inversor por Wi‑Fi; medidor bidireccional instalado según el RLGIE, Art. 50', 'Inverter Wi‑Fi monitoring; bidirectional meter installed per RLGIE, Art. 50'), L('del fabricante del inversor; medidor: la distribuidora', 'inverter manufacturer; meter: the utility')]
      ]
    };
  }

  /* ---------- Página ---------- */
  /* ---------- Páginas ---------- */
  function page(id, title, sub, kind) {
    const st = EXT.homeState && EXT.homeState();
    $(id).innerHTML = `<div class="intro"><h2>${title}</h2><p>${sub}</p></div><div id="${id}-b"><p class="note">${L('Calculando…', 'Computing…')}</p></div>`;
    const go = () => { const c = EXT.homeState().calc || EXT.homeCompute(); render(c, kind, id + '-b'); };
    if (st && st.calc) go(); else A().loadTmy().then(go);
  }
  EXT._test = { sizeCond, ftOf, faOf, design };   // para las pruebas automáticas (tests/)
  EXT.mount = () => page('p-mount', L('Montaje e instalación', 'Mounting and installation'), L('Cómo quedaría montado el sistema que diseñaste en Inicio: equipos, recorrido de la energía, protecciones y conductores.', 'How the system you designed on Home would be installed: equipment, energy path, protections and conductors.'), 'mount');
  EXT.install = () => page('p-install', L('Normativa y equipos', 'Regulations and equipment'), L('Lo que exige la ley hondureña para tu sistema y los equipos sugeridos para instalarlo.', 'What Honduran law requires for your system and suggested equipment to install it.'), 'law');
  let sc3 = null; const BUS = { bar: 100, main: 100 }, LEN = { trunk: null, home: null };
  // elevación de tensión en un tramo monofásico (ida y vuelta) a 75 °C, en % de la tensión nominal; misma resistencia que el resto del simulador
  const vRise = (I, Lm, awg, V) => I * window.SYS.wireR({ awg, len: Lm, mat: 'cu' }, 75) / V * 100;
  function riseCheck(d, inv) {
    if (!d.micro || LEN.trunk == null || LEN.home == null) return null;
    const V = inv.Vac, I = d.IacTot, tr = vRise(I, LEN.trunk, '12', V);
    const opts = ['12', '10', '8', '6'].map(g => ({ g, home: vRise(I, LEN.home, g, V) }));
    const pick = opts.find(o => tr + o.home <= 2) || opts[opts.length - 1];
    return { tr, opts, pick, tot: tr + pick.home };
  }
  // memoria de cálculo de un conductor (fórmulas con valores sustituidos)
  function condMemo(k) {
    if (!k) return '';
    return `<small class="memo">${L('Requisitos', 'Requirements')}: A<sub>75 °C</sub> = ${k.a75} A ≥ 1.25 × ${fx(k.I, 2)} = ${fx(1.25 * k.I, 2)} A ✓ · A<sub>90 °C</sub> × F<sub>t</sub> × F<sub>a</sub> = ${k.a90} × ${fx(k.Ft, 2)} × ${fx(k.Fa, 2)} = ${fx(k.corr, 1)} A ≥ ${fx(k.I, 2)} A ✓${k.ocpd ? ` · ${L('protegido por', 'protected by')} ${k.ocpd} A${SMALL[k.g] ? ` (≤ ${SMALL[k.g]} A, 240.4(D))` : ''}` : ''} · T<sub>amb</sub> ${fx(k.Ta, 0)} °C, ${k.n} ${L('conductores', 'conductors')}${k.over ? ` · <b style="color:var(--bad)">${L('excede la tabla', 'exceeds table')}</b>` : ''}</small>`;
  }
  const OPEN = { prot: false, memo: false };   // secciones desplegables: se recuerda si están abiertas al recalcular
  /* ---------- Memoria de cálculo (fórmulas, sustitución y resultado) ----------
     Etiquetas: [N] referencia normativa NEC/IEC (no es automáticamente obligatoria en Honduras),
     [R] recomendación de diseño, [S] supuesto académico, [P] dato pendiente. */
  function memoHTML(c, d) {
    const inv = c.inv, m = c.m, tag = t => `<span class="mtag m${t}">${t}</span>`;
    const row = (t, f, sub, r, ref) => `<tr><td>${tag(t)}</td><td>${f}</td><td>${sub}</td><td><b>${r}</b></td><td><small>${ref}</small></td></tr>`;
    const sec = (n, title, rows) => `<tr class="msec"><td colspan="5">${n}. ${title}</td></tr>${rows.join('')}`;
    const r1 = riseCheck(d, inv);
    return `<div class="tscroll"><table class="t memo-t"><thead><tr><th></th><th>${L('Magnitud / fórmula', 'Quantity / formula')}</th><th>${L('Sustitución', 'Substitution')}</th><th>${L('Resultado', 'Result')}</th><th>${L('Fuente', 'Source')}</th></tr></thead><tbody>
      ${sec(1, L('Generador fotovoltaico', 'PV generator'), [
        row('S', 'P<sub>CC</sub> = n × P<sub>STC</sub>', `${c.n} × ${fx(m.Pstc, 0)} W`, `${fx(c.kWp, 3)} kWp`, L('ficha del módulo', 'module datasheet')),
        row('N', 'V<sub>oc,frío</sub> = V<sub>oc</sub> + β·(T<sub>mín</sub> − 2 − 25)', `${fx(m.Voc, 2)} + (${fx(m.bV, 4)})·(${fx(c.Tmin, 1)} − 27)`, `${fx(m.Voc + m.bV * (c.Tmin - 27), 2)} V ${L('por módulo', 'per module')}`, 'NEC 690.7(A); T<sub>mín</sub>: TMY PVGIS'),
        row('N', 'I<sub>máx</sub> = 1.25 × I<sub>sc</sub>', `1.25 × ${fx(m.Isc, 2)}`, `${fx(1.25 * m.Isc, 2)} A`, 'NEC 690.8(A)(1)')])}
      ${sec(2, L('Inversor', 'Inverter'), [
        row('S', 'P<sub>CA</sub> = N<sub>inv</sub> × P<sub>aco</sub>', `${c.nInv} × ${fx(inv.Paco, 0)} W`, `${fx(c.kWac, 3)} kW`, L('base CEC (Sandia)', 'CEC database (Sandia)')),
        row('S', 'CC/CA = P<sub>CC</sub> / P<sub>CA</sub>', `${fx(c.kWp, 3)} / ${fx(c.kWac, 3)}`, fx(c.kWp / c.kWac, 3), '—'),
        row('N', 'I<sub>CA</sub> = P<sub>aco</sub> / V', `${fx(inv.Paco, 0)} / ${inv.Vac}`, `${fx(d.Iac, 2)} A`, 'NEC 690.8(A)(3)'),
        row('S', L('Recorte anual', 'Annual clipping'), L('Σ (P<sub>CA sin límite</sub> − P<sub>CA</sub>) hora a hora', 'Σ hourly (unlimited − limited AC power)'), `${fx(c.clipE || 0, 0)} kWh`, L('modelo de Sandia', 'Sandia model'))])}
      ${sec(3, L('Protecciones', 'Protections'), [
        row('N', 'OCPD ≥ 1.25 × I<sub>CA</sub>', `1.25 × ${fx(d.Iac, 2)} = ${fx(1.25 * d.Iac, 2)} A`, d.micro ? `${d.ocpd} A (${L('máx. del circuito del fabricante', 'manufacturer branch max')})` : `${d.ocpd} A`, 'NEC 690.9, 240.6'),
        row('N', L('Interruptor en el tablero ≥ 1.25 × ΣI<sub>CA</sub>', 'Panel breaker ≥ 1.25 × ΣI<sub>AC</sub>'), `1.25 × ${fx(d.IacTot, 2)} = ${fx(1.25 * d.IacTot, 2)} A`, `${d.mainOcpd} A`, 'NEC 705.12(B)'),
        row('N', L('Regla del 120 %', '120 % rule'), `${d.mainOcpd} + ${BUS.main} ≤ 1.2 × ${BUS.bar}`, `${d.mainOcpd + BUS.main} ≤ ${fx(1.2 * BUS.bar, 0)} A ${d.mainOcpd + BUS.main <= 1.2 * BUS.bar ? '✓' : '✗'}`, 'NEC 705.12(B)(3)(2)'),
        ...(d.bat ? [row('N', L('Protección CC de baterías ≥ 1.25 × I<sub>bat</sub>', 'Battery DC protection ≥ 1.25 × I<sub>bat</sub>'), `1.25 × ${fx(d.bat.I, 1)} = ${fx(1.25 * d.bat.I, 1)} A`, `${d.bat.ocpd} A`, 'NEC 706.31, 240.6')] : [])])}
      ${sec(4, L('Conductores', 'Conductors'), [
        ...(d.condDC ? [row('N', L('CC por string', 'DC per string'), `A<sub>90</sub>·F<sub>t</sub>·F<sub>a</sub> = ${d.condDC.a90}·${fx(d.condDC.Ft, 2)}·${fx(d.condDC.Fa, 2)} = ${fx(d.condDC.corr, 1)} ≥ ${fx(d.condDC.I, 2)} A; A<sub>75</sub> = ${d.condDC.a75} ≥ ${fx(1.25 * d.condDC.I, 2)} A`, `${d.condDC.g} AWG`, 'NEC 690.8(B), 310.15, 310.16')] : []),
        row('N', L('CA salida del inversor', 'AC inverter output'), `${fx(d.condAC.corr, 1)} ≥ ${fx(d.condAC.I, 2)} A; ${d.condAC.a75} ≥ ${fx(1.25 * d.condAC.I, 2)} A`, `${d.acAwg} AWG`, 'NEC 310.15, 310.16, 240.4(D)'),
        row('N', L('CA al tablero', 'AC to panel'), `${fx(d.condMain.corr, 1)} ≥ ${fx(d.condMain.I, 2)} A; ${d.condMain.a75} ≥ ${fx(1.25 * d.condMain.I, 2)} A`, `${d.mainAwg} AWG`, 'NEC 310.15, 310.16'),
        r1 ? row('R', 'ΔV = 2·I·L·R / V', `${L('troncal', 'trunk')} ${fx(r1.tr, 2)} % + ${L('tablero', 'panel')} ${fx(r1.pick.home, 2)} %`, `${fx(r1.tot, 2)} % ≤ 2 %`, L('guía del fabricante (verificar)', 'manufacturer guidance (verify)')) : row('P', 'ΔV = 2·I·L·R / V', L('faltan las longitudes', 'lengths missing'), '—', '—'),
        ...(d.bat ? [row('N', L('Baterías CC', 'Battery DC'), `${fx(d.bat.cond.corr, 1)} ≥ ${fx(d.bat.I, 1)} A`, `${d.bat.cond.g} AWG`, 'NEC 706.30, 310.16')] : [])])}
      ${sec(5, L('Puesta a tierra y DPS', 'Grounding and SPD'), [
        row('N', 'EGC', `${L('según la protección', 'per OCPD')}: ${d.ocpd} A → ${d.egcAc} AWG; ${d.mainOcpd} A → ${d.egcMain} AWG`, `${d.egcAc} / ${d.egcMain} AWG`, 'NEC 250.122'),
        row('N', 'GEC', L('electrodos de varilla', 'rod electrodes'), `${d.gec} AWG Cu`, 'NEC 250.66(A), 250.64(B)'),
        row('N', L('Electrodos', 'Electrodes'), L('2 varillas a ≥ 1.8 m, o 1 con ≤ 25 Ω', '2 rods ≥ 6 ft apart, or 1 with ≤ 25 Ω'), '2 × 5/8" × 8 ft', 'NEC 250.53(A)(2)'),
        row('N', 'DPS MCOV', `${L('fase‑neutro', 'line‑neutral')} ${d.SPDac.sys}`, `≥ ${d.SPDac.ln} V`, 'NEC 230.67, 242; UL 1449'),
        row('P', L('Capacidad interruptiva', 'Interrupting rating'), L('requiere la corriente de cortocircuito disponible de la ENEE', 'requires available fault current from ENEE'), '—', 'NEC 110.9, 110.10')])}
      ${sec(6, L('Producción', 'Production'), [
        row('S', 'Y<sub>f</sub> = E<sub>CA</sub> / P<sub>CC</sub>', `${fx(c.tot.pv, 0)} / ${fx(c.kWp, 3)}`, `${fx(c.tot.pv / c.kWp, 0)} kWh/kWp`, 'IEC 61724‑1'),
        row('S', 'PR = E<sub>CA</sub> / (H<sub>plano</sub> × P<sub>CC</sub>)', `${fx(c.tot.pv, 0)} / (${fx(c.Hpoa, 0)} × ${fx(c.kWp, 3)})`, `${fx(c.PR * 100, 1)} %`, 'IEC 61724‑1; TMY PVGIS')])}
    </tbody></table></div><p class="note"><b>${L('Etiquetas.', 'Tags.')}</b> ${L('N: referencia normativa (NEC 2023 / IEC); en Honduras aplica lo que adopte la autoridad competente. R: recomendación de diseño. S: cálculo o supuesto del simulador. P: dato pendiente.', 'N: normative reference (NEC 2023 / IEC); in Honduras what the authority adopts applies. R: design recommendation. S: simulator calculation or assumption. P: pending data.')}</p>`;
  }
  EXT.memoHTML = c => memoHTML(c, design(c));
  EXT.brk = brk; EXT.exportableSVG = exportableSVG;
  // piezas del informe del proyecto: memoria de cálculo y diagrama unifilar sin depender de la página Montaje
  EXT.reportParts = c => {
    if (!c || c.farm) return null;
    const d = design(c), box = document.createElement('div');
    SLD_OUT = box; try { drawSLD(c, d); } finally { SLD_OUT = null; }
    const sv = box.querySelector('svg');
    return { d, memo: memoHTML(c, d), sld: sv ? exportableSVG(sv) : '' };
  };
  EXT.sldSVG = () => { const sv = document.querySelector('#sld2 svg'); return sv ? exportableSVG(sv) : null; };
  // SVG autónomo: resuelve las variables CSS y agrega fondo blanco
  function exportableSVG(sv) {
    const cs = getComputedStyle(document.documentElement);
    let t = sv.outerHTML.replace(/var\((--[a-z0-9-]+)\)/gi, (_, v) => cs.getPropertyValue(v).trim() || '#333');
    t = t.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace(/(<svg[^>]*>)/, '$1<rect x="-60" y="0" width="100%" height="100%" fill="#ffffff"/>');
    return t;
  }
  function render(c, kind, target) {
    const d = design(c), b = brands(), esc = A().esc, kpi = A().kpi, inv = c.inv;
    if (kind === 'mount') {
      $(target).innerHTML = `
      <div class="card"><div class="chead"><div><h3>${L('Montaje del sistema en 3D', 'System installation in 3D')}</h3><p class="sub">${d.micro ? L('Recorrido de la energía: paneles con microinversor (CC → CA en cada panel) → cable troncal CA → protección y seccionador CA → tablero (interruptor FV y DPS) → medidor bidireccional → red de la ENEE.', 'Energy path: panels with microinverter (DC → AC at each panel) → AC trunk cable → AC protection and disconnect → panelboard (PV breaker and SPD) → bidirectional meter → ENEE grid.') : L('Recorrido de la energía: paneles → caja de protecciones CC → inversor → protecciones CA → tablero (interruptor FV y DPS) → medidor bidireccional → red de la ENEE.', 'Energy path: panels → DC protection box → inverter → AC protections → panelboard (PV breaker and SPD) → bidirectional meter → ENEE grid.')}</p></div></div>
        <div class="inst3d"><div id="inst3d" class="c3d"></div><p class="hint">${L('Arrastra para girar · rueda o pellizco para acercar', 'Drag to rotate · scroll or pinch to zoom')}</p></div></div>
      <div class="card" style="margin-top:24px"><h3>${L('Diagrama unifilar', 'Single-line diagram')}</h3><p class="sub">${L('Protecciones y conductores calculados con los criterios del NEC (NFPA 70), artículos 690, 705 y 250.', 'Protections and conductors sized with NEC (NFPA 70) criteria, articles 690, 705 and 250.')}</p><div style="overflow-x:auto" id="sld2"></div><div class="btns" style="justify-content:flex-end;margin-top:10px"><button class="btn sm" id="sldSvg">⬇ SVG</button><button class="btn sm" id="sldPdf">🖨 ${L('Imprimir / PDF', 'Print / PDF')}</button></div></div>
      <details class="card memo-card" id="memoCard" style="margin-top:24px" ${OPEN.memo ? 'open' : ''}><summary><h3 style="display:inline">📐 ${L('Memoria de cálculo', 'Calculation report')}</h3> <span class="sub">${L('fórmulas, sustitución numérica, resultados y fuentes', 'formulas, numerical substitution, results and sources')}</span></summary><div id="memoBox" style="margin-top:12px"></div></details>
      <div class="grid g-2" style="margin-top:24px">
        <details class="card memo-card" id="protCard" ${OPEN.prot ? 'open' : ''}><summary><h3 style="display:inline">🔌 ${L('Protecciones y conductores', 'Protections and conductors')}</h3> <span class="sub">${L('interruptores, fusibles, calibres, tierra y DPS', 'breakers, fuses, wire sizes, grounding and SPD')}</span></summary><div class="tscroll" style="margin-top:12px"><table class="t"><thead><tr><th>${L('Elemento', 'Element')}</th><th>${L('Especificación', 'Specification')}</th></tr></thead><tbody>
          <tr class="envrow"><td>${L('Condiciones de instalación', 'Installation conditions')}</td><td><span class="busin">${L('T ambiente de diseño', 'Design ambient T')} <input class="inp" type="number" id="envTa" value="${d.TaBase}" min="10" max="60" step="1"> °C ${ENV.Ta == null ? `<small>(${L('máx. horaria del año típico', 'hourly max of typical year')})</small>` : ''}</span>${d.micro ? '' : ` · <label class="busin"><input type="checkbox" id="envRoof" ${ENV.roof ? 'checked' : ''}> ${L('tubería CC al sol a < 23 mm del techo (+33 °C, 310.15(B)(2))', 'DC raceway in sun < 23 mm above roof (+33 °C, 310.15(B)(2))')}</label> · <span class="busin">${L('conductores CC en la tubería', 'DC conductors in raceway')} <input class="inp" type="number" id="envN" value="${d.nDC}" min="1" max="60" step="1"></span>`}<br><small>${L('Factores de la tabla 310.15(B)(1)(1) y 310.15(C)(1) del NEC 2023 (referencia de diseño; en Honduras verificar el código adoptado). Cobre, aislamiento de 90 °C y terminales de 75 °C.', 'Factors from NEC 2023 tables 310.15(B)(1)(1) and 310.15(C)(1) (design reference; in Honduras check the adopted code). Copper, 90 °C insulation, 75 °C terminals.')}</small></td></tr>
          ${d.micro ? `<tr><td>${L('Circuitos de microinversores', 'Microinverter branch circuits')}</td><td>${d.branch.n} × ${L('hasta', 'up to')} ${d.branch.per} ${L('micros por circuito de 20 A', 'micros per 20 A circuit')}</td></tr>` : `<tr><td>${L('Strings', 'Strings')}</td><td>${c.nInv} ${L('inversor(es)', 'inverter(s)')} × ${d.s.ns} × ${d.s.s} ${L('paneles', 'panels')}</td></tr>
          <tr><td>${L('Voltaje máximo del string (frío)', 'Maximum string voltage (cold)')}</td><td>${fx(d.VocMax, 0)} V ${L('≤', '≤')} ${fx(inv.Vdcmax, 0)} V</td></tr>
          <tr><td>${L('Corriente de diseño CC (1,56 × I<sub>sc</sub>)', 'DC design current (1.56 × I<sub>sc</sub>)')}</td><td>${fx(d.I156, 1)} A</td></tr>
          <tr><td>${L('Cable solar CC (por string)', 'DC solar cable (per string)')}</td><td>${d.dcAwg} AWG (${MM2[d.dcAwg]} mm²) PV Wire / H1Z2Z2‑K · I<sub>máx</sub> = 1.25 × I<sub>sc</sub> = ${fx(1.25 * d.Isc, 2)} A <small>(NEC 690.8(A)(1))</small><br>${condMemo(d.condDC)}</td></tr>
          <tr><td>${L('Fusibles de string', 'String fuses')}</td><td>${d.fuse ? `gPV ${d.fuse} A, 1000 V · <small>${L('verificar que no supere el fusible máximo en serie del módulo (dato de la ficha, no disponible en la base)', 'check it does not exceed the module max series fuse (datasheet value, not in the database)')}</small>` : L('No requeridos (menos de 3 strings en paralelo)', 'Not required (fewer than 3 parallel strings)')}</td></tr>
          <tr><td>${L('Seccionador CC', 'DC isolator')}</td><td>≥ ${fx(d.dcIso.V, 0)} V · ≥ ${d.dcIso.I} A</td></tr>
          <tr><td>${L('DPS CC', 'DC SPD')}</td><td>${L('Tipo 2', 'Type 2')}, U<sub>cpv</sub> ≥ ${d.SPDdc} V</td></tr>`}
          ${(() => { const nIn = d.micro ? 1 : Math.max(1, d.strPar), Iin = d.Isc * nIn, lim = inv.Iscmax; return `<tr><td>${L('Corriente de entrada al inversor', 'Inverter input current')}</td><td>I<sub>sc</sub> ${d.micro ? L('del módulo', 'of the module') : `× ${nIn} string(s)`} = ${fx(Iin, 2)} A · ${lim ? (Iin <= lim ? `≤ ${fx(lim, 1)} A <span class="badge ok">${L('cumple', 'complies')}</span>` : `> ${fx(lim, 1)} A <span class="badge bad">${L('excede la ficha: puede dañar el equipo', 'exceeds datasheet: may damage the unit')}</span>`) + ` <small>(${L('I<sub>sc</sub> máxima de entrada de la ficha', 'datasheet max input I<sub>sc</sub>')})</small>` : `<span class="badge warn">${L('Dato pendiente', 'Pending data')}</span> <small>${L('La base CEC no trae la I<sub>sc</sub> máxima de entrada del fabricante. Verifícala en la ficha técnica (o regístrala en el panel de administración, campo «Corriente de cortocircuito máxima»).', 'The CEC database lacks the manufacturer max input I<sub>sc</sub>. Check the datasheet (or enter it in the admin panel, "Max short-circuit current" field).')}</small>`}</td></tr>`; })()}
          ${d.bat ? `<tr><td>${L('Circuito de baterías (CC)', 'Battery circuit (DC)')}</td><td>I = P / (η × V<sub>mín</sub>) = ${fx(d.bat.P, 0)} W / (0.95 × ${fx(d.bat.Vmin, 1)} V) = ${fx(d.bat.I, 1)} A · ${L('protección CC', 'DC protection')} ${d.bat.ocpd} A (≥ 1.25 × I) · ${d.bat.cond.g} AWG · EGC ${d.bat.egc} AWG <small>(NEC 706.30, 706.31, 480)</small><br>${condMemo(d.bat.cond)}<small class="memo">${L('Usar fusible o interruptor CC listado con capacidad interruptiva suficiente para la corriente de cortocircuito del banco (dato del fabricante de la batería).', 'Use a listed DC fuse or breaker with interrupting rating sufficient for the bank short-circuit current (battery manufacturer data).')}</small></td></tr>` : ''}
          <tr><td>${L('Corriente máxima CA por inversor', 'Maximum AC current per inverter')}</td><td>${fx(d.Iac, 1)} A ${d.ph3 ? '(3φ)' : ''}</td></tr>
          <tr><td>${L('Interruptor CA del inversor', 'Inverter AC breaker')}</td><td>${d.ocpd} A ${d.ph3 ? '3P' : '2P'}</td></tr>
          <tr><td>${L('Cable CA', 'AC cable')}${d.micro ? ` <small>(${L('troncal', 'trunk')})</small>` : ''}</td><td>${d.acAwg} AWG THHN/THWN‑2 · ${L('tierra de equipos (EGC)', 'equipment ground (EGC)')} ${d.egcAc} AWG <small>(NEC 250.122, ${d.ocpd} A)</small><br>${condMemo(d.condAC)}${d.micro && d.acAwg !== d.condAC.g ? ` <small>${L('(el cable troncal del fabricante es 12 AWG)', '(the manufacturer trunk cable is 12 AWG)')}</small>` : ''}</td></tr>
          <tr><td>${L('Corriente CA total del sistema', 'Total system AC current')}</td><td>${fx(d.IacTot, 1)} A</td></tr>
          <tr><td>${L('Interruptor de conexión en el tablero', 'Interconnection breaker at panelboard')}</td><td>${d.mainOcpd} A ${d.ph3 ? '3P' : '2P'} · ${L('cable', 'cable')} ${(riseCheck(d, inv) || { pick: { g: d.mainAwg } }).pick.g} AWG${d.mainAwg !== d.mainAwgMin ? ` <small>(${L(`${d.mainAwgMin} AWG cumple por ampacidad; 12 AWG limita la elevación de tensión de los micros`, `${d.mainAwgMin} AWG meets ampacity; 12 AWG limits microinverter voltage rise`)})</small>` : ''} · EGC ${d.egcMain} AWG${d.mainAwg !== d.mainAwgMin ? ` <small>(${L('aumentado igual que los conductores, NEC 250.122(B)', 'upsized like the conductors, NEC 250.122(B)')})</small>` : ''}</td></tr>
          ${d.micro ? (() => { const r = riseCheck(d, inv); return `<tr><td>${L('Elevación de tensión en CA', 'AC voltage rise')}</td><td><span class="busin">${L('Cable troncal', 'Trunk cable')} <input class="inp" type="number" id="lenTrunk" value="${LEN.trunk ?? ''}" min="0" max="200" step="0.5" placeholder="m"> m · ${L('protección CA → tablero', 'AC protection → panel')} <input class="inp" type="number" id="lenHome" value="${LEN.home ?? ''}" min="0" max="300" step="0.5" placeholder="m"> m</span><br>${r ? `${L('Troncal 12 AWG', 'Trunk 12 AWG')}: ${fx(r.tr, 2)} % · ${L('tramo al tablero', 'home run')} ${r.pick.g} AWG: ${fx(r.pick.home, 2)} % → ${L('total', 'total')} <b>${fx(r.tot, 2)} %</b> ${r.tot <= 2 ? `<span class="badge ok">≤ 2 %</span>` : `<span class="badge bad">> 2 %</span>`}<br><small>${L(`Calibre mínimo del tramo al tablero que cumple el objetivo de diseño ≤ 2 %: <b>${r.pick.g} AWG</b>. I = ${fx(d.IacTot, 2)} A, R del cobre a 75 °C.`, `Minimum home-run gauge meeting the ≤ 2 % design target: <b>${r.pick.g} AWG</b>. I = ${fx(d.IacTot, 2)} A, copper R at 75 °C.`)}</small>` : `<span class="badge warn">${L('Dato faltante', 'Missing data')}</span> <small>${L('Escribe las dos longitudes (en metros, de ida) para calcular la elevación de tensión. Sin ellas se recomienda 12 AWG como mínimo.', 'Enter both one-way lengths (meters) to compute voltage rise. Without them, 12 AWG minimum is recommended.')}</small>`}<br><small>${L('Objetivo de diseño: elevación total ≤ 2 % para que los micros no se desconecten por sobretensión (guía del fabricante; verificar la versión vigente).', 'Design target: total rise ≤ 2 % so the micros do not trip on overvoltage (manufacturer guidance; check the current version).')}</small></td></tr>`; })() : ''}
          ${d.micro || d.ocpd !== d.mainOcpd ? `<tr><td>${L('Coordinación de protecciones', 'Protection coordination')}</td><td>${L(`${d.ocpd} A (salida) y ${d.mainOcpd} A (tablero) en serie: la corriente de los inversores está limitada a ${fx(d.IacTot, 1)} A y una falla desde la red pasa por el de ${d.mainOcpd} A. El de ${d.ocpd} A actúa como seccionador visible.`, `${d.ocpd} A (output) and ${d.mainOcpd} A (panelboard) in series: inverter current is limited to ${fx(d.IacTot, 1)} A and a grid-fed fault passes through the ${d.mainOcpd} A breaker. The ${d.ocpd} A breaker acts as a visible disconnect.`)} <small>(NEC 240.21, 705.30)</small></td></tr>` : ''}
          <tr><td>${L('Regla del 120 % de la barra', '120 % busbar rule')}</td><td><span class="busin">${L('Barra', 'Busbar')} <input class="inp" type="number" id="busBar" value="${BUS.bar}" min="40" max="1200" step="5"> A · ${L('principal', 'main')} <input class="inp" type="number" id="busMain" value="${BUS.main}" min="15" max="1200" step="5"> A</span> → ${d.mainOcpd} + ${BUS.main} = ${d.mainOcpd + BUS.main} A ${d.mainOcpd + BUS.main <= 1.2 * BUS.bar ? `≤ ${fx(1.2 * BUS.bar, 0)} A <span class="badge ok">${L('cumple', 'complies')}</span>` : `> ${fx(1.2 * BUS.bar, 0)} A <span class="badge bad">${L('no cumple', 'does not comply')}</span>`} · ${L('interruptor FV en el extremo opuesto al principal', 'PV breaker at the opposite end from the main')} <small>(NEC 705.12(B)(3)(2))</small></td></tr>
          <tr><td>${L('DPS CA', 'AC SPD')}</td><td>${L('<b>Ubicación: tablero principal / acometida</b> (obligatorio en viviendas, NEC 230.67); un segundo DPS junto a la protección CA solo si el tramo es largo (> 10 m, IEC 60364‑7‑712)', '<b>Location: main panelboard / service</b> (required for dwellings, NEC 230.67); a second SPD by the AC protection only for long runs (> 10 m, IEC 60364‑7‑712)')} · ${L('Tipo 1 o 2, listado UL 1449', 'Type 1 or 2, UL 1449 listed')} · MCOV ≥ ${d.SPDac.ln} V ${L('fase‑neutro', 'line‑neutral')} (${L('o', 'or')} ≥ ${d.SPDac.ll} V ${L('fase‑fase', 'line‑line')}) · ${d.SPDac.sys} <small>(NEC 230.67, 242)</small></td></tr>
          <tr><td>${L('Puesta a tierra: electrodos', 'Grounding: electrodes')}</td><td>${L('2 varillas 5/8" × 8 pies separadas ≥ 1,8 m (o 1 varilla con ≤ 25 Ω medidos), unidas al sistema de electrodos de la acometida existente', '2 × 5/8" × 8 ft rods spaced ≥ 6 ft (or 1 rod measuring ≤ 25 Ω), bonded to the existing service grounding electrode system')} <small>(NEC 250.52, 250.53(A)(2), 250.50, 690.47)</small></td></tr>
          <tr><td>${L('Conductor del electrodo (GEC)', 'Grounding electrode conductor (GEC)')}</td><td>${d.gec} AWG Cu ${L('desnudo', 'bare')} (${L('8 AWG solo dentro de tubería', '8 AWG only in conduit')}) <small>(NEC 250.66(A), 250.64(B))</small></td></tr>
          <tr><td>${L('Tierra de equipos (EGC)', 'Equipment grounding (EGC)')}</td><td>${d.egcAc} AWG ${L(`en el circuito de ${d.ocpd} A`, `on the ${d.ocpd} A circuit`)} · ${d.egcMain} AWG ${L(`en el de ${d.mainOcpd} A`, `on the ${d.mainOcpd} A one`)} · ${L('unión de marcos y estructura', 'bonding of frames and racking')} <small>(NEC 250.122, 690.43)</small></td></tr>
          ${d.micro ? `<tr><td>${L('Apagado rápido', 'Rapid shutdown')}</td><td>${L('Cumplido por los microinversores (verificar el listado del modelo); placa de apagado rápido en la acometida', 'Met by the microinverters (check the model listing); rapid shutdown label at the service')} <small>(NEC 690.12, 690.56(C))</small></td></tr>` : `<tr><td>${L('Apagado rápido', 'Rapid shutdown')}</td><td>${L('Requerido en techos: optimizadores o dispositivos MLPE listados, o inversor con función certificada', 'Required on roofs: listed optimizers or MLPE devices, or inverter with certified function')} <small>(NEC 690.12)</small></td></tr>`}
          <tr><td>${L('Placas y directorio', 'Labels and directory')}</td><td>${L('Directorio de fuentes en el tablero y el medidor; aviso de doble fuente junto al interruptor FV', 'Source directory at the panelboard and meter; dual-source warning next to the PV breaker')} <small>(NEC 705.10, 705.12(B)(3), 690.56)</small></td></tr>
          <tr><td>${L('Voltaje en frío del panel', 'Panel cold voltage')}</td><td>${fx(d.micro ? d.VocMax : d.VocMax / Math.max(1, d.s.s), 1)} V ${L('por panel con T<sub>mín</sub> del clima − 2 °C de margen', 'per panel at weather T<sub>min</sub> − 2 °C margin')}${d.micro ? ` ≤ ${fx(inv.Vdcmax, 0)} V` : ''}</td></tr>
        </tbody></table></div><p class="note">${L('Valores orientativos para un anteproyecto. El diseño final debe verificar las fichas técnicas (fusible máximo en serie del módulo, corrientes del inversor) y lo firma un ingeniero electricista colegiado.', 'Indicative values for a preliminary design. The final design must check the datasheets (module maximum series fuse, inverter currents) and be signed by a licensed electrical engineer.')}</p></details>
        <div class="card"><h3>${L('Resumen del sistema', 'System summary')}</h3><div class="kpis">${kpi(L('Paneles', 'Panels'), c.n)}${kpi(L('Potencia', 'Power'), fx(c.kWp, 2), 'kWp')}${kpi(L('Inversor', 'Inverter'), c.nInv + ' ×', esc(inv.name.split(' (')[0]))}${kpi(L('Potencia CA', 'AC power'), fx(c.kWac, 2), 'kW', 'exact')}${kpi(L('Relación CC/CA', 'DC/AC ratio'), fx(c.kWp / Math.max(c.kWac, 1e-9), 2), '', 'exact')}</div>${c.kWp / c.kWac > 1.35 ? `<p class="note">${L(`Con una relación CC/CA de ${fx(c.kWp / c.kWac, 2)}, el inversor limitará la potencia en las horas de más sol (recorte). Es un diseño válido, pero la pérdida debe documentarse; con un panel de 440 W y un micro de 290 VA ronda el 4 % de la energía anual en Tegucigalpa.`, `With a DC/AC ratio of ${fx(c.kWp / c.kWac, 2)}, the inverter will limit power at peak sun hours (clipping). It is a valid design, but the loss should be documented; with a 440 W panel and a 290 VA micro it is about 4 % of annual energy in Tegucigalpa.`)}</p>` : ''}
          <p class="note">${L('Para cambiar el diseño, vuelve a Inicio. Las marcas sugeridas y la revisión legal están en la última pestaña.', 'To change the design, go back to Home. Suggested brands and the legal review are in the last tab.')}</p><div class="btns" style="margin-top:12px"><button class="btn" data-go3="home">${L('← Cambiar el diseño', '← Change the design')}</button><button class="btn pri" data-go3="install">${L('Normativa y equipos →', 'Regulations and equipment →')}</button></div></div>
      </div>`;
      $(target).querySelectorAll('[data-go3]').forEach(x => x.onclick = () => A().go(x.dataset.go3));
      [['protCard', 'prot'], ['memoCard', 'memo']].forEach(([id, k]) => { const el = $(target).querySelector('#' + id); if (el) el.ontoggle = () => { OPEN[k] = el.open; }; });
      const rr = () => setTimeout(() => render(c, kind, target), 0);
      if ($('envTa')) $('envTa').onchange = e => { const v = parseFloat(e.target.value); ENV.Ta = isFinite(v) ? Math.max(-10, Math.min(70, v)) : null; rr(); };
      if ($('envRoof')) $('envRoof').onchange = e => { ENV.roof = e.target.checked; rr(); };
      if ($('envN')) $('envN').onchange = e => { const v = parseInt(e.target.value); ENV.nDC = v > 0 ? v : null; rr(); };
      [['lenTrunk', 'trunk'], ['lenHome', 'home']].forEach(([id, k]) => { const i = $(id); if (i) i.onchange = () => { const v = parseFloat(i.value); LEN[k] = isFinite(v) && v >= 0 ? v : null; setTimeout(() => render(c, kind, target), 0); }; });
      [['busBar', 'bar'], ['busMain', 'main']].forEach(([id, k]) => { const i = $(id); if (i) i.onchange = () => { const v = +i.value; if (v > 0) BUS[k] = v; setTimeout(() => render(c, kind, target), 0); }; });
      drawSLD(c, d); init3d(c, d);
      $('memoBox').innerHTML = memoHTML(c, d);
      $('sldSvg').onclick = () => { const t = EXT.sldSVG(); if (!t) return; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'image/svg+xml' })); a.download = 'diagrama-unifilar.svg'; a.click(); };
      $('sldPdf').onclick = () => { const t = EXT.sldSVG(); if (!t) return; const w = window.open('', '_blank'); if (!w) return; w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${L('Diagrama unifilar', 'Single-line diagram')}</title><style>body{font-family:Inter,system-ui,sans-serif;margin:16mm}h1{font-size:18px}svg{width:100%;height:auto}@page{size:landscape}</style></head><body><h1>${L('Diagrama unifilar', 'Single-line diagram')} · simuladorfotovoltaico.online</h1>${t}<p style="font-size:11px;color:#555">${L('Generado', 'Generated')}: ${new Date().toLocaleString()} · ${L('Valores orientativos; requiere revisión y firma de un ingeniero electricista colegiado.', 'Indicative values; requires review and signature by a licensed electrical engineer.')}</p></body></html>`); w.document.close(); w.focus(); setTimeout(() => w.print(), 400); };
      return;
    }
    const law = EXT.lawChecks(c);
    const okN = law.filter(x => !x.info && x.ok).length, totN = law.filter(x => !x.info).length;
    $(target).innerHTML = `
      <div class="card"><div class="chead"><div><h3>${L('Lo que dice la ley en Honduras', 'What Honduran law says')}</h3><p class="sub">${L('Usuarios autoproductores conectados a la red de distribución.', 'Self-generating users connected to the distribution network.')}</p></div>${totN ? `<span class="badge ${okN === totN ? 'ok' : 'bad'}">${okN}/${totN} ${L('requisitos cumplidos', 'requirements met')}</span>` : ''}</div>
        <ul class="checks cols2">${law.map(x => `<li class="${x.info ? 'info' : x.ok ? 'ok' : x.warn ? 'warn' : 'bad'}"><i>${x.info ? 'i' : x.ok ? '✓' : '!'}</i><div><b>${x.t}</b><span>${x.d}</span></div></li>`).join('')}</ul></div>
      <div class="grid g-2" style="margin-top:24px">
        <div class="card" style="grid-column:1/-1"><h3>${L('Paneles de última generación (2026)', 'Latest-generation panels (2026)')}</h3><p class="sub">${L('Modelos de fabricantes de primer nivel según publicaciones de 2026; las cifras varían entre fuentes, verifica la ficha técnica.', 'Tier‑1 manufacturer models according to 2026 publications; figures vary between sources, check the datasheet.')}</p>
          <table class="t"><thead><tr><th>${L('Marca', 'Brand')}</th><th>${L('Modelo', 'Model')}</th><th>${L('Potencia · eficiencia', 'Power · efficiency')}</th></tr></thead><tbody>${b.panels.map(r => `<tr><td><b>${r[0]}</b></td><td style="text-align:left;white-space:normal">${r[1]}</td><td style="white-space:normal">${r[2]}</td></tr>`).join('')}</tbody></table>
          <p class="note">${L('Los módulos de la simulación detallada vienen de la base de datos CEC (2019) porque incluyen los parámetros verificados de hoja técnica; los de esta tabla son las versiones actuales del mercado.', 'Modules in the detailed simulation come from the CEC database (2019) because it includes verified datasheet parameters; the ones in this table are current market versions.')}</p></div>
      </div>
      <div class="card" style="margin-top:24px"><h3>${L('Cableado, protecciones y demás dispositivos', 'Wiring, protections and other devices')}</h3><div class="tscroll"><table class="t"><thead><tr><th>${L('Dispositivo', 'Device')}</th><th style="text-align:left">${L('Qué pedir', 'What to ask for')}</th><th style="text-align:left">${L('Marcas de referencia', 'Reference brands')}</th></tr></thead><tbody>${b.bos.map(r => `<tr><td><b>${r[0]}</b></td><td style="text-align:left;white-space:normal">${r[1]}</td><td style="text-align:left;white-space:normal">${r[2]}</td></tr>`).join('')}</tbody></table></div></div>`;
  }

  /* ---------- Diagrama unifilar (SVG) ---------- */
  function drawSLD(c, d) {
    if (d.hybrid) return drawSLDHybrid(c, d);
    const esc = A().esc, m = c.m, inv = c.inv, short = s => s.replace(/Co\., Ltd\.|Inc\.|Green Energy Technology|Solar /g, '').trim();
    const DC = 'var(--bad)', AC = 'var(--s1)', GN = 'var(--ok)';
    const T = (x, y, t, o = {}) => `<text x="${x}" y="${y}" text-anchor="${o.a || 'middle'}" font-size="${o.s || 13}" font-weight="${o.w || 400}" fill="${o.c || 'var(--ink2)'}">${t}</text>`;
    const ln = (x1, y1, x2, y2, col, w = 2.4, dash = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ''} stroke-linecap="round"/>`;
    const box = (x, y, w, h, col, title, lines, icon) => `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="var(--surface2)" stroke="${col}" stroke-width="2"/><rect x="${x}" y="${y}" width="7" height="${h}" rx="3" fill="${col}"/>` +
      T(x + w / 2 + 3, y + 24, `${icon ? icon + ' ' : ''}${title}`, { s: 15, w: 700, c: 'var(--ink)' }) + lines.map((t, k) => T(x + w / 2 + 3, y + 46 + k * 18, t, { s: 12.5, c: 'var(--muted)' })).join('') + '</g>';
    const gnd = (x, y) => `<g>${ln(x, y, x, y + 10, GN, 2)}${ln(x - 10, y + 10, x + 10, y + 10, GN, 2)}${ln(x - 6, y + 15, x + 6, y + 15, GN, 2)}${ln(x - 2.5, y + 20, x + 2.5, y + 20, GN, 2)}</g>`;
    const brkS = (x, y, o, col) => o === 'h' ? `<rect x="${x - 15}" y="${y - 9}" width="30" height="18" rx="2" fill="var(--surface)" stroke="${col}" stroke-width="2"/>${ln(x - 9, y + 6, x + 9, y - 6, col, 2)}` : `<rect x="${x - 9}" y="${y - 15}" width="18" height="30" rx="2" fill="var(--surface)" stroke="${col}" stroke-width="2"/>${ln(x - 6, y + 9, x + 6, y - 9, col, 2)}`;
    const arrow = (x, y, dir, col) => { const p = { r: [[x, y], [x - 9, y - 5], [x - 9, y + 5]], l: [[x, y], [x + 9, y - 5], [x + 9, y + 5]], d: [[x, y], [x - 5, y - 9], [x + 5, y - 9]] }[dir]; return `<polygon points="${p.map(q => q.join(',')).join(' ')}" fill="${col}"/>`; };
    const sub = t => `<tspan font-size="9">${t}</tspan>`;
    let h = `<svg viewBox="0 0 1200 680" style="width:100%;height:auto;display:block;max-width:1200px;margin:0 auto" role="img" aria-label="${L('Diagrama unifilar del sistema conectado a la red con protecciones y puesta a tierra', 'Single-line diagram of the grid-tied system with protections and grounding')}" font-family="Inter, system-ui, sans-serif">`;
    // leyenda
    h += (d.micro ? '' : ln(24, 22, 56, 22, DC, 3) + T(62, 26, L('Corriente continua (CC)', 'Direct current (DC)'), { a: 'start', s: 12 })) + ln(d.micro ? 24 : 250, 22, d.micro ? 56 : 282, 22, AC, 3) + T(d.micro ? 62 : 288, 26, L('Corriente alterna (CA)', 'Alternating current (AC)'), { a: 'start', s: 12 }) + ln(d.micro ? 250 : 470, 22, d.micro ? 282 : 502, 22, GN, 3, '6 4') + T(d.micro ? 288 : 508, 26, L('Puesta a tierra', 'Grounding'), { a: 'start', s: 12 });
    // 1) Arreglo FV
    const ax = 20, ay = 50, aw = 290, ah = 170, y1 = 135;
    h += `<rect x="${ax}" y="${ay}" width="${aw}" height="${ah}" rx="10" fill="var(--surface2)" stroke="var(--s4)" stroke-width="2"/><rect x="${ax}" y="${ay}" width="7" height="${ah}" rx="3" fill="var(--s4)"/>`;
    const parts = short(m.name).split(' · ');
    h += T(ax + aw / 2 + 3, ay + 24, `☀ ${L('Arreglo FV', 'PV array')} · ${fx(c.kWp, 2)} kWp`, { s: 15, w: 700, c: 'var(--ink)' }) + T(ax + aw / 2 + 3, ay + 44, `${c.n} × ${esc(parts[0])}`, { s: 12.5, c: 'var(--muted)' });
    const nShow = Math.min(c.n, 12), cols = Math.min(nShow, 6), rows = Math.ceil(nShow / cols), pw = Math.min(30, 220 / cols - 6), ph = 22, gx = ax + aw / 2 + 3 - (cols * (pw + 6)) / 2;
    for (let i = 0; i < nShow; i++) { const px = gx + (i % cols) * (pw + 6), py = ay + 58 + Math.floor(i / cols) * (ph + 8); h += `<rect x="${px}" y="${py}" width="${pw}" height="${ph}" fill="var(--s1)" opacity=".75" rx="1.5"/>` + (d.micro ? `<rect x="${px + pw - 11}" y="${py + ph - 7}" width="12" height="9" rx="1.5" fill="var(--s5)"/><text x="${px + pw - 5}" y="${py + ph}" text-anchor="middle" font-size="7" font-weight="700" fill="#fff">µ</text>` : ''); }
    h += T(ax + aw / 2 + 3, ay + ah - 14, d.micro ? L('1 microinversor por panel', '1 microinverter per panel') : `${c.nInv > 1 ? c.nInv + ' × ' : ''}${d.s.ns} ${L('fila(s)', 'string(s)')} × ${d.s.s} ${L('en serie', 'in series')} · V${sub('oc')} ${L('frío', 'cold')} ${fx(d.VocMax, 0)} V`, { s: 12, c: 'var(--muted)' });
    h += gnd(ax + 30, ay + ah) + T(ax + 46, ay + ah + 20, L('marcos', 'frames'), { a: 'start', s: 11, c: GN });
    // 2) Conversión
    const ix = 700, iw = 260, iy = 70, ih = 130, ixm = ix + iw / 2;
    if (!d.micro) {
      const bx = 420, bw = 180;
      h += ln(ax + aw, y1, bx, y1, DC, 2.6) + T((ax + aw + bx) / 2, y1 - 12, L('CC +/−', 'DC +/−'), { s: 12.5, w: 700 }) + T((ax + aw + bx) / 2, y1 + 24, `${d.dcAwg} AWG PV`, { s: 11.5, c: 'var(--muted)' });
      h += box(bx, 75, bw, 120, DC, L('Caja de CC', 'DC box'), [d.fuse ? `gPV ${d.fuse} A / ${L('fila', 'string')}` : L('sin fusibles (< 3 filas)', 'no fuses (< 3 strings)'), `${L('DPS CC', 'DC SPD')} ${d.SPDdc} V`, `${L('Seccionador', 'Isolator')} ${d.dcIso.I} A`], '▣') + gnd(bx + bw - 22, 195);
      h += ln(bx + bw, y1, ix, y1, DC, 2.6) + arrow(ix, y1, 'r', DC) + T((bx + bw + ix) / 2, y1 - 12, `${fx(d.VocMax, 0)} V ${L('máx.', 'max')}`, { s: 11.5, c: 'var(--muted)' });
      h += box(ix, iy, iw, ih, 'var(--s5)', L('Inversor', 'Inverter'), [`${c.nInv} × ${esc(inv.name.split(' (')[0])}`, `${fx(c.kWac, 2)} kW · ${inv.Vac} V${d.ph3 ? ' 3φ' : ''}`, L('MPPT · anti‑isla', 'MPPT · anti‑islanding')], '∿') + gnd(ix + iw - 22, iy + ih);
    } else {
      h += ln(ax + aw, y1, ix, y1, AC, 2.6) + arrow(ix, y1, 'r', AC) + T((ax + aw + ix) / 2, y1 - 12, L('Cable troncal CA 12 AWG', 'AC trunk cable 12 AWG'), { s: 12.5, w: 700 }) + T((ax + aw + ix) / 2, y1 + 24, `${d.branch.n} × ${L('circuito', 'circuit')} 20 A · ${L('máx.', 'max')} ${d.branch.per} ${L('paneles c/u', 'panels each')}`, { s: 11.5, c: 'var(--muted)' });
      h += box(ix, iy, iw, ih, 'var(--s5)', L('Microinversores', 'Microinverters'), [`${c.nInv} × ${esc(inv.name.split(' (')[0])}`, `${fx(c.kWac, 2)} kW · ${inv.Vac} V`, L('anti‑isla · apagado rápido', 'anti‑islanding · rapid shutdown')], 'µ') + gnd(ix + iw - 22, iy + ih);
    }
    // 3) Inversor → protección CA → tablero principal
    const ty = 360, tw = 260, th = 120, tx = ix;
    h += ln(ixm, iy + ih, ixm, ty, AC, 2.6) + arrow(ixm, ty, 'd', AC) + brkS(ixm, 280, 'v', AC);
    h += T(ixm - 18, 266, `${L('Protección CA', 'AC protection')} · ${d.ocpd} A ${d.ph3 ? '3P' : '2P'}`, { a: 'end', s: 12.5, w: 700 }) + T(ixm - 18, 284, L('+ seccionador visible (NEC 690.13)', '+ visible disconnect (NEC 690.13)'), { a: 'end', s: 11.5, c: 'var(--muted)' }) + T(ixm - 18, 302, `${d.acAwg} AWG · EGC ${d.egcAc} AWG`, { a: 'end', s: 11.5, c: 'var(--muted)' });
    h += box(tx, ty, tw, th, 'var(--s3)', L('Tablero principal', 'Main panelboard'), [`${L('Interruptor FV', 'PV breaker')} ${d.mainOcpd} A ${d.ph3 ? '3P' : '2P'}`, `DPS ${d.SPDac.ln} V F‑N · T1/T2`, L('barras de neutro y tierra', 'neutral and ground bars')], '▦');
    // 4) Cargas de la casa (izquierda)
    const cy = ty + th / 2;
    h += ln(tx, cy, 560, cy, AC, 2.6) + arrow(560, cy, 'l', AC) + box(360, cy - 50, 200, 100, 'var(--s2)', L('Cargas', 'Loads'), [L('consumo del inmueble', 'building consumption'), L('primero usa la energía FV', 'uses PV energy first')], '⏻');
    // 5) Tablero → medidor → red
    const mx = 1035, gx2 = 1135;
    { const r = riseCheck(d, inv), g = r ? r.pick.g : d.mainAwg; h += ln(tx + tw, cy, mx - 26, cy, AC, 2.6) + T((tx + tw + mx - 26) / 2, cy - 12, `${g} AWG`, { s: 11.5, c: 'var(--muted)' }); }
    h += `<circle cx="${mx}" cy="${cy}" r="26" fill="var(--surface2)" stroke="var(--ink2)" stroke-width="2"/>` + T(mx, cy + 5, 'kWh', { w: 700, s: 13, c: 'var(--ink)' }) + T(mx, cy - 38, L('Medidor', 'Meter'), { w: 700, s: 13, c: 'var(--ink)' }) + T(mx, cy + 46, L('bidireccional', 'bidirectional'), { s: 11.5, c: 'var(--muted)' });
    h += ln(mx + 26, cy, gx2 - 18, cy, AC, 2.6) + `<circle cx="${gx2}" cy="${cy - 11}" r="18" fill="none" stroke="var(--ink2)" stroke-width="2"/><circle cx="${gx2}" cy="${cy + 11}" r="18" fill="none" stroke="var(--ink2)" stroke-width="2"/>`;
    h += T(gx2, cy - 40, L('Red ENEE', 'ENEE grid'), { w: 700, s: 13, c: 'var(--ink)' }) + T(gx2, cy + 48, d.ph3 ? '480 V 3φ' : '120/240 V', { s: 11.5, c: 'var(--muted)' }) + T(gx2, cy + 64, '13.8 kV', { s: 11.5, c: 'var(--muted)' });
    h += T(mx + 50, cy + 92, 'RLGIE · ' + L('medición neta', 'net metering'), { s: 11, c: 'var(--muted)' });
    // 6) Puesta a tierra
    const yb = 560;
    h += ln(24, yb, 330, yb, GN, 5) + T(24, yb - 10, L('Barra de tierra', 'Ground bar'), { a: 'start', s: 12.5, w: 700, c: GN }) + gnd(150, yb) + gnd(190, yb);
    h += ln(tx + 30, ty + th, tx + 30, yb - 30, GN, 1.8, '6 4') + ln(tx + 30, yb - 30, 330, yb - 30, GN, 1.8, '6 4') + ln(330, yb - 30, 330, yb, GN, 1.8, '6 4');
    h += T(24, yb + 44, `GEC ${d.gec} AWG · 2 ${L('varillas', 'rods')} 5/8" × 8 ft · ≥ 1.8 m · ${L('unidas a la tierra de la acometida', 'bonded to the service ground')}`, { a: 'start', s: 12, c: 'var(--muted)' });
    h += T(24, yb + 62, L(`EGC: ${d.egcAc} AWG (${d.ocpd} A) · ${d.egcMain} AWG (${d.mainOcpd} A) · une marcos, estructura y gabinetes`, `EGC: ${d.egcAc} AWG (${d.ocpd} A) · ${d.egcMain} AWG (${d.mainOcpd} A) · bonds frames, racking and enclosures`), { a: 'start', s: 12, c: 'var(--muted)' });
    h += T(24, yb + 80, L('Protecciones: NEC 690.8, 690.9, 705.12 · DPS: 690.35 / 242', 'Protections: NEC 690.8, 690.9, 705.12 · SPD: 690.35 / 242'), { a: 'start', s: 12, c: 'var(--muted)' });
    // cuadro de título
    h += `<rect x="760" y="536" width="420" height="124" fill="var(--surface)" stroke="var(--line)" stroke-width="1.5"/>${ln(760, 564, 1180, 564, 'var(--line)', 1.2)}`;
    h += T(772, 555, L('DIAGRAMA UNIFILAR · SISTEMA FV CONECTADO A LA RED', 'SINGLE-LINE DIAGRAM · GRID-TIED PV SYSTEM'), { a: 'start', s: 12.5, w: 700, c: 'var(--ink)' });
    h += T(772, 586, `${c.n} × ${esc(parts[0])}`, { a: 'start', s: 12 });
    h += T(772, 606, `${fx(c.kWp, 2)} kWp · ${fx(c.kWac, 2)} kW CA · ${d.micro ? L('microinversores', 'microinverters') : L('inversor de cadena', 'string inverter')}`, { a: 'start', s: 12 });
    h += T(772, 626, L('Sin escala · valores de diseño', 'Not to scale · design values'), { a: 'start', s: 12, c: 'var(--muted)' });
    h += T(772, 646, 'simuladorfotovoltaico.online', { a: 'start', s: 11.5, c: 'var(--muted)' });
    h += '</svg>';
    (SLD_OUT || $('sld2')).innerHTML = h;
  }

  /* ---------- Diagrama unifilar del sistema híbrido (SVG) ---------- */
  function drawSLDHybrid(c, d) {
    const esc = A().esc, inv = c.inv, short = s => s.replace(/Co\., Ltd\.|Inc\.|Green Energy Technology|Solar /g, '').trim();
    const W = 1320, H = 470, y = 260;
    const T = (x, yy, t, o = {}) => `<text x="${x}" y="${yy}" text-anchor="${o.a || 'middle'}" font-size="${o.s || 12.5}" font-weight="${o.w || 500}" fill="${o.c || 'var(--ink)'}">${t}</text>`;
    const box = (x0, y0, w, h, title, lines, col) => `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="8" fill="var(--surface2)" stroke="${col}" stroke-width="2"/>` + T(x0 + w / 2, y0 + 22, title, { w: 700, s: 13 }) + lines.map((t, i) => T(x0 + w / 2, y0 + 44 + i * 16, t, { s: 11.5, c: 'var(--muted)' })).join('');
    const ln = (x1, y1, x2, y2, col, dash) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="2.2"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
    let h = `<svg viewBox="-60 0 ${W + 60} ${H}" style="width:100%;height:auto;display:block;font-family:var(--sans)" role="img" aria-label="${L('Diagrama unifilar del sistema híbrido', 'Hybrid system single-line diagram')}">`;
    // arreglo FV
    h += `<g>${[0, 1, 2].map(i => `<rect x="${20 + i * 10}" y="${y - 40 + i * 10}" width="70" height="50" rx="3" fill="var(--surface)" stroke="var(--s4)" stroke-width="2"/><line x1="${20 + i * 10}" y1="${y - 40 + i * 10}" x2="${90 + i * 10}" y2="${y + 10 + i * 10}" stroke="var(--s4)"/>`).join('')}</g>`;
    h += T(65, y - 62, L('Arreglo FV', 'PV array'), { w: 700, s: 14 }) + T(65, y + 82, `${c.n} × ${esc(short(c.m.name).split(' · ')[0])}`, { s: 11, w: 600 }) + T(65, y + 98, `${fx(c.kWp, 2)} kWp`, { s: 11.5, c: 'var(--muted)' });
    // CC del arreglo → inversor híbrido
    h += ln(125, y, 330, y, 'var(--s2)') + T(228, y - 10, L('CC', 'DC'), { s: 11, c: 'var(--muted)' }) + T(228, y + 22, d.micro ? '' : `${d.dcAwg} AWG PV · DPS CC ${d.SPDdc} V`, { s: 11, c: 'var(--muted)' });
    h += box(330, y - 50, 200, 100, L('Inversor híbrido', 'Hybrid inverter'), [`${c.nInv} × ${esc(inv.name.split(' (')[0])}`, `${fx(c.kWac, 2)} kW · ${inv.Vac} V`, L('MPPT · cargador · anti‑isla', 'MPPT · charger · anti‑islanding')], 'var(--s5)');
    // baterías (arriba del inversor)
    if (d.bat) {
      h += box(340, 30, 180, 92, L('Banco de baterías', 'Battery bank'), [`${c.bes.ns} × ${c.bes.np} · ${fx(c.bes.E0, 1)} kWh`, `${fx(d.bat.Vn, 1)} V · ${esc(c.bes.b.tech)}`, `BMS`], 'var(--s2)');
      h += ln(430, 122, 430, y - 50, 'var(--s2)') + `<rect x="420" y="${(122 + y - 50) / 2 - 10}" width="20" height="20" fill="var(--surface)" stroke="var(--s2)" stroke-width="2"/>` + T(448, (122 + y - 50) / 2 - 2, `${L('Protección CC', 'DC protection')} ${d.bat.ocpd} A`, { a: 'start', s: 11, c: 'var(--muted)' }) + T(448, (122 + y - 50) / 2 + 13, `${d.bat.cond.g} AWG`, { a: 'start', s: 11, c: 'var(--muted)' });
    } else h += T(430, 90, L('Banco de baterías: actívalo en Inicio', 'Battery bank: enable it on Home'), { s: 11.5, c: 'var(--bad)' });
    // salida de respaldo → tablero de cargas prioritarias
    h += ln(530, y - 25, 600, y - 25, 'var(--s1)') + ln(600, y - 25, 600, 95, 'var(--s1)') + ln(600, 95, 660, 95, 'var(--s1)');
    h += box(660, 50, 190, 90, L('Tablero de respaldo', 'Backup panel'), [L('Cargas prioritarias', 'Priority loads'), c.bes ? `${fx(c.bes.backupH, 1)} h ${L('con', 'at')} ${fx(EXT.homeState().HOME.bes.crit, 2)} kW` : '—', L('alimentado sin red', 'fed without grid')], 'var(--s3)');
    h += T(612, 160, L('Salida de respaldo', 'Backup output'), { a: 'start', s: 11, c: 'var(--muted)' });
    // red: protección CA → tablero principal → medidor → red
    h += ln(530, y + 15, 680, y + 15, 'var(--s1)') + ln(680, y + 15, 680, y, 'var(--s1)') + T(605, y + 37, `${d.acAwg} AWG`, { s: 11, c: 'var(--muted)' }) + T(605, y + 5, L('CA red', 'AC grid'), { s: 11, c: 'var(--muted)' });
    h += box(680, y - 45, 150, 90, L('Protección CA', 'AC protection'), [`${L('Interruptor', 'Breaker')} ${d.ocpd} A 2P`, L('Seccionador visible', 'Visible disconnect')], 'var(--s1)');
    h += ln(830, y, 900, y, 'var(--s1)') + T(865, y - 10, 'CA', { s: 11, c: 'var(--muted)' }) + T(865, y + 22, `${d.mainAwg} AWG`, { s: 11, c: 'var(--muted)' });
    h += box(900, y - 45, 150, 90, L('Tablero principal', 'Main panelboard'), [`${L('Interruptor FV', 'PV breaker')} ${d.mainOcpd} A 2P`, `DPS ${d.SPDac.ln} V F‑N · T1/T2`, L('Otras cargas', 'Other loads')], 'var(--s3)');
    h += ln(1050, y, 1110, y, 'var(--s1)') + `<circle cx="1135" cy="${y}" r="25" fill="var(--surface2)" stroke="var(--ink2)" stroke-width="2"/>` + T(1135, y + 5, 'kWh', { w: 700, s: 12 }) + T(1135, y - 36, L('Medidor', 'Meter'), { w: 700, s: 13 }) + T(1135, y + 44, L('bidireccional', 'bidirectional'), { s: 11.5, c: 'var(--muted)' });
    h += ln(1160, y, 1215, y, 'var(--s1)') + `<circle cx="1235" cy="${y - 10}" r="18" fill="none" stroke="var(--ink2)" stroke-width="2"/><circle cx="1235" cy="${y + 12}" r="18" fill="none" stroke="var(--ink2)" stroke-width="2"/>` + T(1235, y - 42, L('Red ENEE', 'ENEE grid'), { w: 700, s: 13 }) + T(1235, y + 50, '120/240 V', { s: 11.5, c: 'var(--muted)' });
    // tierra
    const yg = y + 130, rod = xx => `<g transform="translate(${xx},${yg})"><line x1="0" y1="0" x2="0" y2="22" stroke="var(--s3)" stroke-width="2"/><line x1="-14" y1="22" x2="14" y2="22" stroke="var(--s3)" stroke-width="2"/><line x1="-9" y1="28" x2="9" y2="28" stroke="var(--s3)" stroke-width="2"/><line x1="-4" y1="34" x2="4" y2="34" stroke="var(--s3)" stroke-width="2"/></g>`;
    h += ln(65, yg, 975, yg, 'var(--s3)', '6 4') + [65, 430, 755, 975].map(xx => ln(xx, xx === 65 ? y + 106 : y + 45, xx, yg, 'var(--s3)', '4 3')).join('') + ln(975, yg, 1045, yg, 'var(--s3)') + rod(1010) + rod(1045);
    h += T(520, yg + 20, L(`Tierra de equipos (EGC) en todos los circuitos${d.bat ? ` · baterías ${d.bat.egc} AWG` : ''} · unión de marcos, estructura y gabinetes`, `Equipment grounding (EGC) on all circuits${d.bat ? ` · batteries ${d.bat.egc} AWG` : ''} · frame, racking and enclosure bonding`), { s: 11.5, c: 'var(--s3)' }) + T(1028, yg + 47, `GEC ${d.gec} AWG · 2 × 5/8" × 8'`, { s: 10.5, c: 'var(--s3)', w: 600 });
    h += `<g transform="translate(150,${yg + 52})"><line x1="0" y1="0" x2="34" y2="0" stroke="var(--s3)" stroke-width="1.6" stroke-dasharray="6 4"/>` + T(42, 4, L('Tierra de equipos (EGC)', 'Equipment grounding (EGC)'), { a: 'start', s: 11, c: 'var(--muted)' }) + `<line x1="260" y1="0" x2="294" y2="0" stroke="var(--s3)" stroke-width="2.4"/>` + T(302, 4, L('Conductor del electrodo (GEC)', 'Grounding electrode conductor (GEC)'), { a: 'start', s: 11, c: 'var(--muted)' }) + '</g>';
    h += '</svg>';
    (SLD_OUT || $('sld2')).innerHTML = h;
  }

  /* ---------- Montaje 3D ---------- */
  function init3d(c, d) {
    const el = $('inst3d'); if (!el) return;
    if (!window.THREE || !window.SCENE3D) { if (window.load3D && !el.dataset.wait) { el.dataset.wait = '1'; window.load3D().then(() => { delete el.dataset.wait; init3d(c, d); }).catch(() => { delete el.dataset.wait; }); } return; }
    try { if (sc3) sc3.dispose(); sc3 = window.SCENE3D.createInstall(el); sc3.build(c, d, labels(c, d)); }
    catch (e) { el.innerHTML = `<p class="note" style="padding:20px">${L('Tu navegador no admite WebGL para la vista 3D.', 'Your browser does not support WebGL for the 3D view.')}</p>`; }
  }
  function labels(c, d) {
    const short = s => s.replace(/Co\., Ltd\.|Inc\.|Green Energy Technology|Solar /g, '').trim();
    const H = EXT.homeState().HOME, m = c.m;
    let pw, ph; if (m.W && m.H) { pw = m.W; ph = m.H; } else { const r = m.Ns === 36 ? 0.67 / 1.48 : m.Ns === 60 ? 0.99 / 1.65 : 0.99 / 1.96; ph = Math.sqrt(m.A / r); pw = m.A / ph; }
    const geo = { kind: H.kind, pw, ph, tilt: H.tilt, n: c.n };
    if (c.farm) return { ...geo,
      panels: `${fx(c.n, 0)} × ${short(m.name)} · ${fx(c.kWp / 1000, 2)} MWp`,
      dc: `${L('Cajas de strings', 'String combiner boxes')}: ${d.fuse ? 'gPV ' + d.fuse + ' A · ' : ''}DPS`,
      inv: `${c.nInv} × ${c.inv.name.split(' (')[0]}`,
      ac: `${L('Protección CA de baja tensión', 'Low-voltage AC protection')}`,
      panel: L('Centro de transformación BT/MT', 'LV/MV transformer station'),
      meter: L('Medición en media tensión', 'Medium-voltage metering'),
      grid: L('Red ENEE (34,5 kV)', 'ENEE grid (34.5 kV)'),
      ground: L('Malla de tierra', 'Grounding grid'), micro: false };
    return { ...geo,
      panels: `${c.n} × ${short(c.m.name)} · ${fx(c.kWp, 1)} kWp`,
      dc: d.micro ? null : `${L('Caja CC', 'DC box')}: ${d.fuse ? 'gPV ' + d.fuse + ' A · ' : ''}DPS · ${L('seccionador', 'isolator')}`,
      inv: d.micro ? `${c.nInv} × ${c.inv.name.split(' (')[0]} ${L('(bajo cada panel) · caja de conexión CA', '(under each panel) · AC junction box')}` : `${c.nInv} × ${c.inv.name.split(' (')[0]}`,
      ac: `${L('Protección CA', 'AC protection')}: ${d.ocpd} A · ${L('seccionador', 'disconnect')}`,
      panel: `${L('Tablero', 'Panelboard')}: ${L('interruptor FV', 'PV breaker')} ${d.mainOcpd} A · DPS`,
      meter: L('Medidor bidireccional', 'Bidirectional meter'),
      grid: L('Red ENEE', 'ENEE grid'),
      ground: L('Puesta a tierra', 'Grounding'),
      micro: d.micro
    };
  }
})();
