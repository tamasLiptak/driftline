// DRIFTLINE garage in two steps: first a car, then its paint, wheels, body, light and parts, each a page with a few rows. Every
// change counts at once and is saved; the camera in the hall goes to the part of the chosen row. Every choice is a small picture
// (motif.js), cars and body parts in the player's own paint.
import { h } from '../dom.js';
import { createList, wrapStep } from './list.js';
import { createSign } from './sign.js';
import { prepareMotifs } from './motif.js';
import { PAINTS, FINISHES, FINISH_NAMES, WHEELS, WHEEL_NAMES, WHEEL_COLORS, INTAKES, SUSPENSIONS, TIRES, PART_NAMES, BODY_NAMES, UNDERGLOWS, bodyParts, defaultBuild, sameBuild } from '../../car/build.js';

const LOOK = 'Only the look.';
const ON_OFF = [[false, 'Off'], [true, 'On']];
const named = (values, names) => values.map((v) => [v, names[v] ?? String(v)]);
const wears = (name) => (b, car) => ({ car, name, hex: PAINTS[b.paint].hex }); // a picture in the paint of the car
const rim = (wheel, color, car) => (wheel === 'stock' ? { car, name: 'rim:stock' } : { name: `rim:${wheel}:${color}` });
const body = (slot) => (carId) => named(bodyParts(slot, carId), BODY_NAMES[slot]);
// part: where the camera looks (js/menu/showroom.js FOCUS_PARTS). values: a list, or a function of the car. motif(value, build, car): its
// picture, or dot(value): its colour. none: this value is the part left out. carbon: the key that makes the part bare carbon.
export const PAGES = [
  { id: 'paint', name: 'Paint', say: 'Colour, shine and design. Only the look.', rows: [
    { key: 'paint', label: 'Colour', part: 'paint', values: PAINTS.map((p, i) => [i, p.name]), dot: (v) => PAINTS[v]?.hex },
    { key: 'finish', label: 'Finish', part: 'paint', values: named(FINISHES, FINISH_NAMES), motif: (v, b) => ({ name: `finish:${v}`, hex: PAINTS[b.paint].hex }) },
    { key: 'livery', label: 'Livery', part: 'paint', values: ON_OFF, motif: (v, b, car) => wears(v ? 'car:livery' : 'car:plain')(b, car) },
  ] },
  { id: 'wheels', name: 'Wheels', say: 'Design and colour of the rims. Only the look.', rows: [
    { key: 'wheel', label: 'Design', part: 'wheel', values: named(WHEELS, WHEEL_NAMES), motif: (v, b, car) => rim(v, b.wheelColor, car) },
    { key: 'wheelColor', label: 'Colour', part: 'wheel', values: WHEEL_COLORS.map((c, i) => [i, c.name]), motif: (v, b, car) => rim(b.wheel, v, car), hidden: (b) => b.wheel === 'stock' },
  ] },
  { id: 'body', name: 'Body', say: 'Wing, front, bonnet, exhaust. Only the look.', rows: [
    { key: 'wing', label: 'Wing', part: 'rear', values: body('wing'), motif: (v, b, car) => wears(`wing:${v}`)(b, car), carbon: 'carbonWing' },
    { key: 'front', label: 'Front', part: 'front', values: body('front'), motif: (v, b, car) => wears(`front:${v}`)(b, car), carbon: 'carbonFront' },
    { key: 'bonnet', label: 'Bonnet', part: 'bonnet', values: body('bonnet'), motif: (v, b, car) => wears(`bonnet:${v}`)(b, car), carbon: 'carbonBonnet' },
    { key: 'exhaust', label: 'Exhaust', part: 'exhaust', values: body('exhaust'), motif: (v, b, car) => wears(`exhaust:${v}`)(b, car) },
  ] },
  { id: 'light', name: 'Light', say: 'Light under the car. Only the look.', rows: [
    { key: 'underglow', label: 'Underglow', part: 'under', values: UNDERGLOWS.map((c, i) => [i, c.name]), dot: (v) => UNDERGLOWS[v]?.hex, none: 0, say: 'Shines on the road around the car, best at night. Friends see it too.' },
  ] },
  { id: 'parts', name: 'Parts', say: 'Turbo, suspension, tires. These change how it drives.', drives: true, rows: [
    { key: 'turbo', label: 'Turbo', part: 'engine', values: [[false, PART_NAMES.turbo.false], [true, PART_NAMES.turbo.true]], say: 'More power at high revs.', motif: () => ({ name: 'turbo' }), none: false },
    { key: 'intake', label: 'Intake', part: 'engine', values: named(INTAKES, PART_NAMES.intake), say: 'A little more power.', motif: (v) => ({ name: `intake:${v}` }) },
    { key: 'suspension', label: 'Suspension', part: 'suspension', values: named(SUSPENSIONS, PART_NAMES.suspension), say: 'Sits lower and reacts quicker.', motif: (v) => ({ name: `suspension:${v}` }) },
    { key: 'tires', label: 'Tires', part: 'wheel', values: named(TIRES, PART_NAMES.tires), say: 'Grip holds longer, Drift slides sooner.', motif: (v) => ({ name: `tires:${v}` }) },
  ] },
];

/** A build with the keys of one page as the car came. */
export function resetPage(page, carId, build) {
  const stock = defaultBuild(carId), next = { ...build };
  for (const r of page.rows) { next[r.key] = stock[r.key]; if (r.carbon) next[r.carbon] = stock[r.carbon]; }
  return next;
}

/**
 * The screens 'garage' (all cars), 'garage-car' and 'garage-paint', '-wheels', '-body', '-light', '-parts'.
 * @param {{ cars: object[], picked: { carId }, garage: object, info(carId): { tag, line }, go(name): void, take(): void, toDrive(): boolean, chooseCar(id): void,
 *   changeCar(dir): boolean, numbers(carId): { hp, kg, ease, grip }, sound, focusOn, onRow }} o
 *   garage: see CONTRACT.md "Menu"; take: with this car to the setup of a run; toDrive: the garage was opened from there
 */
export function createGarage(o) {
  const { garage, picked, cars } = o, base = { sound: o.sound, focusOn: o.focusOn };
  const carOf = (id) => cars.find((c) => c.id === id) ?? cars[0];
  const buildOf = (id = picked.carId) => ({ ...defaultBuild(id), ...(garage.get?.(id) ?? {}) });
  const portrait = (id) => { const b = buildOf(id); return wears(b.livery ? 'car:livery' : 'car:plain')(b, id); };
  /** What stands for a page on the page of the car: the part that is on it now. */
  const SYMBOLS = {
    paint: (b) => ({ name: `finish:${b.finish}`, hex: PAINTS[b.paint].hex }), wheels: (b, id) => rim(b.wheel, b.wheelColor, id),
    body: (b, id) => wears(`wing:${b.wing}`)(b, id), light: (b, id) => ({ ...wears('car:plain')(b, id), under: UNDERGLOWS[b.underglow].hex, lit: b.underglow > 0 }), parts: () => ({ name: 'turbo' }),
  };
  let part = null;
  /** The camera of the hall; the same part again does not restart it. */
  function focus(p) { if (p === part) return; part = p; garage.focus?.(p); }

  /** Power, weight and drift of a car as bars, beside the car as it came; for its parts grip instead of weight (100 is every car's own stock). */
  function barsOf(id, parts = false) {
    const now = o.numbers(id), stock = o.numbers(id, defaultBuild(id)), clip = (v) => Math.min(1, Math.max(0.04, v));
    return [['Power', (n) => n.hp / 560], parts ? ['Grip', (n) => (n.grip - 80) / 40] : ['Weight', (n) => n.kg / 2000], ['Easy to drift', (n) => n.ease / 10]].map(([name, of]) => ({ name, part: clip(of(now)), stock: clip(of(stock)) }));
  }

  // 1: all cars
  const data = createSign();
  const every = createList(cars.map((c) => ({ label: c.name, say: o.info(c.id).line ?? '', car: c, motif: () => portrait(c.id), enter: () => o.go('garage-car'), hint: 'OK' })), { ...base, name: 'Cars',
    onRow(row, el) {
      focus('overview');
      if (picked.carId !== row.car.id) o.chooseCar(row.car.id);
      const n = o.numbers(row.car.id);
      data.set(`${n.hp} hp`, `${o.info(row.car.id).tag ?? ''}, ${n.kg.toLocaleString('en-US')} kg`);
      data.bars(barsOf(row.car.id));
      o.onRow(row, el);
    } });

  // 2: one car
  const title = h('h2.page-title');
  const turn = (dir) => { const changed = o.changeCar(dir); if (changed) { refreshCar(); o.onRow(); } return changed; };
  const sign = createSign({ change: turn, previous: 'Previous car', next: 'Next car' });
  const one = createList([
    { label: 'Take this car', go: true, motif: () => portrait(picked.carId), say: () => (o.from() === 'room' ? 'Back to the room.' : o.from() ? 'Back to your drive.' : `Drive the ${carOf(picked.carId).name}.`), enter: o.take, hint: 'OK' },
    ...PAGES.map((p) => ({ label: p.name, say: p.say, motif: () => SYMBOLS[p.id](buildOf(), picked.carId), enter: () => o.go(`garage-${p.id}`), hint: 'OK' })),
    { label: 'All cars', say: 'Every car with its data.', motif: () => portrait(cars[wrapStep(cars.findIndex((c) => c.id === picked.carId), 1, cars.length)].id), enter: () => o.go('garage'), hint: 'OK', hidden: () => !o.from() },
  ].map((r) => ({ ...r, step: turn })), { ...base, name: 'Car', onRow(row, el) { focus('overview'); o.onRow(row, el); } });
  function refreshCar() {
    const c = carOf(picked.carId), n = o.numbers(c.id);
    title.textContent = c.name;
    one.refresh();
    sign.set(c.name, `${o.info(c.id).tag ?? ''}, ${n.hp} hp`);
    sign.bars(barsOf(c.id));
  }

  // 3: paint, wheels, body, light, parts
  function page(p) {
    const label = createSign();
    const set = (next, key) => { garage.set?.(picked.carId, next, key); refresh(); };
    const refresh = () => {
      const at = list.items.at(-1) === document.activeElement;
      list.refresh();
      if (at && list.items.at(-1).hidden) o.focusOn(list.items.findLast((i) => !i.hidden)); // nothing is left to reset
      const c = carOf(picked.carId), n = o.numbers(c.id);
      if (!p.drives) label.set(c.name);
      else label.bars(barsOf(c.id, true));
      if (p.drives) label.set(`${n.hp} hp`, c.name, garage.recordClass?.(buildOf()) === 'Tuned' ? 'Tuned cars have their own best times' : '');
    };
    const rows = p.rows.map((r) => {
      // The body parts differ from car to car.
      const values = () => (typeof r.values === 'function' ? r.values(picked.carId) : r.values), at = () => Math.max(0, values().findIndex(([v]) => v === buildOf()[r.key]));
      return {
        label: r.label, part: r.part, say: r.say ?? LOOK, at,
        cells() { const b = buildOf(); return values().map(([v, name]) => ({ name, off: v === r.none, ...(r.dot ? { hex: r.dot(v) } : { motif: r.motif(v, b, picked.carId) }) })); },
        pick(i) { set({ ...buildOf(), [r.key]: values()[i][0] }, r.key); },
        extra: r.carbon && { name: 'Carbon', on: () => buildOf()[r.carbon], flip: () => set({ ...buildOf(), [r.carbon]: !buildOf()[r.carbon] }, r.carbon) },
        hidden: () => !!r.hidden?.(buildOf()),
      };
    });
    const list = createList([...rows, { label: 'Reset', part: 'overview', say: 'Everything on this page as the car came.', hint: 'Reset', small: true, hidden: () => sameBuild(buildOf(), resetPage(p, picked.carId, buildOf())), enter() { o.sound('click'); set(resetPage(p, picked.carId, buildOf()), 'reset'); } }],
      { ...base, name: p.name, wide: true, onRow(row, el) { focus(row.part); o.onRow(row, el); } });
    return {
      el: h(`section.page.page-part${p.rows.length > 3 ? '.is-full' : ''}`, { 'aria-label': p.name }, h('h2.page-title', null, p.name), list.el, label.el),
      rows: () => list.items.map((i) => [i]),
      first: (back) => list.first(back),
      enter: refresh,
    };
  }

  /** main.js may have moved the camera meanwhile. */
  const fresh = () => { part = null; prepareMotifs(); };
  return {
    garage: {
      el: h('section.page.page-cars', { 'aria-label': 'Garage' }, h('h2.page-title', null, 'Garage'), every.el, data.el),
      rows: () => every.items.map((i) => [i]),
      first: () => every.items.find((i) => i._row.car.id === picked.carId) ?? every.items[0],
      enter() { fresh(); every.refresh(); },
    },
    'garage-car': {
      el: h('section.page', { 'aria-label': 'Car' }, title, one.el, sign.el),
      rows: () => one.items.map((i) => [i]),
      first: (back) => one.first(back),
      enter() { fresh(); one.refresh(); refreshCar(); },
    },
    ...Object.fromEntries(PAGES.map((p) => [`garage-${p.id}`, page(p)])),
  };
}
