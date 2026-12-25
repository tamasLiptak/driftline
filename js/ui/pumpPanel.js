// Fuel stop of the traffic mode: a line that says the car can be switched here, and the choice between the cars.
// It only chooses; how a car looks and what is built into it stays in the garage of the menu.
import { h, textSetter, onChange } from './dom.js';

const PS_PER_KW = 1.35962;

/**
 * @param {object[]} cars specs { id, name }
 * @param {{ specOf(id): object, paintOf(id): string|null, onPick(id): void }} hooks specOf: with its garage parts; onPick: a click on a card
 */
export function createPumpPanel(cars, { specOf, paintOf, onPick }) {
  const key = h('kbd', null, 'Enter'), line = h('span'), prompt = h('div.pump-prompt', { role: 'status' }, key, line);
  const setKey = textSetter(key), setLine = textSetter(line), setShown = onChange((on) => prompt.classList.toggle('is-on', on));
  const rows = cars.map((c) => {
    const paint = h('span.pump-paint'), power = h('span'), weight = h('span'), now = h('span.pump-now', null, 'Driving');
    // A click must not take the keyboard away from the car.
    const el = h('div.pump-car', { role: 'option', on: { pointerdown: (e) => { e.preventDefault(); onPick(c.id); } } }, paint, h('strong', null, c.name), h('span.pump-data', null, power, weight), now);
    return { id: c.id, el, paint, power, weight, now };
  });
  const title = h('span.hud-label'), foot = h('p.pump-foot');
  const panel = h('div.pump-panel', { role: 'listbox', 'aria-label': 'Switch car' }, title, h('div.pump-cars', null, rows.map((r) => r.el)), foot);
  panel.hidden = true;

  return {
    prompt, panel,
    /** The line at the lower edge; spot: { number } or null, stopped: the car stands. */
    hint(spot, stopped, pad) {
      setShown(!!spot);
      if (!spot) return;
      key.hidden = !stopped; setKey(pad ? 'D-pad down' : 'Enter');
      setLine(stopped ? 'Switch car' : `Pump ${spot.number} · Stop here to switch cars`);
    },
    /** Show the choice. current: id of the car that stands at the pump. */
    open(spot, current, pad) {
      title.textContent = `Pump ${spot.number} · Switch car`;
      foot.textContent = pad ? 'D-pad left and right: choose · A: switch · B: stay' : 'A and D: choose · Enter: switch · Esc: stay';
      for (const r of rows) {
        const s = specOf(r.id);
        r.paint.style.background = paintOf(r.id) ?? '#8a8f94'; r.now.hidden = r.id !== current;
        r.power.textContent = `${Math.round(s.powerKw * PS_PER_KW)} hp`; r.weight.textContent = `${Math.round(s.mass).toLocaleString('en-US')} kg`;
      }
      panel.hidden = false;
    },
    select(id) { for (const r of rows) { r.el.classList.toggle('is-on', r.id === id); r.el.setAttribute('aria-selected', String(r.id === id)); } },
    close() { panel.hidden = true; },
  };
}
