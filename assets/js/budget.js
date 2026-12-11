/* © 2026 Simulador de Sistemas Fotovoltaicos (simuladorfotovoltaico.online). Todos los derechos reservados. Prohibida su copia, modificación o redistribución sin autorización escrita. */
/* =====================================================================
   Presupuesto del sistema aislado.
   - Cantidades: salen del diseño (módulos, baterías, controlador, inversor, bomba y variador).
   - Precios: catálogo editable desde el panel de administración (precio, tienda y fecha).
     Un precio con tienda y fecha cuenta como cotizado; sin ellos es de referencia.
     Cada usuario puede escribir su propio precio en la tabla.
   - Mano de obra: jornadas por actividad según el tamaño del sistema × jornal editable.
   - Incertidumbre: cada partida tiene un rango según el origen de su precio y se muestran
     tres escenarios (bajo, esperado y alto) con su retorno.
   ===================================================================== */
(function () {
  'use strict';
  const EXT = window.PAGES_EXT = window.PAGES_EXT || {};
  const A = () => window.APP, L = (es, en) => A().L(es, en), $ = id => document.getElementById(id);
  const CFG = () => window.SITECFG.data;
  const RANGE = { cot: [-0.05, 0.05], usr: [-0.10, 0.10], ref: [-0.15, 0.25], mo: [-0.25, 1.0] };

  // Partidas: clave, nombre, unidad del precio y cómo se calculan cantidad y precio unitario
  const ITEMS = [
    { k: 'panel', es: 'Módulos fotovoltaicos', en: 'PV modules', u: 'USD/W' },
    { k: 'estructura', es: 'Estructura de montaje', en: 'Mounting structure', u: L0('USD/módulo', 'USD/module') },
    { k: 'mppt', es: 'Controlador de carga', en: 'Charge controller', u: 'USD/A' },
    { k: 'bateria', es: 'Baterías', en: 'Batteries', u: 'USD/kWh' },
    { k: 'inversor', es: 'Inversor', en: 'Inverter', u: 'USD/kW' },
    { k: 'vfd', es: 'Variador de frecuencia', en: 'Variable-frequency drive', u: 'USD/HP' },
    { k: 'bomba', es: 'Bomba', en: 'Pump', u: 'USD/HP' },
    { k: 'protDC', es: 'Protecciones de CC (interruptores, fusible clase T, DPS)', en: 'DC protection (breakers, class T fuse, SPD)', u: 'USD' },
    { k: 'protAC', es: 'Protecciones de CA (tablero, interruptores, DPS)', en: 'AC protection (panel, breakers, SPD)', u: 'USD' },
    { k: 'cable', es: 'Cableado, conectores, tubería y terminales', en: 'Wiring, connectors, conduit and lugs', u: 'USD' },
    { k: 'tierra', es: 'Sistema de puesta a tierra', en: 'Grounding system', u: 'USD' },
    { k: 'caseta', es: 'Caseta o gabinete ventilado', en: 'Ventilated shed or cabinet', u: 'USD' },
    { k: 'hidraulica', es: 'Hidráulica (filtro, manómetros, caudalímetro, check)', en: 'Hydraulics (filter, gauges, flow meter, check valve)', u: 'USD' }
  ];
  function L0(es, en) { return { es, en }; }
  const uTxt = u => typeof u === 'string' ? u : L(u.es, u.en);
  const STD_HP = [0.5, 0.75, 1, 1.5, 2, 3, 5, 7.5, 10, 15, 20, 25, 30];

  function state() {
    const S = A().S;
    if (!S.bud) S.bud = { over: {}, ahorro: 0, open: true };
    if (!S.bud.over) S.bud.over = {};
    return S.bud;
  }

  /* ---------- Cálculo ---------- */
  function calc() {
    const S = A().S, SYS = window.SYS, P = CFG().precios || {}, M = CFG().mano || {}, fx = +CFG().fx || 27;
    const B = state();
    const mod = S.modId === 'custom' ? null : window.MODULES[S.modId];
    const nMod = S.arr.Ns * S.arr.Np, Wmod = mod ? mod.Pstc : 0;
    const bat = SYS.BATTERIES.find(b => b.id === S.bat.id), nBat = bat ? S.bat.ns * S.bat.np : 0, kWhBat = bat ? bat.V * bat.C / 1000 : 0;
    const inv = SYS.INVERTERS.find(x => x.id === S.inv.id);
    let cc = null; try { const R = EXT.ccCalc && EXT.ccCalc(); if (R && R.best) cc = { I: R.best.I, name: `MPPT ${R.best.voc} V / ${R.best.I} A` }; else if (R && R.pwmOk) cc = { I: R.pwmI, name: `PWM ${R.pwmI} A` }; } catch (e) { }
    const pit = S.load.prof === 'custom' && Array.isArray(S.load.items) ? S.load.items.find(x => x.pump) : null;
    let hpP = 0;
    if (pit) { const m = /([\d.]+)\s*HP/.exec(pit.n || ''); hpP = m ? +m[1] : 0; if (!hpP) hpP = STD_HP.find(h => pit.W * 0.82 / (h * 745.7) <= 0.9) || 1; }
    const pumpOn = !!pit || !!S.load.vfd;
    if (!hpP && S.load.vfd) hpP = STD_HP.find(h => S.load.P * 0.82 / (h * 745.7) <= 0.9) || 1;
    const hpV = pumpOn ? (STD_HP.find(h => h >= 2 * hpP) || 30) : 0;   // variador con entrada monofásica: el doble de la bomba
    const q = {
      panel: [nMod, Wmod, `${nMod} × ${Wmod} W${mod ? ' · ' + mod.name : ''}`],
      estructura: [1, nMod, `${nMod} ${L('módulos', 'modules')}`],
      mppt: cc ? [1, cc.I, cc.name] : [0, 0, L('sin controlador recomendado', 'no recommended controller')],
      bateria: [nBat, kWhBat, bat ? `${nBat} × ${(+kWhBat.toFixed(2))} kWh · ${L(bat.name.es, bat.name.en)}` : ''],
      inversor: inv && inv.id !== 'none' ? [1, inv.P / 1000, L(inv.name.es, inv.name.en)] : [0, 0, ''],
      vfd: pumpOn ? [1, hpV, `${hpV} HP · ${L('entrada monofásica', 'single-phase input')}`] : [0, 0, ''],
      bomba: pit ? [1, hpP, `${hpP} HP`] : [0, 0, ''],
      protDC: [1, 1, ''], protAC: [inv && inv.id !== 'none' ? 1 : 0, 1, ''], cable: [1, 1, ''], tierra: [1, 1, ''], caseta: [1, 1, ''],
      hidraulica: [pit ? 1 : 0, 1, '']
    };
    const rows = [];
    for (const it of ITEMS) {
      const [n, size, det] = q[it.k]; if (!n) continue;
      const c = P[it.k] || {}, over = B.over[it.k];
      const v = over != null && over !== '' ? +over : +c.v || 0;
      const src = over != null && over !== '' ? 'usr' : (c.tienda && c.fecha ? 'cot' : 'ref');
      const unit = v * size, tot = unit * n;
      rows.push({ k: it.k, name: L(it.es, it.en), det, n, size, v, u: it.u, unit, tot, src, tienda: c.tienda || '', fecha: c.fecha || '' });
    }
    const sub = rows.reduce((a, r) => a + r.tot, 0);
    // Mano de obra por actividades (jornadas de una cuadrilla de un técnico y un ayudante)
    const act = [
      [L('Obra civil (zapatas, zanjas)', 'Civil works (footings, trenches)'), 1.5 + 0.1 * nMod],
      [L('Montaje de la estructura y los módulos', 'Structure and module mounting'), 0.5 + 0.15 * nMod],
      [L('Instalación eléctrica de CC y CA', 'DC and AC electrical installation'), 1.5 + 0.1 * nMod + 0.25 * nBat],
      ...(pit ? [[L('Instalación hidráulica de la bomba', 'Pump hydraulic installation'), 1.5]] : []),
      [L('Pruebas y puesta en marcha', 'Testing and commissioning'), 0.5]
    ];
    const days = act.reduce((a, x) => a + x[1], 0), crew = (+M.tecnico || 0) + (+M.ayudante || 0);
    const moL = days * crew, mo = moL / fx, impP = (+M.imprev || 0) / 100;
    const tot = (sub + mo) * (1 + impP), totL = tot * fx;
    // escenarios
    const lo = rows.reduce((a, r) => a + r.tot * (1 + RANGE[r.src][0]), 0), hi = rows.reduce((a, r) => a + r.tot * (1 + RANGE[r.src][1]), 0);
    const sc = [
      { k: 'lo', name: L('Bajo', 'Low'), usd: (lo + mo * (1 + RANGE.mo[0])) * (1 + impP) },
      { k: 'mid', name: L('Esperado', 'Expected'), usd: tot },
      { k: 'hi', name: L('Alto', 'High'), usd: (hi + mo * (1 + RANGE.mo[1])) * (1 + impP) }
    ].map(s => ({ ...s, L: s.usd * fx, pay: B.ahorro > 0 ? s.usd * fx / B.ahorro : null }));
    const nRef = rows.filter(r => r.src === 'ref').length;
    return { rows, sub, act, days, crew, moL, mo, impP, tot, totL, fx, sc, nRef, nMod };
  }

  /* ---------- Vista ---------- */
  const SHOW_BUDGET = false;   // oculto por ahora: cambiar a true para volver a mostrar la tarjeta
  EXT.budgetBox = function (el) {
    if (!el) return;
    if (!SHOW_BUDGET) { el.innerHTML = ''; el.style.display = 'none'; return; }
    const { kpi, esc, fx } = A(), B = state(), R = calc(), cfg = CFG();
    const nf = (v, d = 0) => (+v).toLocaleString(A().LANG === 'en' ? 'en-US' : 'es-HN', { minimumFractionDigits: d, maximumFractionDigits: d });
    const tag = s => ({ cot: `<span class="ptag ok">🟢 ${L('cotizado', 'quoted')}</span>`, usr: `<span class="ptag info">✏️ ${L('su precio', 'your price')}</span>`, ref: `<span class="ptag warn">🟡 ${L('referencia', 'reference')}</span>` })[s];
    const rng = s => { const [a, b] = RANGE[s]; return `${a < 0 ? '−' : '+'}${Math.abs(a * 100)} / +${b * 100} %`; };
    const M = cfg.mano || {};
    el.innerHTML = `<details class="card" id="budCard" ${B.open ? 'open' : ''}><summary style="cursor:pointer;list-style:revert"><h3 style="display:inline">🧾 ${L('Presupuesto estimado del sistema aislado', 'Estimated off-grid system budget')}</h3></summary>
      <p class="sub">${L('Las cantidades salen del diseño actual. Cada precio indica su origen: cotizado (con tienda y fecha), de referencia o escrito por usted. El rango de cada origen da los escenarios bajo y alto.', 'Quantities come from the current design. Each price shows its origin: quoted (with store and date), reference, or entered by you. The range of each origin gives the low and high scenarios.')}</p>
      <div class="tscroll" style="margin-top:12px"><table class="t"><thead><tr><th>${L('Partida', 'Item')}</th><th>${L('Cant.', 'Qty')}</th><th>${L('Precio', 'Price')}</th><th>${L('Origen', 'Origin')}</th><th>${L('Unitario', 'Unit')} (USD)</th><th>Total (USD)</th></tr></thead><tbody>
        ${R.rows.map(r => `<tr><td><b>${esc(r.name)}</b>${r.det ? `<br><small style="color:var(--muted)">${esc(r.det)}</small>` : ''}${r.src === 'cot' ? `<br><small style="color:var(--muted)">${esc(r.tienda)} · ${esc(r.fecha)}</small>` : ''}</td><td>${r.n}</td>
          <td><span style="display:inline-flex;gap:4px;align-items:center;white-space:nowrap"><input class="inp" style="width:92px" type="number" min="0" step="any" data-bk="${r.k}" value="${+(+r.v).toPrecision(6)}" aria-label="${esc(r.name)}"><small style="color:var(--muted)">${esc(uTxt(r.u))}</small></span></td>
          <td>${tag(r.src)}<br><small style="color:var(--muted)">${rng(r.src)}</small></td><td>${nf(r.unit)}</td><td>${nf(r.tot)}</td></tr>`).join('')}
        <tr><td colspan="5"><b>${L('Subtotal de equipos y materiales', 'Equipment and materials subtotal')}</b></td><td><b>${nf(R.sub)}</b></td></tr>
      </tbody></table></div>
      ${Object.keys(B.over).length ? `<div class="btns" style="margin-top:8px"><button class="btn sm" id="budReset">${L('Volver a los precios del catálogo', 'Back to catalog prices')}</button></div>` : ''}
      <div class="grid g-2" style="margin-top:18px">
        <div><h4>${L('Mano de obra por actividades', 'Labor by activity')} <span class="ptag warn">🟡 ${L('supuesto', 'assumed')}</span></h4>
          <div class="kv">${R.act.map(([n, d]) => `<span>${esc(n)}</span><span>${nf(d, 1)} ${L('días', 'days')}</span>`).join('')}<span><b>${L('Total', 'Total')}</b></span><span><b>${nf(R.days, 1)} ${L('días', 'days')}</b></span></div>
          <p class="sub" style="margin-top:8px">${L(`Cuadrilla de un técnico (L ${nf(M.tecnico || 0)}/día) y un ayudante (L ${nf(M.ayudante || 0)}/día): L ${nf(R.moL)}. Rango −25 / +100 %. Lo más confiable es pedir 2 o 3 cotizaciones a instaladores de la zona.`, `Crew of one technician (L ${nf(M.tecnico || 0)}/day) and one helper (L ${nf(M.ayudante || 0)}/day): L ${nf(R.moL)}. Range −25 / +100 %. The most reliable source is 2 or 3 quotes from local installers.`)}</p>
        </div>
        <div><h4>${L('Total y retorno', 'Total and payback')}</h4>
          <div class="field"><label for="budAh">${L('Gasto actual de energía que se evita', 'Current energy cost avoided')} <span style="color:var(--muted)">(L/${L('año', 'yr')})</span><small>${L('Combustible del generador o factura que el sistema reemplaza', 'Generator fuel or bill the system replaces')}</small></label><input id="budAh" type="number" min="0" step="100" value="${B.ahorro || 0}"></div>
          <div class="kpis">${kpi(L('Inversión esperada', 'Expected investment'), 'L ' + nf(R.totL), '', 'hl exact')}${kpi(L('Rango', 'Range'), `L ${nf(R.sc[0].L / 1000)}–${nf(R.sc[2].L / 1000)} mil`, '', 'exact')}${R.sc[1].pay ? kpi(L('Retorno', 'Payback'), `${fx(R.sc[1].pay, 1)}`, L('años', 'yr'), 'exact') : ''}</div>
          <div class="tscroll" style="margin-top:10px"><table class="t"><thead><tr><th>${L('Escenario', 'Scenario')}</th><th>USD</th><th>${L('Lempiras', 'Lempiras')}</th><th>${L('Retorno', 'Payback')}</th></tr></thead><tbody>
            ${R.sc.map(s => `<tr${s.k === 'mid' ? ' style="font-weight:600"' : ''}><td>${s.name}</td><td>${nf(s.usd)}</td><td>L ${nf(s.L)}</td><td>${s.pay ? fx(s.pay, 1) + ' ' + L('años', 'yr') : '—'}</td></tr>`).join('')}
          </tbody></table></div>
          <p class="sub" style="margin-top:8px">${L(`Incluye mano de obra y ${nf(R.impP * 100)} % de transporte e imprevistos. Tipo de cambio L ${fx(R.fx, 2)} por dólar.`, `Includes labor and ${nf(R.impP * 100)} % transport and contingencies. Exchange rate L ${fx(R.fx, 2)} per dollar.`)}${R.nRef ? ' ' + L(`${R.nRef} precios son de referencia: cotícelos para reducir el rango.`, `${R.nRef} prices are reference values: get quotes to narrow the range.`) : ''}</p>
        </div>
      </div></details>`;
    const card = $('budCard');
    card.addEventListener('toggle', () => { B.open = card.open; });
    el.querySelectorAll('[data-bk]').forEach(inp => inp.addEventListener('change', () => {
      const v = parseFloat(inp.value), k = inp.dataset.bk, c = (CFG().precios || {})[k] || {};
      if (!isFinite(v) || v < 0 || Math.abs(v - (+c.v || 0)) < 1e-9) delete B.over[k]; else B.over[k] = v;
      EXT.budgetBox(el);
    }));
    if ($('budReset')) $('budReset').onclick = () => { B.over = {}; EXT.budgetBox(el); };
    $('budAh').addEventListener('change', e => { const v = parseFloat(e.target.value); B.ahorro = isFinite(v) && v > 0 ? v : 0; EXT.budgetBox(el); });
  };
  EXT.budgetCalc = calc;
})();
