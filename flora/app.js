/* Mapa de flora de Madrid (fase 6 + fichas de la fase 7). Datos: indice.js (rejilla de 1 km, bitsets) y capas/<clave>.js (geometría). */
(function () {
  'use strict';
  // Modo embebido: el mapa hídrico pone window.FLORA_EMBEBIDA = {map, root (ShadowRoot con el panel), base: 'flora/'}.
  var EMB = window.FLORA_EMBEBIDA || null, ROOT = EMB ? EMB.root : document, BASE = EMB ? EMB.base : '';
  var N = window.NUCLEO, $ = function (id) { return ROOT.getElementById(id); };
  var PARAMS = new URLSearchParams(location.search);
  // Paleta fija de 16 colores (separación mínima CIEDE2000 18,5 / ΔE76 25,8; ver scripts/prototipos/paleta_fase6.py)
  var PALETA = ['#e6194b', '#11d411', '#1abaff', '#ffa31a', '#24448f', '#c94dff', '#8f5924', '#248f79',
                '#8f8f24', '#8f2479', '#6b6b6b', '#7086db', '#ff5e1a', '#db70a6', '#24798f', '#7300e6'];
  var rej = new N.Rejilla(GRID);
  var NC = rej.n;

  // ---------- datos ----------
  var plantas = PLANTAS.map(function (p) {
    return { k: String(p[0]), nombre: p[1], norm: N.normaliza(p[1]), T: N.b64(p[2]), Z: N.b64(p[3]) };
  });
  var porClave = {}; plantas.forEach(function (p, i) { p.i = i; porClave[p.k] = p; });
  var normas = plantas.map(function (p) { return p.norm; });
  var normasComun = plantas.map(function (p) {      // nombre común + «otros nombres», para el buscador
    var f = (typeof FICHAS !== 'undefined' && FICHAS[p.k]) || {}; return N.normaliza([f.c || ''].concat(f.o || []).join(' | '));
  });
  function buscarMixto(q, max) {       // primero el nombre latino, luego los nombres comunes (sin repetir)
    var a = N.buscar(normas, q, max), b = N.buscar(normasComun, q, max), vistos = {};
    a.forEach(function (i) { vistos[i] = 1; });
    return a.concat(b.filter(function (i) { return !vistos[i]; })).slice(0, max);
  }
  var familiaDe = FAMILIAS ? FAMILIAS.de : null;
  var FIC = (typeof FICHAS !== 'undefined') ? FICHAS : {}, PRO = (typeof PROT !== 'undefined') ? PROT : {};

  // ---------- mapa ----------
  var map = EMB ? EMB.map : L.map('mapa', { zoomAnimation: false, fadeAnimation: false, preferCanvas: true }).setView([40.5, -3.7], 9);
  var activa = !EMB;      // embebida empieza oculta hasta que el mapa hídrico llama a FLORA.activar(true)
  if (!EMB && !PARAMS.has('sinfondo')) {
    // Esri y no OSM: tile.openstreetmap.org bloquea las peticiones sin Referer (file://), igual que pasó en fase 4
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18,
      attribution: 'Teselas &copy; Esri, HERE, Garmin, &copy; colaboradores de OpenStreetMap' }).addTo(map);
  }
  if (!EMB) {
    L.geoJSON({ type: 'Feature', geometry: CONTORNO_G }, { style: { color: '#333', weight: 1.5, fill: false }, interactive: false }).addTo(map);
    map.fitBounds([[40.1, -4.6], [41.2, -3.0]]);
  }

  // Botón «Ver mapa hídrico»: abre el otro mapa en la misma vista (hash #zoom/lat/lng, que también se lee aquí).
  // Publicado, la flora vive en mapa-madrid-hidrico/flora/, así que el hídrico está en ../index.html.
  // En el taller (mapa-flora/web/fase7/) se va al hídrico vecino; con file:// a la versión publicada, porque
  // el mapa hídrico no carga sus datos abierto como fichero (usa fetch).
  if (!EMB) (function () {
    var m = /^#(\d{1,2})\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/.exec(location.hash);
    if (m) map.setView([+m[2], +m[3]], +m[1]);
    var enTaller = /\/web\/fase7\//.test(location.pathname);
    var destino = !enTaller ? '../index.html'
      : location.protocol === 'file:' ? 'https://suntsun.github.io/mapa-medioambiental-madrid/'
      : '../../../mapa-madrid-hidrico/index.html';
    var Boton = L.Control.extend({
      options: { position: 'topleft' },
      onAdd: function () {
        var caja = L.DomUtil.create('div', 'leaflet-bar boton-salto');
        var a = L.DomUtil.create('a', '', caja);
        a.textContent = 'Ver mapa completo';
        a.title = 'Abrir el mapa medioambiental (agua, espacios protegidos, vías pecuarias y flora) en esta misma zona';
        function poner() {
          var c = map.getCenter();
          a.href = destino + '#' + map.getZoom() + '/' + c.lat.toFixed(5) + '/' + c.lng.toFixed(5);
        }
        poner();
        map.on('moveend', poner);
        L.DomEvent.disableClickPropagation(caja);
        return caja;
      }
    });
    new Boton().addTo(map);
  })();

  var panesFlora = [];
  // Capa de celdas de 1 km (canvas por debajo de las zonas)
  function CeldasLayer(nombre, z) {
    var pane = map.createPane(nombre); pane.style.zIndex = z; pane.style.pointerEvents = 'none'; panesFlora.push(pane);
    this.canvas = L.DomUtil.create('canvas', '', pane); this.vals = null; this.color = null; this.esq = null;
    var self = this; map.on('move zoom resize viewreset', function () { self.dibujar(); });
  }
  CeldasLayer.prototype.poner = function (vals, color) { this.vals = vals; this.color = color; this.dibujar(); };
  CeldasLayer.prototype.dibujar = function () {
    var c = this.canvas, s = map.getSize(), ctx = c.getContext('2d');
    if (c.width !== s.x || c.height !== s.y) { c.width = s.x; c.height = s.y; } else ctx.clearRect(0, 0, s.x, s.y);
    L.DomUtil.setPosition(c, map.containerPointToLayerPoint([0, 0]));
    if (!this.vals) return;                                   // nada que pintar: salida temprana
    if (!this.esq) {
      this.esq = new Float64Array(NC * 8);
      for (var i = 0; i < NC; i++) { var q = rej.esquinasXY(i);
        for (var j = 0; j < 4; j++) { var ll = N.utmToLl(q[j][0], q[j][1]); this.esq[i * 8 + j * 2] = ll[0]; this.esq[i * 8 + j * 2 + 1] = ll[1]; } }
    }
    var z = map.getZoom(), pan = map.getPixelBounds().min, xs = [0, 0, 0, 0], ys = [0, 0, 0, 0];
    for (var k = 0; k < NC; k++) {
      var v = this.vals[k]; if (!v) continue;
      var minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
      for (var m = 0; m < 4; m++) {
        var p = map.project(L.latLng(this.esq[k * 8 + m * 2], this.esq[k * 8 + m * 2 + 1]), z);
        xs[m] = p.x - pan.x; ys[m] = p.y - pan.y;
        if (xs[m] < minx) minx = xs[m]; if (xs[m] > maxx) maxx = xs[m]; if (ys[m] < miny) miny = ys[m]; if (ys[m] > maxy) maxy = ys[m];
      }
      if (maxx < 0 || minx > s.x || maxy < 0 || miny > s.y) continue;   // fuera de la vista
      ctx.fillStyle = this.color(v);
      ctx.beginPath(); ctx.moveTo(xs[0], ys[0]); ctx.lineTo(xs[1], ys[1]); ctx.lineTo(xs[2], ys[2]); ctx.lineTo(xs[3], ys[3]);
      ctx.closePath(); ctx.fill(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 0.6; ctx.stroke();   // sin costuras entre celdas
    }
  };
  var capaRiq = new CeldasLayer('riqueza', 340), capaCoinc = new CeldasLayer('coinc', 345);

  // ---------- atlas ----------
  var sel = [];     // {k, color, visible, capa, error}
  function colorLibre() {
    for (var i = 0; i < PALETA.length; i++) if (!sel.some(function (s) { return s.color === PALETA[i]; })) return PALETA[i];
    return null;
  }
  function cargarCapa(k) {
    return new Promise(function (ok, ko) {
      window.CAPAS = window.CAPAS || {};
      if (CAPAS[k]) return ok(CAPAS[k]);
      var s = document.createElement('script'); s.src = BASE + 'capas/' + k + '.js';
      s.onload = function () { CAPAS[k] ? ok(CAPAS[k]) : ko(new Error('capa vacía')); };
      s.onerror = function () { ko(new Error('no se pudo cargar')); };
      document.head.appendChild(s);
    });
  }
  function estilo(color) { return { color: color, weight: 1.2, opacity: 0.95, fillColor: color, fillOpacity: 0.4 }; }
  function anadir(k) {
    k = String(k);
    if (!porClave[k]) return Promise.reject(new Error('planta desconocida ' + k));
    if (sel.some(function (s) { return s.k === k; })) return Promise.resolve();
    var color = colorLibre();
    if (!color) { avisoAtlas('Ya hay 16 plantas elegidas. Quita alguna para añadir otra.'); return Promise.resolve(); }
    avisoAtlas('');
    var s = { k: k, color: color, visible: true, capa: null, error: '' }; sel.push(s);
    refrescar();
    return cargarCapa(k).then(function (fc) {
      if (sel.indexOf(s) < 0) return;
      s.capa = L.geoJSON(fc, { style: function () { return estilo(s.color); }, interactive: true });
      s.capa.on('click', function (e) { if (!modo) pinchaZona(e.latlng); });   // pinchar la zona (si no se está dibujando) abre la ficha
      if (activa && s.visible && mostrarZonas()) s.capa.addTo(map);
      refrescar();
    }).catch(function (e) { s.error = e.message; refrescar(); });
  }
  function quitar(k) {
    var i = sel.findIndex(function (s) { return s.k === k; }); if (i < 0) return;
    if (sel[i].capa) map.removeLayer(sel[i].capa);
    sel.splice(i, 1); refrescar();
  }
  function mostrarZonas() { return modoCoinc() === 'ninguna' || $('chkzonas').checked; }
  function modoCoinc() { return sel.length >= 2 ? ROOT.querySelector('input[name=modo]:checked').value : 'ninguna'; }

  function avisoAtlas(t) { $('msgAtlas').textContent = t; $('msgAtlas').hidden = !t; }
  function aviso(t) { $('msg').textContent = t; $('msg').hidden = !t; }
  function nombreI(txt) { var i = document.createElement('i'); i.textContent = txt; return i; }
  function refrescar() {
    var ul = $('leyenda'); ul.innerHTML = '';
    sel.forEach(function (s) {
      var li = document.createElement('li'); if (!s.visible) li.className = 'oculta';
      var col = document.createElement('span'); col.className = 'col'; col.style.background = s.color; li.appendChild(col);
      var nom = document.createElement('span'); nom.className = 'nom'; nom.appendChild(botonFicha(s.k));
      if ((FIC[s.k] || {}).c) { var cn = document.createElement('span'); cn.className = 'comun'; cn.textContent = ' · ' + FIC[s.k].c; nom.appendChild(cn); }
      if (s.error) { var e = document.createElement('span'); e.className = 'err'; e.textContent = ' (' + s.error + ')'; nom.appendChild(e); }
      li.appendChild(nom);
      [['ojo', s.visible ? 'Ocultar' : 'Mostrar', function () { s.visible = !s.visible; refrescar(); }],
       ['centrar', 'Centrar', function () { if (s.capa) map.fitBounds(s.capa.getBounds()); }],
       ['×', 'Quitar', function () { quitar(s.k); }]].forEach(function (b) {
        var bt = document.createElement('button'); bt.className = 'mini'; bt.title = b[1];
        bt.textContent = b[0] === 'ojo' ? (s.visible ? 'ocultar' : 'mostrar') : b[0]; bt.onclick = b[2]; li.appendChild(bt);
      });
      ul.appendChild(li);
    });
    $('vacio').hidden = sel.length > 0; if (sel.length < PALETA.length) avisoAtlas('');
    $('coinc').hidden = sel.length < 2;
    $('verzonas').hidden = modoCoinc() === 'ninguna';
    sel.forEach(function (s) {
      if (!s.capa) return;
      var debe = activa && s.visible && mostrarZonas();
      if (debe && !map.hasLayer(s.capa)) s.capa.addTo(map);
      if (!debe && map.hasLayer(s.capa)) map.removeLayer(s.capa);
    });
    actualizarCoinc(); actualizarResAtlas();
  }

  // ---------- ficha de la planta (fase 7) ----------
  // Todo texto que viene de fuera (Wikipedia, Commons, GBIF, Wikidata) se pone con textContent / setAttribute: nunca innerHTML.
  var PROT_CATS = {
    en_peligro: { nombre: 'En peligro de extinción', color: '#c62828',
      svg: '<polygon points="8,1 16,1 23,8 23,16 16,23 8,23 1,16 1,8" fill="#c62828" stroke="#7f0000" stroke-width="1.2"/><path d="M8 8l8 8M16 8l-8 8" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/>' },
    sensible: { nombre: 'Sensible a la alteración de su hábitat', color: '#ef6c00',
      svg: '<polygon points="12,1 23,12 12,23 1,12" fill="#ef6c00" stroke="#8a3c00" stroke-width="1.2"/><circle cx="12" cy="12" r="4" fill="none" stroke="#fff" stroke-width="2.4"/>' },
    vulnerable: { nombre: 'Vulnerable', color: '#f9a825',
      svg: '<polygon points="12,2 23,21 1,21" fill="#f9a825" stroke="#8a5d00" stroke-width="1.2" stroke-linejoin="round"/><rect x="11" y="8" width="2" height="7" fill="#3b2a00"/><circle cx="12" cy="18" r="1.3" fill="#3b2a00"/>' },
    interes_especial: { nombre: 'De interés especial', color: '#1565c0',
      svg: '<circle cx="12" cy="12" r="11" fill="#1565c0" stroke="#0b3c7a" stroke-width="1.2"/><polygon points="12.0,6.1 13.6,10.7 18.6,10.9 14.7,13.9 16.1,18.6 12.0,15.8 7.9,18.6 9.3,13.9 5.4,10.9 10.4,10.7" fill="#fff"/>' }
  };
  var ORDEN_PROT = ['en_peligro', 'sensible', 'vulnerable', 'interes_especial'];
  function svgProt(cat) {     // SVG propio (cadenas fijas de arriba: no contienen datos externos)
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', PROT_CATS[cat].nombre);
    var t = document.createElementNS('http://www.w3.org/2000/svg', 'title'); t.textContent = PROT_CATS[cat].nombre; s.appendChild(t);
    var doc = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">' + PROT_CATS[cat].svg + '</svg>', 'image/svg+xml');
    Array.prototype.forEach.call(doc.documentElement.childNodes, function (n) { s.appendChild(document.importNode(n, true)); });   // constante propia, sin innerHTML
    return s;
  }
  (function () {   // leyenda de los 4 símbolos
    var ul = $('leyprot');
    ORDEN_PROT.forEach(function (c) {
      var li = document.createElement('li'); li.appendChild(svgProt(c));
      var t = document.createElement('span'); t.textContent = PROT_CATS[c].nombre; li.appendChild(t); ul.appendChild(li);
    });
  })();
  (function () {   // frase de la leyenda, con cifras calculadas por 07_web.py (nunca escritas a mano)
    if (typeof PROT_INFO === 'undefined') return;
    var i = PROT_INFO, tp = (i.total_cat || {}).en_peligro || 0, mp = (i.mapa_cat || {}).en_peligro || 0;
    var t = 'Se marcan las plantas del decreto que aparecen en este mapa: ' + i.en_mapa + ' de las ' + i.total + '.';
    if (tp) t += mp === 0 ? ' Ninguna de las ' + tp + ' en peligro de extinción está en el mapa.' : ' De las ' + tp + ' en peligro de extinción, ' + mp + ' están en el mapa.';
    $('notaprot').textContent = t;
  })();
  function botonFicha(k) {     // nombre latino en cursiva que abre la ficha
    var b = document.createElement('button'); b.type = 'button'; b.className = 'flink'; b.title = 'Ver la ficha de esta planta';
    b.textContent = porClave[k].nombre; b.onclick = function () { abrirFicha(k); }; return b;
  }
  function enlaceSeguro(href, prefijos) { return prefijos.some(function (p) { return typeof href === 'string' && href.indexOf(p) === 0; }); }
  function enlace(href, texto) {
    var a = document.createElement('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = texto; return a;
  }
  function el(tag, cls, texto) { var e = document.createElement(tag); if (cls) e.className = cls; if (texto !== undefined) e.textContent = texto; return e; }
  function textoConCursiva(texto, latin) {
    // Envuelve en <i> el nombre latino (completo, binomio y «G. epíteto» abreviado). Solo nodos DOM (textContent/createElement).
    var fr = document.createDocumentFragment(), pal = latin.split(' '), alt = [latin];
    if (pal.length >= 2) { alt.push(pal[0] + ' ' + pal[1]); alt.push(pal[0].charAt(0) + '. ' + pal[1]); }
    var rx = new RegExp('(' + alt.sort(function (a, b) { return b.length - a.length; }).map(function (x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')');
    texto.split(rx).forEach(function (trozo, i) {
      if (!trozo) return;
      if (i % 2) fr.appendChild(nombreI(trozo)); else fr.appendChild(document.createTextNode(trozo));
    });
    return fr;
  }
  function pinchaZona(ll) {     // varias plantas bajo el punto: lista para elegir; una sola: abre directa
    var hay = sel.filter(function (s) {
      if (!s.visible || !s.capa || !CAPAS[s.k]) return false;
      return CAPAS[s.k].features.some(function (ft) { return N.puntoEnGeom(ft.geometry, ll.lat, ll.lng); });
    });
    if (hay.length === 0) return;
    if (hay.length === 1) { abrirFicha(hay[0].k); return; }
    var d = el('div', 'pelegir'); d.appendChild(el('b', '', 'Aquí hay ' + hay.length + ' plantas. ¿Cuál quieres ver?'));
    hay.forEach(function (s) {
      var b = el('button'); b.type = 'button'; b.className = 'pitem';
      var sw = el('span', 'col'); sw.style.background = s.color; b.appendChild(sw);
      var fc = FIC[s.k] || {}; if (fc.c) b.appendChild(document.createTextNode(fc.c + ' — '));
      b.appendChild(nombreI(porClave[s.k].nombre));
      b.onclick = function () { map.closePopup(); abrirFicha(s.k); }; d.appendChild(b);
    });
    popupFlora = L.popup({ maxWidth: 300 }).setLatLng(ll).setContent(d).openOn(map);
  }
  var fichaK = null, popupFlora = null;
  function abrirFicha(k) {
    k = String(k); var p = porClave[k]; if (!p) return false;
    fichaK = k;
    var f = FIC[k] || {}, pr = PRO[k] && PROT_CATS[PRO[k]] ? PRO[k] : null;
    var cu = $('fichaCuerpo'); cu.textContent = '';
    var cab = el('div', 'fcab'), tit = el('div', 'ftit'), h = el('h2'); h.id = 'fichaNombre';
    if (f.c) {
      h.textContent = f.c; tit.appendChild(h);
      var lp = el('p', 'flatin'); lp.appendChild(nombreI(p.nombre)); tit.appendChild(lp);
    } else { h.appendChild(nombreI(p.nombre)); tit.appendChild(h); }
    var fam = familiaDe && familiaDe[p.i] >= 0 ? FAMILIAS.lista[familiaDe[p.i]] : null;
    if (fam) tit.appendChild(el('p', 'ffam', 'Familia: ' + fam));
    if (f.o && f.o.length) tit.appendChild(el('p', 'fotros', 'También se llama: ' + f.o.join(', ')));
    cab.appendChild(tit);
    if (pr) {        // símbolo de protección: arriba a la derecha
      var bd = el('div', 'fprot'); bd.title = PROT_CATS[pr].nombre; bd.appendChild(svgProt(pr)); bd.appendChild(el('span', '', PROT_CATS[pr].nombre)); cab.appendChild(bd);
    }
    cu.appendChild(cab);
    if (pr) cu.appendChild(el('p', 'fnota p-' + pr, 'Protegida en la Comunidad de Madrid: ' + PROT_CATS[pr].nombre + ' (Decreto 18/1992, BOCM n.º 85, 9-4-1992)'));
    if (f.h) {
      cu.appendChild(el('p', 'fext', 'Dónde vive: ' + f.h));
      cu.appendChild(el('p', 'fcred', 'Fuente: Catálogo Regional de Especies Amenazadas, Comunidad de Madrid'));
    }
    if (f.p && /^\d+\.(jpg|png|webp)$/.test(f.p)) {
      var fg = el('figure', 'ffoto'), im = document.createElement('img');
      im.src = BASE + 'fotos/' + f.p; im.alt = 'Foto de ' + (f.c || p.nombre); im.loading = 'lazy';
      im.onerror = function () { fg.remove(); };       // si falta el fichero, la sección desaparece
      fg.appendChild(im);
      var cap = el('figcaption'), txt = 'Foto: ' + (f.pa || 'autoría en Wikimedia Commons') + ', ' + f.pl;
      if (enlaceSeguro(f.pu, ['https://commons.wikimedia.org/'])) cap.appendChild(enlace(f.pu, txt)); else cap.textContent = txt;
      fg.appendChild(cap); cu.appendChild(fg);
    }
    if (f.t) {
      var pt = el('p', 'fext'); pt.appendChild(textoConCursiva(f.t, p.nombre)); cu.appendChild(pt);
      var cr = el('p', 'fcred'); cr.appendChild(document.createTextNode('Texto: '));
      if (enlaceSeguro(f.tu, ['https://es.wikipedia.org/'])) cr.appendChild(enlace(f.tu, 'Wikipedia')); else cr.appendChild(document.createTextNode('Wikipedia'));
      cr.appendChild(document.createTextNode(', '));
      cr.appendChild(enlace('https://creativecommons.org/licenses/by-sa/4.0/deed.es', 'CC BY-SA'));
      if (enlaceSeguro(f.tu, ['https://es.wikipedia.org/'])) { cr.appendChild(document.createTextNode(' · ')); cr.appendChild(enlace(f.tu, 'Leer el artículo completo')); }
      cu.appendChild(cr);
    }
    var mp = el('div', 'fmapa'), bt = el('button'); bt.type = 'button'; mp.appendChild(bt);
    var estaSel = sel.some(function (s) { return s.k === k; });
    bt.textContent = estaSel ? 'Centrar el mapa en esta planta' : 'Ver dónde crece en el mapa';
    bt.onclick = function () {
      if (!sel.some(function (s) { return s.k === k; }) && sel.length >= PALETA.length) { mp.appendChild(el('p', 'nota', 'Ya hay 16 plantas en el mapa. Quita alguna para añadir esta.')); return; }
      anadir(k).then(function () {
        var s = sel.filter(function (x) { return x.k === k; })[0]; if (!s) return;
        if (!s.visible) { s.visible = true; refrescar(); }
        if (s.capa) map.fitBounds(s.capa.getBounds());
        if (window.innerWidth <= 700) cerrarFicha();      // en el móvil la ficha tapa el mapa
        else bt.textContent = 'Centrar el mapa en esta planta';
      });
    };
    cu.appendChild(mp);
    $('ficha').hidden = false; $('ficha').classList.remove('plegada'); $('fichaPlegar').textContent = 'Plegar ▾'; $('ficha').scrollTop = 0; $('fichaCerrar').focus({ preventScroll: true });
    return true;
  }
  function cerrarFicha() { fichaK = null; $('ficha').hidden = true; }
  $('fichaCerrar').onclick = cerrarFicha;
  $('fichaPlegar').onclick = function () { var f = $('ficha'); var p = f.classList.toggle('plegada'); this.textContent = p ? 'Desplegar ▴' : 'Plegar ▾'; this.setAttribute('aria-expanded', String(!p)); };
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('ficha').hidden) cerrarFicha(); });

  // ---------- coincidencias ----------
  var RAMPA = ['#ffffcc', '#ffeda0', '#fed976', '#feb24c', '#fd8d3c', '#fc4e2a', '#e31a1c', '#bd0026', '#800026'];
  function rampa(v, max) { return RAMPA[N.binDe(v, max, RAMPA.length)]; }
  var RAMPA_RIQ = ['#e5f5e0', '#c7e9c0', '#a1d99b', '#74c476', '#41ab5d', '#238b45', '#006d2c', '#00441b'];   // riqueza: verdes (ColorBrewer Greens)
  function visibles() { return sel.filter(function (s) { return s.visible; }); }
  function recuentoSel() {
    var cnt = new Uint16Array(NC);
    visibles().forEach(function (s) { var T = porClave[s.k].T; for (var i = 0; i < NC; i++) if ((T[i >> 3] >> (i & 7)) & 1) cnt[i]++; });
    return cnt;
  }
  var ultimoCoinc = null;
  function actualizarCoinc() {
    var m = modoCoinc(), ley = $('leycoinc'); ley.innerHTML = ''; ultimoCoinc = null;
    if (m === 'ninguna') { capaCoinc.poner(null); return; }
    var n = visibles().length, i, zonas = 0;
    var div = document.createElement('div'); div.className = 'ley';
    var nota = document.createElement('div'); nota.className = 'nota';
    nota.textContent = 'Cuenta solo las plantas visibles (' + n + ' de ' + sel.length + '); las que has ocultado no entran.';
    if (n < 2) { capaCoinc.poner(null); nota.textContent = 'Hacen falta al menos 2 plantas visibles (ahora ' + n + ').'; ley.appendChild(nota); return; }
    var cnt = recuentoSel();
    if (m === 'todas') {
      var v = new Uint8Array(NC); for (i = 0; i < NC; i++) if (cnt[i] === n) { v[i] = 1; zonas++; }
      capaCoinc.poner(v, function () { return 'rgba(0,0,0,0.55)'; });
      div.innerHTML = '<div><span class="sw" style="background:#000;opacity:.55"></span>Están las ' + n + ' plantas</div>' +
        '<div>' + (zonas ? 'Unos ' + zonas + ' km² (celdas de 1 km)' : 'No hay ningún sitio donde estén todas.') + '</div>';
    } else {
      var hist = {}; for (i = 0; i < NC; i++) if (cnt[i]) { hist[cnt[i]] = (hist[cnt[i]] || 0) + 1; }
      capaCoinc.poner(cnt, function (v) { return rampa(v, n); });
      for (var c = 1; c <= n; c++) {
        var d = document.createElement('div'); var sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = rampa(c, n);
        d.appendChild(sw); d.appendChild(document.createTextNode((c === 1 ? '1 planta' : c + ' plantas') + ' · ' + (hist[c] || 0) + ' km²')); div.appendChild(d);
      }
    }
    ley.appendChild(div); ley.appendChild(nota);
    ultimoCoinc = { modo: m, n: n, cnt: cnt };
  }
  ROOT.querySelectorAll('input[name=modo]').forEach(function (r) { r.onchange = refrescar; });
  $('chkzonas').onchange = refrescar;

  // ---------- buscador ----------
  var sugIdx = [], sugAct = -1, sugMas = false, sugVacio = false;
  var MAX_SUG = 12;
  function pintarSug() {
    var ul = $('sug'); ul.innerHTML = ''; ul.hidden = !(sugIdx.length || sugVacio);
    sugIdx.forEach(function (pi, j) {
      var li = document.createElement('li'), fc = FIC[plantas[pi].k] || {};
      if (fc.c) li.appendChild(document.createTextNode(fc.c + ' — '));
      li.appendChild(nombreI(plantas[pi].nombre)); if (j === sugAct) li.className = 'act';
      li.onmousedown = function (e) { e.preventDefault(); elegirSug(j); }; ul.appendChild(li);
    });
    if (sugVacio || sugMas) {
      var x = document.createElement('li'); x.className = 'info'; x.style.fontStyle = 'normal'; x.style.cursor = 'default';
      x.textContent = sugVacio ? 'Sin resultados' : 'Hay más coincidencias: sigue escribiendo para acotar.'; ul.appendChild(x);
    }
  }
  function elegirSug(j) { if (j < 0 || j >= sugIdx.length) return; var kk = plantas[sugIdx[j]].k; anadir(kk); abrirFicha(kk); $('buscar').value = ''; sugIdx = []; sugAct = -1; sugMas = sugVacio = false; pintarSug(); }
  $('buscar').addEventListener('input', function () {
    var r = buscarMixto(this.value, MAX_SUG + 1); sugMas = r.length > MAX_SUG; sugIdx = r.slice(0, MAX_SUG);
    sugVacio = !r.length && !!N.normaliza(this.value); sugAct = sugIdx.length ? 0 : -1; pintarSug();
  });
  $('buscar').addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { sugAct = Math.min(sugIdx.length - 1, sugAct + 1); pintarSug(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sugAct = Math.max(0, sugAct - 1); pintarSug(); e.preventDefault(); }
    else if (e.key === 'Enter') { elegirSug(sugAct); e.preventDefault(); }
    else if (e.key === 'Escape') { sugIdx = []; sugMas = sugVacio = false; pintarSug(); }
  });
  $('buscar').addEventListener('blur', function () { sugIdx = []; sugMas = sugVacio = false; pintarSug(); });

  // ---------- consultas ----------
  var consulta = null;   // {titulo, nota, cols, filas:[{k, nombre, tipo, cob}], orden:{col, asc}}
  var capaConsulta = L.layerGroup().addTo(map);
  function tipoDe(p, cells) {   // zona si alguna celda tiene zona; si no, punto
    for (var j = 0; j < cells.length; j++) if (N.bit(p.Z, cells[j])) return 'zona';
    return 'punto';
  }
  function plantasEnCeldas(cells, pesos) {
    var res = [], tot = 0, w;
    if (pesos) for (w = 0; w < pesos.length; w++) tot += pesos[w];
    for (var i = 0; i < plantas.length; i++) {
      var p = plantas[i], hay = false, suma = 0, cuenta = 0;
      for (var j = 0; j < cells.length; j++) if (N.bit(p.T, cells[j])) { hay = true; cuenta++; suma += pesos ? pesos[j] : 0; }
      if (!hay) continue;
      var f = { k: p.k, nombre: p.nombre, tipo: tipoDe(p, cells) };
      f.cob = pesos ? Math.round(suma / tot * 1000) / 10 : Math.round(cuenta / cells.length * 1000) / 10;
      res.push(f);
    }
    return res;
  }
  var TXT_TIPO = { zona: 'área', punto: 'cita aislada (círculo de 5 km)' };
  function mostrar(titulo, nota, filas, conCob, tit) {
    consulta = { titulo: titulo, nota: nota, filas: filas, conCob: conCob, tit: tit,
                 orden: { col: conCob ? 'cob' : 'nombre', asc: !conCob } };
    pintarRes();
    return filas;
  }
  function limpiarMuni() { $('muni').value = ''; }
  var bordeBits = N.b64(GRID.borde);
  function consultaPunto(lat, lon) {
    capaConsulta.clearLayers(); aviso(''); limpiarMuni();
    L.circleMarker([lat, lon], { radius: 6, color: '#000', weight: 2, fillColor: '#fff', fillOpacity: 1 }).addTo(capaConsulta);
    var c = rej.celdaLL(lat, lon);
    if (c < 0 || !N.puntoEnGeom(CONTORNO_G, lat, lon)) {
      mostrar('Fuera de la Comunidad', 'Ese sitio queda fuera de la Comunidad de Madrid.', [], false, 'punto'); return [];
    }
    var nota = 'Celda de 1 km donde has pinchado (' + lat.toFixed(4) + ', ' + lon.toFixed(4) + ').';
    if (N.bit(bordeBits, c)) nota += ' Atención: es una celda de borde, parte de ella cae fuera de la Comunidad.';
    return mostrar('Plantas en el punto pinchado', nota, plantasEnCeldas([c]), false, 'punto');
  }
  function consultaPoligono(lls, etiqueta) {
    capaConsulta.clearLayers(); aviso(''); limpiarMuni();
    var xy = lls.map(function (p) { return N.llToUtm(p[0], p[1]); });
    L.polygon(lls, { color: '#000', weight: 2, dashArray: '5,4', fillOpacity: 0.05 }).addTo(capaConsulta);
    var cells = rej.celdasPoligono(xy);
    if (!cells.length) { mostrar('Zona dibujada', 'La zona dibujada no toca la Comunidad de Madrid.', [], true, 'zona'); return []; }
    return mostrar('Plantas en ' + (etiqueta || 'la zona dibujada'),
      'Celdas de 1 km que toca la zona: ' + cells.length + '. «Cobertura» = porcentaje de esas celdas donde está la planta.',
      plantasEnCeldas(cells), true, 'zona');
  }
  function consultaMunicipio(nombre) {
    var n = N.normaliza(nombre), m = MUNIS.filter(function (x) { return N.normaliza(x.n) === n; })[0];
    capaConsulta.clearLayers();
    if (!m) {
      consulta = null; pintarRes(); aviso('No encuentro ese municipio. Elige uno de la lista.'); return null;
    }
    aviso('');
    var capa = L.geoJSON({ type: 'Feature', geometry: m.g }, { style: { color: '#000', weight: 2.5, fillOpacity: 0.05 }, interactive: false }).addTo(capaConsulta);
    map.fitBounds(capa.getBounds());
    var filas = plantasEnCeldas(m.c, m.w);
    return mostrar('Plantas en ' + m.n, 'Cobertura = porcentaje del municipio (' + m.area_km2 + ' km²) cubierto por la planta, a resolución de 1 km.',
                   filas, true, 'muni');
  }

  // ---------- tabla de resultados ----------
  function ordenadas(c) {
    var o = c.orden, f = c.filas.slice();
    var cmpNom = function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); };
    f.sort(function (a, b) {
      var x = a[o.col], y = b[o.col], r = typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'es');
      if (r === 0) return cmpNom(a, b);          // desempate: por nombre, siempre ascendente
      return o.asc ? r : -r;
    });
    return f;
  }
  function pintarRes() {
    var c = consulta; $('res').hidden = !c; map.invalidateSize();
    if (!c) return;
    $('resTitulo').textContent = c.titulo + ' (' + c.filas.length + ')'; $('resNota').textContent = c.nota;
    $('resCSV').disabled = !c.filas.length; $('resLeyenda').hidden = !c.filas.length;
    var cols = [['nombre', 'Planta'], ['tipo', 'Presencia'], ['cob', 'Cobertura %'], ['', '']];
    if (!c.conCob) cols.splice(2, 1);
    var cab = $('resCab'); cab.innerHTML = '';
    cols.forEach(function (cl) {
      var th = document.createElement('th'); th.textContent = cl[1] + (c.orden.col === cl[0] && cl[0] ? (c.orden.asc ? ' ▲' : ' ▼') : '');
      if (cl[0]) th.onclick = function () { c.orden = { col: cl[0], asc: c.orden.col === cl[0] ? !c.orden.asc : true }; pintarRes(); };
      th.className = 'c-' + (cl[0] || 'btn'); cab.appendChild(th);
    });
    var tb = $('resCuerpo'); tb.innerHTML = '';
    var lleno = sel.length >= PALETA.length;
    ordenadas(c).forEach(function (r) {
      var tr = document.createElement('tr'), td = document.createElement('td'); td.className = 'nom'; td.appendChild(botonFicha(r.k)); tr.appendChild(td);
      td = document.createElement('td'); td.textContent = TXT_TIPO[r.tipo]; tr.appendChild(td);
      if (c.conCob) { td = document.createElement('td'); td.textContent = r.cob.toFixed(1).replace('.', ','); tr.appendChild(td); }
      td = document.createElement('td'); var b = document.createElement('button'); b.className = 'mini'; b.textContent = '+ atlas'; b.title = 'Añadir al atlas';
      b.dataset.k = r.k; b.disabled = lleno || sel.some(function (s) { return s.k === r.k; });
      b.onclick = function () { anadir(r.k); }; td.appendChild(b); tr.appendChild(td); tb.appendChild(tr);
    });
  }
  function actualizarResAtlas() {
    var lleno = sel.length >= PALETA.length;
    ROOT.querySelectorAll('#resCuerpo button').forEach(function (b) { b.disabled = lleno || sel.some(function (s) { return s.k === b.dataset.k; }); });
  }
  $('resCerrar').onclick = function () { consulta = null; capaConsulta.clearLayers(); pintarRes(); };
  function csvConsulta() {   // mismo orden que la tabla en pantalla; «;» como separador y coma decimal (Excel en español)
    var c = consulta, cab = ['nombre', 'gbif_clave', 'tipo_presencia'].concat(c.conCob ? ['cobertura_pct'] : []);
    return N.aCSV(cab, ordenadas(c).map(function (r) { return [r.nombre, r.k, r.tipo].concat(c.conCob ? [r.cob.toFixed(1).replace('.', ',')] : []); }));
  }
  $('resCSV').onclick = function () {
    var blob = new Blob(['\ufeff' + csvConsulta()], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = N.normaliza(consulta.titulo).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').replace(/^plantas_en_/, '') + '.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  };

  // ---------- herramientas de dibujo ----------
  var modo = null, pts = [], prev = null, rectIni = null;
  var AYUDA = { punto: 'Pincha en el mapa para ver qué crece en ese sitio.', rect: 'Pulsa y arrastra sobre el mapa.',
                poli: 'Pincha los vértices. Doble clic o «Terminar polígono» para cerrar.' };
  function setModo(m) {
    if (prev) { map.removeLayer(prev); prev = null; }
    pts = []; rectIni = null; modo = m; if (m) aviso('');
    ['punto', 'rect', 'poli'].forEach(function (x) { $({ punto: 'bPunto', rect: 'bRect', poli: 'bPoli' }[x]).classList.toggle('on', x === m); });
    $('bFin').hidden = m !== 'poli'; $('bCancel').hidden = !m; $('ayuda').textContent = m ? AYUDA[m] : '';
    map.getContainer().classList.toggle('dibujo', !!m);
    if (m === 'rect') map.dragging.disable(); else map.dragging.enable();
    if (m === 'poli') map.doubleClickZoom.disable(); else map.doubleClickZoom.enable();
  }
  $('bPunto').onclick = function () { setModo(modo === 'punto' ? null : 'punto'); };
  $('bRect').onclick = function () { setModo(modo === 'rect' ? null : 'rect'); };
  $('bPoli').onclick = function () { setModo(modo === 'poli' ? null : 'poli'); };
  $('bCancel').onclick = function () { setModo(null); };
  function terminarPoli() {
    if (pts.length < 3) { aviso('Hacen falta al menos 3 puntos para cerrar el polígono (llevas ' + pts.length + ').'); return; }
    var v = pts.slice(); setModo(null); consultaPoligono(v, 'el polígono dibujado');
  }
  $('bFin').onclick = terminarPoli;
  map.on('click', function (e) {
    if (modo === 'punto') consultaPunto(e.latlng.lat, e.latlng.lng);
    else if (modo === 'poli') {
      var u = pts[pts.length - 1];
      if (u && u[0] === e.latlng.lat && u[1] === e.latlng.lng) return;
      aviso(''); pts.push([e.latlng.lat, e.latlng.lng]);
      if (prev) map.removeLayer(prev); prev = L.polyline(pts, { color: '#1e6bd6', weight: 2 }).addTo(map);
    }
  });
  map.on('dblclick', function () { if (modo === 'poli') terminarPoli(); });
  map.on('mousedown', function (e) { if (modo === 'rect') { rectIni = e.latlng; if (prev) map.removeLayer(prev); prev = L.rectangle([e.latlng, e.latlng], { color: '#1e6bd6', weight: 2 }).addTo(map); } });
  map.on('mousemove', function (e) { if (modo === 'rect' && rectIni) prev.setBounds([rectIni, e.latlng]); });
  document.addEventListener('mouseup', function (ev) {    // en document: también vale soltar fuera del mapa
    if (modo !== 'rect' || !rectIni) return;
    var a = rectIni, b = map.mouseEventToLatLng(ev); rectIni = null;
    if (Math.abs(a.lat - b.lat) < 1e-4 || Math.abs(a.lng - b.lng) < 1e-4) { aviso('Rectángulo demasiado pequeño: arrastra más.'); return; }
    setModo(null); consultaPoligono([[a.lat, a.lng], [a.lat, b.lng], [b.lat, b.lng], [b.lat, a.lng]], 'el rectángulo dibujado');
  });

  // municipios
  var dl = $('listaMunis'); MUNIS.forEach(function (m) { var o = document.createElement('option'); o.value = m.n; dl.appendChild(o); });
  $('muni').addEventListener('change', function () { if (this.value) consultaMunicipio(this.value); else aviso(''); });

  // ---------- riqueza ----------
  var famSel = -2;   // -2 = todas
  function riqueza() {
    var cnt = new Uint16Array(NC), max = 0;
    plantas.forEach(function (p, i) {
      if (famSel !== -2 && familiaDe[i] !== famSel) return;
      var T = p.T; for (var j = 0; j < NC; j++) if ((T[j >> 3] >> (j & 7)) & 1) cnt[j]++;
    });
    for (var i = 0; i < NC; i++) if (cnt[i] > max) max = cnt[i];
    return { cnt: cnt, max: max };
  }
  var ultimaRiq = null;
  function actualizarRiqueza() {
    var ley = $('leyriq'); ley.innerHTML = ''; ultimaRiq = null;
    $('filaFam').hidden = !(FAMILIAS && $('chkRiq').checked);
    if (!$('chkRiq').checked) { capaRiq.poner(null); return; }
    var r = riqueza(); ultimaRiq = r;
    if (!r.max) { capaRiq.poner(null); ley.textContent = 'Ninguna planta de esta familia en el mapa.'; return; }
    capaRiq.poner(r.cnt, function (v) { return RAMPA_RIQ[N.binDe(v, r.max, RAMPA_RIQ.length)]; });
    var div = document.createElement('div'); div.className = 'ley';
    N.tramos(r.max, RAMPA_RIQ.length).forEach(function (t) {
      var d = document.createElement('div'), sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = RAMPA_RIQ[t.b];
      d.appendChild(sw); d.appendChild(document.createTextNode(N.textoTramo(t))); div.appendChild(d);
    });
    ley.appendChild(div);
    var t = document.createElement('div'); t.className = 'nota'; t.textContent = 'Máximo: ' + r.max + ' plantas en una celda de 1 km.'; ley.appendChild(t);
  }
  $('chkRiq').onchange = actualizarRiqueza;
  if (FAMILIAS) {
    var sf = $('selFam');
    var o = document.createElement('option'); o.value = '-2'; o.textContent = 'Todas'; sf.appendChild(o);
    FAMILIAS.lista.forEach(function (f, i) { var q = document.createElement('option'); q.value = String(i); q.textContent = f; sf.appendChild(q); });
    sf.onchange = function () { famSel = parseInt(this.value, 10); actualizarRiqueza(); };
  }

  // ---------- API para pruebas ----------
  // Embebida: mostrar u ocultar todo lo que la flora dibuja en el mapa hídrico (las plantas elegidas se conservan).
  function activar(on) {
    activa = !!on;
    if (!activa) { setModo(null); cerrarFicha(); if (popupFlora) map.closePopup(popupFlora); }   // solo el popup propio, no los del hídrico
    panesFlora.forEach(function (pn) { pn.style.display = activa ? '' : 'none'; });
    if (activa) capaConsulta.addTo(map); else map.removeLayer(capaConsulta);
    refrescar();
  }
  window.FLORA = {
    activar: activar, activa: function () { return activa; },
    anadir: anadir, quitar: quitar, consultaPunto: consultaPunto, consultaMunicipio: consultaMunicipio, consultaPoligono: consultaPoligono,
    csv: function () { return consulta ? csvConsulta() : null; },
    setCoinc: function (m) { ROOT.querySelector('input[name=modo][value=' + m + ']').checked = true; refrescar(); return ultimoCoinc; },
    setRiqueza: function (on, fam) {
      $('chkRiq').checked = on;
      if (FAMILIAS) { famSel = fam === undefined || fam === null ? -2 : FAMILIAS.lista.indexOf(fam); $('selFam').value = String(famSel); }
      actualizarRiqueza(); return ultimaRiq;
    },
    ultimaConsulta: function () { return consulta ? { titulo: consulta.titulo, nota: consulta.nota, n: consulta.filas.length } : null; },
    msg: function () { return $('msg').hidden ? '' : $('msg').textContent; },
    leyRiq: function () { return Array.prototype.map.call(ROOT.querySelectorAll('#leyriq .ley div'), function (d) { return d.textContent; }); },
    estado: function () { return { sel: sel.map(function (s) { return { k: s.k, color: s.color, visible: s.visible, feats: s.capa ? s.capa.getLayers().length : 0, error: s.error }; }),
                                    nPlantas: plantas.length, nCeldas: NC, hayFamilias: !!FAMILIAS, nFamilias: FAMILIAS ? FAMILIAS.lista.length : 0 }; },
    buscar: function (q) { return buscarMixto(q, 12).map(function (i) { return plantas[i].nombre; }); },
    sugerencias: function () { return Array.prototype.map.call(ROOT.querySelectorAll('#sug li'), function (l) { return l.innerText; }); },
    celdaLL: function (a, b) { return rej.celdaLL(a, b); },
    abrirFicha: abrirFicha, cerrarFicha: cerrarFicha,
    candidatosClic: function (k) {      // para pruebas: un punto de pantalla DENTRO de cada trozo de la capa de k
      var q = sel.filter(function (x) { return x.k === k; })[0]; if (!q || !q.capa) return [];
      var out = [];
      q.capa.getLayers().forEach(function (l) {
        var b = l.getBounds(), n = 24, hecho = false;
        for (var i = 1; i < n && !hecho; i++) for (var j = 1; j < n && !hecho; j++) {
          var ll = L.latLng(b.getSouth() + (b.getNorth() - b.getSouth()) * i / n, b.getWest() + (b.getEast() - b.getWest()) * j / n);
          if (l._containsPoint && l._containsPoint(map.latLngToLayerPoint(ll))) { var c = map.latLngToContainerPoint(ll); out.push([Math.round(c.x), Math.round(c.y)]); hecho = true; }
        }
      });
      return out;
    },
    pantalla: function (lat, lng) { var c = map.latLngToContainerPoint([lat, lng]); return [Math.round(c.x), Math.round(c.y)]; },
    popupElegir: function () { var d = document.querySelector('.pelegir'); return d ? d.innerText : null; },
    centrarEn: function (k) { var q = sel.filter(function (x) { return x.k === k; })[0]; if (q && q.capa) map.fitBounds(q.capa.getBounds()); },
    ficha: function () { var f = $('ficha'); return f.hidden ? null : { k: fichaK, texto: $('fichaCuerpo').innerText, prot: !!f.querySelector('.fprot'),
      cursivaLatin: !!f.querySelector('#fichaNombre i, .flatin i'), foto: !!f.querySelector('.ffoto img'), enlaces: f.querySelectorAll('a').length }; }
  };
  refrescar();
  if (EMB) activar(false);
  if (!EMB && PARAMS.has('ficha') && porClave[PARAMS.get('ficha')]) { anadir(PARAMS.get('ficha')); abrirFicha(PARAMS.get('ficha')); }   // enlace directo: index.html?ficha=<gbif_clave>
})();
