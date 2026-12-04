# Callejea — diseño (v1)

Fecha: 2026-12-04 · URL prevista: `callejea.pages.dev` · Repo: `Pedrocova13/callejea` (público)

## Intención

Un guía turístico de bolsillo para el celular. Estás en una ciudad, tocas "Cerca de mí" y la app te cuenta qué tienes alrededor: qué es cada lugar, su historia, por qué vale la pena, un dato curioso. Te lo puede leer en voz alta mientras caminas. Sirve también para preparar el viaje desde casa y para usarla sin datos en el extranjero.

Es pública, gratis y sin cuentas. Lo guardado vive en el navegador.

## Objetivos

1. **Cerca de mí:** lugares interesantes alrededor (monumentos, museos, iglesias, plazas, miradores, edificios históricos, naturaleza), ordenados por distancia, en lista y mapa.
2. **Ficha del lugar:** explicación amena en español, foto, horario y precio si se conocen, web oficial si existe, botón "Cómo llegar" (Google Maps y Apple Maps), fuente y licencia visibles.
3. **Versión guía con IA (opcional por lugar):** botón que reescribe el texto de Wikipedia en tono de guía, con tres modos: *Normal*, *Para niños*, *En 30 segundos*.
4. **Audioguía:** lee la explicación con la voz en español del sistema, con pausa/seguir/parar.
5. **Modo caminata (opcional):** con la app abierta, avisa al pasar cerca de un lugar interesante.
6. **Buscar ciudad o destino** para planificar sin estar allí.
7. **Mi viaje:** guardar lugares, verlos en un mapa como ruta del día ordenada.
8. **Offline:** al guardar una ciudad o Mi viaje, descargar explicaciones, fotos y mapa de esa zona.
9. Explicaciones también en inglés (selector de idioma de la explicación; la interfaz queda en español). En inglés se usa el artículo de en.wikipedia; si no existe, se muestra el texto en español con un aviso. La versión guía con IA sale en el idioma elegido (`outLang`) y cuenta para el mismo límite diario. Wikivoyage también cambia a en. *(Decisión del constructor.)*

## No objetivos (v1)

Cuentas o sincronización entre dispositivos; itinerarios de varios días; reseñas o contenido de usuarios; navegación paso a paso; app nativa; generar textos de IA sin conexión; interfaz en otros idiomas.

## Anti-objetivos (fallaría aunque "funcione")

- La IA inventa datos, fechas, horarios o precios que no están en la fuente.
- La app guarda o envía la ubicación a un servidor propio.
- Gasta batería con GPS continuo fuera del modo caminata.
- Parece una plantilla genérica o se lee mal al sol.
- Incumple las políticas de uso de OSM, OpenFreeMap, Nominatim o Wikimedia.

## Restricciones

- Móvil primero, una mano, sol directo: objetivos táctiles ≥ 48 px, texto base ≥ 17 px, contraste WCAG AA (apuntar a AAA en texto principal), modo oscuro opcional (sigue al sistema + interruptor).
- WCAG 2.2 AA y usable con lector de pantalla (TalkBack/VoiceOver).
- Permiso de ubicación solo al tocar "Cerca de mí", con explicación previa de para qué. Si lo rechaza: mensaje claro y acceso directo a buscar.
- Bajo consumo de datos: fotos a 640 px de ancho máximo (miniaturas de Wikimedia), nada se descarga en segundo plano salvo lo que el usuario pidió guardar.
- Licencias visibles: Wikipedia/Wikivoyage CC BY-SA 4.0, Wikidata CC0, fotos de Commons con autor y licencia, mapa © OpenStreetMap (ODbL) y OpenFreeMap/OpenMapTiles.
- Textos de la interfaz en español natural (pasan por la skill humanizer).

## Enfoques considerados

| Enfoque | Ventaja | Contra | Decisión |
|---|---|---|---|
| **MapLibre GL + OpenFreeMap** (vectorial) | OpenFreeMap permite descargas offline iniciadas por el usuario (≤ 3.000 teselas, ≤ 50 MB, ≤ 4 peticiones paralelas, User-Agent propio). Estilo teñible con la paleta propia. | MapLibre pesa bastante y requiere WebGL. | **Elegido por el usuario** |
| Leaflet + teselas OSM | Muy liviano. | La política de OSM prohíbe "prefetch features": sin mapa offline salvo zonas ya vistas. Look estándar. | Descartado |
| React + Vite | — | Build y peso extra sin beneficio. | Descartado |

**IA:** se eligió el modelo híbrido con Cloudflare Workers AI (opción B). Se descartó "sin IA" (textos de enciclopedia, no de guía) y Claude API (en una app pública el abuso se convierte en factura).

## Decisiones tomadas

### Arquitectura

- Sitio estático en Cloudflare Pages, **JS moderno sin framework ni bundler** (módulos ES), como el proyecto de referencia `C:\Users\Lenovo\Documents\sintonia`: `index.html`, `styles.css`, `src/*.js`, `sw.js`, `manifest.webmanifest`, `scripts/build.mjs` que copia a `dist/`, tests con `node --test`.
- MapLibre GL JS **copiado al repo** (`assets/vendor/`), no desde CDN, para que el service worker lo cachee.
- Todas las APIs de datos se llaman **desde el navegador** (CORS comprobado el 2026-12-04: Wikipedia API y REST, Wikivoyage, Wikidata, Overpass, Nominatim y teselas responden `Access-Control-Allow-Origin: *`).
- Único servidor: **Pages Function `/api/guia`** para la IA (bindings `AI`, KV `GUIA_CACHE`, secreto `TURNSTILE_SECRET`).
- Despliegue: GitHub Actions `.github/workflows/deploy.yml` con `cloudflare/wrangler-action@v3`, igual que sintonia (`npm test` → `npm run build` → `pages deploy dist --project-name callejea --branch main`). Secreto `CLOUDFLARE_API_TOKEN` y variable `CLOUDFLARE_ACCOUNT_ID` en el repo; el usuario crea el token siguiendo una guía paso a paso.

### Fuentes de datos

- **Lugares cercanos (cambiado el 2026-12-04 durante la construcción, ver nota):** Wikipedia `generator=geosearch` en es y en en paralelo (radio 1,5 km ampliable a 5 km, 50 por idioma), con coordenadas, miniatura e id de Wikidata; se unen por id de Wikidata prefiriendo el artículo en español. Se descartan los de tipo de coordenada `city`, `adm*`, `country`, `state`, `railwaystation`, `airport`, `event`. Luego una consulta SPARQL a Wikidata (≈ 20–45 KB) trae el tipo (P31, con etiqueta en español), el número de idiomas (notoriedad), la foto (P18) y la web (P856): se descartan personas, eventos, períodos, divisiones administrativas, ciudades, estaciones, empresas y universidades; la categoría sale de la etiqueta del tipo. Si SPARQL falla, se muestran sin clasificar.
- **Horario, precio y web de OSM:** al abrir un lugar, una consulta Overpass pequeña (el elemento con esa etiqueta `wikidata` a ≤ 150 m, límite 6 s). Si no responde, no se muestran (nunca se inventan).
- *Nota del cambio:* el 2026-12-04 la instancia pública de Overpass tardó 41,7 s en la consulta de lugares y después respondió 502 "at capacity" en tres intentos y en otras dos instancias. No sirve como fuente principal de una app pública; Wikipedia respondió en ~1 s y SPARQL en ~1,2 s.
- **Texto:** Wikipedia REST `page/summary` en es; si no hay artículo en español, en inglés (vía sitelinks de Wikidata), avisando "Texto disponible solo en inglés". Para la IA se usa el texto más largo (`prop=extracts`, unos 4.000 caracteres).
- **Foto:** miniatura del resumen de Wikipedia o, si no hay, `P18` de Wikidata; autor y licencia desde Commons (`imageinfo` + `extmetadata`).
- **Datos estructurados (Wikidata):** web oficial (`P856`) y foto (`P18`) cuando OSM no los trae. Horario/precio solo si existen en OSM o Wikidata; si no, no se muestra nada (nunca se inventa).
- **Consejos de ciudad:** Wikivoyage es (secciones "Comprender" y "Ver"), en la vista de ciudad.
- **Vista de una ciudad buscada:** mismos filtros que "Cerca de mí", en un radio de 3 km alrededor del punto de Nominatim, con un tope de 60 lugares. Si hay más, se priorizan los que tienen artículo en Wikipedia con más idiomas (sitelinks de Wikidata). Botón "Ampliar a 6 km". Esto es lo que guarda "Guardar para usar sin conexión" en esa vista. *(Decisión del constructor.)*
- **Buscar ciudad:** Nominatim con `accept-language=es`, **solo al enviar** (sin autocompletar), mínimo 1 s entre peticiones, resultados en caché local. Ordenar por `importance`. El navegador envía el Referer de la app como identificación.

### Privacidad

- La ubicación nunca va a un servidor propio. Para buscar lugares, las coordenadas se redondean a 3 decimales (~100 m) antes de enviarlas a Overpass/Wikipedia.
- Texto en la app: la ubicación se usa solo en tu teléfono y no se guarda en ningún servidor nuestro. Para encontrar lugares se manda una posición aproximada a OpenStreetMap y Wikipedia.

### IA (`/api/guia`)

- `GET /api/guia?k=<clave>` devuelve una versión ya generada desde KV (sin Turnstile, cacheable).
- `POST /api/guia` `{ wikiLang, pageId, mode, outLang, turnstileToken }` genera la versión:
  - El servidor **descarga él mismo** el texto de Wikipedia por `pageId` (no acepta texto del cliente, para que no sirva como proxy de IA gratis).
  - Clave de caché: `${wikiLang}:${pageId}:${revId}:${mode}:${outLang}`, TTL 90 días.
  - Verifica Turnstile en cada generación.
  - Límite por IP: 15 generaciones al día. Tope global: 130 generaciones al día, por debajo de la cuota gratis de 10.000 neuronas. La cuenta está en el **plan Free** (confirmado por el usuario): pasarse de la cuota solo hace fallar la llamada, sin costo. Por eso alcanzan contadores en KV aunque sean eventualmente consistentes, y un error de Workers AI se trata igual que el tope alcanzado. Cuando se alcanza, responde 429 y la app sigue mostrando el texto de Wikipedia con un aviso.
  - Modelo: `@cf/mistralai/mistral-small-3.1-24b-instruct` (estimación propia: ~68 neuronas por explicación, ~140/día). Se prueba la calidad en Santiago, Valparaíso y Roma. Si no convence, se prueba `llama-3.3-70b-instruct-fp8-fast` (~80/día).
  - Prompt: reescribir y resumir **solo** lo que dice el texto fuente; prohibido añadir fechas, cifras, horarios o datos ausentes; si el texto no da un dato curioso, no inventarlo.
- **La IA no bloquea el lanzamiento:** la app funciona entera sin ella. Si ningún modelo pasa la prueba de calidad, se publica con el botón oculto (variable `AI_ENABLED`) y se retoma después. *(Decisión del constructor.)*
- En la ficha, debajo de la versión guía: "Versión guía hecha con IA a partir de Wikipedia: [artículo] (CC BY-SA 4.0)". El texto original sigue a un toque.

### Audioguía

- `speechSynthesis`, voz preferida en este orden: es-CL, es-419/es-US, es-MX, es-ES, cualquier `es-*`. En inglés, `en-*`.
- Leer por frases (Chrome corta los textos largos); botones Reproducir/Pausa y Parar; el estado se anuncia al lector de pantalla.
- Si el navegador no tiene voz en español, el botón explica por qué no está disponible.

### Modo caminata

- Solo al activarlo: `watchPosition` con `maximumAge` de 15 s. Se apaga al salir de la vista o al ocultarse la página (`visibilitychange`).
- Aviso (vibración + tarjeta + sonido opcional) al quedar a ≤ 60 m de un lugar no avisado antes en la sesión; opción "leer automáticamente".
- Vuelve a pedir lugares cuando te alejas > 600 m del último punto consultado.
- Screen Wake Lock opcional, con aviso de consumo.

### Mi viaje y ruta del día

- Lista de lugares guardados en `localStorage` (objetos reducidos: id, nombre, coordenadas, categoría, título de Wikipedia, idioma).
- **Agrupado por zona:** cada lugar se asigna al grupo de otro lugar guardado que esté a menos de 15 km; si no hay ninguno, abre un grupo nuevo, con el nombre de la ciudad desde la que se guardó. Roma y Florencia quedan en grupos separados. La ruta y la descarga offline se hacen por grupo, así el rectángulo del mapa no explota. *(Decisión del constructor.)*
- "Ruta del día" (por grupo): orden por vecino más cercano desde tu posición (o desde el primer lugar si no hay GPS), mejorado con 2-opt. Línea en el mapa, distancia total "en línea recta" y tiempo a pie estimado (4,5 km/h, marcado como estimación).
- "Abrir ruta en Google Maps": URL `dir` con `travelmode=walking` y hasta 9 paradas intermedias; si hay más, se divide en tramos.
- Se puede reordenar a mano (botones subir/bajar, accesibles; no solo arrastrar).

### Offline

- **Cascarón de la app** en caché (network-first para archivos propios, como sintonia).
- **"Guardar para usar sin conexión"** en una ciudad (lugares cargados en esa vista) o en Mi viaje:
  - Textos (resumen + extracto + versión IA si ya se generó) en IndexedDB.
  - Fotos (640 px) en Cache Storage.
  - Mapa: teselas vectoriales de OpenFreeMap del rectángulo que cubre los lugares, zooms 12–16, cortando para no pasar de 3.000 teselas ni 50 MB; 4 descargas paralelas. Más estilo, sprites y glifos latinos.
  - **Las descargas offline del mapa pasan por la Pages Function `/api/tile`**, que añade `User-Agent: Callejea/1.0 (+https://callejea.pages.dev)`. Motivo: los términos de OpenFreeMap (comprobados el 2026-12-04) exigen un User-Agent propio en las descargas offline, y un navegador no puede fijar `User-Agent` en `fetch` porque es una cabecera prohibida. El proxy solo acepta rutas de teselas/estilo/glifos/sprites de `tiles.openfreemap.org`, cachea en el borde (`caches.default`) para que dos usuarios que guardan la misma ciudad no repitan descargas, y no se usa para ver el mapa normal en línea (eso va directo desde el navegador). *(Decisión del constructor.)*
  - Barra de progreso, cancelar, tamaño estimado antes de empezar, `navigator.storage.persist()`.
- Lista "Guardado sin conexión" con tamaño y botón para borrar cada uno.
- Sin conexión: indicador visible. Las acciones que necesitan red (buscar, IA, cargar lugares nuevos) se desactivan con explicación.

### Navegación de la app

Barra inferior con tres pestañas: **Cerca** · **Buscar** · **Mi viaje**. Ficha del lugar como hoja que sube desde abajo, a pantalla completa en móvil. Página de **Créditos y privacidad**. Rutas con hash (`#/lugar/es/12345`) para que se puedan compartir.

### SEO (es pública)

`index.html` con contenido real sin JS: título, descripción, qué hace y cómo se usa. Metadatos Open Graph, `robots.txt`, `sitemap.xml`, icono y manifiesto PWA. Idioma `es`.

### Tests (lógica)

Distancia haversine; orden por cercanía; armado de la ruta (vecino más cercano + 2-opt); división de la ruta en tramos para Google Maps; normalizar la respuesta de Overpass a lugares; elegir artículo es/en; lista y conteo de teselas para un rectángulo con tope; manifiesto de lo que se guarda offline y su borrado; clave de caché de la IA; límites por IP y global; construcción del prompt; trocear texto en frases para la voz; redondeo de coordenadas.

## Lo que queda al constructor

- Dirección visual concreta (paleta, tipografías, iconos, estilo del mapa): la definen las fases de diseño.
- Textos exactos de la interfaz.
- Detalles de la consulta Overpass y del filtro del respaldo geosearch, mientras cumplan los criterios de arriba.
- Esquema de IndexedDB y nombres de cachés.
- Si el límite por IP usa KV o el binding de Rate Limiting de Cloudflare.
