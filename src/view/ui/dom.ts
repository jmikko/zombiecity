/** Minimal DOM helpers for the HTML overlay UI. */

export function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', parent?: HTMLElement): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  parent?.appendChild(e);
  return e;
}

/** Replace innerHTML only when it changed (keeps hover/focus stable). */
export function setHtml(e: HTMLElement, html: string): void {
  if (e.dataset.html === html) return;
  e.dataset.html = html;
  e.innerHTML = html;
}

export function bar(label: string, value: number, max: number, color: string, invert = false): string {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return `<div class="bar"><span class="bar-label">${esc(label)}</span><div class="bar-track"><div class="bar-fill${invert ? ' invert' : ''}" style="width:${pct.toFixed(1)}%;background:${color}"></div></div><span class="bar-value">${Math.round(value)}</span></div>`;
}

/** Delegate clicks on [data-action] descendants of root. */
export function onAction(root: HTMLElement, handler: (action: string, data: DOMStringMap) => void): void {
  root.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest('[data-action]') as HTMLElement | null;
    if (!t || !root.contains(t)) return;
    e.preventDefault();
    handler(t.dataset.action as string, t.dataset);
  });
}
