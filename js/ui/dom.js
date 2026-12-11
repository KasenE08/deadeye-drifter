// Tiny DOM helpers shared by the app shell, menus and the update system.

/** el('div', {class:'x', onClick: fn}, children) */
export function el(tag, attrs = {}, children = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') n.className = v;
    else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) n.style.setProperty(sk, sv); else n.style[sk] = sv; } }
    else if (k === 'html') n.innerHTML = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(children)) {
    if (c == null || c === false) continue;
    n.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return n;
}

function root() {
  let r = document.getElementById('modal-root');
  if (!r) { r = el('div', { id: 'modal-root' }); document.body.appendChild(r); }
  return r;
}

/**
 * Pixel-panel modal.
 * @param {{id?:string,title:string,body:any,buttons:{label:string,id?:string,primary?:boolean,danger?:boolean,onClick:Function}[], wide?:boolean}} o
 */
export function modal(o) {
  const btns = el('div', { class: 'px-btns' }, o.buttons.map((b) =>
    el('button', { class: 'px-btn' + (b.primary ? ' primary' : '') + (b.danger ? ' danger' : ''), id: b.id, onClick: (e) => { e.stopPropagation(); b.onClick(); } }, b.label)));
  const panel = el('div', { class: 'px-panel modal-panel' + (o.wide ? ' wide' : ''), role: 'dialog' }, [
    el('div', { class: 'px-title' }, o.title),
    el('div', { class: 'px-body' }, o.body),
    btns,
  ]);
  const back = el('div', { class: 'modal-back', id: o.id }, [panel]);
  root().appendChild(back);
  return { el: back, close: () => back.remove() };
}

let toastTimer = 0;
export function toast(text, ms = 2200) {
  let t = document.getElementById('toast');
  if (!t) { t = el('div', { id: 'toast', class: 'px-toast' }); document.body.appendChild(t); }
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
