# 001 · Hoja de ficha: curva de drawer y fondo que entra con fundido
Severidad: MEDIUM · Commit base: a37d91d

## Ahora (styles.css:193-195)
```css
.sheet[open] { animation: sheet-up 280ms var(--ease-out); }
@keyframes sheet-up { from { transform: translateY(40px); opacity: 0; } }
.sheet::backdrop { background: rgb(13 27 61 / 0.55); }
```
El fondo oscuro aparece de golpe y la hoja usa la curva expo genérica.

## Cambio
1. Junto a `--ease-out` (styles.css:44) añadir `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);`.
2. `.sheet[open]` usa `280ms var(--ease-drawer)`.
3. `.sheet[open]::backdrop { animation: fade-in 200ms var(--ease-out); }` y `@keyframes fade-in { from { opacity: 0; } }`.
Fuera de alcance: animación de cierre (cerrar instantáneo está bien: salir más rápido que entrar).

## Verificar
Abrir y cerrar una ficha a 375×812; en DevTools > Animations al 10 %: el fondo funde, la hoja sube sin rebote. Con prefers-reduced-motion la regla global deja ambas en 0,01 ms.
