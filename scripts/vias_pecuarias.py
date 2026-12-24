#!/usr/bin/env python3
"""
Genera las capas de vías pecuarias del mapa.

  data/vias_pecuarias.geojson  Red completa de vías pecuarias de la Comunidad de
                               Madrid (IDEM, CC BY 4.0), geometría simplificada.
  data/canadas_reales.geojson  Las 4 cañadas reales que atraviesan la Comunidad y
                               su prolongación (~35 km) por las provincias vecinas.

Fuente de las cañadas: Red General de Vías Pecuarias (RGVP), Banco de Datos de la
Naturaleza, MITECO (edición 2024). Cada tramo de la Red Nacional lleva el código
de su cañada (`id_cañada`): 3 Leonesa (Oriental), 5 Segoviana, 6 Galiana,
8 Soriana (Oriental). Se usan los tramos de la Red Nacional (`cd_rnvp` >= 1)
con esos códigos, más:
  - el Ramal de la Leonesa Oriental (El Espinar – Villanueva de Perales), que en
    la RGVP figura con nombre pero sin código de cañada;
  - el tramo urbano de la Galiana en Coslada, Madrid y Rivas-Vaciamadrid,
    desafectado por la Ley 2/2011 y ausente de la RGVP, tomado de
    OpenStreetMap (relación 122619, ODbL).
  - el eje central de los polígonos IDEM de la Leonesa y la Segoviana, solo
    para cerrar huecos cortos (≤ HUECO_MAX_KM) entre tramos de la RGVP.
Limpieza: cada cañada se reduce a un único recorrido entre sus extremos (y otro
para el ramal de la Leonesa): sin duplicados, líneas paralelas ni ramas; los
huecos sin fuente se ven como huecos. Se descartan piezas exteriores sueltas.
No se inventa trazado: los huecos que no cubren estas fuentes quedan abiertos
(p. ej. la Segoviana bajo el embalse de Valmayor).

Uso:  python3 scripts/vias_pecuarias.py
Requiere shapely y pyproj. Variable opcional CACHE_DIR para reutilizar descargas.
"""
import heapq
import io
import json
import math
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import zipfile
from collections import defaultdict

from pyproj import Transformer
from shapely import transform as transformar
from shapely.geometry import shape, mapping, box, LineString, MultiLineString, MultiPoint, Point
from shapely.ops import unary_union, linemerge, nearest_points, voronoi_diagram
from shapely.strtree import STRtree
from shapely.validation import make_valid

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(RAIZ, 'data')
CACHE = os.environ.get('CACHE_DIR')
UA = {'User-Agent': 'mapa-medioambiental-madrid/1.0 (github.com/Suntsun/mapa-medioambiental-madrid)'}

WFS_VP = ('https://idem.comunidad.madrid/geoidem/Zonas/ows?service=WFS&version=2.0.0'
          '&request=GetFeature&typeNames=Zonas:IDEM_MA_VIAS_PECUARIAS'
          '&outputFormat=application/json&srsName=EPSG:4326')
RGVP_ZIP = ('https://www.miteco.gob.es/content/dam/miteco/es/biodiversidad/servicios/'
            'banco-datos-naturaleza/vias-pecuarias/RGVP_Geojson.zip')
OVERPASS = 'https://overpass-api.de/api/interpreter'

NOMBRES = {1: 'Cañada Real Leonesa Oriental', 2: 'Cañada Real Segoviana',
           3: 'Cañada Real Galiana', 4: 'Cañada Real Soriana Oriental'}
# id_cañada (RGVP) -> número en la leyenda
ID_CANADA = {3: 1, 5: 2, 6: 3, 8: 4}
# Ramal de la Leonesa Oriental: tramos sin código de cañada, por nombre, en
# Madrid, Segovia y Ávila, al este del eje principal.
RAMAL_LEONESA = re.compile(r'^(CAÑADA REAL LEONESA( \(SEGOVIA\))?|CR LEONESA|'
                           r'CAÑADA LEONESA|CORDEL CAÑADA LEONESA)$')
RAMAL_PROVINCIAS = {5, 28, 40}
RAMAL_LON_MIN = -4.25
RAMAL_LAT_MAX = 40.80   # el ramal arranca en El Espinar; al norte son otras vías
# Tramo urbano de la Galiana que falta en la RGVP (Ley 2/2011)
OSM_GALIANA = 122619
MUNIS_GALIANA_OSM = {'Coslada', 'Madrid', 'Rivas-Vaciamadrid', 'San Fernando de Henares'}
# Estado de uso de la Galiana: el tramo urbano sigue en uso en algunos tramos
# (corrección del mando, 18-12-2026) y se dibuja como el resto; el tramo sur
# está clasificado pero sin tránsito ganadero.
MUNIS_SIN_USO = {'Getafe', 'Pinto', 'Torrejón de Velasco'}
# Polígonos IDEM (ancho real) de cada cañada: su eje central cierra los huecos
# cortos de la RGVP. Los polígonos no se dibujan.
RELLENO_IDEM = [(1, re.compile(r'^Cañada Real Leonesa$'), None),
                (2, re.compile(r'^Cañada Real Segoviana( o de las Merinas)?$'), None)]
# Cañadas que se prolongan fuera de la Comunidad (las pedidas: 1, 3 y 4);
# la Segoviana se recorta al límite.
SE_EXTIENDEN = {1, 3, 4}
# En Segovia la RGVP da el mismo código (3) a tramos de la Leonesa Occidental.
EXCLUIR_NOMBRE = re.compile(r'OCCIDENTAL')
# Prolongación fuera de la Comunidad (grados; ~0,35° ≈ 35 km)
MARGEN_EXTERIOR = 0.35
# El tronco de la Leonesa Oriental (por Ávila) se alarga hacia el norte hasta
# la misma altura a la que arranca su ramal en El Espinar (orden del mando).
TRONCO_LEONESA_LAT_MAX = 40.80
# Huecos entre tramos de un recorrido que se cierran con el eje central del
# polígono IDEM de la misma cañada (nunca con rectos). Hueco mayor: se deja.
HUECO_MAX_KM = 3.0
TOLERANCIA_EXTREMO_KM = 0.08
# Respaldo: polígonos IDEM con otro nombre que están sobre la propia cañada
# (descansaderos y nombre local del tramo). Lista blanca: nunca otras vías.
RESPALDO_IDEM = re.compile(r'^(Descansadero\b.*|Cañada Real de Velayos)$')
FRANJA_TRONCO = (-4.6, 40.60, -4.3, 40.80)


def descargar(url, data=None, intentos=4, binario=False):
    espera = 15
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, data=data, headers=UA)
            with urllib.request.urlopen(req, timeout=600) as r:
                cuerpo = r.read()
            return cuerpo if binario else json.loads(cuerpo)
        except Exception as e:  # servidores saturados devuelven 429/50x o HTML
            print(f'  intento {i + 1} fallido: {e}', file=sys.stderr)
            time.sleep(espera)
            espera *= 2
    sys.exit(f'No se pudo descargar {url}')


def con_cache(nombre, obtener):
    ruta = os.path.join(CACHE, nombre) if CACHE else None
    if ruta and os.path.exists(ruta):
        return json.load(open(ruta, encoding='utf-8'))
    d = obtener()
    if ruta:
        json.dump(d, open(ruta, 'w', encoding='utf-8'))
    return d


def redondear(geom, nd=5):
    def r(c):
        if isinstance(c[0], (int, float)):
            return [round(c[0], nd), round(c[1], nd)]
        return [r(x) for x in c]
    g = mapping(geom)
    return {'type': g['type'], 'coordinates': r(g['coordinates'])}


def municipios():
    d = json.load(open(os.path.join(DATA, 'municipios.geojson'), encoding='utf-8'))
    return [(f['properties']['DS_NOMBRE'], make_valid(shape(f['geometry'])).buffer(0))
            for f in d['features']]


def idem():
    print('IDEM: descargando vías pecuarias…')
    return con_cache('idem_vp.json', lambda: descargar(WFS_VP))['features']


# Anchura máxima legal (Ley 3/1995 y Ley 8/1998 de la Comunidad de Madrid):
# cañada 75 m, cordel 37,5 m, vereda 20 m; la colada es más estrecha que la vereda.
ANCHURA_MAX = {'Cañada': 75, 'Cordel': 37.5, 'Vereda': 21, 'Colada': 21}
TIPOS_LINEALES = set(ANCHURA_MAX)


def anchura(p):
    """Anchura media aproximada = área / longitud (IDEM). Solo en vías
    lineales: en descansaderos y abrevaderos no significa nada. Si supera el
    máximo legal del tipo, el área y la longitud no casan: se omite."""
    if p.get('DS_TIPO') not in TIPOS_LINEALES or not p.get('NM_LONG') or not p.get('NM_AREA'):
        return None
    a = p['NM_AREA'] / p['NM_LONG']
    return round(a) if a <= ANCHURA_MAX[p['DS_TIPO']] else None


def red_completa(feats):
    salida = []
    for f in feats:
        p = f['properties']
        g = make_valid(shape(f['geometry'])).simplify(0.00008, preserve_topology=True)
        if g.is_empty:
            continue
        salida.append({'type': 'Feature', 'geometry': redondear(g),
                       'properties': {'nombre': p.get('DS_NOMBRE'),
                                      'tipo': nombre_propio(p.get('DS_TIPO') or '') or None,
                                      'municipio': nombre_propio(p.get('DS_MUNI') or '') or None,
                                      'longitud_m': round(p['NM_LONG']) if p.get('NM_LONG') else None,
                                      'anchura_m': anchura(p)}})
    print(f'  {len(salida)} tramos')
    return {'type': 'FeatureCollection', 'features': salida}


TIPOS_VP = {'CA': 'Cañada', 'COR': 'Cordel', 'VE': 'Vereda', 'CO': 'Colada',
            'LA': 'Descansadero / abrevadero', 'OV': 'Otra vía'}
# cd_est_vp y cd_rnvp de la RGVP (claves cotejadas con el shapefile RGVP2024,
# que trae el texto: 2 Clasificada, 3 Deslindada, 4 Amojonada, 0 sin armonizar)
ESTADOS_VP = {'2': 'Clasificada', '3': 'Deslindada', '4': 'Amojonada'}
RNVP = {1: 'Sí', 2: 'En parte'}
MINUSCULAS = {'De', 'Del', 'La', 'Las', 'Los', 'El', 'Y', 'A', 'O', 'En', 'Al'}


def nombre_propio(t):
    pal = t.strip().title().split()
    return ' '.join(w.lower() if i and w in MINUSCULAS else w for i, w in enumerate(pal))


def red_rgvp():
    """Red completa de vías pecuarias de la Comunidad como líneas (ejes) de la
    RGVP del MITECO, con su tipo (cañada, cordel, vereda, colada, descansadero
    o abrevadero, otra vía) y su municipio."""
    d = json.load(open(os.path.join(DATA, 'municipios.geojson'), encoding='utf-8'))
    por_ine = {f['properties']['CD_INE']: f['properties']['DS_NOMBRE'] for f in d['features']}
    geoms = [(f['properties']['DS_NOMBRE'], shape(f['geometry'])) for f in d['features']]
    a_wgs84 = Transformer.from_crs(25830, 4326, always_xy=True)

    def proyectar(g):
        def f(xy):
            lon, lat = a_wgs84.transform(xy[:, 0], xy[:, 1])
            xy[:, 0], xy[:, 1] = lon, lat
            return xy
        return transformar(g, f)

    salida = []
    for f in rgvp():
        p = f['properties']
        if int(p.get('PRO_INE') or 0) != 28 or not f.get('geometry'):
            continue
        g = proyectar(shape(f['geometry'])).simplify(0.00003)
        if g.is_empty:
            continue
        muni = por_ine.get(p.get('Codigo_INE'))
        if muni is None:   # código INE erróneo en la fuente: por posición
            c = g.representative_point()
            muni = next((n for n, mg in geoms if mg.contains(c)), None)
        salida.append({'type': 'Feature', 'geometry': redondear(g),
                       'properties': {'nombre': nombre_propio(p.get('nb_via') or ''),
                                      'tipo': TIPOS_VP.get(p.get('cd_tipo_vp'), 'Otra vía'),
                                      'municipio': muni, 'fuente': 'RGVP (MITECO)',
                                      'estado': ESTADOS_VP.get(str(p.get('cd_est_vp'))),
                                      'red_nacional': RNVP.get(int(p.get('cd_rnvp') or 0)),
                                      'longitud_m': round(p['nm_long']) if p.get('nm_long') else None}})
    print(f'  RGVP: {len(salida)} vías pecuarias (líneas)')
    return {'type': 'FeatureCollection', 'features': salida}


OSM_VP_Q = """[out:json][timeout:300];
area["ISO3166-2"="ES-MD"][admin_level=4]->.cm;
(
  way(area.cm)["name"~"^(Cañada|Cordel|Vereda|Colada|Descansadero|Abrevadero|Senda Galiana|Camino.*Cañada)",i];
  way(area.cm)["route"="transhumance"];
  relation(area.cm)["route"="transhumance"];
  way(area.cm)["designation"~"pecuaria|cañada|cordel|vereda|colada",i];
);
out tags geom;"""


def vias_osm_confirmadas(red, superficie, munis):
    """Vías pecuarias de OpenStreetMap que faltan en la RGVP y que coinciden
    con la superficie oficial de la IDEM (≥60 % del trazado a menos de 20 m).
    Las que solo están en OSM se descartan (pueden ser calles o caminos que
    solo conservan el nombre)."""
    print('Overpass: descargando vías pecuarias de OpenStreetMap…')
    d = con_cache('osm_vp.json', lambda: descargar(
        OVERPASS, data=urllib.parse.urlencode({'data': OSM_VP_Q}).encode()))
    lineas_rg = [shape(f['geometry']) for f in red['features']]
    sup = [make_valid(shape(f['geometry'])) for f in superficie['features']]
    t_rg, t_sup = STRtree(lineas_rg), STRtree(sup)
    d_rg, d_sup = 60 / 95000, 20 / 95000

    def cerca(arbol, geoms, p, dist):
        return any(geoms[i].distance(p) < dist for i in arbol.query(p.buffer(dist)))

    cam = unary_union([g for _, g in munis])
    vias = {}
    for e in d['elements']:
        if e['type'] == 'way' and len(e.get('geometry', [])) > 1:
            vias[e['id']] = (e.get('tags', {}).get('name', ''), e['geometry'])
        elif e['type'] == 'relation':
            for m in e.get('members', []):
                if m['type'] == 'way' and len(m.get('geometry', [])) > 1 and m['ref'] not in vias:
                    vias[m['ref']] = (e.get('tags', {}).get('name', ''), m['geometry'])
    salida = []
    for wid, (nombre, geo) in vias.items():
        l = LineString([(p['lon'], p['lat']) for p in geo]).intersection(cam)
        if l.geom_type != 'LineString':   # recorte a la Comunidad
            l = max(lineas_de(l), key=lambda x: x.length, default=None)
            if l is None:
                continue
        km = l.length * 95
        if km < 0.05:
            continue
        n = max(2, int(km / 0.025))
        pts = [l.interpolate(i / n, normalized=True) for i in range(n + 1)]
        if sum(cerca(t_rg, lineas_rg, p, d_rg) for p in pts) / len(pts) >= 0.3:
            continue          # ya está en la RGVP
        if sum(cerca(t_sup, sup, p, d_sup) for p in pts) / len(pts) < 0.6:
            continue          # solo en OSM: se descarta
        c = l.representative_point()
        muni = next((nm for nm, g in munis if g.contains(c)), None)
        if muni is None:
            continue
        # el tipo lo da la primera palabra («Vereda de la Cañada…» es vereda)
        primera = (nombre.lower().split() or [''])[0]
        tipo = next((v for k, v in (('cañada', 'Cañada'), ('cordel', 'Cordel'), ('vereda', 'Vereda'),
                                    ('colada', 'Colada'), ('descansadero', 'Descansadero / abrevadero'),
                                    ('abrevadero', 'Descansadero / abrevadero'))
                     if primera.startswith(k)), 'Otra vía')
        salida.append({'type': 'Feature', 'geometry': redondear(l.simplify(0.00003)),
                       'properties': {'nombre': nombre, 'tipo': tipo, 'municipio': muni,
                                      'fuente': f'OpenStreetMap (vía {wid})'}})
    print(f'  OSM: {len(salida)} tramos que faltan en la RGVP y coinciden con la superficie IDEM')
    return salida


def rgvp():
    def obtener():
        print('MITECO: descargando RGVP (~44 MB)…')
        z = zipfile.ZipFile(io.BytesIO(descargar(RGVP_ZIP, binario=True)))
        nombre = next(n for n in z.namelist() if n.lower().endswith('.geojson'))
        return json.loads(z.read(nombre))
    return con_cache('rgvp.json', obtener)['features']


def galiana_urbana_osm(zona):
    q = f'[out:json][timeout:180];relation(id:{OSM_GALIANA});out geom;'
    print('Overpass: descargando tramo urbano de la Galiana…')
    d = con_cache('osm_galiana.json',
                  lambda: descargar(OVERPASS, data=urllib.parse.urlencode({'data': q}).encode()))
    lineas = []
    for m in d['elements'][0]['members']:
        if m['type'] != 'way' or 'geometry' not in m or len(m['geometry']) < 2:
            continue
        ls = LineString([(p['lon'], p['lat']) for p in m['geometry']]).intersection(zona)
        lineas.extend(lineas_de(ls))
    return lineas


class SinOrden(list):
    """Tramos sin orden de recorrido (ruta sin unir): no se cierran huecos."""


def ruta(lineas, clave, ajuste_km=0.15, puente_max_km=15):
    """Recorrido único de una cañada entre sus dos extremos (máximo y mínimo de
    `clave`): sin duplicados, sin líneas paralelas y sin ramas o brazos.
      - Grafo con los vértices de todos los tramos; las puntas sueltas se unen
        al vértice más cercano de otro tramo a menos de `ajuste_km` (tolerancia
        topológica entre fuentes).
      - Para poder recorrer un hueco de los datos se admiten saltos virtuales
        de hasta `puente_max_km`, muy penalizados. Esos saltos NO se dibujan:
        el hueco sigue viéndose como hueco; no se inventa trazado.
    Devuelve la lista de tramos reales (LineString) del recorrido."""
    def nodo(c):
        return (round(c[0], 5), round(c[1], 5))
    ady = defaultdict(dict)       # ady[u][v] = (coste, virtual)
    for l in lineas:
        cs = [nodo(c) for c in l.coords]
        for a, b in zip(cs, cs[1:]):
            if a != b:
                ady[a][b] = ady[b][a] = (km_entre(a, b), False)
    nodos = list(ady)
    if not nodos:
        return []
    puntas = [v for v in nodos if len(ady[v]) == 1]
    for p in puntas:
        for v in nodos:
            if v != p and v not in ady[p] and km_entre(p, v) <= ajuste_km:
                ady[p][v] = ady[v][p] = (km_entre(p, v), False)
    comp, n = {}, 0
    for v in nodos:
        if v in comp:
            continue
        pila, comp[v] = [v], n
        while pila:
            u = pila.pop()
            for w in ady[u]:
                if w not in comp:
                    comp[w] = n
                    pila.append(w)
        n += 1
    # salto virtual entre cada par de piezas, por sus dos vértices más cercanos
    por_comp = defaultdict(list)
    for v in nodos:
        por_comp[comp[v]].append(v)
    multis = {c: MultiPoint(vs) for c, vs in por_comp.items()}
    cs = list(multis)
    for i, ci in enumerate(cs):
        for cj in cs[i + 1:]:
            pa, pb = nearest_points(multis[ci], multis[cj])
            u, v = nodo((pa.x, pa.y)), nodo((pb.x, pb.y))
            d = km_entre(u, v)
            if d <= puente_max_km and u in ady and v in ady:
                ady[u][v] = ady[v][u] = (d * 3 + 1, True)
    origen, destino = max(nodos, key=clave), min(nodos, key=clave)
    dist, prev, cola = {origen: 0.0}, {}, [(0.0, origen)]
    while cola:
        d, u = heapq.heappop(cola)
        if u == destino:
            break
        if d > dist[u]:
            continue
        for w, (c, _) in ady[u].items():
            if d + c < dist.get(w, 1e18):
                dist[w], prev[w] = d + c, u
                heapq.heappush(cola, (d + c, w))
    if destino not in dist:
        print('  aviso: recorrido sin unir; se dibujan los tramos sueltos', file=sys.stderr)
        return SinOrden(lineas_de(linemerge(unary_union(lineas))))
    camino = [destino]
    while camino[-1] != origen:
        camino.append(prev[camino[-1]])
    camino.reverse()
    tramos, actual = [], [camino[0]]
    for a, b in zip(camino, camino[1:]):
        if ady[a][b][1]:            # salto virtual: cortar, no dibujar
            if len(actual) > 1:
                tramos.append(LineString(actual))
            actual = [b]
        else:
            actual.append(b)
    if len(actual) > 1:
        tramos.append(LineString(actual))
    return [t for t in tramos if t.length * 95 >= 0.2]


def conectadas_a_madrid(espinas, cam, toque_km=0.3):
    """Conserva los ejes que tocan la Comunidad y, por contagio, los que se
    unen a ellos a menos de `toque_km`. Descarta piezas exteriores sueltas."""
    borde = cam.buffer(0.002)
    dentro = [e for e in espinas if e.intersects(borde)]
    resto = [e for e in espinas if not e.intersects(borde)]
    cambiado = True
    while cambiado:
        cambiado = False
        for e in list(resto):
            if any(e.distance(k) * 95 <= toque_km for k in dentro):
                dentro.append(e)
                resto.remove(e)
                cambiado = True
    return dentro


def eje_medial(poli, a, b):
    """Eje central de `poli` entre los puntos a y b (lon, lat): aproximación
    del eje medio con un diagrama de Voronoi del contorno densificado; solo
    aristas interiores al polígono. None si a y b no caen en la misma pieza."""
    tol = TOLERANCIA_EXTREMO_KM / 95
    pieza = next((x for x in getattr(poli, 'geoms', [poli])
                  if x.distance(Point(a)) <= tol and x.distance(Point(b)) <= tol), None)
    if pieza is None:
        return None
    paso = 0.00008
    pts = []
    for anillo in [pieza.exterior, *pieza.interiors]:
        n = max(int(anillo.length / paso), 8)
        pts += [anillo.interpolate(i / n, normalized=True) for i in range(n)]
    dentro = pieza.buffer(1e-7)
    ady = defaultdict(dict)
    for e in voronoi_diagram(MultiPoint(pts), edges=True).geoms:
        for l in lineas_de(e):
            if not dentro.contains(l):
                continue
            u, v = (round(l.coords[0][0], 7), round(l.coords[0][1], 7)), (round(l.coords[-1][0], 7), round(l.coords[-1][1], 7))
            if u != v:
                ady[u][v] = ady[v][u] = km_entre(u, v)
    if not ady:
        return None
    nodos = list(ady)
    ini = min(nodos, key=lambda v: km_entre(v, a))
    fin = min(nodos, key=lambda v: km_entre(v, b))
    dist, prev, cola = {ini: 0.0}, {}, [(0.0, ini)]
    while cola:
        d, u = heapq.heappop(cola)
        if u == fin:
            break
        if d > dist[u]:
            continue
        for w, c in ady[u].items():
            if d + c < dist.get(w, 1e18):
                dist[w], prev[w] = d + c, u
                heapq.heappush(cola, (d + c, w))
    if fin not in dist:
        return None
    camino = [fin]
    while camino[-1] != ini:
        camino.append(prev[camino[-1]])
    camino.reverse()
    return LineString([a, *camino, b])


def sin_espigas(cs, max_km=0.025):
    """Quita los picos de ida y vuelta (giro > 150° con un lado de menos de
    `max_km`) que deja el empalme entre el tramo y el eje del polígono."""
    cs = list(cs)
    cambiado = True
    while cambiado and len(cs) > 2:
        cambiado = False
        for k in range(1, len(cs) - 1):
            a, b, c = cs[k - 1], cs[k], cs[k + 1]
            u = ((b[0] - a[0]) * 84.7, (b[1] - a[1]) * 111.2)
            v = ((c[0] - b[0]) * 84.7, (c[1] - b[1]) * 111.2)
            nu, nv = math.hypot(*u), math.hypot(*v)
            if nu == 0 or nv == 0:
                del cs[k]
                cambiado = True
                break
            coseno = (u[0] * v[0] + u[1] * v[1]) / (nu * nv)
            if coseno < -0.866 and min(nu, nv) < max_km:
                del cs[k]
                cambiado = True
                break
    return cs


def cerrar_huecos(tramos, polis, todos=()):
    """Une tramos consecutivos de un recorrido por el eje del polígono IDEM de
    la cañada que cubre el hueco. Si no hay, prueba con los polígonos IDEM que
    tocan el hueco aunque lleven otro nombre (descansaderos sobre la cañada o
    nombre local del tramo, p. ej. «Cañada Real de Velayos» en Buitrago).
    Si nada lo cubre entero, o el hueco pasa de HUECO_MAX_KM, el hueco se
    queda (no se inventa trazado)."""
    if len(tramos) < 2 or not polis or isinstance(tramos, SinOrden):
        return tramos
    poli = unary_union(polis).buffer(0.00015).buffer(-0.0001)
    salida = [tramos[0]]
    for t in tramos[1:]:
        prev = salida[-1]
        a, b = prev.coords[-1], t.coords[0]
        d = km_entre(a, b)
        eje = eje_medial(poli, a, b) if d <= HUECO_MAX_KM else None
        if eje is None and d <= HUECO_MAX_KM and todos:
            cerca = [(g, nom) for g, nom in todos
                     if min(g.distance(Point(a)), g.distance(Point(b))) * 95 <= 0.3]
            if cerca:
                eje = eje_medial(unary_union([g for g, _ in cerca] + list(polis))
                                 .buffer(0.00015).buffer(-0.0001), a, b)
                if eje is not None:
                    print(f'    respaldo IDEM: {sorted({n for _, n in cerca})}')
        largo = sum(km_entre(p, q) for p, q in zip(eje.coords, eje.coords[1:])) if eje else 0
        if eje is not None and largo <= max(3 * d, d + 1.0):
            salida[-1] = LineString(sin_espigas([*prev.coords, *eje.coords[1:-1], *t.coords]))
            print(f'    hueco de {d:.2f} km cerrado por el eje IDEM ({largo:.2f} km)')
        else:
            salida.append(t)
            print(f'    hueco de {d:.2f} km sin cerrar en {b[1]:.4f}, {b[0]:.4f}')
    return salida


def quitar_ramitas(geom, min_km=0.15):
    """Quita las ramitas cortas (pieza con una punta libre y la otra en un
    cruce) que dejan las uniones entre fuentes, y vuelve a fusionar."""
    while True:
        u = unary_union(lineas_de(geom))
        piezas = lineas_de(linemerge(u) if u.geom_type == 'MultiLineString' else u)
        grado = defaultdict(int)
        for l in piezas:
            for c in (l.coords[0], l.coords[-1]):
                grado[(round(c[0], 6), round(c[1], 6))] += 1
        def g(c):
            return grado[(round(c[0], 6), round(c[1], 6))]
        ramitas = [l for l in piezas if l.length * 95 < min_km
                   and (l.is_ring
                        or (min(g(l.coords[0]), g(l.coords[-1])) == 1
                            and max(g(l.coords[0]), g(l.coords[-1])) >= 3))]
        if not ramitas or len(ramitas) == len(piezas):
            return MultiLineString(piezas) if len(piezas) > 1 else piezas[0]
        geom = MultiLineString([l for l in piezas if l not in ramitas])


def km_entre(a, b):
    """Distancia aproximada en km entre dos (lon, lat) a la latitud de Madrid."""
    return math.hypot((b[0] - a[0]) * 84.7, (b[1] - a[1]) * 111.2)


def lineas_de(g):
    return [x for x in getattr(g, 'geoms', [g]) if x.geom_type == 'LineString' and x.length > 0]


def canadas(munis, feats_idem):
    cam = unary_union([g for _, g in munis])
    zona = cam.buffer(MARGEN_EXTERIOR)
    limite = cam.buffer(0.002)
    a_wgs84 = Transformer.from_crs(25830, 4326, always_xy=True)

    def proyectar(g):
        def f(xy):
            lon, lat = a_wgs84.transform(xy[:, 0], xy[:, 1])
            xy[:, 0], xy[:, 1] = lon, lat
            return xy
        return transformar(g, f)

    lineas = defaultdict(list)
    tramos = defaultdict(int)
    for f in rgvp():
        p = f['properties']
        if not f.get('geometry'):
            continue
        id_c = int(p.get('id_cañada') or 0)
        nombre = (p.get('nb_via') or '').strip().upper()
        num = None
        if (p.get('cd_rnvp') or 0) >= 1 and id_c in ID_CANADA:
            num = ID_CANADA[id_c]
        elif id_c == 0 and RAMAL_LEONESA.match(nombre) and int(p.get('PRO_INE') or 0) in RAMAL_PROVINCIAS:
            num = 1
        if num is None:
            continue
        g = proyectar(shape(f['geometry']))
        if num == 1 and id_c == 0 and (g.centroid.x < RAMAL_LON_MIN or g.centroid.y > RAMAL_LAT_MAX):
            continue
        # Excepción: entre Villacastín y el arranque del tronco en Ávila la RGVP
        # rotula «Occidental» el tramo con código 3 que continúa el tronco sin
        # corte; se admite solo en esa franja (la ruta única descarta paralelas).
        if EXCLUIR_NOMBRE.search(nombre):
            if not (num == 1 and id_c != 0):
                continue
            g = g.intersection(box(*FRANJA_TRONCO))   # solo lo que cae en la franja
            if g.is_empty:
                continue
        if num == 1 and id_c != 0:   # tronco: hasta la altura del ramal
            zona_l = zona.union(box(-5.0, 40.5, -4.0, TRONCO_LEONESA_LAT_MAX)).intersection(
                box(-6.0, 38.0, -2.0, TRONCO_LEONESA_LAT_MAX))
        else:
            zona_l = zona if num in SE_EXTIENDEN else limite
        g = g.intersection(zona_l)
        if g.is_empty:
            continue
        clave_l = 'ramal' if (num == 1 and id_c == 0) else num
        lineas[clave_l].extend(lineas_de(g))
        tramos[num] += 1

    urbano = unary_union([g for n, g in munis if n in MUNIS_GALIANA_OSM]).buffer(0.002)
    osm = galiana_urbana_osm(urbano)
    lineas[3].extend(osm)

    relleno = defaultdict(list)
    todos_idem = [(make_valid(shape(f['geometry'])), f['properties'].get('DS_NOMBRE'))
                  for f in feats_idem
                  if RESPALDO_IDEM.match(f['properties'].get('DS_NOMBRE') or '')]
    for f in feats_idem:
        p = f['properties']
        for num, rx, muns in RELLENO_IDEM:
            if rx.match(p.get('DS_NOMBRE') or '') and (muns is None or p.get('DS_MUNI') in muns):
                relleno[num].append(make_valid(shape(f['geometry'])))

    sur = unary_union([g for n, g in munis if n in MUNIS_SIN_USO]).buffer(0.002)

    salida = []
    for num in sorted(k for k in lineas if k != 'ramal'):
        # La Galiana corre NE-SO (lat+lon); el resto, N-S (lat).
        clave = (lambda c: c[0] + c[1]) if num == 3 else (lambda c: c[1])
        espinas = cerrar_huecos(ruta(lineas[num], clave), relleno[num], todos_idem)
        if num == 1 and lineas['ramal']:
            espinas += cerrar_huecos(ruta(lineas['ramal'], clave), relleno[num], todos_idem)
        espinas = conectadas_a_madrid(espinas, cam)
        km = sum(l.length for l in espinas) * 95
        print(f'  {num} {NOMBRES[num]}: {tramos[num]} tramos RGVP'
              + (f' + {len(osm)} vías OSM' if num == 3 else '')
              + f' -> {len(espinas)} ejes, ~{km:.0f} km')
        geom = quitar_ramitas(unary_union(espinas).simplify(0.00005))
        pts = [c for l in lineas_de(geom) for c in l.coords]
        # Número en los extremos, como en la figura de referencia.
        etiquetas = [[round(c[1], 5), round(c[0], 5)] for c in (max(pts, key=clave), min(pts, key=clave))]
        fuente = 'RGVP (MITECO)' + (' y OpenStreetMap' if num == 3 else '')
        tramos_estado = [(geom, None)]
        if num == 3:   # estado de uso de la Galiana
            tramos_estado = [(geom.difference(sur), None),
                             (geom.intersection(sur), 'sin_uso')]
        for g, estado in tramos_estado:
            piezas = lineas_de(linemerge(g) if g.geom_type == 'MultiLineString' else g)
            if not piezas:
                continue
            props = {'numero': num, 'nombre': NOMBRES[num], 'fuente': fuente}
            if estado:
                props['estado'] = estado
            if etiquetas:
                props['etiquetas'], etiquetas = etiquetas, None
            salida.append({'type': 'Feature', 'properties': props,
                           'geometry': redondear(MultiLineString(piezas) if len(piezas) > 1 else piezas[0])})
    return {'type': 'FeatureCollection', 'features': salida}


def guardar(fc, nombre):
    ruta = os.path.join(DATA, nombre)
    with open(ruta, 'w', encoding='utf-8') as fh:
        json.dump(fc, fh, ensure_ascii=False, separators=(',', ':'))
    print(f'  -> {ruta} ({os.path.getsize(ruta) // 1024} KB)')


if __name__ == '__main__':
    if CACHE:
        os.makedirs(CACHE, exist_ok=True)
    munis = municipios()
    feats = idem()
    red, superficie = red_rgvp(), red_completa(feats)
    red['features'] += vias_osm_confirmadas(red, superficie, munis)
    guardar(red, 'vias_pecuarias.geojson')
    guardar(superficie, 'vias_pecuarias_superficie.geojson')
    guardar(canadas(munis, feats), 'canadas_reales.geojson')
