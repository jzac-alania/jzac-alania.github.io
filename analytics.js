(function () {
  var GA_ID = "G-S2EW2N9M15";
  var KEY = "jzac_consent";

  function leer() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function guardar(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }
  function sinRastreo() {
    try {
      return navigator.doNotTrack === "1" || window.doNotTrack === "1" || navigator.globalPrivacyControl === true;
    } catch (e) { return false; }
  }
  function valido() { return /^G-[A-Z0-9]{6,}$/.test(GA_ID); }

  if (!valido() || sinRastreo()) return;

  var cargado = false;

  function cargar() {
    if (cargado) return;
    cargado = true;
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(GA_ID);
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", GA_ID, { anonymize_ip: true });
    enlazar();
  }

  function enlazar() {
    document.addEventListener("click", function (e) {
      var el = e.target.closest ? e.target.closest("[data-comprar], .whatsapp-float, #mobile-cta a, a[href*='erp/'], #demo-cobrar") : null;
      if (!el || !window.gtag) return;
      var evento = el.hasAttribute("data-comprar") ? "comprar"
        : el.id === "demo-cobrar" ? "demo_venta"
        : (el.closest("#mobile-cta") || el.classList.contains("whatsapp-float")) ? "whatsapp"
        : "abrir_sistema";
      window.gtag("event", evento);
    }, true);
    var form = document.getElementById("form-contacto");
    if (form) form.addEventListener("submit", function () { if (window.gtag) window.gtag("event", "contacto"); });
  }

  function aviso() {
    if (document.getElementById("consent-banner")) return;
    var b = document.createElement("div");
    b.id = "consent-banner";
    b.className = "consent-banner";
    b.setAttribute("role", "dialog");
    b.setAttribute("aria-label", "Preferencias de analítica");
    b.innerHTML = '<p>Usamos analítica para entender qué páginas ayudan a más negocios. Puedes aceptar o seguir solo con lo esencial. <a href="privacidad.html">Más información</a>.</p>' +
      '<div class="consent-actions"><button type="button" class="consent-btn" data-consent="denied">Solo esenciales</button>' +
      '<button type="button" class="consent-btn consent-btn-primary" data-consent="granted">Aceptar</button></div>';
    document.body.appendChild(b);
    b.addEventListener("click", function (e) {
      var t = e.target.closest ? e.target.closest("[data-consent]") : null;
      if (!t) return;
      var v = t.getAttribute("data-consent");
      guardar(v);
      b.remove();
      if (v === "granted") cargar();
    });
  }

  function iniciar() {
    var c = leer();
    if (c === "granted") cargar();
    else if (c !== "denied") aviso();
  }

  window.JZAC_ANALITICA = {
    id: GA_ID,
    aceptar: function () { guardar("granted"); cargar(); },
    rechazar: function () { guardar("denied"); }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
