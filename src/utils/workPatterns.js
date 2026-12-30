// Turns a carer's stored pattern lines (carer_work_pattern) into what the Work Patterns screen
// edits, and back. The screen shows a grid of days (four weeks in the editor) where a whole day,
// or a house on that day, is usual, avoid or never, plus a list of shift rules, e.g. "avoid
// waking nights at Glebe".

export const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
export const dayShort = (d) => (d ? d.charAt(0) + d.slice(1, 3).toLowerCase() : '');
export const dayLong = (d) => (d ? d.charAt(0) + d.slice(1).toLowerCase() : '');

export const MARKS = {
  USUAL: { label: 'Usual', hint: 'Preferred. Other days are used only when needed.', bg: '#4B70DD', fg: '#fff' },
  AVOID: { label: 'Avoid', hint: 'Used only to fill a gap.', bg: '#FFE3B3', fg: '#6B4200' },
  NEVER: { label: 'Never', hint: 'Firm rule. A shift can be left empty because of it.', bg: '#C62828', fg: '#fff' },
};

/** The editor always shows this many weeks: a pay period. Every repeat on offer divides into it. */
export const EDITOR_WEEKS = 4;

const STRONGEST_FIRST = ['NEVER', 'AVOID', 'USUAL'];
export const cellKey = (week, day) => `${week}-${day}`;
const sameText = (a, b) => (a || '').trim().toUpperCase() === (b || '').trim().toUpperCase();
/** mark = the whole day; houses = [{ name, strength }] for that day only. */
const emptyCell = () => ({ mark: null, houses: [] });
const weeksOf = (l, cycle) => {
  const weeks = [];
  for (let week = l.weekOfCycle; week <= cycle; week += l.cycleWeeks) weeks.push(week);
  return weeks;
};
const setHouse = (houses, name, strength) => {
  const at = houses.findIndex((h) => sameText(h.name, name));
  return at < 0 ? [...houses, { name, strength }] : houses.map((h, i) => (i === at ? { ...h, strength } : h));
};

/** A day, or a house on a day, goes on the grid. Shift types, dates and "every day" rules are shift rules. */
const onGrid = (l) => l.day && !l.shiftType && !l.validFrom && !l.validTo;

export const isSuggested = (l) => l.status === 'SUGGESTED';

/**
 * Stored lines -> { cycle, cells, gridLines, gridDirty, rules }. The grid is as long as the
 * carer's rota, or `weeks` long with shorter rotas repeated to fill it.
 */
export function toEditor(lines, weeks) {
  const gridLines = lines.filter(onGrid);
  const cycle = weeks || gridLines.reduce((most, l) => Math.max(most, l.cycleWeeks), 1);
  const cells = {};
  for (let week = 1; week <= cycle; week += 1) DAYS.forEach((d) => { cells[cellKey(week, d)] = emptyCell(); });
  // Weakest first, so if stored lines disagree about a day or house the strongest shows, as in the solver.
  [...gridLines].sort((a, b) => STRONGEST_FIRST.indexOf(b.strength) - STRONGEST_FIRST.indexOf(a.strength)).forEach((l) => {
    weeksOf(l, cycle).forEach((week) => {
      const cell = cells[cellKey(week, l.day)];
      if (l.location) cell.houses = setHouse(cell.houses, l.location, l.strength); else cell.mark = l.strength;
    });
  });

  // One rule per house, day and strength, with its shift types together.
  const rules = new Map();
  lines.filter((l) => !onGrid(l)).forEach((l) => {
    const key = [l.strength, l.location, l.day, l.cycleWeeks, l.weekOfCycle, l.validFrom, l.validTo, l.shiftType ? 'types' : 'any'].join('|');
    if (!rules.has(key)) {
      rules.set(key, {
        key, strength: l.strength, location: l.location || '', day: l.day || '', types: [], lines: [], dirty: false,
        when: { cycleWeeks: l.cycleWeeks, weekOfCycle: l.weekOfCycle, validFrom: l.validFrom, validTo: l.validTo },
      });
    }
    const rule = rules.get(key);
    if (l.shiftType) rule.types.push(l.shiftType);
    rule.lines.push(l);
  });
  return { cycle, cells, gridLines, gridDirty: false, rules: [...rules.values()] };
}

export const cellAt = (editor, week, day) => editor.cells[cellKey(week, day)] || emptyCell();

/**
 * Set several days at once. `strength` is USUAL, AVOID, NEVER or CLEAR; no houses means the whole day.
 * Usual at a house also makes the day usual. Avoid or never at a house leaves the rest of the day alone.
 */
export function applyToCells(editor, keys, strength, houses) {
  const cells = { ...editor.cells };
  keys.forEach((key) => {
    const cell = cells[key];
    if (strength === 'CLEAR') {
      cells[key] = houses.length ? { ...cell, houses: cell.houses.filter((h) => !houses.some((n) => sameText(n, h.name))) } : emptyCell();
    } else if (houses.length) {
      cells[key] = {
        mark: strength === 'USUAL' ? 'USUAL' : cell.mark,
        houses: houses.reduce((all, name) => setHouse(all, name, strength), cell.houses),
      };
    } else {
      // any house, or not working: either way no usual house that day
      cells[key] = { mark: strength, houses: cell.houses.filter((h) => h.strength !== 'USUAL') };
    }
  });
  return { ...editor, gridDirty: true, cells };
}

let nextRule = 1;
export const newRule = () => ({
  key: `new-${nextRule++}`, strength: 'AVOID', location: '', day: '', types: [], lines: [], dirty: true,
  when: { cycleWeeks: 1, weekOfCycle: 1, validFrom: null, validTo: null },
});

const line = (strength, day, cycleWeeks, weekOfCycle, location, shiftType, extra = {}) => ({
  id: null, strength, day, cycleWeeks, weekOfCycle, location, shiftType, status: 'CONFIRMED', note: null,
  validFrom: null, validTo: null, ...extra,
});

/** The fewest lines that cover these weeks: every week, every other week, then single weeks. */
function repeats(weeks, cycle) {
  const left = new Set(weeks);
  const out = [];
  for (let every = 1; every <= cycle; every *= 2) {
    for (let first = 1; first <= every; first += 1) {
      const covered = weeksOf({ weekOfCycle: first, cycleWeeks: every }, cycle);
      if (covered.every((w) => left.has(w))) {
        covered.forEach((w) => left.delete(w));
        out.push([every, first]);
      }
    }
  }
  return out;
}

/** Grid -> lines. A day or house whose weeks haven't changed keeps its stored lines, ids and notes. */
function gridToLines({ cycle, cells, gridLines }) {
  const out = [];
  const allWeeks = Array.from({ length: cycle }, (_, i) => i + 1);
  const add = (strength, day, location, weeks) => {
    if (!weeks.length) return;
    const stored = gridLines.filter((l) => l.strength === strength && l.day === day && sameText(l.location, location));
    const covered = new Set(stored.flatMap((l) => weeksOf(l, cycle)));
    if (covered.size === weeks.length && weeks.every((w) => covered.has(w))) out.push(...stored);
    else out.push(...reuse(repeats(weeks, cycle).map(([every, first]) => line(strength, day, every, first, location, null)), stored));
  };
  DAYS.forEach((day) => {
    const on = (test) => allWeeks.filter((w) => test(cells[cellKey(w, day)]));
    const houses = [];
    allWeeks.forEach((w) => cells[cellKey(w, day)].houses.forEach((h) => { if (!houses.some((n) => sameText(n, h.name))) houses.push(h.name); }));
    Object.keys(MARKS).forEach((strength) => {
      add(strength, day, null, on((c) => c.mark === strength));
      houses.forEach((name) => add(strength, day, name, on((c) => c.houses.some((h) => sameText(h.name, name) && h.strength === strength))));
    });
  });
  return out;
}

const matches = (a, b) => a.strength === b.strength && (a.day || null) === (b.day || null) && a.cycleWeeks === b.cycleWeeks
  && a.weekOfCycle === b.weekOfCycle && sameText(a.location, b.location) && sameText(a.shiftType, b.shiftType);

/** An edited line that ends up as it was stored keeps its id and note, so it isn't recorded as a change. */
const reuse = (lines, stored) => lines.map((l) => {
  const old = stored.find((s) => matches(s, l));
  return old ? { ...old, status: 'CONFIRMED' } : l;
});

/** What to save. Saving confirms everything on screen, so every line goes back as confirmed. */
export function toLines(editor) {
  const confirmed = (l) => ({ ...l, status: 'CONFIRMED' });
  const grid = editor.gridDirty ? gridToLines(editor).map(confirmed) : editor.gridLines.map(confirmed);
  const rules = editor.rules.flatMap((r) => (r.dirty
    ? reuse((r.types.length ? r.types : [null]).map((t) => line(r.strength, r.day || null, r.when.cycleWeeks,
      r.when.weekOfCycle, r.location || null, t, { validFrom: r.when.validFrom, validTo: r.when.validTo })), r.lines)
    : r.lines.map(confirmed)));
  return [...grid, ...rules];
}

/** Why the pattern can't be saved yet, or null. */
export function problem(editor) {
  if (editor.rules.some((r) => !r.location && !r.day && !r.types.length)) return 'Choose a house, day or shift type for each shift rule.';
  const all = toLines(editor);
  if (all.some((l, i) => all.findIndex((o) => matches(o, l) && o.validFrom === l.validFrom && o.validTo === l.validTo) !== i)) return 'The same shift rule is there twice.';
  // The grid can't hold two answers for a house on a day, but a shift rule can disagree with it.
  const wholeShift = all.filter((l) => l.day && l.location && !l.shiftType && !l.validFrom && !l.validTo);
  const clash = wholeShift.find((l) => l.strength === 'USUAL' && wholeShift.some((o) => o.strength !== 'USUAL' && o.day === l.day
    && sameText(o.location, l.location) && weeksOf(o, EDITOR_WEEKS).some((w) => weeksOf(l, EDITOR_WEEKS).includes(w))));
  if (clash) return `${clash.location} is usual on ${dayLong(clash.day)}s in the grid, but a shift rule says otherwise.`;
  return null;
}

export const isDirty = (editor) => editor.gridDirty || editor.rules.some((r) => r.dirty) || !!editor.removed;

export const suggestedCount = (lines) => {
  const e = toEditor(lines.filter(isSuggested));
  return (e.gridLines.length ? 1 : 0) + e.rules.length;
};

/** TO_CONFIRM, CONFIRMED or NONE. */
export const patternStatus = (lines) => (!lines.length ? 'NONE' : lines.some(isSuggested) ? 'TO_CONFIRM' : 'CONFIRMED');
