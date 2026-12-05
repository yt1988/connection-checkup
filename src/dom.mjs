// Filling a slot the page has already laid out. Element.replaceChildren is Chrome 86 / Safari 14: an iOS 13 or old
// Android WebView has no such method, and every slot of the report (a frame, a result list, a section) would throw
// instead of drawing its result. Emptying the node and appending one by one does the same job there.

export function replaceKids(el, ...nodes) {
  if (typeof el.replaceChildren === "function") { el.replaceChildren(...nodes); return; }
  el.textContent = "";
  for (const n of nodes) el.appendChild(n);
}
