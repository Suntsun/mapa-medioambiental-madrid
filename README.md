# Mapa Medioambiental Madrid

**[▶ Ver la presentación: cómo funciona el mapa](https://suntsun.github.io/mapa-medioambiental-madrid/docs/presentacion/)**

**[▶ Ver el mapa](https://suntsun.github.io/mapa-medioambiental-madrid/)**

[![Presentación: cómo funciona el mapa, paso a paso. Pulsa para verla completa](docs/presentacion/presentacion.gif)](https://suntsun.github.io/mapa-medioambiental-madrid/docs/presentacion/)

Explora el territorio de la Comunidad de Madrid a través de este mapa web interactivo, construido con Leaflet 1.9.4 (incluido localmente en `vendor/leaflet/`) y datos geográficos abiertos en formato GeoJSON.

Podrás descubrir y combinar 18 capas temáticas relacionadas con el medio natural y el territorio: ríos y embalses, espacios naturales protegidos, vías pecuarias, municipios y divisiones administrativas, equipamientos ambientales y mucho más.

Al abrir el mapa encontrarás ya visible el mapa de municipios. El resto de capas puedes activarlas y desactivarlas fácilmente desde el selector situado en la esquina superior derecha.

¿Te interesa la flora de Madrid? Pulsa el botón **Flora**, en la esquina superior izquierda, y accederás al atlas de flora silvestre: 1.373 especies, con sus áreas de distribución y fichas informativas. Además, puedes consultarlo sin dejar de utilizar las capas del mapa.

**Para quién es:** senderistas, ganaderos y pastores, educación ambiental, estudiantes de montes y forestales, agentes forestales y curiosos del territorio.

![Captura del mapa: ríos, embalses, ZEC/LIC y las cuatro cañadas reales de la Comunidad de Madrid](docs/captura.png)

---

Cada carpeta explica qué muestra una capa y de dónde salen sus datos. Pulsa sobre el nombre para abrirla.

<details>
<summary><b>Avisos</b></summary>

- **Cañada Real Galiana (diciembre de 2026).**
  - Tramo urbano (Coslada, Madrid y Rivas-Vaciamadrid): sigue en uso en algunos tramos, así que se dibuja como el resto de la Galiana.
  - Tramo sur (Getafe, Pinto y Torrejón de Velasco): sigue clasificado como vía pecuaria, es decir, **en uso legalmente, pero sin paso de ganado** hoy en día. Se dibuja con trazo discontinuo corto.
- **Huecos en las cañadas.** Algunas cañadas se cortan en el mapa porque ninguna fuente oficial tiene ese tramo: la Segoviana bajo el embalse de Valmayor y en Moralzarzal (1,4 km), y la Galiana entre San Fernando de Henares y Coslada. No se ha inventado ningún trazado para unirlas.
- **Ubicaciones aproximadas.** El Soto del Henares tiene un límite aproximado, calcado del plano del BOCM. Algunos equipamientos están situados a nivel de municipio; su ventana lo indica.

</details>

<details>
<summary><b>Aguas</b></summary>

**Ríos y arroyos**
- Qué muestra: cauces principales (ríos) y secundarios (arroyos).
- Fuente: OpenStreetMap, vía Overpass API (`waterway=river` y `waterway=stream`). Licencia ODbL.

**Embalses**
- Qué muestra: los 14 embalses de la Comunidad, con su nombre y superficie.
- Fuente: IDEM, Comunidad de Madrid. Servicio WFS `Zonas:IDEM_MA_CEH_EMBALSES`.

**Humedales**
- Qué muestra: los 80 humedales catalogados.
- Fuente: IDEM, Comunidad de Madrid. Servicio WFS `Zonas:IDEM_MA_CEH_HUMEDALES`.

</details>

<details>
<summary><b>ZEC / LIC</b></summary>

- Qué son: Zonas Especiales de Conservación (antes Lugares de Importancia Comunitaria). Forman parte de la Red Natura 2000 y protegen hábitats y especies según la Directiva Hábitats.
- Qué muestra: las 7 ZEC de la Comunidad, entre ellas Cuenca del río Manzanares, Cuenca del río Lozoya y Sierra Norte o Vegas, Cuestas y Páramos del Sureste. Al pinchar se ve el nombre.
- Fuente: IDEM, Comunidad de Madrid. Servicio WFS `LugaresProtegidos:IDEM_MA_RED_NATURA_LIC_ZEC`.

</details>

<details>
<summary><b>ZEPA</b></summary>

- Qué son: Zonas de Especial Protección para las Aves. Forman parte de la Red Natura 2000 y protegen las aves según la Directiva Aves.
- Qué muestra: las 7 ZEPA de la Comunidad, entre ellas Monte de El Pardo, Alto Lozoya o Estepas Cerealistas de los ríos Jarama y Henares.
- Fuente: IDEM, Comunidad de Madrid. Servicio WFS `LugaresProtegidos:IDEM_MA_RED_NATURA_ZEPA`.

</details>

<details>
<summary><b>Parque Nacional y Parques Regionales</b></summary>

**Parque Nacional de la Sierra de Guadarrama**
- Qué muestra: el parque y su Zona Periférica de Protección, completos (parte de Madrid y parte de Castilla y León).
- Fuente: IDEM (`LugaresProtegidos:IDEM_MA_PN_GUADARRAMA_CM`) para la parte madrileña e IDECyL, Junta de Castilla y León (PRUG del parque), para la parte castellano-leonesa.

**Parques Regionales**
- Qué muestra: Cuenca Alta del Manzanares, Curso Medio del Río Guadarrama y su Entorno, y Sureste, con sus zonas.
- Fuente: IDEM, Comunidad de Madrid. Servicios WFS `IDEM_MA_PR_CA_MANZANARES`, `IDEM_MA_PR_GUADARRAMA` e `IDEM_MA_PR_SURESTE`.

</details>

<details>
<summary><b>Otros espacios protegidos</b></summary>

**Otros ENP de la Comunidad de Madrid**
- Qué muestra: 6 espacios con su figura y su norma de declaración. Son el Refugio de Fauna de la Laguna de San Juan, la Reserva Natural Regajal-Mar de Ontígola, el Hayedo de Montejo, la Peña del Arcipreste de Hita, el Pinar de Abantos y la Herrería, y el Soto del Henares.
- Fuente: IDEM, Comunidad de Madrid (`IDEM_MA_ENP`). El Soto del Henares (Decreto 169/2000) se ha calcado del plano del BOCM, porque no tiene capa oficial.

**Reservas de la Biosfera**
- Qué muestra: las 2 reservas de la Comunidad (Sierra del Rincón y Cuencas Altas de los ríos Manzanares, Lozoya y Guadarrama).
- Fuente: IDEM, Comunidad de Madrid (`IDEM_MA_RESERVA_BIOS`).

</details>

<details>
<summary><b>Vías pecuarias y cañadas reales</b></summary>

**Vías Pecuarias**
- Qué muestra: toda la red de vías pecuarias de la Comunidad en una sola capa, con dos partes:
  - Las líneas de cada vía (2.435 tramos), con un grosor y un tono según el tipo: cañada, cordel, vereda, colada, descansadero o abrevadero, y otra vía.
  - Debajo, la superficie de cada vía con su ancho legal (1.694 tramos), en un tono suave.
- Al pinchar se ven el nombre, el tipo, el municipio y la longitud. En las líneas, además, el estado legal de la vía (clasificada, deslindada o amojonada) y si pertenece a la Red Nacional de Vías Pecuarias. En la superficie de cañadas, cordeles, veredas y coladas, la anchura media aproximada (área entre longitud); se omite cuando supera el máximo legal del tipo, porque entonces el área y la longitud de la fuente no casan.
- Las líneas cubren también Madrid capital y Rivas-Vaciamadrid. La fuente de las líneas recoge menos recorrido que la de la superficie (unos 4.000 km frente a unos 8.600), así que en algunos tramos solo se ve la superficie.
- Fuentes:
  - Líneas: Red General de Vías Pecuarias (RGVP, edición 2024), Banco de Datos de la Naturaleza, MITECO. Se reutiliza citando la fuente, como permite el [aviso legal del MITECO](https://www.miteco.gob.es/es/atencion-al-ciudadano/aviso-legal.html) (Ley 37/2007 de reutilización de la información del sector público).
  - Superficie: IDEM, Comunidad de Madrid (CC BY 4.0). Servicio WFS `Zonas:IDEM_MA_VIAS_PECUARIAS`.
  - OpenStreetMap (ODbL): 11 tramos (unos 6 km) que faltan en la RGVP. Solo se incluyen si coinciden con la superficie oficial de la Comunidad. Los tramos que solo aparecen en OpenStreetMap se han descartado, porque pueden ser calles o caminos que solo conservan el nombre.
- Agradecimiento: a Antonio de la Nuez Latorre (MONOGRÁFICOS OPOSICIONES S.L.), por su asesoramiento.

**Cañadas Reales**
- Qué muestra: las cuatro cañadas reales que cruzan la Comunidad, cada una con su color y su número, como en la figura de referencia del informe de De Andrés y Villalvilla (2017):
  1. Leonesa Oriental y su ramal (de El Espinar a Villanueva de Perales).
  2. Segoviana.
  3. Galiana (ver avisos).
  4. Soriana Oriental.
- La Leonesa, la Galiana y la Soriana se prolongan unos 35 km por las provincias vecinas. El tronco de la Leonesa, que va por Ávila, llega por el norte hasta la altura de Villacastín, la misma a la que arranca el ramal en El Espinar.
- Cada cañada sigue un solo recorrido, sin tramos repetidos, paralelos ni ramas.
- Fuentes:
  - Red General de Vías Pecuarias (RGVP, edición 2024), Banco de Datos de la Naturaleza, MITECO. Cada tramo de la Red Nacional lleva el código de la cañada a la que pertenece.
  - IDEM, Comunidad de Madrid: los huecos cortos de la RGVP (menos de 3 km) se cierran siguiendo el eje central del polígono de la vía pecuaria. En dos sitios ese polígono lleva otro nombre: un descansadero sobre la cañada y el nombre local del tramo en Buitrago del Lozoya («Cañada Real de Velayos»).
  - Entre Villacastín y Ávila, la RGVP rotula el tronco de la Leonesa como «Occidental», aunque tiene el mismo código de cañada y sigue la línea sin cortes.
  - OpenStreetMap (ODbL): tramo urbano de la Galiana, ausente de las fuentes oficiales.
  - Consultas: *Las vías pecuarias de la Comunidad de Madrid necesarias para facilitar el tránsito ganadero de media y larga distancia* (De Andrés y Villalvilla, 2017) y guías «Descubre tus Cañadas» de la Comunidad de Madrid.
- Cómo se genera: `scripts/vias_pecuarias.py`.

</details>

<details>
<summary><b>Administrativo</b></summary>

**Comarcas Forestales**
- Qué muestra: las 17 comarcas forestales, con su número y nombre.
- Fuente: IDEM, Comunidad de Madrid. Servicio WFS `Zonas:IDEM_MA_COMARCAS_FORESTALES`.

**Zonas de Alto Riesgo (ZAR)**
- Qué muestra: los 59 municipios declarados zona de alto riesgo de incendio forestal.
- Fuente: Plan INFOMA, Decreto 59/2017, Anexo 1, punto 3. Los límites son los de los municipios del IDEM.

**Límites Municipales**
- Qué muestra: los términos municipales de la Comunidad.
- Fuente: IDEM, Comunidad de Madrid. Servicio WFS `UnidadesAdministrativas:IDEM_CM_UNID_ADMIN`.

</details>

<details>
<summary><b>Equipamientos</b></summary>

- Qué muestra: Centros de Educación Ambiental, Centros de Visitantes y Oficinas Comarcales, con su dirección.
- Fuente: listados oficiales de la web de la Comunidad de Madrid. Se han situado en el mapa con Nominatim (OpenStreetMap) y se han revisado a mano. Los que solo se pudieron situar a nivel de municipio llevan una nota en su ventana.

</details>

<details>
<summary><b>Flora silvestre</b></summary>

- Qué muestra: dónde crece cada una de las 1373 plantas silvestres de la Comunidad de Madrid, con una ficha por especie (foto, texto, nombre común y, si está protegida, su categoría). Permite buscar plantas, ver varias a la vez, preguntar qué crece en un sitio, un municipio o una zona dibujada, y colorear el territorio según el número de especies.
- Avisos:
  - Las consultas de «¿Qué crece aquí?», las coincidencias y la riqueza usan una rejilla de 1 km, así que son aproximadas.
  - Los hallazgos sueltos se dibujan como círculos de 5 km para no señalar sitios exactos.
  - Si un dato no existe en las fuentes abiertas, la ficha no lo muestra. Nunca se rellena ni se inventa.
- Fuentes:
  - Obra de referencia: Grijalbo Cervantes, J. *Flora de Madrid*.
  - Nombres científicos y familias: GBIF (Global Biodiversity Information Facility).
  - Textos de las fichas: Wikipedia en español. Cada ficha enlaza su artículo.
  - Fotos de las fichas: Wikimedia Commons, solo con licencias libres. Cada foto lleva su autor y su licencia.
  - Nombres comunes y enlaces entre fuentes: Wikidata.
  - Especies protegidas: Decreto 18/1992 de la Comunidad de Madrid (BOCM n.º 85, 9-4-1992) y Catálogo Regional de Especies Amenazadas de Fauna y Flora Silvestres de la Comunidad de Madrid.
  - Nombres en caso de duda: Flora iberica (Real Jardín Botánico, CSIC).
- También se puede abrir sola, sin las demás capas: [ver solo la flora](https://suntsun.github.io/mapa-medioambiental-madrid/flora/).

</details>

<details>
<summary><b>Mapa base y reproducción de los datos</b></summary>

- Mapas base: IGN Base (Instituto Geográfico Nacional), OpenStreetMap y Esri World Light Gray (versión «minimalista ocre»).
- Para volver a descargar los datos:
  - `bash scripts/descargar_datos.sh`: aguas, espacios protegidos, límites y equipamientos.
  - `python3 scripts/vias_pecuarias.py`: vías pecuarias y cañadas reales. Necesita `shapely` y `pyproj`.

</details>

## Contribuir

¿Echas en falta una capa o has visto un error en el mapa? Abre una incidencia desde [Issues](https://github.com/Suntsun/mapa-medioambiental-madrid/issues/new/choose) y elige el formulario que corresponda:

- **Proponer una capa nueva:** indica qué capa quieres, en qué zona y, si la conoces, la fuente oficial de los datos.
- **Avisar de un error:** cuéntanos qué capa falla, dónde (municipio o zona) y qué esperabas ver.

## Licencia

El código se publica bajo licencia [PolyForm Noncommercial 1.0.0](LICENSE): puedes verlo, usarlo y modificarlo gratis para fines no comerciales (uso personal, estudio, investigación, docencia, ONG y administraciones), pero no venderlo ni usarlo con fines comerciales. Para un uso comercial, escríbeme. Las versiones publicadas antes del 18 de diciembre de 2026 se distribuyeron bajo licencia MIT.

Los datos conservan la licencia de cada fuente: IDEM de la Comunidad de Madrid (CC BY 4.0), OpenStreetMap (ODbL), MITECO (según su aviso legal) e IGN. Los ficheros de `data/` no están cubiertos por la licencia del código. Los derivados de OpenStreetMap (ríos, arroyos, algunos tramos de vías pecuarias y el tramo urbano de la Cañada Real Galiana) se distribuyen bajo ODbL: © colaboradores de OpenStreetMap. Consulta cada capa más arriba para ver su fuente concreta.

En la flora (`flora/`), los textos de Wikipedia se reutilizan bajo CC BY-SA, cada foto de Wikimedia Commons conserva su licencia y su autor (indicados en su ficha), y los datos de Wikidata son CC0.
