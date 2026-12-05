import { h } from './dom.js';

export function renderBuscar(root) {
  root.append(h('div', { class: 'panel' }, h('h1', { class: 'panel-title', text: 'En construcción' })));
}
