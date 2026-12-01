// ============================================================
// JZAC ERP - Respaldo: exportacion, copia local automatica y aviso
// ============================================================
(function () {
  const TABLAS = ['usuarios', 'clientes', 'productos', 'proveedores', 'pedidos_proveedor',
    'detalle_pedido', 'ventas', 'detalle_venta', 'fiados', 'pagos_fiado',
    'mermas', 'gastos', 'notas_credito', 'detalle_nota', 'comprobantes_sunat'];
  const NEGOCIO = TABLAS.filter((t) => t !== 'usuarios');
  const CLAVE_EXPORT = 'jzac_ultima_export';
  const CLAVE_SNAPSHOT = 'jzac_ultimo_snapshot';
  const DIAS_AVISO = 7;
  const CADA_SNAPSHOT = 30 * 60 * 1000;
  const AUTO_ON = 'jzac_auto_on';
  const AUTO_HAY = 'jzac_auto_hay';
  const AUTO_ULTIMO = 'jzac_auto_ultimo';
  const AUTO_ESTADO = 'jzac_auto_estado';
  const CADA_AUTO = 15 * 60 * 1000;
  const CONSERVAR = 30;

  window.JZAC = window.JZAC || {};
  window.JZAC.TABLAS = TABLAS;

  function msDe(clave) {
    const v = Number(localStorage.getItem(clave));
    return Number.isFinite(v) && v > 0 ? v : null;
  }

  function estadoExport() {
    const ms = msDe(CLAVE_EXPORT) || Date.now();
    const dias = Math.floor((Date.now() - ms) / 86400000);
    return { ms, dias, aviso: dias >= DIAS_AVISO, diasAviso: DIAS_AVISO };
  }

  function marcarExport() {
    localStorage.setItem(CLAVE_EXPORT, String(Date.now()));
  }

  async function datosExport() {
    const data = {};
    for (const t of TABLAS) data[t] = await JZAC.db.listar(t);
    data.usuarios = (data.usuarios || []).map((u) => {
      const limpio = { ...u };
      delete limpio.passwordHash;
      delete limpio.passwordSalt;
      return limpio;
    });
    data.cortes_caja = window.JZAC.cortes ? JZAC.cortes.leer() : [];
    return data;
  }

  async function exportar() {
    const data = await datosExport();
    marcarExport();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'JZAC_ERP_respaldo_' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
    JZAC.ui.toast('Respaldo descargado. Guárdalo en tu nube o USB.', 'bien');
    return true;
  }

  async function informacion() {
    const exp = estadoExport();
    let snap = null;
    try { snap = await JZAC.db.obtener('respaldos', 'ultimo'); } catch (e) { snap = null; }
    return { export: exp, snapshot: snap ? snap.fecha : null };
  }

  // copia local de seguridad: renueva el slot "ultimo" y baja el anterior a "previo"
  async function hacerSnapshot(forzar) {
    await escribirRespaldoAuto(false);
    try {
      const ult = msDe(CLAVE_SNAPSHOT);
      if (!forzar && ult && Date.now() - ult < CADA_SNAPSHOT) return false;
      const datos = {};
      for (const t of NEGOCIO) datos[t] = await JZAC.db.listar(t);
      datos.cortes_caja = window.JZAC.cortes ? JZAC.cortes.leer() : [];
      const actual = await JZAC.db.obtener('respaldos', 'ultimo');
      if (actual && actual.datos) {
        await JZAC.db.guardar('respaldos', { id: 'previo', fecha: actual.fecha, datos: actual.datos });
      }
      await JZAC.db.guardar('respaldos', { id: 'ultimo', fecha: Date.now(), datos });
      localStorage.setItem(CLAVE_SNAPSHOT, String(Date.now()));
      return true;
    } catch (e) {
      return false;
    }
  }

  async function restaurarSnapshot(cual) {
    const s = await JZAC.db.obtener('respaldos', cual || 'ultimo').catch(() => null);
    if (!s || !s.datos) return false;
    const cuando = JZAC.ui.fh(s.fecha);
    if (!await JZAC.ui.confirmar(
      `Restaurar la copia automática del <b>${cuando}</b> reemplazará los datos actuales de este dispositivo (productos, ventas, clientes, fiados...). Tu cuenta y licencia no cambian. ¿Continuar?`,
      'Restaurar copia')) return false;
    await JZAC.db.ready;
    try {
      // Transaccion unica: o se restaura todo, o no se toca nada (evita datos a medias).
      const t = DB.transaccionLibre(NEGOCIO, 'readwrite');
      for (const nombre of NEGOCIO) {
        const lista = s.datos[nombre];
        if (!Array.isArray(lista)) continue;
        const st = t.objectStore(nombre);
        st.clear();
        for (const item of lista) st.put(item);
      }
      await new Promise((resolve, reject) => {
        t.oncomplete = resolve;
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error || new Error('Restauración cancelada'));
      });
      if (Array.isArray(s.datos.cortes_caja) && window.JZAC.cortes) JZAC.cortes.escribir(s.datos.cortes_caja);
      return true;
    } catch (e) {
      JZAC.ui.toast('No se pudo restaurar la copia. No se modificaron los datos.', 'mal');
      return false;
    }
  }

  function avisoHTML() {
    const autoOn = localStorage.getItem(AUTO_HAY) === '1' && localStorage.getItem(AUTO_ON) !== '0';
    const ultAuto = msDe(AUTO_ULTIMO);
    if (autoOn && (!ultAuto || Date.now() - ultAuto > 86400000)) {
      return `<div class="aviso-respaldo">
        <div style="flex:1;min-width:220px"><b>El respaldo automático no se guardó hoy.</b>
          Abre Configuración y toca "Reactivar permiso" para seguir respaldando en tu carpeta.</div>
      </div>`;
    }
    const e = estadoExport();
    if (!e.aviso) return '';
    return `<div class="aviso-respaldo">
        <div style="flex:1;min-width:220px"><b>Hace ${e.dias} ${e.dias === 1 ? 'día' : 'días'} sin descargar un respaldo.</b>
          Si pierdes este equipo, pierdes tus datos. Descárgalo y guárdalo en tu nube o USB.</div>
        <button class="btn btn-sm btn-primario" data-exportar>Descargar ahora</button>
      </div>`;
  }

  function enlazar(raiz) {
    if (!raiz) return;
    raiz.querySelectorAll('[data-exportar]').forEach((b) => b.addEventListener('click', () => exportar()));
    raiz.querySelectorAll('[data-compartir]').forEach((b) => b.addEventListener('click', () => compartir()));
  }

  async function persistir() {
    try {
      if (!navigator.storage || !navigator.storage.persist) return { soportado: false, persistente: false };
      const ya = navigator.storage.persisted ? await navigator.storage.persisted() : false;
      const concedido = ya || await navigator.storage.persist();
      return { soportado: true, persistente: !!concedido };
    } catch (e) {
      return { soportado: false, persistente: false };
    }
  }

  async function compartir() {
    const data = await datosExport();
    const nombre = 'JZAC_ERP_respaldo_' + new Date().toISOString().slice(0, 10) + '.json';
    marcarExport();
    try {
      const file = new File([JSON.stringify(data, null, 2)], nombre, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Respaldo JZAC ERP', text: 'Respaldo de datos de JZAC ERP' });
        JZAC.ui.toast('Respaldo compartido. Guárdalo en tu nube o chat.', 'bien');
        return true;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return false;
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
    JZAC.ui.toast('Tu navegador no permite compartir; se descargó el respaldo.', 'bien');
    return true;
  }

  // ---------- respaldo automatico a una carpeta del equipo ----------
  function soportaCarpeta() {
    return typeof window.showDirectoryPicker === 'function';
  }

  function sello() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }

  async function leerCarpeta() {
    try {
      const rec = await JZAC.db.obtener('respaldos', 'carpeta');
      return rec && rec.handle ? rec.handle : null;
    } catch (e) { return null; }
  }

  async function permisoDe(handle) {
    try {
      if (!handle || !handle.queryPermission) return 'granted';
      return await handle.queryPermission({ mode: 'readwrite' });
    } catch (e) { return 'denied'; }
  }

  async function podar(handle) {
    try {
      const nombres = [];
      if (handle.entries) {
        for await (const [nombre, fh] of handle.entries()) {
          if (fh.kind === 'file' && /^JZAC_ERP_respaldo_[0-9_-]+\.json$/.test(nombre)) nombres.push(nombre);
        }
      } else if (handle.values) {
        for await (const fh of handle.values()) {
          if (fh.kind === 'file' && /^JZAC_ERP_respaldo_[0-9_-]+\.json$/.test(fh.name)) nombres.push(fh.name);
        }
      }
      nombres.sort();
      while (nombres.length > CONSERVAR) {
        const viejo = nombres.shift();
        try { await handle.removeEntry(viejo); } catch (e) {}
      }
    } catch (e) {}
  }

  async function escribirRespaldoAuto(forzar) {
    try {
      if (!forzar && localStorage.getItem(AUTO_ON) === '0') return false;
      const handle = await leerCarpeta();
      if (!handle) return false;
      if (!forzar) {
        const ult = msDe(AUTO_ULTIMO);
        if (ult && Date.now() - ult < CADA_AUTO) return false;
      }
      const permiso = await permisoDe(handle);
      if (permiso !== 'granted') {
        localStorage.setItem(AUTO_ESTADO, JSON.stringify({ error: 'permiso', fecha: Date.now() }));
        return false;
      }
      const data = await datosExport();
      const nombre = 'JZAC_ERP_respaldo_' + sello() + '.json';
      const fh = await handle.getFileHandle(nombre, { create: true });
      const w = await fh.createWritable();
      await w.write(JSON.stringify(data, null, 2));
      await w.close();
      localStorage.setItem(AUTO_ULTIMO, String(Date.now()));
      localStorage.setItem(AUTO_ESTADO, JSON.stringify({ ok: true, nombre, carpeta: handle.name, fecha: Date.now() }));
      await podar(handle);
      return true;
    } catch (e) {
      try { localStorage.setItem(AUTO_ESTADO, JSON.stringify({ error: String((e && e.message) || e), fecha: Date.now() })); } catch (_) {}
      return false;
    }
  }

  async function elegirCarpeta() {
    if (!soportaCarpeta()) throw new Error('Tu navegador no permite elegir una carpeta. Usa Chrome o Edge.');
    const handle = await window.showDirectoryPicker({ id: 'jzac-respaldo', mode: 'readwrite' });
    await JZAC.db.guardar('respaldos', { id: 'carpeta', handle, creado: Date.now() });
    localStorage.setItem(AUTO_ON, '1');
    localStorage.setItem(AUTO_HAY, '1');
    await escribirRespaldoAuto(true);
    return handle.name;
  }

  async function reactivarPermiso() {
    const handle = await leerCarpeta();
    if (!handle) throw new Error('Primero elige una carpeta de respaldo.');
    let permiso = 'granted';
    if (handle.requestPermission) permiso = await handle.requestPermission({ mode: 'readwrite' });
    if (permiso !== 'granted') throw new Error('El navegador no dio permiso a la carpeta.');
    const ok = await escribirRespaldoAuto(true);
    if (!ok) throw new Error('No se pudo guardar el respaldo en la carpeta.');
    return handle.name;
  }

  async function estadoAuto() {
    const handle = await leerCarpeta();
    let estado = null;
    try { estado = JSON.parse(localStorage.getItem(AUTO_ESTADO) || 'null'); } catch (e) { estado = null; }
    const permiso = handle ? await permisoDe(handle) : null;
    return {
      soporta: soportaCarpeta(),
      tieneCarpeta: !!handle,
      nombre: handle ? handle.name : null,
      permiso,
      activo: !!handle && localStorage.getItem(AUTO_ON) !== '0',
      ultimo: msDe(AUTO_ULTIMO),
      estado
    };
  }

  window.JZAC.backup = { estadoExport, marcarExport, exportar, compartir, persistir, datosExport, informacion, hacerSnapshot, restaurarSnapshot, avisoHTML, enlazar,
    soportaCarpeta, elegirCarpeta, reactivarPermiso, escribirRespaldoAuto, estadoAuto };
})();
