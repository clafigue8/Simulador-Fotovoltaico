/* © 2026 Simulador de Sistemas Fotovoltaicos (simuladorfotovoltaico.online). Todos los derechos reservados. */
/* Pruebas automáticas del motor de cálculo. Uso: node tests/run-tests.js  (sin dependencias)
   Comprueban coherencia física y matemática; NO equivalen a una validación con mediciones de campo. */
const path = require('path'), R = path.join(__dirname, '..') + '/';
global.window = global; global.document = { createElement: () => ({}), head: { appendChild() { } } };
global.performance = { now: () => Date.now() };
['data/modules.js', 'data/modules-placas.js', 'data/modules-2026.js', 'data/inverters.js', 'data/tmy-tgu.js', 'data/tmy-cho.js',
  'assets/js/pv.js', 'assets/js/solar.js', 'assets/js/system.js', 'assets/js/sim.js', 'assets/js/install.js', 'assets/js/pump.js'].forEach(f => require(R + f));
const X = window.PAGES_EXT._test;
const PV = global.PV, SOLAR = global.SOLAR, SYS = global.SYS, SIM = global.SIM;
const out = []; const T = (name, ok, det) => out.push([ok ? 'PASA' : 'FALLA', name, det]);
const pct = (a, b) => (a / b - 1) * 100;

// 1) Ajuste a hoja técnica de cada módulo
const mods = window.MODULES;
let worst = { e: 0 };
mods.forEach((m, i) => {
  const f = PV.fitModuleAuto(m); if (!f) { T(`Ajuste módulo ${m.name}`, false, 'sin solución'); return; }
  const N = m.rows * m.cols, g = m.groups;
  const cfg = { cell: { ...f.cell, bishop: { on: false } }, mod: { rows: m.rows, cols: m.cols, groups: g }, Ns: 1, Np: 1, Gc: [[Array(N).fill(1000)]], Tc: [[Array(N).fill(25)]], bp: [[Array(g).fill(true)]], bypass: { n: 1.1, Is: 2e-6 }, block: { on: false } };
  const mt = PV.metrics(PV.arrayCurve(cfg, { NI: 400, NV: 800 }));
  const e = Math.max(Math.abs(pct(mt.Pmp, m.Vmp * m.Imp)), Math.abs(pct(mt.Voc, m.Voc)), Math.abs(pct(mt.Isc, m.Isc)));
  if (e > worst.e) worst = { e, name: m.name, mt, m };
  if (N !== (m.Ns || N) && !m.typical) T(`Celdas del módulo ${m.name}`, false, `rows×cols=${N} ≠ Ns=${m.Ns}`);
});
T('Ajuste del modelo de un diodo a la hoja técnica (todos los módulos, STC)', worst.e < 1, `peor error ${worst.e.toFixed(2)} % (${worst.name})`);

// módulo de prueba
const m = mods[3], f = PV.fitModuleAuto(m), N = m.rows * m.cols;
const mk = (G, Tc, Ns = 1, Np = 1, bp = true, Gmap) => ({ cell: { ...f.cell, bishop: { on: true, a: 2e-3, m: 3, Vbr: -15 } }, mod: { rows: m.rows, cols: m.cols, groups: m.groups }, Ns, Np,
  Gc: Gmap || Array.from({ length: Np }, () => Array.from({ length: Ns }, () => Array(N).fill(G))), Tc: Array.from({ length: Np }, () => Array.from({ length: Ns }, () => Array(N).fill(Tc))),
  bp: Array.from({ length: Np }, () => Array.from({ length: Ns }, () => Array(m.groups).fill(bp))), bypass: { n: 1.1, Is: 2e-6 }, block: { on: false } });
const met = c => PV.metrics(PV.arrayCurve(c, { NI: 300, NV: 600 }));
const stc = met(mk(1000, 25));
// 2) irradiancia cero
const z = PV.arrayCurve(mk(0, 25)); T('Irradiancia cero → sin curva ni potencia', z === null || PV.metrics(z).Pmp < 1e-6, z === null ? 'arrayCurve devuelve null' : 'Pmp=' + PV.metrics(z).Pmp);
// 3) Isc ∝ G
const g5 = met(mk(500, 25)); T('Isc proporcional a G (500 vs 1000 W/m²)', Math.abs(g5.Isc / stc.Isc - 0.5) < 0.01, `relación ${ (g5.Isc / stc.Isc).toFixed(4)}`);
T('Voc disminuye logarítmicamente con G', g5.Voc < stc.Voc && stc.Voc - g5.Voc < 2.5, `ΔVoc = ${(stc.Voc - g5.Voc).toFixed(2)} V`);
// 4) temperatura
const t50 = met(mk(1000, 50));
const gModel = (t50.Pmp / stc.Pmp - 1) / 25 * 100, bModel = (t50.Voc - stc.Voc) / 25;
T('Coeficiente de potencia γ vs hoja técnica', Math.abs(gModel - m.gP) < 0.12, `modelo ${gModel.toFixed(3)} %/°C · ficha ${m.gP} %/°C`);
T('Coeficiente βVoc vs hoja técnica', Math.abs(bModel - m.bV) / Math.abs(m.bV) < 0.05, `modelo ${bModel.toFixed(4)} V/°C · ficha ${m.bV} V/°C`);
// 5) serie y paralelo
const s2 = met(mk(1000, 25, 2, 1)), p2 = met(mk(1000, 25, 1, 2));
T('2 módulos en serie: Voc ≈ 2×', Math.abs(s2.Voc / stc.Voc - 2) < 0.02, `${(s2.Voc / stc.Voc).toFixed(3)}× (incluye diodo)`);
T('2 módulos en paralelo: Isc = 2×', Math.abs(p2.Isc / stc.Isc - 2) < 0.005, `${(p2.Isc / stc.Isc).toFixed(4)}×`);
T('Factor de forma en rango físico (0.70–0.85)', stc.FF > 0.70 && stc.FF < 0.85, `FF = ${stc.FF.toFixed(3)}`);
// 6) sombra parcial
const Gsh = [[Array(N).fill(1000)]]; Gsh[0][0][Math.floor(N / 2)] = 200;
const shB = met(mk(1000, 25, 1, 1, true, Gsh)), shN = met(mk(1000, 25, 1, 1, false, Gsh));
T('Sombra en 1 celda con bypass: pérdida ≈ 1/3 del módulo', shB.Pmp / stc.Pmp > 0.6 && shB.Pmp / stc.Pmp < 0.75, `${(shB.Pmp / stc.Pmp * 100).toFixed(1)} % de STC, picos=${shB.peaks.length}`);
T('Sin bypass la pérdida es mayor que con bypass', shN.Pmp < shB.Pmp + 1, `sin bypass ${(shN.Pmp / stc.Pmp * 100).toFixed(1)} %`);
// 7) Conservación de energía en un paso del sistema aislado
const S = { modId: 3, cell: f.cell, mod: { rows: m.rows, cols: m.cols, groups: m.groups }, model: { bishop: { on: true, a: 2e-3, m: 3, Vbr: -15 }, schottky: true }, arr: { Ns: 2, Np: 2, block: true }, bat: { id: 'lfp24', ns: 1, np: 2, soc0: 0.6 }, ctl: { mode: 'mppt', eta: 0.97, socMax: 0.98, lvdAuto: true, lvd: 0.2 }, inv: { id: 'inv2k24', alwaysOn: true }, load: { P: 300, prof: 'res', pf: 0.95 }, wires: { pv: { len: 15, awg: '6', mat: 'cu' }, bat: { len: 2, awg: '4', mat: 'cu' }, ac: { len: 30, awg: '12', mat: 'cu' } }, site: { city: 'tgu', src: 'clear', lat: 14.07, lon: -87.19, tz: -6, alt: 990, tilt: 15, az: 180, albedo: 0.2, kt: 0.75, Tmin: 17, Tmax: 28, ws: 1.5, tmodel: 'faiman' }, loss: { soil: 2, mism: 1, iam: true, degr: 0.5, year: 1 }, modInfo: { noct: m.noct } };
S.G = [[Array(N).fill(1000), Array(N).fill(1000)], [Array(N).fill(1000), Array(N).fill(1000)]]; S.bp = S.G.map(a => a.map(() => Array(m.groups).fill(true)));
const C = SIM.components(S), cv = PV.arrayCurve(SIM.arrayCfg(S, S.G, S.G.map(a => a.map(b => b.map(() => 45)))), {}), mt = PV.metrics(cv);
const r = SIM.step(S, C, cv, mt, { soc: 0.6, Vprev: 0 }, 300, 1 / 60, 30);
const lossSum = Object.values(r.loss).reduce((a, b) => a + b, 0);
T('Paso de simulación: Pctl = Pdemanda + Pbatería (balance CC)', Math.abs(r.Pctl - (r.Pb + (SYS.invInput(C.inv, 300 + r.Iac * r.Iac * r.Rac) + r.Idc * r.Idc * r.Rbat))) < 1, `Pctl=${r.Pctl.toFixed(1)} W, Pb=${r.Pb.toFixed(1)} W`);
// 8) Simulación de un día con TMY y SOC en rango

// 11) Ampacidad con factores de corrección (NEC 310.15 / 310.16 / 240.4(D))
T('Factor de temperatura a 30 °C = 1.00 y a 45 °C = 0.87 (90 °C)', X.ftOf(30) === 1 && X.ftOf(45) === 0.87, '');
T('Ajuste por agrupamiento: 3 → 1.00, 6 → 0.80, 9 → 0.70', X.faOf(3) === 1 && X.faOf(6) === 0.8 && X.faOf(9) === 0.7, '');
const k1 = X.sizeCond(10, 15, 30, 2);
T('10 A con 15 A a 30 °C → 14 AWG', k1.g === '14', `${k1.g} AWG`);
const k2 = X.sizeCond(1.25 * 14.05, 0, 36, 2);
T('String de I_sc 14.05 A a 36 °C → 12 AWG (A75 ≥ 1.25·I y A90·Ft ≥ I)', k2.g === '12', `${k2.g} AWG, corregida ${k2.corr.toFixed(1)} A`);
const k3 = X.sizeCond(1.25 * 14.05, 0, 36 + 33, 2);
T('Mismo string en tubería sobre techo (+33 °C) → calibre mayor', ['10', '8'].includes(k3.g), `${k3.g} AWG (Ft ${k3.Ft})`);
const k4 = X.sizeCond(1.25 * 14.05, 0, 36, 8);
T('Mismo string con 8 conductores en tubería (Fa 0.70) → calibre ≥ 12 AWG', ['12', '10', '8'].includes(k4.g) && k4.Fa === 0.7, `${k4.g} AWG`);
// 12) Circuito de baterías de un sistema híbrido (Sol‑Ark 8K con 2 × LFP 48 V)
{ const inv = window.INVERTERS_GRID.find(v => /Sol-Ark/.test(v.name)), b = SYS.BATTERIES.find(x => x.id === 'lfp48');
  const cH = { m: mods[3], inv, n: 6, nInv: 1, kWp: 1.8, kWac: inv.Paco / 1000, perInv: 6, strings: { s: 6, ns: 1, VocC: 250 }, Tmin: 11, Tmax: 30, bes: { ns: 1, np: 2, b, E0: 10.24 } };
  const dH = X.design(cH), Iexp = inv.Paco / (0.95 * b.Vcut);
  T('Batería: I = P / (0.95 · V_mín) y protección ≥ 1.25·I', Math.abs(dH.bat.I - Iexp) < 1e-6 && dH.bat.ocpd >= 1.25 * Iexp, `I = ${dH.bat.I.toFixed(1)} A, protección ${dH.bat.ocpd} A, ${dH.bat.cond.g} AWG`);
  T('Conductor de baterías cumple A75 ≥ 1.25·I y está protegido', dH.bat.cond.a75 >= 1.25 * dH.bat.I && Math.min(dH.bat.cond.corr, dH.bat.cond.a75) >= dH.bat.ocpd * 0.95, `${dH.bat.cond.g}`);
  T('Diseño híbrido usa su propio diagrama', dH.hybrid === true, ''); }
T('Nunca 14 AWG con protección > 15 A (240.4(D))', X.sizeCond(5, 20, 30, 2).g !== '14', X.sizeCond(5, 20, 30, 2).g + ' AWG');

SOLAR.loadTMY('tgu').then(tmy => {
  S.site.src = 'tmy';
  const d = SIM.simDay(S, tmy, 172, 15), soc = d.series.soc;
  T('SOC dentro de [0,100] % en un día', Math.min(...soc) >= 0 && Math.max(...soc) <= 100.0001, `min ${Math.min(...soc).toFixed(1)} · max ${Math.max(...soc).toFixed(1)}`);
  T('Sin producción de noche (00–05 h)', d.series.ppv.slice(0, 20).every(p => p < 1e-6), '');
  // 9) Recurso solar anual de Tegucigalpa (TMY PVGIS)
  let ghi = 0; for (let k = 0; k < 8760; k++) ghi += SOLAR.tmyAt(tmy, k).ghi; ghi /= 1000;
  T('Irradiación global horizontal anual (TMY Tegucigalpa) en rango físico 1600–2300 kWh/m²', ghi > 1600 && ghi < 2300, `${ghi.toFixed(0)} kWh/m²·año`);
  // 10) batería
  const bm = SYS.batModel(SYS.BATTERIES.find(b => b.id === 'lfp24'), 1, 2);
  T('Energía útil de batería = V·Ah·DoD', Math.abs(bm.Ecap_use - 25.6 * 200 * 0.9 / 1000) < 1e-6, `${bm.Ecap_use.toFixed(3)} kWh`);
  // 11) bombeo para riego
  const PUMP = global.PUMP;
  const Ra = PUMP.ra(-20, 246);   // FAO-56, ejemplo 8 (20° S, 3 de septiembre): 32.2 MJ/m²·día
  T('Radiación extraterrestre (FAO-56, ejemplo 8: 32.2 MJ/m²·día)', Math.abs(Ra - 32.2) < 0.2, `${Ra.toFixed(2)} MJ/m²·día`);
  // Hazen-Williams (C 150) contra Darcy-Weisbach con Swamee-Jain para PVC (ε 0.0015 mm), 6 m³/h en 50 mm, 130 m
  const hw = PUMP.hazen(6, 130, 50, 150), Qs = 6 / 3600, Dm = 0.05, v = Qs / (Math.PI * Dm * Dm / 4), Re = v * Dm / 1.0e-6;
  const fD = 0.25 / Math.pow(Math.log10(1.5e-6 / (3.7 * Dm) + 5.74 / Math.pow(Re, 0.9)), 2), hdw = fD * 130 / Dm * v * v / (2 * 9.81);
  T('Fricción Hazen-Williams coincide con Darcy-Weisbach (PVC, ± 15 %)', Math.abs(hw / hdw - 1) < 0.15, `HW ${hw.toFixed(2)} m · DW ${hdw.toFixed(2)} m`);
  const pd = { area: 4200, kc: 1, kmalla: 0.8, effR: 0.9, et0Mode: 'man', et0Man: 4.6, month: 3, qMode: 'med', Qmed: 6, cinta: 1200, esp: 0.2, qg: 1,
    dz: 5, L: 130, D: 50, C: 150, kmen: 10, hFil: 3, hVen: 8, hDis: 3, pres: 10, etaB: 0.6, etaM: 0.86, etaV: 0.96 };
  const pr = PUMP.design(pd, Array(12).fill({ et0: 4.6 }));
  T('Bombeo: P = ρ·g·Q·H y energía = potencia × tiempo', Math.abs(pr.Phid - 9810 * 6 / 3600 * pr.H) < 1e-6 && Math.abs(pr.E - pr.Pel * pr.V / 6) < 1e-6 && pr.hp === 1.5, `H ${pr.H.toFixed(1)} m · ${pr.Pel.toFixed(0)} W · ${pr.hp} HP`);
  // Mismatch por dispersión entre módulos (Monte Carlo)
  { const Sx = (Ns, Np) => ({ cell: f.cell, mod: { rows: m.rows, cols: m.cols, groups: m.groups }, arr: { Ns, Np, block: false }, model: { bishop: { on: true, a: 2e-3, m: 3, Vbr: -15 }, schottky: true }, bp: null });
    const r1 = SIM.mismatch(Sx(1, 1), 0.02, 20), rA = SIM.mismatch(Sx(6, 2), 0.01, 30), rB = SIM.mismatch(Sx(6, 2), 0.03, 30);
    T('Mismatch: nulo con un módulo y creciente con la dispersión (0 a 3 %)', r1.p50 < 0.01 && rA.mean < rB.mean && rB.mean > 0 && rB.mean < 3, `1 módulo ${r1.p50.toFixed(3)} % · 6S×2P σ 1 %: ${rA.mean.toFixed(2)} % · σ 3 %: ${rB.mean.toFixed(2)} %`); }
  // salida
  console.log(out.map(([a, b, c]) => `${a}\t${b}\t${c}`).join('\n'));
  const pass = out.filter(x => x[0] === 'PASA').length;
  console.log(`\n${pass}/${out.length} pruebas pasan`);
  if (pass !== out.length) process.exit(1);
});
