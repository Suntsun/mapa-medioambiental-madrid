/**
 * mapa.js — Lógica principal del Mapa Hídrico y Medioambiental
 * Comunidad de Madrid
 *
 * Capas:
 *   AGUAS:           Ríos (OSM/ODbL), Embalses, Humedales
 *   PROTEGIDOS:      ZEC/LIC, ZEPA, Parque Nacional, Parques Regionales
 *   VÍAS PECUARIAS:  Red completa (ejes RGVP-MITECO + superficie IDEM), Cañadas Reales (RGVP)
 *   ADMINISTRATIVO:  Comarcas Forestales, Límites Municipales
 *   EQUIPAMIENTOS:   Centros Ed. Ambiental, Centros Visitantes, Oficinas Comarcales
 */

(function () {
  'use strict';

  /* ── 1. INICIALIZAR MAPA ─────────────────────────────── */
  const map = L.map('map', {
    center: [40.45, -3.70],
    zoom: 9,
    zoomControl: true,
    attributionControl: false
  });

  /* ── 1b. BOTÓN «VER FLORA» (abre el mapa de flora en la misma vista) ── */
  // La vista viaja en el hash: #zoom/lat/lng. Se lee aquí al cargar.
  (function () {
    const m = /^#(\d{1,2})\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/.exec(location.hash);
    if (m) map.setView([+m[2], +m[3]], +m[1]);
    const destino = 'flora/index.html';   // el mapa de flora va dentro de este repo, en flora/
    const Boton = L.Control.extend({
      options: { position: 'topleft' },
      onAdd: function () {
        const caja = L.DomUtil.create('div', 'leaflet-bar boton-salto');
        const a = L.DomUtil.create('a', '', caja);
        a.textContent = 'Ver flora';
        a.title = 'Abrir el mapa de flora en esta misma zona';
        const poner = function () {
          const c = map.getCenter();
          a.href = destino + '#' + map.getZoom() + '/' + c.lat.toFixed(5) + '/' + c.lng.toFixed(5);
        };
        poner();
        map.on('moveend', poner);
        L.DomEvent.disableClickPropagation(caja);
        return caja;
      }
    });
    new Boton().addTo(map);
  })();

  /* ── 2. CAPAS BASE ──────────────────────────────────── */
  const baseLayers = {};

  // IGN Base Todo (teselas TMS)
  const ignBase = L.tileLayer(
    'https://tms-ign-base.idee.es/1.0.0/IGNBaseTodo/{z}/{x}/{-y}.jpeg',
    {
      tms: true,
      maxZoom: 20,
      attribution: '&copy; <a href="https://www.ign.es" target="_blank">Instituto Geográfico Nacional de España</a>'
    }
  ).addTo(map);
  baseLayers['IGN Base'] = ignBase;

  // OSM como respaldo
  const osm = L.tileLayer(
    'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }
  );
  baseLayers['OpenStreetMap'] = osm;

  // Esri World Light Gray teñido — ocre claro (CARTO pasó a exigir API key)
  const cartoOcre = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    {
      maxNativeZoom: 16,
      maxZoom: 19,
      attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
      className: 'base-ocre'
    }
  );
  baseLayers['Minimalista ocre'] = cartoOcre;

  /* ── 3. ATRIBUCIÓN GENERAL ──────────────────────────── */
  // Las licencias (OSM ODbL, IDEM CC BY 4.0) exigen citar las fuentes en el mapa.
  // Se muestran plegadas tras un botón «i» abajo a la izquierda.
  const atribucion = L.control.attribution({ position: 'bottomleft' });
  const actualizarAtribucion = atribucion._update;
  atribucion._update = function () {
    actualizarAtribucion.call(this);
    if (!this._container) return;
    const abierta = !!this._abierta;
    this._container.classList.add('fuentes');
    this._container.classList.toggle('abierta', abierta);
    this._container.innerHTML =
      '<button type="button" class="fuentes-btn" title="Fuentes de los datos" aria-label="Fuentes de los datos" aria-expanded="' + abierta + '">i</button>' +
      '<span class="fuentes-texto">' + this._container.innerHTML + '</span>';
  };
  atribucion.addTo(map);
  atribucion._container.addEventListener('click', function (e) {
    if (!e.target.closest('.fuentes-btn')) return;
    atribucion._abierta = !atribucion._abierta;
    document.body.classList.toggle('fuentes-abiertas', atribucion._abierta);
    atribucion._update();
  });
  atribucion.setPrefix(
    'Datos: <a href="https://idem.comunidad.madrid" target="_blank">IDEM Comunidad de Madrid</a> (CC BY 4.0), ' +
    '<a href="https://www.ign.es" target="_blank">IGN</a>, MITECO · ' +
    'Vías pecuarias y cañadas reales: RGVP (<a href="https://www.miteco.gob.es/es/biodiversidad/servicios/banco-datos-naturaleza/informacion-disponible/vias_pecuarias_descargas.html" target="_blank">MITECO</a>) · ' +
    'Ríos, tramo urbano de la Galiana y algunos tramos de vías pecuarias: &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> (ODbL) · ' +
    'Base: IGN'
  );

  /* ── 4. ESTILOS (desde patrones.js) ─────────────────── */
  const P = window.MapaPatrones;

  /* ── 5. FUNCIÓN: CARGAR GEOJSON ─────────────────────── */
  function cargarGeoJSON(ruta, opciones) {
    return fetch(ruta)
      .then(function (resp) {
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return resp.json();
      })
      .then(function (data) {
        if (!data.features || data.features.length === 0) {
          console.warn('[mapa] Sin features en', ruta);
          return null;
        }
        return L.geoJSON(data, opciones);
      })
      .catch(function (err) {
        console.error('[mapa] Error cargando', ruta, err);
        return null;
      });
  }

  /* ── 6. FUNCIÓN: POPUP GENÉRICO ──────────────────────── */
  function popupNombre(campos) {
    return function (feature, layer) {
      var props = feature.properties || {};
      var nombre = '';
      for (var i = 0; i < campos.length; i++) {
        if (props[campos[i]]) { nombre = props[campos[i]]; break; }
      }
      if (!nombre) nombre = '(sin nombre)';
      layer.bindPopup('<strong>' + nombre + '</strong>');
    };
  }

  function popupEquipamiento(feature, layer) {
    var p = feature.properties || {};
    var aprox = p.aproximado
      ? '<div class="popup-aprox">* Ubicación aproximada (nivel municipio)</div>'
      : '';
    layer.bindPopup(
      '<strong>' + (p.nombre || '(sin nombre)') + '</strong>' +
      '<div class="popup-tipo">' + (p.tipo || '') + '</div>' +
      (p.comarcas ? '<div class="popup-detalle">' + p.comarcas + '</div>' : '') +
      '<div class="popup-detalle">' + (p.direccion || p.municipio || '') + '</div>' +
      aprox
    );
  }

  /* ── 7. ICONO DE EQUIPAMIENTO ────────────────────────── */
  function iconoEquipamiento(color) {
    return L.divIcon({
      className: '',
      html: '<div class="equip-marker" style="width:14px;height:14px;background:' + color + ';border-radius:50%;border:2px solid rgba(0,0,0,0.4);box-shadow:0 1px 4px rgba(0,0,0,0.4);"></div>',
      iconSize: [14, 14],
      iconAnchor: [7, 7],
      popupAnchor: [0, -10]
    });
  }

  /* ── 8. CAPAS TEMÁTICAS ──────────────────────────────── */
  var overlayLayers = {};

  // Contenedor de promesas para saber cuándo todo terminó
  var promesas = [];

  /* --- AGUAS --- */

  // Ríos (OSM via Overpass, ODbL)
  promesas.push(
    cargarGeoJSON('data/rios.geojson', {
      style: P.rio(),
      onEachFeature: popupNombre(['nombre', 'name'])
    }).then(function (layer) {
      if (layer) {
        overlayLayers['Ríos'] = layer;
      }
    })
  );

  // Arroyos (OSM via Overpass, ODbL)
  promesas.push(
    cargarGeoJSON('data/arroyos.geojson', {
      style: P.arroyo(),
      onEachFeature: function (feature, layer) {
        var nombre = (feature.properties && feature.properties.nombre) || '';
        layer.bindPopup('<strong>' + (nombre || '(sin nombre)') + '</strong>');
      }
    }).then(function (layer) {
      if (layer) {
        overlayLayers['Arroyos'] = layer;
      }
    })
  );

  // Embalses
  promesas.push(
    cargarGeoJSON('data/embalses.geojson', {
      style: P.embalse(),
      onEachFeature: popupNombre(['DS_NOMBRE', 'NOMBRE', 'Name', 'name'])
    }).then(function (layer) {
      if (layer) {
        overlayLayers['Embalses'] = layer;
      }
    })
  );

  // Humedales
  promesas.push(
    cargarGeoJSON('data/humedales.geojson', {
      style: P.humedal(),
      onEachFeature: popupNombre(['DS_HUMEDAL', 'DS_ZONA', 'NOMBRE', 'name'])
    }).then(function (layer) {
      if (layer) {
        overlayLayers['Humedales'] = layer;
      }
    })
  );

  /* --- ESPACIOS PROTEGIDOS --- */

  // ZEC / LIC
  promesas.push(
    cargarGeoJSON('data/zec_lic.geojson', {
      style: P.zecLic(),
      onEachFeature: popupNombre(['DS_ZEC_NAME', 'DS_NOMBRE', 'NOMBRE', 'name'])
    }).then(function (layer) {
      if (layer) {
        overlayLayers['ZEC / LIC'] = layer;
      }
    })
  );

  // Otros ENP de la CAM (IDEM_MA_ENP, filtrado) — popup con figura y norma de declaración
  promesas.push(
    cargarGeoJSON('data/otros_enp.geojson', {
      style: P.otrosEnp(),
      onEachFeature: function (feature, layer) {
        var p = feature.properties || {};
        layer.bindPopup(
          '<strong>' + (p.nombre || '') + '</strong>' +
          '<div class="popup-tipo">' + (p.figura || '') + '</div>' +
          '<div class="popup-detalle">' + (p.norma || '') + '</div>' +
          (p.aproximado ? '<div class="popup-aprox">* Límite aproximado, calcado del plano del BOCM</div>' : '')
        );
      }
    }).then(function (layer) {
      if (layer) overlayLayers['Otros ENP de la CAM'] = layer;
    })
  );

  // Reservas de la Biosfera (IDEM_MA_RESERVA_BIOS)
  promesas.push(
    cargarGeoJSON('data/reservas_biosfera.geojson', {
      style: P.reservaBiosfera(),
      onEachFeature: popupNombre(['nombre'])
    }).then(function (layer) {
      if (layer) overlayLayers['Reservas de la Biosfera'] = layer;
    })
  );

  // ZEPA (puntitos)
  promesas.push(
    cargarGeoJSON('data/zepa.geojson', {
      style: P.zepa(),
      onEachFeature: popupNombre(['DS_ZEPA', 'DS_NOMBRE', 'NOMBRE', 'name'])
    }).then(function (layer) {
      if (layer) {
        overlayLayers['ZEPA'] = layer;
      }
    })
  );

  // Parque Nacional Guadarrama
  // El GeoJSON contiene 2 features: CD_ZONA="PN" (parque nacional) y CD_ZONA="ZPP" (zona periférica).
  // El PN se pinta con relleno rojo cedro sólido. La ZPP solo con contorno fino discontinuo.
  promesas.push(
    fetch('data/pn_guadarrama.geojson')
      .then(function (resp) {
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return resp.json();
      })
      .then(function (data) {
        if (!data.features || data.features.length === 0) {
          console.warn('[mapa] Sin features en pn_guadarrama.geojson');
          return null;
        }
        var layer = L.geoJSON(data, {
          style: function (feature) {
            var cd = (feature.properties && feature.properties.CD_ZONA) || '';
            if (cd === 'PN') return P.parqueNacional();
            return P.zonaPerifericaProteccion();
          },
          onEachFeature: function (feature, lyr) {
            var props = feature.properties || {};
            var nombre = props.DS_ZONA || '(sin nombre)';
            lyr.bindPopup('<strong>' + nombre + '</strong>');
          }
        });
        return layer;
      })
      .then(function (layer) {
        if (layer) {
          overlayLayers['Parque Nacional Guadarrama'] = layer;
        }
      })
      .catch(function (err) {
        console.error('[mapa] Error cargando pn_guadarrama.geojson', err);
      })
  );

  // Parques Regionales (relleno sólido tenue + contorno, color por parque)
  promesas.push(
    cargarGeoJSON('data/parques_regionales.geojson', {
      style: function (feature) {
        var nombre = (feature.properties && feature.properties.parque) || '';
        return P.parqueRegional(nombre);
      },
      onEachFeature: function (feature, layer) {
        var props = feature.properties || {};
        var nombre = props.parque || '(sin nombre)';
        layer.bindPopup('<strong>' + nombre + '</strong>');
      }
    }).then(function (layer) {
      if (layer) {
        overlayLayers['Parques Regionales'] = layer;
      }
    })
  );

  /* --- VÍAS PECUARIAS --- */

  // Red completa de vías pecuarias: superficie legal (IDEM) debajo y ejes
  // de la RGVP (MITECO) encima, con su tipo. Una sola capa en el control.
  // Nombres de fuentes externas (OSM es editable por cualquiera): escapar.
  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function km(m) {
    return m >= 1000 ? (m / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' km' : Math.round(m) + ' m';
  }
  function popupViaPecuaria(feature, layer) {
    var p = feature.properties || {};
    layer.bindPopup(
      '<strong>' + (esc(p.nombre) || '(sin nombre)') + '</strong>' +
      '<div class="popup-tipo">' + (esc(p.tipo) || 'Vía pecuaria') + '</div>' +
      '<div class="popup-detalle">' + esc(p.municipio) + '</div>' +
      (p.longitud_m ? '<div class="popup-detalle">Longitud: ' + km(p.longitud_m) + '</div>' : '') +
      (p.anchura_m ? '<div class="popup-detalle">Anchura media: ~' + esc(p.anchura_m) + ' m</div>' : '') +
      (p.estado ? '<div class="popup-detalle">Estado legal: ' + esc(p.estado) + '</div>' : '') +
      (p.red_nacional ? '<div class="popup-detalle">Red Nacional de Vías Pecuarias: ' + esc(p.red_nacional) + '</div>' : '') +
      (p.fuente ? '<div class="popup-detalle"><em>Fuente: ' + esc(p.fuente) + '</em></div>' : '')
    );
  }
  promesas.push(
    Promise.all([
      cargarGeoJSON('data/vias_pecuarias_superficie.geojson?v=20261218b', {
        style: P.viaPecuariaSuperficie(),
        onEachFeature: popupViaPecuaria
      }),
      cargarGeoJSON('data/vias_pecuarias.geojson?v=20261218b', {
        style: function (feature) { return P.viaPecuaria(feature.properties.tipo); },
        onEachFeature: popupViaPecuaria
      })
    ]).then(function (capas) {
      var partes = capas.filter(Boolean);
      if (!partes.length) return;
      var grupo = L.layerGroup(partes);
      // Las líneas siempre encima de la superficie (y clicables)
      grupo.on('add', function () { if (capas[1]) capas[1].bringToFront(); });
      overlayLayers['Vías Pecuarias'] = grupo;
    })
  );

  // Estado de uso de la Galiana (información del ayuntamiento, diciembre 2026)
  var ESTADO_CANADA = {
    sin_uso: 'Vía pecuaria clasificada (en uso legal), pero sin tránsito ganadero actualmente.'
  };

  // Cañadas reales (RGVP-MITECO; tramo urbano de la Galiana, OSM) con su número rotulado
  promesas.push(
    fetch('data/canadas_reales.geojson')
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) {
        var grupo = L.featureGroup();
        L.geoJSON(data, {
          style: function (feature) { return P.canadaReal(feature.properties.numero, feature.properties.estado); },
          onEachFeature: function (feature, layer) {
            var p = feature.properties || {};
            layer.bindPopup(
              '<strong>' + p.nombre + '</strong>' +
              '<div class="popup-tipo">Cañada real n&ordm; ' + p.numero + '</div>' +
              (ESTADO_CANADA[p.estado] ? '<div class="popup-detalle"><em>' + ESTADO_CANADA[p.estado] + '</em></div>' : '') +
              '<div class="popup-detalle">Trazado: ' + (p.fuente || '') + '</div>'
            );
          }
        }).addTo(grupo);
        (data.features || []).forEach(function (f) {
          var p = f.properties || {};
          (p.etiquetas || []).forEach(function (ll) {
            L.marker(ll, {
              interactive: false,
              icon: L.divIcon({
                className: '',
                html: '<div class="canada-num" style="color:' + P.COLORES_CANADA[p.numero] + ';">' + p.numero + '</div>',
                iconSize: [18, 18],
                iconAnchor: [9, 9]
              })
            }).addTo(grupo);
          });
        });
        overlayLayers['Cañadas Reales'] = grupo;
      })
      .catch(function (err) {
        console.error('[mapa] Error cargando cañadas reales:', err);
      })
  );

  /* --- ADMINISTRATIVO --- */

  // Zonas de Alto Riesgo de incendio forestal (INFOMA, Decreto 59/2017, Anexo 1, punto 3)
  promesas.push(
    cargarGeoJSON('data/zar.geojson', {
      style: P.zonaAltoRiesgo(),
      onEachFeature: function (feature, layer) {
        var p = feature.properties || {};
        layer.bindPopup(
          '<strong>' + (p.nombre || '') + '</strong>' +
          '<div class="popup-tipo">Zona de Alto Riesgo de incendio forestal</div>' +
          '<div class="popup-detalle">INFOMA (Decreto 59/2017), Anexo 1, punto 3</div>'
        );
      }
    }).then(function (layer) {
      if (layer) overlayLayers['Zonas de Alto Riesgo (ZAR)'] = layer;
    })
  );

  // Comarcas Forestales (línea negra gruesa)
  // DS_COMARCA contiene el número de comarca (e.g. "7"); DS_NOMBRE contiene el nombre completo.
  promesas.push(
    cargarGeoJSON('data/comarcas_forestales.geojson', {
      style: P.comarcaForestal(),
      onEachFeature: function (feature, layer) {
        var props = feature.properties || {};
        var num = props.DS_COMARCA || '';
        var nombre = props.DS_NOMBRE || '(sin nombre)';
        var texto = num
          ? 'Comarca Forestal n&ordm; ' + num + ' &mdash; ' + nombre
          : nombre;
        layer.bindPopup('<strong>' + texto + '</strong>');
      }
    }).then(function (layer) {
      if (layer) {
        overlayLayers['Comarcas Forestales'] = layer;
      }
    })
  );

  // Límites Municipales (trazo gris dashed)
  promesas.push(
    cargarGeoJSON('data/municipios.geojson', {
      style: P.municipio(),
      onEachFeature: popupNombre(['DS_NOMBRE', 'DS_DESCRIPCION', 'NOMBRE', 'name'])
    }).then(function (layer) {
      if (layer) {
        overlayLayers['Límites Municipales'] = layer;
      }
    })
  );

  /* --- EQUIPAMIENTOS --- */

  // Separar equipamientos por tipo
  promesas.push(
    fetch('data/equipamientos.geojson')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var tipos = {
          'Centro de Educación Ambiental': { color: '#2196F3', plural: 'Centros de Educación Ambiental', features: [] },
          'Centro de Visitantes':          { color: '#FF9800', plural: 'Centros de Visitantes',          features: [] },
          'Oficina Comarcal':              { color: '#9C27B0', plural: 'Oficinas Comarcales',            features: [] }
        };

        (data.features || []).forEach(function (f) {
          var tipo = (f.properties || {}).tipo;
          if (tipos[tipo]) tipos[tipo].features.push(f);
        });

        Object.keys(tipos).forEach(function (tipo) {
          var cfg = tipos[tipo];
          if (!cfg.features.length) return;

          var fc = { type: 'FeatureCollection', features: cfg.features };
          var layer = L.geoJSON(fc, {
            pointToLayer: function (feature, latlng) {
              return L.marker(latlng, { icon: iconoEquipamiento(cfg.color) });
            },
            onEachFeature: popupEquipamiento
          });

          overlayLayers[cfg.plural || tipo] = layer;
        });
      })
      .catch(function (err) {
        console.error('[mapa] Error cargando equipamientos:', err);
      })
  );

  /* ── 9. CONTROL DE CAPAS ──────────────────────────────── */
  Promise.all(promesas).then(function () {
    // Orden explícito según la leyenda (AGUAS → PROTEGIDOS → ADMINISTRATIVO → EQUIPAMIENTOS)
    var ORDEN_OVERLAYS = [
      'Ríos',
      'Arroyos',
      'Embalses',
      'Humedales',
      'ZEC / LIC',
      'ZEPA',
      'Parque Nacional Guadarrama',
      'Parques Regionales',
      'Otros ENP de la CAM',
      'Reservas de la Biosfera',
      'Vías Pecuarias',
      'Cañadas Reales',
      'Comarcas Forestales',
      'Zonas de Alto Riesgo (ZAR)',
      'Límites Municipales',
      'Centros de Educación Ambiental',
      'Centros de Visitantes',
      'Oficinas Comarcales'
    ];
    var overlaysOrdenado = {};
    ORDEN_OVERLAYS.forEach(function (k) {
      if (overlayLayers[k]) overlaysOrdenado[k] = overlayLayers[k];
    });
    // Añadir al final cualquier capa que exista y no esté en el orden (salvaguarda)
    Object.keys(overlayLayers).forEach(function (k) {
      if (!(k in overlaysOrdenado)) overlaysOrdenado[k] = overlayLayers[k];
    });

    // Capas encendidas al abrir (antes de crear el control para que salgan marcadas)
    ['Ríos', 'Embalses'].forEach(function (k) {
      if (overlaysOrdenado[k]) overlaysOrdenado[k].addTo(map);
    });

    var controlCapas = L.control.layers(baseLayers, overlaysOrdenado, {
      collapsed: true,
      position: 'topright'
    }).addTo(map);

    // La rueda y los clics dentro del control de capas no deben llegar al mapa
    var contCapas = controlCapas.getContainer();
    L.DomEvent.disableClickPropagation(contCapas);
    L.DomEvent.disableScrollPropagation(contCapas);

    // Abrir solo al pinchar el icono y cerrar solo con el botón «−»:
    // fuera el despliegue al pasar el ratón y el cierre al pinchar el mapa.
    L.DomEvent.off(contCapas, {
      mouseenter: controlCapas._expandSafely,
      mouseleave: controlCapas.collapse
    }, controlCapas);
    map.off('click', controlCapas.collapse, controlCapas);
    var iconoCapas = contCapas.querySelector('.leaflet-control-layers-toggle');
    L.DomEvent.on(iconoCapas, 'click', function (e) {
      L.DomEvent.preventDefault(e);
      controlCapas.expand();
    });
    var cabCapas = L.DomUtil.create('div', 'capas-header');
    cabCapas.innerHTML = '<span>Capas</span>';
    var btnCapas = L.DomUtil.create('button', 'capas-cerrar', cabCapas);
    btnCapas.type = 'button';
    btnCapas.title = 'Plegar la lista de capas';
    btnCapas.textContent = '−';
    L.DomEvent.on(btnCapas, 'click', function (e) {
      L.DomEvent.stop(e);
      controlCapas.collapse();
      if (iconoCapas) iconoCapas.blur();
    });
    contCapas.insertBefore(cabCapas, contCapas.firstChild);

    // Móvil: la lista de capas y la leyenda no caben abiertas a la vez.
    // Al abrir una se cierra la otra.
    var esMovil = window.matchMedia('(max-width: 600px)');
    var cuerpoLeyenda = document.getElementById('leyenda-body');
    var btnLeyenda = document.getElementById('btn-leyenda-toggle');
    // Escritorio: la lista de capas abierta baja hasta donde empieza la
    // leyenda (abierta o plegada). Solo si no le quedara sitio útil
    // (MIN_LISTA) encoge la leyenda, para que nunca se pisen.
    var leyenda = document.getElementById('leyenda');
    var listaCapas = contCapas.querySelector('.leaflet-control-layers-list');
    var MIN_LISTA = 150, HUECO = 10;
    function ajustarLeyenda() {
      if (!cuerpoLeyenda || !listaCapas) return;
      var abierta = contCapas.classList.contains('leaflet-control-layers-expanded');
      listaCapas.style.maxHeight = '';
      cuerpoLeyenda.style.maxHeight = '';
      if (esMovil.matches) {
        if (abierta && !cuerpoLeyenda.classList.contains('hidden')) {
          cuerpoLeyenda.classList.add('hidden');
          btnLeyenda.textContent = '+';
        }
        return;
      }
      if (!abierta) return;
      var topLista = listaCapas.getBoundingClientRect().top;
      var pie = contCapas.getBoundingClientRect().bottom - listaCapas.getBoundingClientRect().bottom; // relleno y borde
      var libre = leyenda.getBoundingClientRect().top - topLista - pie - HUECO;
      if (libre < MIN_LISTA && !cuerpoLeyenda.classList.contains('hidden')) {
        // La leyenda ocupa casi todo: encoge lo justo para dejar MIN_LISTA
        var falta = MIN_LISTA - libre;
        cuerpoLeyenda.style.maxHeight = Math.max(60, cuerpoLeyenda.offsetHeight - falta) + 'px';
        libre = leyenda.getBoundingClientRect().top - topLista - pie - HUECO;
      }
      listaCapas.style.maxHeight = Math.max(60, libre) + 'px';
    }
    new MutationObserver(ajustarLeyenda).observe(contCapas, { attributes: true, attributeFilter: ['class'] });
    if (cuerpoLeyenda) new MutationObserver(ajustarLeyenda).observe(cuerpoLeyenda, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', ajustarLeyenda);
    window.__plegarCapas = function () { controlCapas.collapse(); };

    console.log('[mapa] Capas cargadas:', Object.keys(overlaysOrdenado));
  });

  /* ── 10. LEYENDA INTERACTIVA (plegar) ──────────────── */
  // Un único registro: el script va al final del body, pero se protege
  // con un indicador para que nunca se enlace el clic dos veces.
  function iniciarLeyenda() {
    var cont = document.getElementById('leyenda');
    var btn = document.getElementById('btn-leyenda-toggle');
    var body = document.getElementById('leyenda-body');
    if (!cont || !btn || !body || cont.dataset.iniciada) return;
    cont.dataset.iniciada = '1';

    // La rueda y los clics dentro de la leyenda no deben llegar al mapa
    L.DomEvent.disableClickPropagation(cont);
    L.DomEvent.disableScrollPropagation(cont);

    // En móvil la leyenda arranca plegada
    if (window.matchMedia('(max-width: 600px)').matches) {
      body.classList.add('hidden');
      btn.textContent = '+';
    }
    btn.addEventListener('click', function () {
      body.classList.toggle('hidden');
      btn.textContent = body.classList.contains('hidden') ? '+' : '−';
      // Móvil: al abrir la leyenda se pliega la lista de capas
      if (!body.classList.contains('hidden') && window.__plegarCapas &&
          window.matchMedia('(max-width: 600px)').matches) {
        window.__plegarCapas();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciarLeyenda);
  } else {
    iniciarLeyenda();
  }

})();
