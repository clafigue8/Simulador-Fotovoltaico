/* © 2026 Simulador de Sistemas Fotovoltaicos (simuladorfotovoltaico.online). Todos los derechos reservados. Prohibida su copia, modificación o redistribución sin autorización escrita. */
/* =====================================================================
   Configuración de Firebase (opiniones, valoraciones y panel de administración).
   Consola de Firebase → Configuración del proyecto → Tus apps → Web.
   Estos datos no son secretos: la protección está en las reglas de Firestore.
   Mientras diga PEGAR_AQUI, el sitio funciona en "modo de vista previa"
   (no envía nada a internet; se usan datos de ejemplo guardados en el navegador).
   ===================================================================== */
window.SITE_CONFIG = {
  firebase: {
    apiKey: 'AIzaSyDi_BPT8Hs_sJe1jaWx5jiJ3gj21e0IUhc',
    authDomain: 'simuladorfotovoltaico.firebaseapp.com',
    projectId: 'simuladorfotovoltaico',
    storageBucket: 'simuladorfotovoltaico.firebasestorage.app',
    messagingSenderId: '788665411334',
    appId: '1:788665411334:web:68ae8c62d26da103896087'
  }
};

/* Carga diferida de la vista 3D: three.js y la escena se descargan solo cuando se necesitan */
window.load3D = (function () {
  let p = null;
  const add = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  return function () {
    if (window.THREE && window.THREE.OrbitControls && window.SCENE3D) return Promise.resolve();
    if (!p) p = add('assets/vendor/three.min.js').then(() => add('assets/vendor/OrbitControls.js')).then(() => add('assets/js/scene3d.js?v=202612160100')).catch(e => { p = null; throw e; });
    return p;
  };
})();
/* Ejecuta fn cuando el elemento entra en pantalla y el navegador está libre */
window.whenVisible = function (el, fn) {
  const idle = f => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 1500 }) : setTimeout(f, 200));
  if (!el || !window.IntersectionObserver) return idle(fn);
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); idle(fn); } }, { rootMargin: '200px' });
  io.observe(el);
};
/* Ejecuta fn con la primera interacción de la persona (mover el ratón, tocar, desplazarse o usar el teclado) */
window.onFirstInteraction = function (fn) {
  const evs = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'];
  let done = false;
  const go = () => { if (done) return; done = true; evs.forEach(e => removeEventListener(e, go, true)); fn(); };
  evs.forEach(e => addEventListener(e, go, { capture: true, passive: true }));
};
