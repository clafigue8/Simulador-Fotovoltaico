/* © 2026 Simulador de Sistemas Fotovoltaicos (simuladorfotovoltaico.online). Todos los derechos reservados. Prohibida su copia, modificación o redistribución sin autorización escrita. */
/* =====================================================================
   1) Dimensionamiento de un sistema de almacenamiento (BESS) a partir
      de un perfil de carga por intervalos:
        E_AC,req = Σ P_i · Δt
        E_nom    = E_AC,req / (DoD · η_descarga · η_PCS) · F_S
        P_PCS    = P_max / η_PCS · F_S
   2) Controlador de carga ideal para el arreglo y el banco del sistema:
      límites de voltaje (Voc en frío), corriente (NEC 690.8) y ventana de
      MPPT (Vmp en caliente), con simulación de un día MPPT / P&O / PWM.
   ===================================================================== */
(function () {
  'use strict';
  const EXT = window.PAGES_EXT = window.PAGES_EXT || {};
  const A = () => window.APP, L = (es, en) => A().L(es, en), $ = id => document.getElementById(id);
  const fx = (v, d = 2) => A().fx(v, d);

  /* =================== 1) BESS =================== */
  const B = { dt: 15, rows: null, dod: null, etaD: 0.96, etaP: null, fs: 1.15, paste: false };
  const parseTime = t => { const m = String(t).trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap]\.?\s*m\.?)?$/i); if (!m) return null; let h = +m[1]; const mi = +(m[2] || 0), ap = m[3] ? m[3][0].toLowerCase() : ''; if (ap === 'p' && h < 12) h += 12; if (ap === 'a' && h === 12) h = 0; return h * 60 + mi; };
  const fmtT = min => { min = ((min % 1440) + 1440) % 1440; return String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0'); };
  // perfil por defecto: la carga del sistema durante las horas sin sol (18:00–06:00)
  function rowsFromSystem() {
    const S = A().S, prof = window.SYS.LOADPROF[S.load.prof], out = [];
    for (let k = 0; k < 12 * 60 / B.dt; k++) { const min = 18 * 60 + k * B.dt, h = Math.floor(min / 60) % 24; out.push([fmtT(min), +(S.load.P * (prof.q && B.dt === 15 ? prof.q[Math.floor(min / 15) % 96] : prof[h]) / 1000).toFixed(3)]); }
    return out;
  }
  function bessCalc() {
    const C = window.SIM.components(A().S);
    const dod = B.dod ?? C.bat.dod, etaP = B.etaP ?? (C.inv.id !== 'none' ? +C.inv.eta.toFixed(3) : 1);
    const P = B.rows.map(r => +r[1] || 0), dt = B.dt / 60;
    const Ereq = P.reduce((a, p) => a + p * dt, 0), Pmax = Math.max(0, ...P);
    const den = dod * B.etaD * etaP, Enom = den > 0 ? Ereq / den * B.fs : 0, Ppcs = etaP > 0 ? Pmax / etaP * B.fs : 0;
    // baterías del modelo elegido, al voltaje del inversor (o del banco actual)
    const b = C.bat, Vt = C.inv.id !== 'none' ? C.inv.Vdc : C.bm.Vn;
    const ns = Math.max(1, Math.round(Vt / b.V)), Eu = b.V * b.C / 1000, np = Math.max(1, Math.ceil(Enom / (ns * Eu)));
    const Ebank = ns * np * Eu, Ibank = Ppcs * 1000 / (ns * b.V), cRate = Ibank / (np * b.C);
    const cMax = b.tech === 'LFP' ? 0.5 : 0.2;   // descarga continua recomendada (típica)
    return { C, dod, etaP, P, Ereq, Pmax, den, Enom, Ppcs, b, ns, np, Ebank, Ibank, cRate, cMax, hours: Ereq / Math.max(Pmax, 1e-9) };
  }
  EXT.bessBox = function (el) {
    if (!el) return;
    if (!B.rows) B.rows = rowsFromSystem();
    const { kpi, esc, chartBox, css } = A(), R = bessCalc();
    const num = (k, v, st, mn, mx) => `<input class="inp" type="number" data-bk="${k}" value="${v}" step="${st}" min="${mn}" max="${mx}">`;
    el.innerHTML = `<div class="card bess"><div class="chead"><div><h3>🔋 ${L('Dimensionar un sistema de almacenamiento (BESS)', 'Size a battery energy storage system (BESS)')}</h3><p class="sub">${L('A partir del perfil de carga que deben cubrir las baterías (por ejemplo, la noche), calcula la energía nominal y la potencia del BESS.', 'From the load profile the batteries must cover (e.g. the night), compute the BESS nominal energy and power.')}</p></div></div>
      <div class="bgrid">
        <div>
          <h4>1. ${L('Perfil de carga', 'Load profile')}</h4>
          <div class="btns" style="margin-bottom:8px"><label class="bdt">${L('Intervalo', 'Interval')} <select class="inp" id="bDt">${[5, 10, 15, 30, 60].map(m => `<option value="${m}" ${m === B.dt ? 'selected' : ''}>${m} min</option>`).join('')}</select></label>
            <button class="btn sm" id="bSys">${L('Usar la carga del sistema', 'Use the system load')}</button><button class="btn sm" id="bPaste">📋 ${L('Pegar desde Excel', 'Paste from Excel')}</button><button class="btn sm" id="bClr">${L('Vaciar', 'Clear')}</button></div>
          ${B.paste ? `<div class="bpaste"><textarea id="bTxt" rows="7" placeholder="${L('Copia dos columnas de Excel (hora y kW) y pégalas aquí, por ejemplo:\n6:30 PM\t16.157\n6:45 PM\t7.332', 'Copy two Excel columns (time and kW) and paste them here, e.g.:\n6:30 PM\t16.157\n6:45 PM\t7.332')}"></textarea><div class="btns"><button class="btn pri sm" id="bTxtOk">${L('Cargar datos', 'Load data')}</button><button class="btn sm" id="bTxtNo">${L('Cancelar', 'Cancel')}</button></div><p class="note" id="bTxtMsg" style="margin:6px 0 0"></p></div>` : ''}
          <div class="tscroll btab"><table class="t"><thead><tr><th>${L('Hora', 'Time')}</th><th>${L('Potencia', 'Power')} (kW)</th><th>${L('Energía', 'Energy')} (kWh)</th><th></th></tr></thead><tbody>
            ${B.rows.map((r, i) => `<tr><td><input class="inp" data-bt="${i}" value="${esc(r[0])}" aria-label="${L('Hora', 'Time')} ${i + 1}"></td><td><input class="inp" type="number" step="0.001" min="0" data-bp="${i}" value="${r[1]}" aria-label="kW ${i + 1}"></td><td class="num">${fx((+r[1] || 0) * B.dt / 60, 4)}</td><td><button class="btn sm" data-bdel="${i}" aria-label="${L('Quitar fila', 'Remove row')}">✕</button></td></tr>`).join('')}
            <tr class="btot"><td colspan="2"><b>Total</b></td><td class="num"><b>${fx(R.Ereq, 4)}</b></td><td></td></tr></tbody></table></div>
          <button class="btn sm" id="bAdd" style="margin-top:8px">＋ ${L('Agregar intervalo', 'Add interval')}</button>
        </div>
        <div>
          <h4>2. ${L('Parámetros', 'Parameters')}</h4>
          <div class="bpar">
            <label><span>DoD</span><small>${L('profundidad de descarga', 'depth of discharge')}</small>${num('dod', R.dod, 0.01, 0.1, 1)}</label>
            <label><span>η<sub>${L('descarga', 'discharge')}</sub></span><small>${L('batería', 'battery')}</small>${num('etaD', B.etaD, 0.001, 0.5, 1)}</label>
            <label><span>η<sub>PCS</sub></span><small>${L('inversor / convertidor', 'inverter / converter')}</small>${num('etaP', R.etaP, 0.001, 0.5, 1)}</label>
            <label><span>F<sub>S</sub></span><small>${L('factor de seguridad', 'safety factor')}</small>${num('fs', B.fs, 0.01, 1, 2)}</label>
          </div>
          <p class="note" style="margin:6px 0 0">${L(`Valores iniciales: DoD de la batería elegida (${esc(L(R.b.name.es, R.b.name.en))}) y eficiencia del inversor del sistema.`, `Initial values: DoD of the selected battery (${esc(L(R.b.name.es, R.b.name.en))}) and efficiency of the system inverter.`)}</p>
          <h4 style="margin-top:16px">3. ${L('Resultado', 'Result')}</h4>
          <div class="beq">
            <div>E<sub>AC,req</sub> = Σ P<sub>i</sub> · Δt = <b>${fx(R.Ereq, 4)} kWh</b></div>
            <div class="bfrac">E<sub>Nom</sub> = <span class="frac"><span>E<sub>AC,req</sub></span><span>DoD × η<sub>desc</sub> × η<sub>PCS</sub></span></span> × F<sub>S</sub></div>
            <div class="bfrac">E<sub>Nom</sub> = <span class="frac"><span>${fx(R.Ereq, 4)} kWh</span><span>${fx(R.dod, 2)} × ${fx(B.etaD, 3)} × ${fx(R.etaP, 3)}</span></span> × ${fx(B.fs, 2)} = <b class="bres">${fx(R.Enom, 2)} kWh</b></div>
            <div>P<sub>PCS</sub> = <span class="frac"><span>P<sub>máx</sub></span><span>η<sub>PCS</sub></span></span> × F<sub>S</sub> = <span class="frac"><span>${fx(R.Pmax, 3)} kW</span><span>${fx(R.etaP, 3)}</span></span> × ${fx(B.fs, 2)} = <b class="bres">${fx(R.Ppcs, 2)} kW</b></div>
          </div>
          <div class="kpis" style="margin-top:12px">${kpi(L('Energía nominal', 'Nominal energy'), fx(R.Enom, 2), 'kWh', 'hl')}${kpi(L('Potencia del PCS', 'PCS power'), fx(R.Ppcs, 2), 'kW', 'hl')}${kpi(L('Pico de demanda', 'Peak demand'), fx(R.Pmax, 2), 'kW')}${kpi(L('Duración', 'Duration'), fx(R.hours, 1), 'h')}</div>
        </div>
      </div>
      <h4>4. ${L('Banco con el modelo elegido', 'Bank with the selected model')}</h4>
      <div class="kv">
        <span>${L('Batería', 'Battery')}</span><span>${esc(L(R.b.name.es, R.b.name.en))} · ${fx(R.b.V * R.b.C / 1000, 2)} kWh</span>
        <span>${L('Configuración', 'Configuration')}</span><span><b>${R.ns} ${L('en serie', 'in series')} × ${R.np} ${L('en paralelo', 'in parallel')} = ${R.ns * R.np} ${L('baterías', 'batteries')}</b></span>
        <span>${L('Voltaje y energía del banco', 'Bank voltage and energy')}</span><span>${fx(R.ns * R.b.V, 1)} V · ${fx(R.Ebank, 2)} kWh</span>
        <span>${L('Corriente de descarga a P<sub>PCS</sub>', 'Discharge current at P<sub>PCS</sub>')}</span><span>${fx(R.Ibank, 0)} A · ${fx(R.cRate, 2)} C</span>
      </div>
      ${R.cRate > R.cMax ? `<div class="alert warn">${L(`La corriente de descarga (${fx(R.cRate, 2)} C) supera la recomendada para esta tecnología (≈ ${fx(R.cMax, 1)} C). Agrega ramas en paralelo o usa baterías de mayor capacidad.`, `Discharge current (${fx(R.cRate, 2)} C) exceeds the recommended value for this technology (≈ ${fx(R.cMax, 1)} C). Add parallel strings or use larger batteries.`)}</div>` : ''}
      <div class="btns" style="margin-top:12px"><button class="btn pri" id="bApply">${L(`Usar ${R.ns} × ${R.np} en el sistema`, `Use ${R.ns} × ${R.np} in the system`)}</button></div>
      <div style="margin-top:16px">${chartBox('cBess', 'h260', 'perfil-bess')}</div>
      <p class="note">${L('E<sub>AC,req</sub>: energía en CA que debe entregar el sistema. DoD: fracción de la capacidad que se puede usar. η<sub>descarga</sub>: eficiencia de descarga de la batería. η<sub>PCS</sub>: eficiencia del sistema de conversión (inversor). F<sub>S</sub>: margen por envejecimiento, temperatura y crecimiento de la carga. La potencia del PCS debe cubrir el pico de demanda.', 'E<sub>AC,req</sub>: AC energy the system must deliver. DoD: usable fraction of capacity. η<sub>discharge</sub>: battery discharge efficiency. η<sub>PCS</sub>: power conversion system (inverter) efficiency. F<sub>S</sub>: margin for ageing, temperature and load growth. The PCS power must cover the peak demand.')}</p>
    </div>`;
    const re = () => setTimeout(() => { if (el.isConnected) EXT.bessBox(el); }, 0);
    el.querySelectorAll('[data-bk]').forEach(i => i.onchange = () => { const v = +i.value; if (isFinite(v) && v > 0) B[i.dataset.bk] = v; re(); });
    el.querySelectorAll('[data-bp]').forEach(i => i.onchange = () => { B.rows[+i.dataset.bp][1] = Math.max(0, +i.value || 0); re(); });
    el.querySelectorAll('[data-bt]').forEach(i => i.onchange = () => { B.rows[+i.dataset.bt][0] = i.value.slice(0, 12); });
    el.querySelectorAll('[data-bdel]').forEach(b => b.onclick = () => { B.rows.splice(+b.dataset.bdel, 1); if (!B.rows.length) B.rows.push(['18:00', 0]); re(); });
    $('bAdd').onclick = () => { const last = B.rows[B.rows.length - 1], t = parseTime(last ? last[0] : '18:00'); B.rows.push([t == null ? '' : fmtT(t + B.dt), last ? last[1] : 0]); re(); };
    $('bDt').onchange = e => { B.dt = +e.target.value; re(); };
    $('bSys').onclick = () => { B.rows = rowsFromSystem(); re(); };
    $('bClr').onclick = () => { B.rows = [['18:00', 0]]; re(); };
    $('bPaste').onclick = () => { B.paste = !B.paste; re(); };
    if ($('bTxtNo')) $('bTxtNo').onclick = () => { B.paste = false; re(); };
    if ($('bTxtOk')) $('bTxtOk').onclick = () => {
      const rows = $('bTxt').value.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
        const parts = l.split(/\t|;|\s{2,}/).map(x => x.trim()).filter(Boolean);
        const n = s => +String(s).replace(/\s/g, '').replace(/,(?=\d{1,3}$)/, '.').replace(/,/g, '');
        if (parts.length >= 2 && isFinite(n(parts[1]))) return [parts[0], n(parts[1])];
        if (parts.length === 1 && isFinite(n(parts[0]))) return ['', n(parts[0])];
        return null;
      }).filter(Boolean);
      if (!rows.length) { $('bTxtMsg').textContent = L('No se encontraron números. Copia dos columnas: hora y potencia en kW.', 'No numbers found. Copy two columns: time and power in kW.'); return; }
      const t0 = parseTime(rows[0][0]); rows.forEach((r, i) => { if (!r[0]) r[0] = t0 == null ? String(i + 1) : fmtT(t0 + i * B.dt); });
      if (rows.length > 1) { const a = parseTime(rows[0][0]), b = parseTime(rows[1][0]); if (a != null && b != null) { const d = ((b - a) + 1440) % 1440; if ([5, 10, 15, 30, 60].includes(d)) B.dt = d; } }
      B.rows = rows; B.paste = false; re();
    };
    $('bApply').onclick = () => { const S = A().S; S.bat.ns = R.ns; S.bat.np = R.np; A().refresh(); if (EXT.refreshBat) EXT.refreshBat(); };
    A().bindExports(el);
    const css2 = A().css, xs = R.P.map((_, i) => i + 1), step = Math.max(1, Math.ceil(R.P.length / 12));
    window.CHART.draw($('cBess'), { xs, xmin: 0.5, xmax: R.P.length + 0.5, xticks: xs.filter((_, i) => i % step === 0).map(x => ({ x, label: B.rows[x - 1][0] })), series: [{ type: 'bar', ys: R.P, color: css2('--s2'), bw: 0.75, label: L('Potencia (kW)', 'Power (kW)') }, { ys: xs.map(() => R.Ppcs), color: css2('--accent'), dash: [6, 4], w: 1.6, label: L('Potencia del PCS', 'PCS power') }], xl: '', yl: 'kW', ymaxL: Math.max(R.Ppcs, R.Pmax) * 1.12 || 1, compact: true });
  };

  /* =================== 2) Controlador de carga ideal =================== */
  // Catálogo Victron SmartSolar MPPT (hojas técnicas de victronenergy.com, consultadas el 30/11/2026).
  // voc: máx. Voc del arreglo · op: máx. de arranque y operación · I: corriente de carga · isc: máx. Isc del arreglo
  // P: potencia FV nominal por voltaje de batería (si se conecta más, el controlador limita la entrada)
  const VICTRON = [
    { m: '75/10', voc: 75, I: 10, isc: 13, bv: [12, 24], P: { 12: 145, 24: 290 } },
    { m: '75/15', voc: 75, I: 15, isc: 15, bv: [12, 24], P: { 12: 220, 24: 440 } },
    { m: '100/15', voc: 100, I: 15, isc: 15, bv: [12, 24], P: { 12: 220, 24: 440 } },
    { m: '100/20-48V', voc: 100, I: 20, isc: 20, bv: [12, 24, 48], P: { 12: 290, 24: 580, 48: 1160 } },
    { m: '100/30', voc: 100, I: 30, isc: 35, bv: [12, 24], P: { 12: 440, 24: 880 } },
    { m: '100/50', voc: 100, I: 50, isc: 60, bv: [12, 24], P: { 12: 700, 24: 1400 } },
    { m: '150/35', voc: 150, op: 145, I: 35, isc: 40, bv: [12, 24, 48], P: { 12: 500, 24: 1000, 48: 2000 } },
    { m: '150/45', voc: 150, op: 145, I: 45, isc: 50, bv: [12, 24, 48], P: { 12: 650, 24: 1300, 48: 2600 } },
    { m: '150/60', voc: 150, op: 145, I: 60, isc: 50, bv: [12, 24, 48], P: { 12: 860, 24: 1720, 48: 3440 } },
    { m: '150/70', voc: 150, op: 145, I: 70, isc: 50, bv: [12, 24, 48], P: { 12: 1000, 24: 2000, 48: 4000 } },
    { m: '150/85', voc: 150, op: 145, I: 85, isc: 70, bv: [12, 24, 48], P: { 12: 1200, 24: 2400, 48: 4900 } },
    { m: '150/100', voc: 150, op: 145, I: 100, isc: 70, bv: [12, 24, 48], P: { 12: 1450, 24: 2900, 48: 5800 } },
    { m: '250/60', voc: 250, op: 245, I: 60, isc: 35, bv: [12, 24, 48], P: { 12: 860, 24: 1720, 48: 3440 } },
    { m: '250/70', voc: 250, op: 245, I: 70, isc: 35, bv: [12, 24, 48], P: { 12: 1000, 24: 2000, 48: 4000 } },
    { m: '250/85', voc: 250, op: 245, I: 85, isc: 70, bv: [12, 24, 48], P: { 12: 1200, 24: 2400, 48: 4900 } },
    { m: '250/100', voc: 250, op: 245, I: 100, isc: 70, bv: [12, 24, 48], P: { 12: 1450, 24: 2900, 48: 5800 } }
  ];
  // Victron BlueSolar PWM-Light: 5–30 A, 12/24 V; máx. voltaje solar 28 V (12 V) / 55 V (24 V)
  const PWM = { I: [5, 10, 20, 30], vmax: { 12: 28, 24: 55 } };
  // Consignas por defecto de Victron (plomo-ácido, por cada 12 V): absorción 14,4 V, flotación 13,8 V, −16 mV/°C
  let CC = { key: '', sim: null, busy: false }, CCT = { tmin: null, tmax: null };
  function arrayAt(S, G, Tc) {
    const Gm = S.G.map(st => st.map(m => m.map(() => G))), Tm = S.G.map(st => st.map(m => m.map(() => Tc)));
    const cv = window.PV.arrayCurve(window.SIM.arrayCfg(S, Gm, Tm), { NI: 160, NV: 280 });
    return window.PV.metrics(cv);
  }
  // Temperaturas extremas: las calcula de los datos horarios del clima (TMY); si no hay, usa las del sitio
  function siteTemps(S) {
    const t = A().useTmy();
    let tmin = S.site.Tmin, tmax = S.site.Tmax, src = 'site';
    if (t && t.ta) { tmin = Infinity; tmax = -Infinity; for (const v of t.ta) { if (v < tmin) tmin = v; if (v > tmax) tmax = v; } src = 'tmy'; }
    return { tmin: CCT.tmin ?? +tmin.toFixed(1), tmax: CCT.tmax ?? +tmax.toFixed(1), src, user: CCT.tmin != null || CCT.tmax != null };
  }
  function ccCalc() {
    const S = A().S, C = window.SIM.components(S), bm = C.bm, b = C.bat, T = siteTemps(S);
    const stc = arrayAt(S, 1000, 25), cold = arrayAt(S, 1000, T.tmin), hot = arrayAt(S, 1000, T.tmax + 30);
    const Vn = bm.Vn, sysV = [12, 24, 36, 48].find(v => Math.abs(v - Vn) / v < 0.15);
    const k12 = (sysV || Vn) / 12;
    const Vabs = b.tech === 'LFP' ? (b.Vfull || b.V * 1.06) * S.bat.ns : 14.4 * k12, Vflt = b.tech === 'LFP' ? 13.5 * k12 : 13.8 * k12;
    const Iout = stc.Pmp * 0.98 / Vn, IpvNEC = stc.Isc * 1.25;
    const startOk = hot.Voc > Vabs + 5, runOk = hot.Vmp > Vabs + 1;
    // modelos Victron que cumplen: voltaje de batería, Voc en frío, Isc y Vmp en frío ≤ máx. de operación
    const fits = VICTRON.filter(x => sysV && x.bv.includes(sysV) && cold.Voc <= x.voc && (!x.op || cold.Vmp <= x.op) && stc.Isc <= x.isc);
    const full = fits.find(x => (x.P[sysV] || 0) >= stc.Pmp) || null;           // sin limitar la potencia
    const best = full || fits[fits.length - 1] || null, clip = best ? Math.max(0, 1 - best.P[sysV] / stc.Pmp) : 0;
    const pwmI = PWM.I.find(i => i >= stc.Isc * 1.25), pwmOk = (sysV === 12 || sysV === 24) && cold.Voc <= PWM.vmax[sysV] && hot.Vmp >= Vabs + 0.3 && !!pwmI;
    return { S, C, bm, b, T, stc, cold, hot, Vn, sysV, Vabs, Vflt, k12, Iout, IpvNEC, startOk, runOk, best, full, clip, fits, pwmI, pwmOk };
  }
  function runSim(done) {
    const S = A().S, doy = window.SOLAR.doyOf(S.site.date);
    CC.busy = true;
    A().loadTmy().then(() => {
      const tmy = A().useTmy(), res = {};
      const modes = ['mppt', 'po', 'pwm'];
      let i = 0;
      const next = () => {
        if (i >= modes.length) { CC.sim = res; CC.busy = false; done(); return; }
        const m = modes[i++]; res[m] = window.SIM.simDay({ ...S, ctl: { ...S.ctl, mode: m } }, tmy, doy, 15);
        setTimeout(next, 0);
      };
      next();
    });
  }
  EXT.ccCalc = ccCalc;
  EXT.ccBox = function (el) {
    if (!el) return;
    if (!A().useTmy() && A().S.site.src === 'tmy' && !CC.tmyReq) { CC.tmyReq = true; A().loadTmy().then(() => { if (el.isConnected) EXT.ccBox(el); }); }
    const { kpi, chartBox, css, esc } = A(), R = ccCalc(), S = R.S;
    const key = JSON.stringify([S.modId, S.arr, S.bat, S.site.city, S.site.date, S.site.src, S.site.tilt, S.site.az, S.load, S.inv.id, S.ctl.socMax, S.ctl.eta, S.ctl.lvd, S.ctl.lvdAuto]);
    if (key !== CC.key) { CC.key = key; CC.sim = null; }
    const rec = R.best && R.startOk && R.runOk ? 'mppt' : R.pwmOk ? 'pwm' : 'none';
    const name = rec === 'mppt' ? `MPPT ${R.best.voc} V / ${R.best.I} A` : rec === 'pwm' ? `PWM ${R.pwmI} A` : L('Ajustar el arreglo', 'Adjust the array');
    const chk = (ok, txt) => `<li class="${ok ? 'ok' : 'bad'}">${ok ? '✅' : '⚠️'} ${txt}</li>`;
    const E = CC.sim ? Object.fromEntries(Object.entries(CC.sim).map(([k, r]) => [k, r.series.ppv.slice(0, -1).reduce((a, p) => a + p * 0.25, 0) / 1000])) : null;
    const why = rec === 'mppt'
      ? L(`Equivale a un Victron SmartSolar MPPT ${R.best.m}${R.clip > 0.005 ? ` (limitará la entrada a ${fx(R.best.P[R.sysV], 0)} W: −${fx(R.clip * 100, 0)} % del pico)` : ''}. Batería de ${R.sysV} V, V<sub>oc</sub> en frío ${fx(R.cold.Voc, 1)} V ≤ ${R.best.voc} V, I<sub>sc</sub> ${fx(R.stc.Isc, 1)} A ≤ ${R.best.isc} A.`, `Equivalent to a Victron SmartSolar MPPT ${R.best.m}${R.clip > 0.005 ? ` (will limit input to ${fx(R.best.P[R.sysV], 0)} W: −${fx(R.clip * 100, 0)} % of peak)` : ''}. ${R.sysV} V battery, cold V<sub>oc</sub> ${fx(R.cold.Voc, 1)} V ≤ ${R.best.voc} V, I<sub>sc</sub> ${fx(R.stc.Isc, 1)} A ≤ ${R.best.isc} A.`)
      : rec === 'pwm' ? L('No hay un MPPT que cumpla, pero el voltaje del arreglo es cercano al del banco: un PWM funciona, aunque aprovecha menos energía.', 'No MPPT fits, but the array voltage is close to the bank voltage: PWM works, though it harvests less energy.')
      : !R.sysV ? L(`El banco (${fx(R.Vn, 1)} V) no es de 12, 24, 36 o 48 V: ajusta las baterías en serie.`, `The bank (${fx(R.Vn, 1)} V) is not 12, 24, 36 or 48 V: adjust the batteries in series.`)
      : !(R.startOk && R.runOk) ? L('El voltaje del arreglo en caliente es demasiado bajo para cargar el banco: agrega módulos en serie.', 'The hot array voltage is too low to charge the bank: add modules in series.')
      : L('El arreglo supera los límites de voltaje o corriente de todos los modelos: divide el arreglo entre varios controladores.', 'The array exceeds the voltage or current limits of every model: split the array between several controllers.');
    el.innerHTML = `<div class="card cc"><h3>🎛️ ${L('Controlador de carga ideal para este sistema', 'Ideal charge controller for this system')}</h3>
      <p class="sub">${L(`Arreglo de ${S.arr.Ns} × ${S.arr.Np} módulos y banco de ${fx(R.Vn, 1)} V. Criterios de las hojas técnicas de Victron SmartSolar.`, `${S.arr.Ns} × ${S.arr.Np} module array and ${fx(R.Vn, 1)} V bank. Criteria from Victron SmartSolar datasheets.`)}</p>
      <div class="cctemp"><span>🌡️ ${L('Temperaturas extremas del sitio', 'Site extreme temperatures')}</span>
        <label>${L('Mínima', 'Minimum')} <input class="inp" type="number" step="0.5" id="ccTmin" value="${R.T.tmin}"> °C</label>
        <label>${L('Máxima', 'Maximum')} <input class="inp" type="number" step="0.5" id="ccTmax" value="${R.T.tmax}"> °C</label>
        ${R.T.user ? `<button class="btn sm" id="ccTreset">${L('Usar datos del clima', 'Use weather data')}</button>` : ''}
        <small>${R.T.user ? L('Valores escritos por ti.', 'Values entered by you.') : R.T.src === 'tmy' ? L(`Calculadas de los datos horarios del año típico (PVGIS) de ${A().CITIES[S.site.city] ? A().CITIES[S.site.city].name : ''}. Puedes cambiarlas.`, `Computed from the hourly typical-year data (PVGIS) for ${A().CITIES[S.site.city] ? A().CITIES[S.site.city].name : ''}. You can change them.`) : L('Del sitio elegido. Puedes cambiarlas.', 'From the selected site. You can change them.')}</small></div>
      <div class="ccrec ${rec}"><small>${L('Recomendación', 'Recommendation')}</small><b>${name}</b><span>${why}</span></div>
      <div class="grid g-2" style="margin-top:14px">
        <div><h4>${L('Datos del arreglo y del banco', 'Array and bank data')}</h4><div class="kv">
          <span>P<sub>mp</sub> (STC)</span><span><span>${fx(R.stc.Pmp, 0)} W</span></span>
          <span>V<sub>oc</sub> ${L('en frío', 'cold')} (${fx(R.T.tmin, 1)} °C)</span><span><span>${fx(R.cold.Voc, 1)} V</span></span>
          <span>V<sub>oc</sub> / V<sub>mp</sub> ${L('en caliente', 'hot')} (${fx(R.T.tmax + 30, 0)} °C ${L('celda', 'cell')})</span><span><span>${fx(R.hot.Voc, 1)} / ${fx(R.hot.Vmp, 1)} V</span></span>
          <span>I<sub>sc</sub> · I<sub>sc</sub> × 1.25 (NEC 690.8)</span><span><span>${fx(R.stc.Isc, 1)} · ${fx(R.IpvNEC, 1)} A</span></span>
          <span>${L('Corriente de carga máxima', 'Maximum charge current')}</span><span><span>${fx(R.Iout, 1)} A</span></span>
          <span>${L('Absorción / flotación', 'Absorption / float')}</span><span><span>${fx(R.Vabs, 1)} / ${fx(R.Vflt, 1)} V</span></span>
          ${R.b.tech !== 'LFP' ? `<span>${L('Compensación por temperatura', 'Temperature compensation')}</span><span><span>${fx(-16 * R.k12, 0)} mV/°C</span></span>` : ''}</div></div>
        <div><h4>${L('Verificaciones (Victron)', 'Checks (Victron)')}</h4><ul class="cclist">
          ${chk(!!R.sysV, L(`Banco de 12, 24, 36 o 48 V: ${fx(R.Vn, 1)} V`, `12, 24, 36 or 48 V bank: ${fx(R.Vn, 1)} V`))}
          ${chk(R.startOk, L(`Arranque: V<sub>FV</sub> > V<sub>bat</sub> + 5 V (${fx(R.hot.Voc, 1)} > ${fx(R.Vabs + 5, 1)} V)`, `Start-up: V<sub>PV</sub> > V<sub>bat</sub> + 5 V (${fx(R.hot.Voc, 1)} > ${fx(R.Vabs + 5, 1)} V)`))}
          ${chk(R.runOk, L(`Operación: V<sub>mp</sub> > V<sub>bat</sub> + 1 V (${fx(R.hot.Vmp, 1)} > ${fx(R.Vabs + 1, 1)} V)`, `Operation: V<sub>mp</sub> > V<sub>bat</sub> + 1 V (${fx(R.hot.Vmp, 1)} > ${fx(R.Vabs + 1, 1)} V)`))}
          ${chk(!!R.best, L(`V<sub>oc</sub> en frío e I<sub>sc</sub> dentro de los límites de ${R.fits.length} modelos`, `Cold V<sub>oc</sub> and I<sub>sc</sub> within the limits of ${R.fits.length} models`))}
          ${chk(!!R.full, R.full ? L(`Potencia nominal del modelo (${fx(R.full.P[R.sysV], 0)} W) ≥ P<sub>mp</sub> del arreglo`, `Model nominal power (${fx(R.full.P[R.sysV], 0)} W) ≥ array P<sub>mp</sub>`) : L('Ningún modelo cubre toda la potencia: el controlador limitará la entrada', 'No model covers the full power: the controller will limit input'))}
          ${chk(R.pwmOk, L(`PWM: V<sub>oc</sub> en frío ≤ ${R.sysV === 24 ? 55 : 28} V y V<sub>mp</sub> cercano al banco`, `PWM: cold V<sub>oc</sub> ≤ ${R.sysV === 24 ? 55 : 28} V and V<sub>mp</sub> close to the bank`))}
        </ul></div>
      </div>
      ${R.fits.length ? `<details class="ccall"><summary>${L(`Modelos Victron compatibles (${R.fits.length})`, `Compatible Victron models (${R.fits.length})`)}</summary><div class="tscroll"><table class="t"><thead><tr><th>${L('Modelo', 'Model')}</th><th>V<sub>oc</sub> ${L('máx.', 'max')}</th><th>${L('Corriente', 'Current')}</th><th>I<sub>sc</sub> ${L('máx.', 'max')}</th><th>${L('Potencia FV nominal', 'Nominal PV power')} (${R.sysV} V)</th><th>${L('Uso', 'Use')}</th></tr></thead><tbody>${R.fits.map(x => `<tr class="${x === R.best ? 'sel' : ''}"><td>SmartSolar MPPT ${x.m}</td><td class="num">${x.voc} V</td><td class="num">${x.I} A</td><td class="num">${x.isc} A</td><td class="num">${fx(x.P[R.sysV], 0)} W</td><td class="num">${fx(R.stc.Pmp / x.P[R.sysV] * 100, 0)} %</td></tr>`).join('')}</tbody></table></div></details>` : ''}
      <h4 style="margin-top:18px">${L('Simulación de un día', 'One-day simulation')} <small style="color:var(--muted);font-weight:500">· ${esc(S.site.date)} · ${A().CITIES[S.site.city] ? A().CITIES[S.site.city].name : ''}</small></h4>
      ${CC.sim ? `<div class="kpis">${kpi(L('MPPT ideal', 'Ideal MPPT'), fx(E.mppt, 2), 'kWh', rec === 'mppt' ? 'hl' : '')}${kpi('MPPT P&O', fx(E.po, 2), 'kWh')}${kpi('PWM', fx(E.pwm, 2), 'kWh', rec === 'pwm' ? 'hl' : '')}${kpi(L('Ganancia MPPT vs PWM', 'MPPT gain vs PWM'), E.pwm > 0 ? (g => (g > 0 ? '+' : g < 0 ? '−' : '') + fx(Math.abs(g), 0))(Math.round((E.mppt / E.pwm - 1) * 100)) : '—', '%', 'ok')}</div>
        <div class="grid g-2" style="margin-top:12px"><div>${chartBox('cCcP', 'h300', 'controlador-potencia')}</div><div>${chartBox('cCcS', 'h300', 'controlador-etapas')}</div></div>
        <p class="note">${L('<b>Cómo leer las gráficas.</b> Energía entregada por el controlador al sistema (batería y carga). Etapas: <b>Bulk</b> (carga con toda la energía disponible), <b>Absorción/flotación</b> (batería llena: el controlador limita la potencia) y <b>Descarga</b> (sin sol o con más consumo que producción). Con PWM el arreglo trabaja al voltaje de la batería, lejos de su punto de máxima potencia. Fuente de los límites: hojas técnicas de Victron Energy SmartSolar MPPT y BlueSolar PWM-Light.', '<b>How to read the charts.</b> Energy delivered by the controller to the system (battery and load). Stages: <b>Bulk</b> (charging with all available energy), <b>Absorption/float</b> (battery full: the controller limits power) and <b>Discharge</b> (no sun or consumption above production). With PWM the array operates at battery voltage, far from its maximum power point. Limits from Victron Energy SmartSolar MPPT and BlueSolar PWM-Light datasheets.')}</p>`
      : `<p class="note" id="ccWait">${L('Simulando el día con MPPT ideal, P&O y PWM…', 'Simulating the day with ideal MPPT, P&O and PWM…')}</p>`}
      <div class="btns" style="margin-top:10px">${rec !== 'none' ? `<button class="btn pri" id="ccUse">${L(`Usar ${rec === 'mppt' ? 'MPPT' : 'PWM'} en el sistema`, `Use ${rec === 'mppt' ? 'MPPT' : 'PWM'} in the system`)}</button>` : ''}</div>
    </div>`;
    const later = () => setTimeout(() => { if (el.isConnected) EXT.ccBox(el); }, 0);
    $('ccTmin').onchange = e => { const v = parseFloat(e.target.value); CCT.tmin = isFinite(v) ? Math.max(-40, Math.min(50, v)) : null; later(); };
    $('ccTmax').onchange = e => { const v = parseFloat(e.target.value); CCT.tmax = isFinite(v) ? Math.max(-20, Math.min(60, v)) : null; later(); };
    if ($('ccTreset')) $('ccTreset').onclick = () => { CCT = { tmin: null, tmax: null }; later(); };
    if ($('ccUse')) $('ccUse').onclick = () => { S.ctl.mode = rec; A().refresh(); if (EXT.refreshConv) EXT.refreshConv(); };
    A().bindExports(el);
    if (!CC.sim) { if (!CC.busy) runSim(() => { if (el.isConnected) EXT.ccBox(el); }); return; }
    const sr = CC.sim, t = sr.mppt.series.t, col = { mppt: css('--s1'), po: css('--s3'), pwm: css('--s2') };
    window.CHART.draw($('cCcP'), { xs: t, xmin: 5, xmax: 19, xstep: 2, series: [{ ys: sr.mppt.series.pmpp, color: css('--s6'), dash: [5, 4], w: 1.3, label: L('Disponible', 'Available') }, ...['pwm', 'po', 'mppt'].map(m => ({ ys: sr[m].series.ppv, color: col[m], w: m === 'mppt' ? 3 : 2, dash: m === 'po' ? [7, 4] : [], label: m === 'mppt' ? 'MPPT' : m === 'po' ? 'P&O' : 'PWM' }))], xl: L('Hora', 'Hour'), yl: 'W', ymaxL: Math.max(...sr.mppt.series.pmpp, 1) * 1.1, compact: true });
    const m = rec === 'none' ? 'mppt' : rec, s = sr[m].series, socMax = S.ctl.socMax * 100;
    const stage = s.t.map((_, k) => s.soc[k] >= socMax - 0.3 && s.ppv[k] < s.pmpp[k] * 0.97 && s.pmpp[k] > 1 ? 2 : s.ppv[k] > s.load[k] + 1 ? 1 : 0);
    window.CHART.draw($('cCcS'), { xs: t, xmin: 0, xmax: 24, xstep: 3, series: [{ type: 'bar', ys: stage.map(v => v === 1 ? 100 : 0), color: 'rgba(214,158,46,.35)', bw: 1, label: 'Bulk' }, { type: 'bar', ys: stage.map(v => v === 2 ? 100 : 0), color: 'rgba(56,161,105,.35)', bw: 1, label: L('Absorción/flotación', 'Absorption/float') }, { ys: s.soc, color: css('--s1'), w: 2.4, label: 'SOC (%)' }], xl: L('Hora', 'Hour'), yl: '%', ymaxL: 100, compact: true });
  };
})();
