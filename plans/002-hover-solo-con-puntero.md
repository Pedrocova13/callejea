# 002 · Hover solo en dispositivos con puntero
Severidad: LOW · Commit base: a37d91d

## Ahora
`.btn:hover`, `.btn-primary:hover`, `.icon-btn:hover`, `.bar-info:hover` (styles.css:126,130,135,236) sin condición: en el teléfono el botón queda oscuro tras tocarlo.

## Cambio
Envolver esas cuatro reglas en `@media (hover: hover) and (pointer: fine) { … }`. No tocar `:active` ni `:focus-visible`.

## Verificar
Emulación móvil: tocar "Guardar en Mi viaje" y comprobar que no queda en color de hover. Escritorio: el hover sigue.
