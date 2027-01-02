// DRIFTLINE settings: Driving, Picture, Sound, Controls, each a page with a few rows. A change counts at once.
import { h } from '../dom.js';
import { createList, choiceRow, rangeRow } from './list.js';

export const MODES = [
  ['arcade', 'Arcade', 'Helps you counter-steer and catches most spins.'],
  ['sim', 'Sim', 'Less help and less grip in the wet. Spins are on you.'],
];
export const GEARBOXES = [
  ['auto', 'Automatic', 'Shifts for you.'],
  ['manual', 'Manual', 'You shift with E and Q, or RB and LB.'],
];
const LATER = ' Roadside: from the next start.';
const GRAPHICS = [
  ['low', 'Low', `Plain picture, for weak graphics cards.${LATER}`],
  ['medium', 'Medium', `Glowing lights, soft smoke, motion blur.${LATER}`],
  ['high', 'High', `Light in the air, wet roads that mirror.${LATER}`],
  ['ultra', 'Ultra', `Finest light, for strong graphics cards.${LATER}`],
];
const CONTROLS = [
  ['Throttle', ['W', '↑'], 'RT'],
  ['Brake, reverse', ['S', '↓'], 'LT'],
  ['Steer', ['A D', '← →'], 'Left stick'],
  ['Handbrake', ['Space'], 'A'],
  ['Boost', ['Shift', 'F'], 'X'],
  ['Shift up, down', ['E', 'Q'], 'RB, LB'],
  ['Camera', ['V'], 'D-pad up'],
  ['Look around', ['Mouse'], 'Right stick'],
  ['Look back (hold)', ['C'], 'Right stick press'],
  ['Flash the headlights (hold)', ['H'], 'D-pad down'],
  ['Turn signals left, right', ['J', 'L'], 'LB, RB (automatic only)'],
  ['Hazard lights', ['K'], 'LB + RB (automatic only)'],
  ['Radio on, off', ['R'], 'D-pad left'],
  ['Radio: next song', ['N'], 'D-pad right'],
  ['Side windows down, up', ['B'], ''],
  ['Reset car', ['Backspace'], 'B'],
  ['Restart', ['T'], 'Y'],
  ['Switch car at a pump', ['Enter'], 'D-pad down'],
  ['Pause', ['Esc', 'P'], 'Start'],
  ['Menus: back', ['Esc'], 'B'],
];

/**
 * The screens 'settings', 'settings-driving', 'settings-picture', 'settings-sound' and 'controls'.
 * @param {{ view: object, picked: { mode, manual }, inRun(): boolean, savePicked(): void, go(name): void, backButton: HTMLElement, sound, focusOn, onRow }} o
 *   view: see CONTRACT.md "Menu"; a row without its view.on… hook is left out. inRun: opened from the pause
 */
export function createSettings(o) {
  const { view, picked } = o, base = { sound: o.sound, focusOn: o.focusOn, onRow: o.onRow };
  const percent = (get, set) => ({ get: () => Number(get() ?? 1) * 100, set: (v) => set(v / 100) });
  const onOff = (get, set, on, off) => ({ values: [[true, 'On', on], [false, 'Off', off]], get: () => get() !== false, set });

  const driving = [
    // Both belong to the next start from the menu, so they are not offered in the middle of a run.
    choiceRow({ label: 'Mode', values: MODES, get: () => picked.mode, set(v) { picked.mode = v; o.savePicked(); }, hidden: o.inRun }),
    choiceRow({ label: 'Gearbox', values: GEARBOXES, get: () => (picked.manual ? 'manual' : 'auto'), set(v) { picked.manual = v === 'manual'; o.savePicked(); }, hidden: o.inRun }),
    view.onGhost && choiceRow({ label: 'Ghost', ...onOff(() => view.ghost?.(), view.onGhost, 'Your best run of this track, mode and class drives along.', 'No ghost.') }),
    view.onDayRuns && choiceRow({ label: 'Clock', ...onOff(() => view.dayRuns?.(), view.onDayRuns, 'On the expressway the day goes by while you drive.', 'On the expressway the time you chose stays.'), hidden: o.inRun }),
    view.onLookSpeed && rangeRow({ label: 'Look around', min: 20, max: 300, by: 10, ...percent(() => view.lookSpeed?.(), view.onLookSpeed), say: 'How fast the view follows the mouse and the right stick.' }),
  ];
  const picture = [
    choiceRow({ label: 'Graphics', values: GRAPHICS, get: () => view.graphics?.() ?? 'medium', set: (v) => view.onGraphics?.(v) }),
    rangeRow({ label: 'Field of view', min: view.min ?? 80, max: view.max ?? 120, by: 5, get: () => view.fov?.() ?? 90, set: (v) => view.onFov?.(v), text: (v) => `${v}°`, say: 'Wide values show more of the cockpit.' }),
    view.onMotionBlur && choiceRow({ label: 'Motion blur', ...onOff(() => view.motionBlur?.(), view.onMotionBlur, 'Fast movement blurs, your car stays sharp. Needs Medium or higher.', 'Every frame stays sharp.') }),
    view.onHud && rangeRow({ label: 'Map size', min: 80, max: 150, by: 5, ...percent(() => view.hud?.()?.map, (v) => view.onHud({ map: v })), say: 'The small map while you drive.' }),
    view.onHud && rangeRow({ label: 'Gauge size', min: 80, max: 150, by: 5, ...percent(() => view.hud?.()?.gauge, (v) => view.onHud({ gauge: v })), say: 'Speed and revs while you drive.' }),
    view.onHudMotion && choiceRow({ label: 'HUD motion', ...onOff(() => view.hudMotion?.(), view.onHudMotion, 'Speed, time and map swing with the car.', 'Speed, time and map stand still.') }),
  ];
  const volume = (v) => (v ? `${v} %` : 'Off');
  const sounds = [
    view.onVolume && rangeRow({ label: 'Volume', min: 0, max: 100, by: 5, ...percent(() => view.volume?.() ?? 0.8, view.onVolume), text: volume, say: 'Everything together: engine, effects, menus and music.' }),
    view.onMusic && rangeRow({ label: 'Music', min: 0, max: 100, by: 5, ...percent(() => view.music?.() ?? 0.7, view.onMusic), text: volume, say: 'Only the music.' }),
  ];

  const page = (title, list) => ({
    el: h('section.page', { 'aria-label': title }, h('h2.page-title', null, title), list.el),
    rows: () => list.items.map((i) => [i]),
    first: (back) => list.first(back),
    enter: () => list.refresh(),
  });
  const values = (title, rows) => page(title, createList(rows.filter(Boolean), { ...base, name: title, wide: true }));
  const open = (label, screen, say) => ({ label, say, enter: () => o.go(screen), hint: 'OK' });
  return {
    settings: page('Settings', createList([
      open('Driving', 'settings-driving', 'Help while driving, gearbox, ghost car'),
      open('Picture', 'settings-picture', 'Graphics, field of view, map, gauge and HUD motion'),
      open('Sound', 'settings-sound', 'Volume and music'),
      open('Controls', 'controls', 'All keys and buttons'),
    ], { ...base, name: 'Settings' })),
    'settings-driving': values('Driving', driving),
    'settings-picture': values('Picture', picture),
    'settings-sound': values('Sound', sounds),
    controls: {
      el: h('section.page.page-controls', { 'aria-label': 'Controls' }, h('h2.page-title', null, 'Controls'),
        h('div.keys', null, CONTROLS.map(([action, keys, pad]) => h('p', null, h('b', null, action), h('span', null, keys.map((k) => h('kbd', null, k))), h('em', null, pad))))),
      rows: () => [[o.backButton]],
      first: () => o.backButton,
    },
  };
}
