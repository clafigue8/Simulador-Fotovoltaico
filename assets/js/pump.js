/* © 2026 Simulador de Sistemas Fotovoltaicos (simuladorfotovoltaico.online). Todos los derechos reservados. Prohibida su copia, modificación o redistribución sin autorización escrita. */
/* Herramienta de bombeo para riego.
   - Agua del cultivo: ET0 de Hargreaves-Samani (FAO-56, ec. 52) con la radiación extraterrestre (FAO-56, ec. 21)
     y las temperaturas máximas y mínimas diarias del año típico (PVGIS TMY) del sitio.
   - Caudal: por emisores (goteros × caudal nominal) o medido en campo (prueba de la cisterna o del vaso).
   - Altura dinámica total: desnivel + fricción (Hazen-Williams) + pérdidas locales + equipos + presión de trabajo.
   - Potencia: hidráulica ρ·g·Q·H, en el eje (÷ eficiencia de la bomba) y eléctrica (÷ motor ÷ variador). */
(function (G) {
  const HP = 745.7, RHO_G = 9810;
  const STD_HP = [0.33, 0.5, 0.75, 1, 1.5, 2, 3, 5, 7.5, 10, 15, 20, 25, 30];
  const MDAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  // Radiación extraterrestre diaria (MJ/m²·día), FAO-56 ec. 21
  function ra(latDeg, doy) {
    const phi = latDeg * Math.PI / 180, dr = 1 + 0.033 * Math.cos(2 * Math.PI * doy / 365);
    const dec = 0.409 * Math.sin(2 * Math.PI * doy / 365 - 1.39);
    const ws = Math.acos(Math.max(-1, Math.min(1, -Math.tan(phi) * Math.tan(dec))));
    return 24 * 60 / Math.PI * 0.0820 * dr * (ws * Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.sin(ws));
  }
  // ET0 de Hargreaves (mm/día). Ra en MJ/m²·día → equivalente de evaporación × 0.408
  const hargreaves = (tmax, tmin, Ra) => Math.max(0, 0.0023 * ((tmax + tmin) / 2 + 17.8) * Math.sqrt(Math.max(0, tmax - tmin)) * 0.408 * Ra);

  /* ET0 mensual. Con TMY: promedio de cada día del mes con su Tmax, Tmin (horarias) y Ra.
     Sin TMY: temperaturas del sitio constantes (tmin, tmax). dT corrige la temperatura (p. ej. por altitud). */
  function et0Monthly(lat, tmy, tmin, tmax, dT = 0) {
    const out = []; let doy = 0;
    for (let m = 0; m < 12; m++) {
      let s = 0, sx = 0, sn = 0;
      for (let d = 0; d < MDAYS[m]; d++, doy++) {
        let hi = tmax, lo = tmin;
        if (tmy && tmy.ta && tmy.n >= 8760) { hi = -99; lo = 99; for (let h = 0; h < 24; h++) { const t = tmy.ta[doy * 24 + h]; if (t > hi) hi = t; if (t < lo) lo = t; } }
        hi += dT; lo += dT;
        s += hargreaves(hi, lo, ra(lat, doy + 1)); sx += hi; sn += lo;
      }
      out.push({ et0: s / MDAYS[m], tmax: sx / MDAYS[m], tmin: sn / MDAYS[m] });
    }
    return out;
  }

  // Pérdida por fricción, Hazen-Williams (m). Q en m³/h, L en m, D en mm
  function hazen(Qm3h, L, Dmm, C = 150) {
    const Q = Qm3h / 3600, D = Dmm / 1000;
    if (!(Q > 0 && D > 0 && L > 0)) return 0;
    return 10.67 * L * Math.pow(Q, 1.852) / (Math.pow(C, 1.852) * Math.pow(D, 4.8704));
  }
  const stdHP = Pshaft => STD_HP.find(h => Pshaft / (h * HP) <= 0.9) || STD_HP[STD_HP.length - 1];

  /* Diseño completo. p = S.pump; months = et0Monthly(...) */
  function design(p, months) {
    const crit = months.reduce((a, x, i) => x.et0 > months[a].et0 ? i : a, 0);
    const et0 = p.et0Mode === 'man' ? p.et0Man : (p.et0Mode === 'month' ? months[p.month].et0 : months[crit].et0);
    const etc = et0 * p.kc * p.kmalla, gross = etc / Math.max(0.3, p.effR);
    const V = gross * p.area / 1000;                                   // m³/día
    const nEm = p.cinta / Math.max(0.05, p.esp);                        // goteros por sector
    const Qem = nEm * p.qg / 1000;                                      // m³/h
    const Q = p.qMode === 'med' ? p.Qmed : Qem;
    const tH = Q > 0 ? V / Q : 0;
    const A = Math.PI * Math.pow(p.D / 1000, 2) / 4, vel = A > 0 ? Q / 3600 / A : 0;
    const hf = hazen(Q, p.L, p.D, p.C) * (1 + p.kmen / 100);
    const H = p.dz + hf + p.hFil + p.hVen + p.hDis + p.pres;
    const Phid = RHO_G * Q / 3600 * H, Psh = Phid / Math.max(0.1, p.etaB), Pel = Psh / Math.max(0.1, p.etaM * p.etaV);
    const hp = stdHP(Psh), E = Pel * tH;
    return { crit, et0, etc, gross, V, nEm, Qem, Q, tH, min: tH * 60, vel, hf, H, Phid, Psh, Pel, hp, load: Psh / (hp * HP), E, whm3: V > 0 ? E / V : 0 };
  }

  // Pruebas de campo
  const ft = {
    cisterna: (areaM2, dropCm, min) => min > 0 ? areaM2 * dropCm / 100 / (min / 60) : 0,           // m³/h
    gotero: (mL, s) => s > 0 ? mL / 1000 * 3600 / s : 0,                                           // L/h por gotero
    vaso: (mL, s, n) => s > 0 ? mL / 1000 * 3600 / s * n / 1000 : 0,                               // m³/h del sector
    barToM: bar => bar * 10.197
  };

  G.PUMP = { ra, hargreaves, et0Monthly, hazen, stdHP, design, ft, STD_HP, HP };
})(typeof window !== 'undefined' ? window : globalThis);
