(function () {
  const CLAVE = 'jzac_err_log';
  const MAX = 25;

  function leerErrores() {
    try {
      const l = JSON.parse(localStorage.getItem(CLAVE) || '[]');
      return Array.isArray(l) ? l : [];
    } catch (e) { return []; }
  }

  function anotar(tipo, mensaje, pila) {
    try {
      const l = leerErrores();
      l.push({ t: Date.now(), tipo, mensaje: String(mensaje || '').slice(0, 500), pila: String(pila || '').slice(0, 1500) });
      while (l.length > MAX) l.shift();
      localStorage.setItem(CLAVE, JSON.stringify(l));
    } catch (e) {}
  }

  window.addEventListener('error', (e) => anotar('error', e.message, e.error && e.error.stack));
  window.addEventListener('unhandledrejection', (e) => {
    const r = e && e.reason;
    anotar('promesa', (r && (r.message || r)) || 'Error no controlado', r && r.stack);
  });

  async function recolectar() {
    const out = {
      generado: new Date().toISOString(),
      version: null,
      cache: null,
      navegador: navigator.userAgent,
      enLinea: navigator.onLine,
      pantalla: { ancho: window.innerWidth, alto: window.innerHeight, densidad: window.devicePixelRatio },
      almacen: null,
      persistente: null,
      conteos: {},
      licencia: null,
      config: null,
      errores: leerErrores()
    };
    try {
      const ks = await caches.keys();
      out.cache = ks.find((k) => k.indexOf('jzac-erp-v') === 0) || ks[0] || null;
      out.version = out.cache ? out.cache.replace('jzac-erp-v', '') : null;
    } catch (e) {}
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        out.almacen = { usoMB: Math.round(((est.usage || 0) / 1048576) * 100) / 100, cuotaMB: Math.round(((est.quota || 0) / 1048576) * 100) / 100 };
        out.persistente = navigator.storage.persisted ? await navigator.storage.persisted() : null;
      }
    } catch (e) {}
    for (const t of (window.JZAC.TABLAS || [])) {
      try { out.conteos[t] = (await JZAC.db.listar(t)).length; } catch (e) { out.conteos[t] = 'error'; }
    }
    try {
      const u = await JZAC.auth.usuarioActual();
      const c = u ? await JZAC.auth.cuenta(u) : null;
      if (c) {
        const est = JZAC.lic.estado(c);
        out.licencia = { tipo: est.tipo, diasRestantes: est.diasRestantes != null ? est.diasRestantes : null };
        out.config = { rol: (u && u.rol) || 'dueno', modoFiscal: c.modoFiscal || 'simulado', fiscalActivo: !!c.fiscalActivo, serieBoleta: c.serieBoleta || 'B001' };
      }
    } catch (e) {}
    return out;
  }

  function resumen(d) {
    const conteos = Object.keys(d.conteos || {}).map((k) => k + '=' + d.conteos[k]).join(', ');
    const lic = d.licencia ? `${d.licencia.tipo}${d.licencia.diasRestantes != null ? ' (' + d.licencia.diasRestantes + ' días)' : ''}` : 'sin datos';
    return [
      'DIAGNOSTICO JZAC ERP',
      'Versión: ' + (d.version || '?'),
      'Generado: ' + d.generado,
      'Navegador: ' + d.navegador,
      'En línea: ' + (d.enLinea ? 'sí' : 'no'),
      'Licencia: ' + lic,
      'Conteos: ' + conteos,
      'Errores recientes: ' + ((d.errores || []).length)
    ].join('\n');
  }

  function nombreArchivo() {
    return 'JZAC_diagnostico_' + new Date().toISOString().slice(0, 10) + '.json';
  }

  async function descargar() {
    const d = await recolectar();
    const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombreArchivo();
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
    JZAC.ui.toast('Diagnóstico descargado. Envíalo a tu vendedor.', 'bien');
    return true;
  }

  async function copiar() {
    const d = await recolectar();
    const texto = resumen(d);
    try {
      await navigator.clipboard.writeText(texto);
      JZAC.ui.toast('Resumen copiado. Pégalo en WhatsApp.', 'bien');
      return true;
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = texto;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); JZAC.ui.toast('Resumen copiado.', 'bien'); }
      catch (err) { JZAC.ui.toast('No se pudo copiar. Usa "Descargar diagnóstico".', 'mal'); }
      ta.remove();
      return true;
    }
  }

  function limpiar() {
    try { localStorage.removeItem(CLAVE); } catch (e) {}
  }

  window.JZAC = window.JZAC || {};
  window.JZAC.diag = { recolectar, resumen, descargar, copiar, errores: leerErrores, limpiar };
})();
