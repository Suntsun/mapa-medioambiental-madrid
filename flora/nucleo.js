/* Funciones puras del mapa de la fase 6 (sin DOM): proyección UTM 30N (ETRS89), rejilla de 1 km, bitsets,
   búsqueda y CSV. Se prueban con node (scripts/tests/test_fase6.py). */
(function (raiz) {
  'use strict';
  // GRS80 / UTM huso 30 (lon0 = -3 grados), serie de Kruger.
  var A = 6378137, F = 1 / 298.257222101, K0 = 0.9996, FE = 500000, LON0 = -3 * Math.PI / 180;
  var N = F / (2 - F), n2 = N * N, n3 = n2 * N, n4 = n3 * N;
  var AA = A / (1 + N) * (1 + n2 / 4 + n4 / 64);
  var ALF = [N / 2 - 2 * n2 / 3 + 5 * n3 / 16, 13 * n2 / 48 - 3 * n3 / 5, 61 * n3 / 240];
  var BET = [N / 2 - 2 * n2 / 3 + 37 * n3 / 96, n2 / 48 + n3 / 15, 17 * n3 / 480];
  var DEL = [2 * N - 2 * n2 / 3 - 2 * n3, 7 * n2 / 3 - 8 * n3 / 5, 56 * n3 / 15];
  var E2 = F * (2 - F), E = Math.sqrt(E2);

  function llToUtm(lat, lon) {
    var phi = lat * Math.PI / 180, lam = lon * Math.PI / 180 - LON0;
    var t = Math.sinh(Math.atanh(Math.sin(phi)) - E * Math.atanh(E * Math.sin(phi)));
    var xi = Math.atan2(t, Math.cos(lam)), eta = Math.atanh(Math.sin(lam) / Math.sqrt(1 + t * t));
    var x = eta, y = xi;
    for (var j = 1; j <= 3; j++) {
      x += ALF[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
      y += ALF[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    }
    return [FE + K0 * AA * x, K0 * AA * y];
  }
  function utmToLl(x, y) {
    var eta = (x - FE) / (K0 * AA), xi = y / (K0 * AA);
    var xi2 = xi, eta2 = eta;
    for (var j = 1; j <= 3; j++) {
      xi2 -= BET[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
      eta2 -= BET[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
    }
    var chi = Math.asin(Math.sin(xi2) / Math.cosh(eta2));
    var phi = chi;
    for (var j2 = 1; j2 <= 3; j2++) phi += DEL[j2 - 1] * Math.sin(2 * j2 * chi);
    var lam = Math.atan2(Math.sinh(eta2), Math.cos(xi2));
    return [phi * 180 / Math.PI, (lam + LON0) * 180 / Math.PI];
  }

  function b64(s) {
    var bin = (typeof atob === 'function') ? atob(s) : Buffer.from(s, 'base64').toString('binary');
    var u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function bit(b, i) { return (b[i >> 3] >> (i & 7)) & 1; }

  // Rejilla: celdas compactas en orden fila a fila (igual que 06_web.py).
  function Rejilla(g) {
    this.g = g; this.n = g.n;
    this.mapa = new Int32Array(g.nx * g.ny).fill(-1);
    this.cx = new Int32Array(g.n); this.cy = new Int32Array(g.n);
    var c = 0;
    for (var f = 0; f < g.filas.length; f++) {
      var iy = g.filas[f][0], r = g.filas[f][1];
      for (var k = 0; k < r.length; k += 2)
        for (var i = 0; i < r[k + 1]; i++) {
          var ix = r[k] + i; this.mapa[iy * g.nx + ix] = c; this.cx[c] = ix; this.cy[c] = iy; c++;
        }
    }
    if (c !== g.n) throw new Error('rejilla incoherente: ' + c + ' != ' + g.n);
  }
  Rejilla.prototype.celdaXY = function (x, y) {
    var g = this.g, ix = Math.floor((x - g.x0) / g.lado), iy = Math.floor((y - g.y0) / g.lado);
    if (ix < 0 || iy < 0 || ix >= g.nx || iy >= g.ny) return -1;
    return this.mapa[iy * g.nx + ix];
  };
  Rejilla.prototype.celdaLL = function (lat, lon) { var p = llToUtm(lat, lon); return this.celdaXY(p[0], p[1]); };
  Rejilla.prototype.esquinasXY = function (i) {
    var g = this.g, x = g.x0 + this.cx[i] * g.lado, y = g.y0 + this.cy[i] * g.lado;
    return [[x, y], [x + g.lado, y], [x + g.lado, y + g.lado], [x, y + g.lado]];
  };
  // Celdas que toca un polígono dado en UTM [[x,y],...] (toque o solape, aunque sea parcial).
  Rejilla.prototype.celdasPoligono = function (poly) {
    var g = this.g, minx = 1e18, maxx = -1e18, miny = 1e18, maxy = -1e18, i;
    for (i = 0; i < poly.length; i++) {
      minx = Math.min(minx, poly[i][0]); maxx = Math.max(maxx, poly[i][0]);
      miny = Math.min(miny, poly[i][1]); maxy = Math.max(maxy, poly[i][1]);
    }
    var ix0 = Math.max(0, Math.floor((minx - g.x0) / g.lado)), ix1 = Math.min(g.nx - 1, Math.floor((maxx - g.x0) / g.lado));
    var iy0 = Math.max(0, Math.floor((miny - g.y0) / g.lado)), iy1 = Math.min(g.ny - 1, Math.floor((maxy - g.y0) / g.lado));
    var res = [];
    for (var iy = iy0; iy <= iy1; iy++) for (var ix = ix0; ix <= ix1; ix++) {
      var c = this.mapa[iy * g.nx + ix];
      if (c < 0) continue;
      var x = g.x0 + ix * g.lado, y = g.y0 + iy * g.lado;
      if (polyCaja(poly, x, y, x + g.lado, y + g.lado)) res.push(c);
    }
    return res;
  };

  function puntoEnPoly(px, py, poly) {
    var d = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) d = !d;
    }
    return d;
  }
  function segCaja(ax, ay, bx, by, x0, y0, x1, y1) { // Liang-Barsky
    var t0 = 0, t1 = 1, dx = bx - ax, dy = by - ay, p = [-dx, dx, -dy, dy], q = [ax - x0, x1 - ax, ay - y0, y1 - ay];
    for (var i = 0; i < 4; i++) {
      if (p[i] === 0) { if (q[i] < 0) return false; }
      else { var r = q[i] / p[i]; if (p[i] < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } }
    }
    return true;
  }
  function polyCaja(poly, x0, y0, x1, y1) {
    var i;
    if (puntoEnPoly((x0 + x1) / 2, (y0 + y1) / 2, poly)) return true;
    for (i = 0; i < poly.length; i++) {
      var a = poly[i], b = poly[(i + 1) % poly.length];
      if (segCaja(a[0], a[1], b[0], b[1], x0, y0, x1, y1)) return true;
    }
    return false;
  }

  function normaliza(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }

  // Busca por fragmento de cualquier parte del nombre (género, epíteto, subespecie...). Devuelve índices.
  function buscar(norm, q, max) {
    q = normaliza(q);
    if (!q) return [];
    var pal = q.split(' '), pri = [], sec = [], ter = [];
    for (var i = 0; i < norm.length; i++) {
      var s = norm[i], ok = true;
      for (var p = 0; p < pal.length; p++) if (s.indexOf(pal[p]) < 0) { ok = false; break; }
      if (!ok) continue;
      if (s.indexOf(q) === 0) pri.push(i);
      else if (s.indexOf(' ' + pal[0]) >= 0) sec.push(i);
      else ter.push(i);
    }
    return pri.concat(sec, ter).slice(0, max);
  }

  // CSV para Excel en español: separador «;», decimales con coma (los pone quien llama), BOM lo añade la página.
  // Un texto que empieza por = + - @ tab o CR se neutraliza con una comilla simple (inyección de fórmulas).
  function csvCampo(v) {
    v = String(v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
    return /[";\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function aCSV(cabeza, filas) {
    return [cabeza].concat(filas).map(function (f) { return f.map(csvCampo).join(';'); }).join('\r\n') + '\r\n';
  }

  // Rampa de color por tramos: el color de un valor v (1..max) y los rangos de la leyenda salen de las mismas cuentas.
  function binDe(v, max, nb) { return Math.min(nb - 1, Math.floor((v - 1) / Math.max(1, max) * nb)); }
  function tramos(max, nb) {
    var r = [];
    for (var b = 0; b < nb; b++) {
      var lo = Math.ceil(b * max / nb) + 1, hi = Math.ceil((b + 1) * max / nb);
      if (b === nb - 1) hi = max;
      if (hi >= lo) r.push({ b: b, lo: lo, hi: hi });
    }
    return r;
  }
  function textoTramo(t) { return t.lo === t.hi ? (t.lo === 1 ? '1 planta' : t.lo + ' plantas') : t.lo + ' a ' + t.hi + ' plantas'; }

  // Punto (lat, lon) dentro de un Polygon/MultiPolygon GeoJSON (coordenadas [lon, lat]).
  function puntoEnGeom(g, lat, lon) {
    var polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    for (var i = 0; i < polys.length; i++) {
      var anillos = polys[i];
      if (!puntoEnPoly(lon, lat, anillos[0])) continue;
      var hueco = false;
      for (var h = 1; h < anillos.length; h++) if (puntoEnPoly(lon, lat, anillos[h])) { hueco = true; break; }
      if (!hueco) return true;
    }
    return false;
  }

  var API = { llToUtm: llToUtm, utmToLl: utmToLl, b64: b64, bit: bit, Rejilla: Rejilla, normaliza: normaliza,
              buscar: buscar, aCSV: aCSV, binDe: binDe, tramos: tramos, textoTramo: textoTramo, puntoEnGeom: puntoEnGeom, puntoEnPoly: puntoEnPoly, polyCaja: polyCaja };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.NUCLEO = API;
})(typeof window !== 'undefined' ? window : this);
