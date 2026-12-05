# Callejea · sistema de diseño

Sacado del código publicado (`styles.css`, `src/ui/`). Si cambias un valor, cámbialo aquí también.

## Idea

Una billetera de pasajes: cada lugar es un cupón de papel con su distancia en grande a la izquierda, una línea perforada y el nombre en letra condensada. Lo que ya visitaste lleva un sello "VISTO" con la fecha. Mi viaje es el talonario: cupones en orden unidos por la línea perforada del tramo a pie.

Modo de las pantallas: Operate (completar una tarea en la calle, con una mano y a pleno sol). La identidad vive en los detalles (perforado, sello, mayúsculas condensadas), no en adornos.

## Color

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `--navy` | #0d1b3d | #0d1b3d | barra superior, pestañas, botón presionado |
| `--red` | #d7262d | #d7262d | botón principal, acento |
| `--coupon` | #ffffff | #13224a | fondo de cupones y paneles |
| `--stock` | #f2f2f0 | #0a1430 | fondo de página y de la hoja |
| `--ink` | #0d1b3d | #f2f2f0 | texto |
| `--muted` | #4a5470 | #b8c0d6 | texto secundario |
| `--carbon` | #26358b | #a9b8ff | distancia del cupón (tinta de calco) |
| `--stamp` | #c8222a | #ff8a80 | sello VISTO (4,5:1 sobre `--stock` y `--coupon`) |
| `--rule` / `--hair` | #8a93a8 / #d5d9e2 | #6b7694 / #24345e | perforado / bordes finos |
| `--focus` | #d7262d | #ff8a80 | anillo de foco de 3 px |

El tema sigue al teléfono salvo que se elija en Créditos (`localStorage` `callejea.theme`). El mapa usa los estilos positron (claro) y dark de OpenFreeMap.

## Tipografía

- Títulos, etiquetas, botones, distancias: Barlow Condensed 500/600/700, en mayúsculas con 0,02–0,1em de espaciado.
- Texto: Atkinson Hyperlegible Next 400–700, base 17 px.
- Escala: 14 · 16 · 17 · 20 · 26 · 36 px (`--t-xs` … `--t-2xl`).
- Medida de lectura: 52ch (unos 72 caracteres con Atkinson). `text-wrap: balance` en títulos y `pretty` en párrafos.
- Fuentes servidas desde `assets/fonts` (SIL OFL), sin servicios externos.

## Espacio y forma

- Espaciado: 4 · 8 · 12 · 16 · 24 · 32 · 48 px (`--s-1` … `--s-7`).
- Radio 2 px: papel, no tarjetas redondeadas.
- Objetivos táctiles de 48 px (`--tap`); botones pequeños de 44 px.
- Barra superior de 56 px y pestañas inferiores de 64 px, con `safe-area-inset`.

## Componentes

- Cupón (`.coupon`): rejilla distancia | perforado | nombre, categoría y sello. Todo el cupón es un enlace a la ficha.
- Hoja de ficha (`dialog#sheet`): sube desde abajo, cierre fijo arriba, Esc y toque fuera cierran, el foco vuelve al cupón.
- Segmentado (`.seg`): grupo de botones con `aria-pressed` (idioma, estilo de la versión guía, apariencia, zonas de Mi viaje).
- Tramo (`.leg`): línea discontinua entre cupones de Mi viaje con minutos y metros.
- Sello (`.stamp`): borde y texto en `--stamp`, girado; solo aparece animado la primera vez.

## Movimiento

| Qué | Duración | Curva |
|---|---|---|
| Hoja que sube | 280 ms | `--ease-drawer` cubic-bezier(0.32, 0.72, 0, 1) |
| Fondo de la hoja | 200 ms | `--ease-out` cubic-bezier(0.16, 1, 0.3, 1) |
| Sello nuevo | 90 ms | `--ease-out`, de escala 1,6 a 1 |
| Botón / cupón al tocar | 80–120 ms | `--ease-out`, 1 px hacia abajo |

Cerrar es instantáneo. Con `prefers-reduced-motion` todo dura 0,01 ms y el mapa salta sin animar. El hover solo existe con puntero fino.

## Imágenes

Íconos: trazos SVG propios en `src/ui/dom.js`. Iconos de la app e imagen para compartir: dibujados en el navegador desde `assets/icon.svg` con las fuentes de la página, sin imágenes externas. Las fotos de lugares vienen de Wikimedia Commons con su autor y licencia al pie.
