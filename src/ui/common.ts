export function escapeHtml(value: string) {
  const node = document.createElement("span");
  node.textContent = value;
  return node.innerHTML.replaceAll('"', "&quot;");
}
export function button(id: string, action: string, label: string, cls = "btn", attrs = "") {
  return `<button class="${cls}" data-testid="${id}" data-act="${action}" ${attrs}>${label}</button>`;
}
export function mark(screen: string, tools = "") {
  return `<div class="top">${button(`${screen}.home`, "home", "Passalong", "mark")}<span class="sp"></span>${tools}</div>`;
}
export function tool(id: string, action: string, label: string, on: boolean) {
  return button(id, action, label, "tool", `aria-pressed="${on}"`);
}
