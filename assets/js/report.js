/* © 2026 Simulador de Sistemas Fotovoltaicos (simuladorfotovoltaico.online). Todos los derechos reservados. Prohibida su copia, modificación o redistribución sin autorización escrita. */
/* =====================================================================
   Informe del proyecto: datos, resultados, producción mensual, normativa,
   memoria de cálculo y diagrama unifilar en un documento para imprimir o guardar en PDF
   ===================================================================== */
(function () {
  'use strict';
  const EXT = window.PAGES_EXT = window.PAGES_EXT || {};
  const A = () => window.APP, L = (es, en) => A().L(es, en), fx = (x, d) => A().fx(x, d), esc = s => A().esc(String(s));

  const KINDS = () => ({ res: L('Vivienda', 'House'), apt: L('Edificio de apartamentos', 'Apartment building'), com: L('Comercio o industria', 'Business or industry'), gas: L('Gasolinera', 'Gas station'), farm: L('Parque solar', 'Solar park') });
  const MONTHS = () => L('Ene Feb Mar Abr May Jun Jul Ago Sep Oct Nov Dic', 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec').split(' ');

  // gráfico de barras en SVG, legible también en blanco y negro (relleno sólido frente a rayado)
  function monthChart(c) {
    const W = 680, H = 230, x0 = 52, y0 = 190, top = 16, mon = c.mon, farm = !!c.farm;
    const pv = mon.map(m => farm ? m.pv / 1000 : m.pv), ld = farm ? null : mon.map(m => m.load);
    const vmax = Math.max(...pv, ...(ld || [0])) * 1.12 || 1, sc = v => (y0 - top) * v / vmax;
    const step = (W - x0 - 10) / 12, bw = farm ? step * 0.55 : step * 0.36;
    let g = `<defs><pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="#555" stroke-width="1.6"/></pattern></defs>`;
    const nt = 5; for (let i = 0; i <= nt; i++) { const v = vmax / nt * i, y = y0 - sc(v); g += `<line x1="${x0}" y1="${y}" x2="${W - 10}" y2="${y}" stroke="#ddd"/><text x="${x0 - 6}" y="${y + 4}" font-size="10" text-anchor="end" fill="#444">${fx(v, 0)}</text>`; }
    MONTHS().forEach((mname, i) => {
      const cx = x0 + step * (i + 0.5);
      if (ld) {
        g += `<rect x="${cx - bw}" y="${y0 - sc(ld[i])}" width="${bw}" height="${sc(ld[i])}" fill="url(#hatch)" stroke="#555" stroke-width=".6"/>`;
        g += `<rect x="${cx}" y="${y0 - sc(pv[i])}" width="${bw}" height="${sc(pv[i])}" fill="#2f6b4f"/>`;
      } else g += `<rect x="${cx - bw / 2}" y="${y0 - sc(pv[i])}" width="${bw}" height="${sc(pv[i])}" fill="#2f6b4f"/>`;
      g += `<text x="${cx}" y="${y0 + 15}" font-size="10.5" text-anchor="middle" fill="#333">${mname}</text>`;
    });
    g += `<line x1="${x0}" y1="${y0}" x2="${W - 10}" y2="${y0}" stroke="#333"/><text x="12" y="${top + (y0 - top) / 2}" font-size="10.5" fill="#333" transform="rotate(-90 12 ${top + (y0 - top) / 2})" text-anchor="middle">${farm ? 'MWh' : 'kWh'}</text>`;
    const leg = ld ? `<rect x="${x0}" y="${H - 14}" width="12" height="10" fill="#2f6b4f"/><text x="${x0 + 17}" y="${H - 5}" font-size="10.5" fill="#333">${L('Producción', 'Production')}</text><rect x="${x0 + 110}" y="${H - 14}" width="12" height="10" fill="url(#hatch)" stroke="#555" stroke-width=".6"/><text x="${x0 + 127}" y="${H - 5}" font-size="10.5" fill="#333">${L('Consumo', 'Consumption')}</text>` : '';
    return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:62mm;display:block">${g}${leg}</svg>`;
  }

  const tbl = (head, rows, cls = '') => `<table class="${cls}"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(v => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const kv = rows => `<table class="kv"><tbody>${rows.filter(Boolean).map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</tbody></table>`;
  // sustituye variables CSS por sus valores para que el documento no dependa de la hoja de estilos del sitio
  const resolveVars = html => { const cs = getComputedStyle(document.documentElement); return html.replace(/var\((--[a-z0-9-]+)\)/gi, (_, v) => cs.getPropertyValue(v).trim() || '#333'); };

  function build() {
    const st = EXT.homeState ? EXT.homeState() : null, c = st && st.calc, H = st && st.HOME, S = A().S;
    if (!c) return null;
    const m = c.m, inv = c.inv, farm = !!c.farm, months = MONTHS();
    const place = H.loc ? `${L('Coordenadas', 'Coordinates')} ${H.loc.lat.toFixed(4)}, ${H.loc.lon.toFixed(4)} (${L('clima de', 'weather from')} ${esc(A().CITIES[S.site.city].name)})` : esc(A().CITIES[S.site.city] ? A().CITIES[S.site.city].name : L('Sitio personalizado', 'Custom site'));
    const date = new Date().toLocaleDateString(L('es-HN', 'en-US'), { year: 'numeric', month: 'long', day: 'numeric' });
    let sec = 0; const h2 = t => `<h2>${++sec}. ${t}</h2>`;
    let html = `<header><div class="brand">${L('Simulador de Sistemas Fotovoltaicos', 'Photovoltaic Systems Simulator')}</div><h1>${L('Informe del proyecto fotovoltaico', 'Photovoltaic project report')}</h1><div class="meta">${place} · ${date}</div></header>`;

    // 1. datos de entrada
    html += h2(L('Datos del proyecto', 'Project data'));
    html += kv([
      [L('Tipo de proyecto', 'Project type'), KINDS()[H.kind] || H.kind],
      [L('Ubicación', 'Location'), place],
      farm ? null : [L('Consumo mensual', 'Monthly consumption'), `${fx(H.kwh, 0)} kWh`],
      farm ? null : [L('Demanda máxima', 'Maximum demand'), `${fx(c.dmax, 1)} kW`],
      [L('Inclinación y orientación', 'Tilt and azimuth'), `${fx(H.tilt, 0)}° · ${fx(H.az, 0)}° (180° = ${L('sur', 'south')})`],
      [L('Módulo', 'Module'), `${esc(m.name)} (${fx(m.Pstc, 0)} W)`],
      inv ? [L('Inversor', 'Inverter'), esc(inv.name)] : null,
      [L('Datos meteorológicos', 'Weather data'), L('Año meteorológico típico de PVGIS (hora por hora)', 'PVGIS typical meteorological year (hourly)')]
    ]);

    // 2. resultados
    html += h2(L('Resumen del sistema', 'System summary'));
    const sTxt = c.strings && c.strings.ok && !c.strings.none ? `${c.strings.ns} × ${c.strings.s} ${L('módulos en serie', 'modules in series')} · Voc ${L('en frío', 'cold')} ${fx(c.strings.VocC, 0)} V` : null;
    html += kv([
      [L('Número de módulos', 'Number of modules'), fx(c.n, 0)],
      [L('Potencia pico (CC)', 'Peak power (DC)'), `${fx(c.kWp, farm ? 1 : 2)} kWp`],
      c.nInv ? [L('Inversores', 'Inverters'), `${c.nInv} × ${fx(c.kWac / c.nInv, 1)} kW = ${fx(c.kWac, 1)} kW ${L('en CA', 'AC')}`] : null,
      c.dcac ? [L('Relación CC/CA', 'DC/AC ratio'), fx(c.dcac, 2)] : null,
      sTxt ? [L('Configuración de strings', 'String configuration'), sTxt] : null,
      c.area ? [L('Área de módulos', 'Module area'), `${fx(c.area, 0)} m²`] : null,
      [L('Producción anual', 'Annual production'), farm ? `${fx(c.tot.pv / 1000, 0)} MWh` : `${fx(c.tot.pv, 0)} kWh`],
      c.Ykwp ? [L('Rendimiento específico', 'Specific yield'), `${fx(c.Ykwp, 0)} kWh/kWp`] : null,
      c.PR ? [L('Factor de rendimiento (PR)', 'Performance ratio (PR)'), `${fx(c.PR * 100, 1)} %`] : null,
      farm ? null : [L('Consumo cubierto por el sistema', 'Consumption covered by the system'), `${fx(c.tot.self / Math.max(c.tot.load, 1e-9) * 100, 1)} %`],
      farm ? null : [L('Energía exportada a la red', 'Energy exported to the grid'), `${fx(c.tot.exp, 0)} kWh`],
      c.clipE > 0.5 ? [L('Pérdida por límite del inversor', 'Inverter clipping loss'), `${fx(c.clipE, 0)} kWh`] : null,
      c.bes ? [L('Baterías', 'Batteries'), `${fx(c.bes.E0, 1)} kWh · ${L('respaldo', 'backup')} ${fx(c.bes.backupH, 1)} h · ${fx(c.bes.cycles, 0)} ${L('ciclos al año', 'cycles per year')}`] : null
    ]);

    // 3. producción mensual
    html += h2(farm ? L('Producción mensual', 'Monthly production') : L('Producción y consumo por mes', 'Monthly production and consumption'));
    html += `<div class="fig">${monthChart(c)}</div>`;
    html += farm
      ? tbl([L('Mes', 'Month'), L('Producción (MWh)', 'Production (MWh)')], c.mon.map((x, i) => [months[i], fx(x.pv / 1000, 1)]), 'num')
      : tbl([L('Mes', 'Month'), L('Producción', 'Production'), L('Consumo', 'Consumption'), L('Autoconsumo', 'Self-consumption'), L('Exportada', 'Exported'), L('Importada', 'Imported')],
        c.mon.map((x, i) => [months[i], fx(x.pv, 0), fx(x.load, 0), fx(x.self, 0), fx(x.exp, 0), fx(x.imp, 0)]).concat([[`<b>${L('Total', 'Total')}</b>`, `<b>${fx(c.tot.pv, 0)}</b>`, `<b>${fx(c.tot.load, 0)}</b>`, `<b>${fx(c.tot.self, 0)}</b>`, `<b>${fx(c.tot.exp, 0)}</b>`, `<b>${fx(c.tot.imp, 0)}</b>`]]), 'num') + `<p class="small">${L('Valores en kWh.', 'Values in kWh.')}</p>`;

    // 4. normativa
    const law = EXT.lawChecks ? EXT.lawChecks(c) : [];
    if (law.length) {
      html += h2(L('Verificación normativa', 'Regulatory check'));
      html += tbl([L('Estado', 'Status'), L('Requisito', 'Requirement'), L('Detalle', 'Detail')], law.map(x => [x.info ? L('Información', 'Information') : x.ok ? L('Cumple', 'Complies') : x.warn ? L('Revisar', 'Review') : L('No cumple', 'Does not comply'), esc(x.t), esc(x.d || '')]), 'law');
    }

    // 5 y 6. memoria de cálculo y diagrama unifilar
    let parts = null; try { parts = EXT.reportParts ? EXT.reportParts(c) : null; } catch (e) { parts = null; }
    if (parts) {
      html += `<div class="pb"></div>` + h2(L('Memoria de cálculo', 'Calculation report'));
      html += `<div class="memo">${resolveVars(parts.memo)}</div>`;
      if (parts.sld) html += `<div class="pb"></div>` + h2(L('Diagrama unifilar', 'Single-line diagram')) + `<div class="fig sld">${parts.sld}</div>`;
    }

    html += `<h2>${++sec}. ${L('Alcance', 'Scope')}</h2><p>${L('Los resultados se calcularon con el año meteorológico típico del lugar y los datos de hoja técnica de los equipos. Sirven para el diseño preliminar y la comparación de alternativas. El diseño final de la instalación debe ser revisado y firmado por un ingeniero electricista colegiado, conforme a la normativa vigente.', 'Results were computed with the typical meteorological year of the site and the equipment datasheets. They are intended for preliminary design and comparison of alternatives. The final installation design must be reviewed and signed by a licensed electrical engineer, in accordance with current regulations.')}</p>`;
    return html;
  }

  const CSS = `@page{size:Letter;margin:16mm 15mm 16mm 15mm}
    *{box-sizing:border-box}body{font-family:Inter,"Segoe UI",Arial,sans-serif;color:#111;font-size:10.5pt;line-height:1.4;margin:0}
    header{border-bottom:1.5pt solid #2f6b4f;padding-bottom:8px;margin-bottom:12px}.brand{font-size:9pt;color:#2f6b4f;font-weight:600;letter-spacing:.3px}
    h1{font-size:19pt;margin:4px 0 2px}.meta{color:#444;font-size:10pt}
    h2{font-size:12.5pt;margin:16px 0 6px;padding-bottom:3px;border-bottom:.6pt solid #999;break-after:avoid}
    table{width:100%;border-collapse:collapse;margin:4px 0 8px;font-size:9.3pt;break-inside:auto}tr{break-inside:avoid}
    th,td{border:.5pt solid #aaa;padding:3.5px 6px;text-align:left;vertical-align:top}thead th{background:#eef2ef}
    table.kv th{width:38%;background:#f6f7f6;font-weight:600}table.num td:not(:first-child),table.num th:not(:first-child){text-align:right}
    .fig{margin:6px 0 4px}.fig.sld svg{width:100%;height:auto;max-height:225mm}
    .memo table{font-size:8.4pt}.memo td{white-space:normal!important}.memo tr.msec td{background:#eef2ef;font-weight:700}
    .mtag{display:inline-block;min-width:16px;text-align:center;border:.6pt solid #333;border-radius:3px;font-size:7.5pt;font-weight:700;padding:0 3px;color:#111;background:#fff}
    .small{font-size:8.6pt;color:#444;margin:2px 0 6px}.pb{break-before:page}small{font-size:8pt}p{margin:4px 0 8px}
    .bar{position:fixed;top:0;left:0;right:0;background:#2f6b4f;color:#fff;padding:10px 16px;font-family:inherit;display:flex;gap:12px;align-items:center}
    .bar button{font:inherit;padding:6px 14px;border:0;border-radius:6px;background:#fff;color:#2f6b4f;font-weight:600;cursor:pointer}
    @media screen{body{max-width:820px;margin:0 auto;padding:64px 20px 30px}}@media print{.bar{display:none}}`;

  EXT.projectReport = function () {
    const body = build();
    if (!body) { alert(L('Primero completa el diseño en Inicio.', 'Complete the design on Home first.')); return; }
    const w = window.open('', '_blank'); if (!w) { alert(L('Permite las ventanas emergentes para generar el informe.', 'Allow pop-ups to generate the report.')); return; }
    w.document.write(`<!doctype html><html lang="${L('es', 'en')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${L('Informe del proyecto fotovoltaico', 'Photovoltaic project report')}</title><style>${CSS}</style></head><body><div class="bar"><span>${L('Para guardar en PDF, elige «Guardar como PDF» en el destino de impresión.', 'To save as PDF, choose “Save as PDF” as the print destination.')}</span><button onclick="print()">${L('Imprimir o guardar PDF', 'Print or save PDF')}</button></div>${body}</body></html>`);
    w.document.close();
    setTimeout(() => { try { w.focus(); w.print(); } catch (e) { } }, 400);
  };
  EXT._reportHTML = build;   // para las pruebas
})();
