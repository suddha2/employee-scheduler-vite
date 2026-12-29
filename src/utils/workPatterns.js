// Turns a carer's stored pattern lines (carer_work_pattern) into what the Work Patterns screen
// edits, and back. The screen shows a week grid (one row per week of the carer's rota) plus a
// list of shift rules, e.g. "avoid waking nights at Glebe".

export const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
export const dayShort = (d) => (d ? d.charAt(0) + d.slice(1, 3).toLowerCase() : '');
export const dayLong = (d) => (d ? d.charAt(0) + d.slice(1).toLowerCase() : '');

export const MARKS = {
  USUAL: { label: 'Usual', hint: 'Preferred. Other days are used only when needed.', bg: '#4B70DD', fg: '#fff' },
  AVOID: { label: 'Avoid', hint: 'Used only to fill a gap.', bg: '#FFE3B3', fg: '#6B4200' },
  NEVER: { label: 'Never', hint: 'Firm rule. A shift can be left empty because of it.', bg: '#C62828', fg: '#fff' },
};

const cellKey = (week, day) => `${week}-${day}`;
const sameText = (a, b) => (a || '').trim().toUpperCase() === (b || '').trim().toUpperCase();
const emptyCell = () => ({ mark: null, houses: [] });

/** Whole days, and the usual house for a day, go on the grid. Everything else is a shift rule. */
const onGrid = (l) => l.day && !l.shiftType && !l.validFrom && !l.validTo && (!l.location || l.strength === 'USUAL');

export const isSuggested = (l) => l.status === 'SUGGESTED';

/** Stored lines -> { cycle, cells, gridLines, gridDirty, rules }. */
export function toEditor(lines) {
  const gridLines = lines.filter(onGrid);
  const cycle = gridLines.reduce((most, l) => Math.max(most, l.cycleWeeks), 1);
  const cells = {};
  for (let week = 1; week <= cycle; week += 1) DAYS.forEach((d) => { cells[cellKey(week, d)] = emptyCell(); });
  gridLines.forEach((l) => {
    for (let week = l.weekOfCycle; week <= cycle; week += l.cycleWeeks) {
      const cell = cells[cellKey(week, l.day)];
      if (l.location) cell.houses.push(l.location); else cell.mark = l.strength;
    }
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

export const setCell = (editor, week, day, cell) => ({
  ...editor, gridDirty: true, cells: { ...editor.cells, [cellKey(week, day)]: cell },
});

/** A longer rota starts as copies of the shorter one; a shorter one keeps its first weeks. */
export function setCycle(editor, cycle) {
  const cells = {};
  for (let week = 1; week <= cycle; week += 1) {
    DAYS.forEach((d) => {
      const from = cellAt(editor, ((week - 1) % editor.cycle) + 1, d);
      cells[cellKey(week, d)] = { mark: from.mark, houses: [...from.houses] };
    });
  }
  return { ...editor, cycle, cells, gridDirty: true };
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

function gridToLines({ cycle, cells }) {
  const out = [];
  const add = (weeks, strength, day, location) => {
    if (weeks.length === cycle) out.push(line(strength, day, 1, 1, location, null)); // the same every week
    else weeks.forEach((w) => out.push(line(strength, day, cycle, w, location, null)));
  };
  const allWeeks = Array.from({ length: cycle }, (_, i) => i + 1);
  DAYS.forEach((day) => {
    Object.keys(MARKS).forEach((mark) => {
      const weeks = allWeeks.filter((w) => cells[cellKey(w, day)].mark === mark);
      if (weeks.length) add(weeks, mark, day, null);
    });
    const houses = new Set(allWeeks.flatMap((w) => cells[cellKey(w, day)].houses));
    houses.forEach((h) => add(allWeeks.filter((w) => cells[cellKey(w, day)].houses.includes(h)), 'USUAL', day, h));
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
  const grid = editor.gridDirty ? reuse(gridToLines(editor), editor.gridLines) : editor.gridLines.map(confirmed);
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
  return null;
}

export const isDirty = (editor) => editor.gridDirty || editor.rules.some((r) => r.dirty) || !!editor.removed;

export const suggestedCount = (lines) => {
  const e = toEditor(lines.filter(isSuggested));
  return (e.gridLines.length ? 1 : 0) + e.rules.length;
};

/** TO_CONFIRM, CONFIRMED or NONE. */
export const patternStatus = (lines) => (!lines.length ? 'NONE' : lines.some(isSuggested) ? 'TO_CONFIRM' : 'CONFIRMED');
