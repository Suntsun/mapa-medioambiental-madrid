/**
 * flora.js — Panel de flora silvestre sobre el mapa hídrico.
 *
 * El botón «Flora» abre el panel del mapa de flora (carpeta flora/) encima de este mapa,
 * con todas sus funciones: atlas, ¿qué crece aquí?, riqueza y fichas.
 * Los datos de flora (~4,7 MB) solo se descargan la primera vez que se abre.
 * El panel vive en un Shadow DOM para que sus estilos y sus id no choquen con los de este mapa.
 * El HTML del panel se toma de flora/index.html: no se duplica.
 */
(function () {
  'use strict';

  const BASE = 'flora/';

  // Ajustes de colocación del panel dentro del Shadow DOM (el resto de estilos es flora/estilo.css).
  const CSS_EMBEBIDA = `
    :host { all: initial; font-family: system-ui, sans-serif; font-size: 14px; color: #222; }
    #panel { position: fixed; z-index: 1; top: 0; left: 0; bottom: 0; width: 330px;
             box-shadow: 2px 0 10px rgba(0,0,0,.25); }
    .cab-flora { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .cab-flora h1 { margin: 0; }
    .cab-flora button { font-size: 13px; }
    #res { position: fixed; z-index: 1; top: 10px; bottom: 10px; left: 340px; width: min(430px, calc(100vw - 350px));
           border: 1px solid #bbb; border-radius: 6px; box-shadow: 0 2px 10px rgba(0,0,0,.25); }
    @media (max-width: 700px) {
      #panel { top: auto; height: 50vh; width: 100%; border-right: 0; border-top: 1px solid #bbb; }
      #res { left: 0; top: 0; bottom: 50vh; width: 100%; border-radius: 0; }
    }`;

  function cargarScript(src) {
    return new Promise(function (ok, ko) {
      const s = document.createElement('script');
      s.src = src;
      s.onload = ok;
      s.onerror = function () { ko(new Error('No se pudo cargar ' + src)); };
      document.head.appendChild(s);
    });
  }

  window.iniciarFlora = function (map) {
    let host = null, montaje = null, abierta = false, enlace = null;

    const Boton = L.Control.extend({
      options: { position: 'topleft' },
      onAdd: function () {
        const caja = L.DomUtil.create('div', 'leaflet-bar boton-salto');
        enlace = L.DomUtil.create('a', '', caja);
        enlace.href = '#';
        enlace.setAttribute('role', 'button');
        enlace.textContent = 'Flora';
        enlace.title = 'Mostrar la flora silvestre sobre este mapa';
        L.DomEvent.on(enlace, 'click', function (e) { L.DomEvent.preventDefault(e); alternar(!abierta); });
        L.DomEvent.disableClickPropagation(caja);
        return caja;
      }
    });
    new Boton().addTo(map);

    async function montar() {
      host = document.createElement('div');
      host.id = 'flora-host';
      host.style.display = 'none';
      document.body.appendChild(host);
      const raiz = host.attachShadow({ mode: 'open' });

      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = BASE + 'estilo.css';
      raiz.appendChild(css);
      const extra = document.createElement('style');
      extra.textContent = CSS_EMBEBIDA;
      raiz.appendChild(extra);

      const resp = await fetch(BASE + 'index.html');
      if (!resp.ok) throw new Error('No se pudo cargar ' + BASE + 'index.html (' + resp.status + ')');
      const doc = new DOMParser().parseFromString(await resp.text(), 'text/html');
      ['panel', 'ficha', 'res'].forEach(function (id) {
        const n = doc.getElementById(id);
        if (!n) throw new Error('Falta #' + id + ' en ' + BASE + 'index.html');
        raiz.appendChild(document.importNode(n, true));
      });

      // Cabecera con botón de cerrar; fuera la nota del fondo Esri (aquí el fondo es el del mapa hídrico).
      const panel = raiz.getElementById('panel');
      const h1 = panel.querySelector('h1');
      const cab = document.createElement('div');
      cab.className = 'cab-flora';
      const cerrar = document.createElement('button');
      cerrar.type = 'button';
      cerrar.textContent = 'Cerrar ×';
      cerrar.title = 'Cerrar el panel de flora';
      cerrar.onclick = function () { alternar(false); };
      panel.insertBefore(cab, h1);
      cab.appendChild(h1);
      cab.appendChild(cerrar);
      panel.querySelectorAll('p.pie').forEach(function (p) { if (/Mapa de fondo/.test(p.textContent)) p.remove(); });

      window.FLORA_EMBEBIDA = { map: map, root: raiz, base: BASE };
      for (const f of ['indice.js', 'fichas.js', 'nucleo.js', 'app.js']) await cargarScript(BASE + f);
      if (!window.FLORA || !window.FLORA.activar) throw new Error('El mapa de flora no se inició');
    }

    async function alternar(abrir) {
      if (abrir) {
        if (!montaje) {
          enlace.textContent = 'Cargando flora…';
          montaje = montar();
        }
        try {
          await montaje;
        } catch (e) {
          console.error(e);
          if (window.FLORA_EMBEBIDA && window.NUCLEO) {
            // Los scripts de flora ya se ejecutaron: reintentar duplicaría sus eventos. Hay que recargar.
            enlace.textContent = 'Flora (error: recarga la página)';
            enlace.title = e.message;
            return;
          }
          if (host) host.remove();
          host = null;
          montaje = null;
          enlace.textContent = 'Flora (error al cargar)';
          enlace.title = e.message + '. Pulsa para reintentar.';
          return;
        }
        host.style.display = '';
        map.getContainer().classList.add('flora-abierta');
        window.FLORA.activar(true);
        enlace.textContent = 'Flora ✓';
        enlace.title = 'Ocultar la flora';
        enlace.classList.add('on');
        abierta = true;
      } else {
        if (!host) return;
        window.FLORA.activar(false);
        host.style.display = 'none';
        map.getContainer().classList.remove('flora-abierta');
        enlace.textContent = 'Flora';
        enlace.title = 'Mostrar la flora silvestre sobre este mapa';
        enlace.classList.remove('on');
        abierta = false;
      }
    }
  };
})();
