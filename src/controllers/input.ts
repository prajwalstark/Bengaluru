/** Keyboard, mouse and touch state polled by the controllers once per simulation step. */
export const input = {
  keys: new Set<string>(),
  dx: 0, dy: 0, wheel: 0, // accumulated since the last step
  dragging: false, button: 0, locked: false,
  /** on-screen joystick for touch devices, -1..1 */
  stick: { x: 0, y: 0, up: 0 },
  mx: 0, my: 0,
};
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export const axis = (neg: string[], pos: string[]) => (pos.some((k) => input.keys.has(k)) ? 1 : 0) - (neg.some((k) => input.keys.has(k)) ? 1 : 0);
export const down = (...k: string[]) => k.some((x) => input.keys.has(x));
export function endInputStep() { input.dx = input.dy = input.wheel = 0 }

export const pressHandlers = new Set<(code: string, e: KeyboardEvent) => void>();

export function bindInput(el: HTMLElement) {
  const kd = (e: KeyboardEvent) => {
    if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(Space|Arrow)/.test(e.code)) e.preventDefault();
    if (!input.keys.has(e.code)) for (const h of pressHandlers) h(e.code, e);
    input.keys.add(e.code);
  };
  const ku = (e: KeyboardEvent) => input.keys.delete(e.code);
  const clear = () => { input.keys.clear(); input.dragging = false };
  const pd = (e: PointerEvent) => { input.dragging = true; input.button = e.button; el.setPointerCapture(e.pointerId); (document.activeElement as HTMLElement | null)?.blur?.() };
  const pm = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    input.mx = ((e.clientX - r.left) / r.width) * 2 - 1; input.my = 1 - ((e.clientY - r.top) / r.height) * 2;
    if (input.dragging || input.locked) { input.dx += e.movementX; input.dy += e.movementY }
  };
  const pu = () => { input.dragging = false };
  const wh = (e: WheelEvent) => { e.preventDefault(); input.wheel += Math.sign(e.deltaY) * Math.min(3, Math.abs(e.deltaY) / 60) };
  const lock = () => { input.locked = document.pointerLockElement === el };
  const ctx = (e: Event) => e.preventDefault();
  addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('blur', clear);
  el.addEventListener('pointerdown', pd); el.addEventListener('pointermove', pm); el.addEventListener('pointerup', pu); el.addEventListener('pointercancel', pu);
  el.addEventListener('wheel', wh, { passive: false }); el.addEventListener('contextmenu', ctx); document.addEventListener('pointerlockchange', lock);
  return () => {
    removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('blur', clear);
    el.removeEventListener('pointerdown', pd); el.removeEventListener('pointermove', pm); el.removeEventListener('pointerup', pu); el.removeEventListener('pointercancel', pu);
    el.removeEventListener('wheel', wh); el.removeEventListener('contextmenu', ctx); document.removeEventListener('pointerlockchange', lock);
  };
}

/** a press that did not turn into a drag */
export function onClick(el: HTMLElement, fn: (nx: number, ny: number) => void) {
  let x = 0, y = 0, t = 0; const d = (e: PointerEvent) => { x = e.clientX; y = e.clientY; t = e.button === 0 ? performance.now() : 0 };
  const u = (e: PointerEvent) => { if (t && performance.now() - t < 450 && Math.hypot(e.clientX - x, e.clientY - y) < 5 && !input.locked) { const r = el.getBoundingClientRect(); fn(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2) } };
  el.addEventListener('pointerdown', d); el.addEventListener('pointerup', u); return () => { el.removeEventListener('pointerdown', d); el.removeEventListener('pointerup', u) };
}
