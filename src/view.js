const $ = (id) => document.getElementById(id);
const paths = {
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M10 3h4l1 3 2 1 3-1 2 4-2 2v1l2 2-2 4-3-1-2 1-1 3h-4l-1-3-2-1-3 1-2-4 2-2v-1l-2-2 2-4 3 1 2-1z"/>',
  compact:
    '<rect x="3" y="4" width="18" height="16" rx="3"/><rect x="11" y="11" width="7" height="6" rx="1"/>',
  screen:
    '<rect x="2" y="3" width="20" height="14" rx="3"/><path d="M12 17v4M7 21h10"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 10h18M8 15h3"/>',
  mic: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3M9 22h6"/>',
  mute: '<path d="M9 5a3 3 0 0 1 6 1v5M9 9v3a3 3 0 0 0 5 2M5 11v1a7 7 0 0 0 12 5M19 13v-2M12 19v3M3 3l18 18"/>',
  cursor: '<path d="m4 3 16 9-7 1-3 7z"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  shield: '<path d="m12 3 8 3v6q-1 6-8 10-7-4-8-10V6zM8.5 12l2.5 2.5 4.5-5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  send: '<path d="M12 20V4m-7 7 7-7 7 7"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor"/>',
  expand: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  globe:
    '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  code: '<path d="m7 7-5 5 5 5M17 7l5 5-5 5M14 4l-4 16"/>',
  cpu: '<rect x="5" y="5" width="14" height="14" rx="3"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
};
function icon(name) {
  return (
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    (paths[name] || "") +
    "</svg>"
  );
}
document.querySelectorAll("[data-icon]").forEach((el) => {
  el.innerHTML = icon(el.dataset.icon);
  el.style.display = "inline-flex";
  if (el.dataset.icon === "down") el.firstElementChild.style.width = "13px";
});
for (let i = 0; i < 8; i++) {
  const petal = document.createElement("i");
  petal.style.transform = "rotate(" + i * 45 + "deg)";
  $("logo").appendChild(petal);
}
function openPanel(title) {
  $("panelTitle").textContent = title;
  $("panelBody").replaceChildren();
  $("modal").showModal();
  return $("panelBody");
}
function closePanel() {
  $("modal").close();
}
$("close").onclick = closePanel;
$("modal").onclick = (e) => {
  if (e.target === $("modal")) closePanel();
};
function addButton(parent, label, cls, fn) {
  const button = document.createElement("button");
  button.className = cls;
  button.textContent = label;
  button.onclick = fn;
  parent.appendChild(button);
  return button;
}
function addText(parent, text) {
  const p = document.createElement("p");
  p.textContent = text;
  parent.appendChild(p);
}
function option(parent, title, desc, symbol, selected, fn) {
  const b = addButton(parent, "", "option" + (selected ? " selected" : ""), fn);
  b.innerHTML =
    '<div class="optionicon">' +
    icon(symbol) +
    "</div><div><strong></strong><small></small></div>" +
    (selected ? '<span class="tick">' + icon("check") + "</span>" : "");
  b.querySelector("strong").textContent = title;
  b.querySelector("small").textContent = desc;
}
function showResponse(title, text) {
  const r = $("response");
  r.replaceChildren();
  const top = document.createElement("div");
  top.style.cssText =
    "display:flex;align-items:center;justify-content:space-between";
  const strong = document.createElement("strong");
  strong.textContent = title;
  top.appendChild(strong);
  const close = addButton(top, "", "icon", resetResponse);
  close.innerHTML = icon("close");
  close.setAttribute("aria-label", "Dismiss");
  r.appendChild(top);
  const content = document.createElement("div");
  content.textContent = text;
  r.appendChild(content);
  $("suggestions").style.display = "none";
  r.classList.add("visible");
}
function resetResponse() {
  $("response").replaceChildren();
  $("response").classList.remove("visible");
  $("suggestions").style.display = "flex";
}
