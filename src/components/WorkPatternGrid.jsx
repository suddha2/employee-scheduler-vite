import { useEffect, useRef } from 'react';
import { Box, ButtonBase, Tooltip, Typography } from '@mui/material';
import { Lock as LockIcon } from '@mui/icons-material';
import { DAYS, MARKS, cellAt, cellKey, dayLong, dayShort } from '../utils/workPatterns';

const NOT_USUAL = { bg: '#EEF1F4', fg: '#5B6570' };
const BLANK = { bg: 'transparent', fg: '#5B6570' };
const USUAL_HOUSE = '#1B9E77';

/** What a day shows, in words and colour. */
const describe = (editor, week, day, barred) => {
  const cell = cellAt(editor, week, day);
  if (barred) return { text: 'Barred', style: { bg: '#4A4F57', fg: '#fff' }, hint: 'Restricted day on the employee record: a firm rule', cell };
  if (cell.mark) return { text: MARKS[cell.mark].label, style: MARKS[cell.mark], hint: MARKS[cell.mark].hint, cell };
  const hasUsual = Object.values(editor.cells).some((c) => c.mark === 'USUAL');
  return hasUsual
    // the usual house only counts on a usual day
    ? { text: 'Not usual', style: NOT_USUAL, hint: 'Used only when needed', cell: { ...cell, houses: cell.houses.filter((h) => h.strength !== 'USUAL') } }
    : { text: '', style: BLANK, hint: 'No preference', cell };
};

const houseText = (h) => `${h.strength === 'USUAL' ? 'Usually' : MARKS[h.strength].label} at ${h.name}`;
const columns = (first) => `${first} repeat(7, minmax(0, 1fr))`;

/** The small, read-only grid in the carer list: one square per day, one row per week of the rota. */
export function MiniWeekGrid({ editor, barredDays = [] }) {
  const weeks = Array.from({ length: editor.cycle }, (_, i) => i + 1);
  return (
    <Box sx={{ display: 'inline-grid', gridTemplateColumns: 'repeat(7, 34px)', gap: '3px' }}>
      {weeks.map((week) => DAYS.map((day) => {
        const { text, style, hint, cell } = describe(editor, week, day, barredDays.includes(day));
        const label = `${editor.cycle > 1 ? `Week ${week}, ` : ''}${dayLong(day)}: ${text || 'no preference'}`;
        const strongest = ['NEVER', 'AVOID', 'USUAL'].find((s) => cell.houses.some((h) => h.strength === s));
        const strip = { NEVER: MARKS.NEVER.bg, AVOID: '#E09B1A', USUAL: USUAL_HOUSE }[strongest];
        return (
          <Tooltip key={`${week}-${day}`} title={<>{label}{cell.houses.map((h) => <span key={h.name}><br />{houseText(h)}</span>)}<br />{hint}</>}>
            <Box aria-label={[label, ...cell.houses.map(houseText)].join(', ')} sx={{
              height: 22, borderRadius: 0.5, bgcolor: style.bg, color: style.fg, fontSize: 11, fontWeight: 600, lineHeight: '20px',
              textAlign: 'center', border: '1px solid', borderColor: style.bg === 'transparent' ? 'divider' : style.bg,
              boxShadow: strip ? `inset 0 -3px 0 ${strip}` : 'none',
            }}>{dayShort(day)}</Box>
          </Tooltip>
        );
      }))}
    </Box>
  );
}

const HEADING = { fontSize: 12, fontWeight: 600, color: 'text.secondary', borderRadius: 1, py: 0.5 };
const FOCUS = { '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'primary.main', outlineOffset: 1 } };

/**
 * The full grid in the editor. Days are selected here (click, drag, Shift for a block, Ctrl to add,
 * a day name or week for the whole line) and set from the bar above it. `selected` is a Set of cell keys.
 */
export default function WorkPatternGrid({ editor, barredDays = [], selected, onSelect, readOnly }) {
  const weeks = Array.from({ length: editor.cycle }, (_, i) => i + 1);
  const anchor = useRef(null); // where a Shift-click block starts
  const drag = useRef(null); // { from, last, base } while the mouse is down

  const block = (a, b) => {
    const [w1, w2] = [a.week, b.week].sort((x, y) => x - y);
    const [d1, d2] = [DAYS.indexOf(a.day), DAYS.indexOf(b.day)].sort((x, y) => x - y);
    return weeks.filter((w) => w >= w1 && w <= w2)
      .flatMap((w) => DAYS.slice(d1, d2 + 1).filter((d) => !barredDays.includes(d)).map((d) => cellKey(w, d)));
  };

  const press = (at, { shift, add }) => {
    const key = cellKey(at.week, at.day);
    if (shift && anchor.current) { onSelect(new Set(block(anchor.current, at))); return; }
    anchor.current = at;
    if (add) {
      const next = new Set(selected);
      if (!next.delete(key)) next.add(key);
      onSelect(next);
    } else {
      onSelect(selected.size === 1 && selected.has(key) ? new Set() : new Set([key]));
    }
  };

  const pressLine = (keys, add) => {
    // a second click takes the line off again; on its own, only if nothing else was selected
    const all = keys.every((k) => selected.has(k)) && (add || selected.size === keys.length);
    const next = new Set(add ? selected : []);
    keys.forEach((k) => (all ? next.delete(k) : next.add(k)));
    onSelect(next);
  };

  // The drag is followed on the page: the pointer leaves the day it started on.
  const moved = useRef(null);
  moved.current = (e) => {
    if (!drag.current) return;
    if (!(e.buttons & 1)) { drag.current = null; return; } // let go outside the window
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-week][data-day]');
    if (!el) return;
    const at = { week: Number(el.dataset.week), day: el.dataset.day };
    const key = cellKey(at.week, at.day);
    if (key === drag.current.last) return;
    drag.current.last = key;
    onSelect(new Set([...drag.current.base, ...block(drag.current.from, at)]));
  };
  useEffect(() => {
    const move = (e) => moved.current(e);
    const end = () => { drag.current = null; };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
    return () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
    };
  }, []);

  const isAdd = (e) => e.ctrlKey || e.metaKey;
  const down = (e, at) => {
    if (e.button !== 0 || e.pointerType === 'touch') return; // touch taps come through as clicks, so the page still scrolls
    press(at, { shift: e.shiftKey, add: isAdd(e) });
    if (!e.shiftKey) drag.current = { from: at, last: cellKey(at.week, at.day), base: isAdd(e) ? [...selected] : [] };
  };
  const click = (e, at) => {
    const touch = e.nativeEvent.pointerType === 'touch';
    // Mouse presses were handled on the way down. Keyboard and touch have no Ctrl to hold, so they add.
    if (e.detail === 0 || touch) press(at, { shift: e.shiftKey, add: true });
  };

  return (
    // on a phone the grid scrolls sideways, so house names stay readable
    <Box role="group" aria-label="Days of the pay period" sx={{ userSelect: 'none', overflowX: 'auto', mx: '-4px', px: '4px' }}>
      <Box sx={{ minWidth: 580, pb: '4px' }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: columns('56px'), gap: 0.75, mb: 0.5 }}>
        <span />
        {DAYS.map((d) => (
          <ButtonBase key={d} disabled={readOnly || barredDays.includes(d)} aria-label={`Select ${dayLong(d)} in every week`} sx={{ ...HEADING, ...FOCUS, '&:hover': { bgcolor: 'action.hover' } }}
            onClick={(e) => pressLine(weeks.map((w) => cellKey(w, d)), isAdd(e))}>{dayShort(d)}</ButtonBase>
        ))}
      </Box>
      {weeks.map((week) => (
        <Box key={week} sx={{ display: 'grid', gridTemplateColumns: columns('56px'), gap: 0.75, mb: 0.75 }}>
          <ButtonBase disabled={readOnly} aria-label={`Select week ${week}`} sx={{ ...HEADING, ...FOCUS, '&:hover': { bgcolor: 'action.hover' } }}
            onClick={(e) => pressLine(DAYS.filter((d) => !barredDays.includes(d)).map((d) => cellKey(week, d)), isAdd(e))}>Week {week}</ButtonBase>
          {DAYS.map((day) => {
            const barred = barredDays.includes(day);
            const { text, style, hint, cell } = describe(editor, week, day, barred);
            const houses = barred ? [] : cell.houses;
            const blank = style.bg === 'transparent';
            const picked = selected.has(cellKey(week, day));
            const at = { week, day };
            return (
              <Tooltip key={day} enterDelay={600} disableInteractive title={<>{hint}{houses.map((h) => <span key={h.name}><br />{houseText(h)}</span>)}</>}>
                <Box component="span" sx={{ display: 'flex' }} {...(barred || readOnly ? {} : { 'data-week': week, 'data-day': day })}>
                  <ButtonBase disabled={readOnly || barred} aria-pressed={readOnly || barred ? undefined : picked}
                    onPointerDown={(e) => down(e, at)} onClick={(e) => click(e, at)}
                    aria-label={[`Week ${week} ${dayLong(day)}: ${text || 'no preference'}`, ...houses.map(houseText)].join(', ')}
                    sx={{
                      width: '100%', minHeight: 58, p: 0.5, borderRadius: 1, flexDirection: 'column', gap: '3px', bgcolor: style.bg, color: style.fg,
                      border: '1px solid', borderColor: blank ? 'divider' : style.bg, borderStyle: blank ? 'dashed' : 'solid',
                      '&:hover': { outline: '2px solid', outlineColor: 'primary.light' },
                      ...FOCUS,
                      ...(picked ? { '&, &:hover': { outline: '3px solid', outlineColor: 'text.primary', outlineOffset: '-1px' } } : {}),
                    }}>
                    <Typography component="span" sx={{ fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 0.25 }}>
                      {barred && <LockIcon sx={{ fontSize: 12 }} />}{text || (readOnly || houses.length ? '' : 'Set')}
                    </Typography>
                    {houses.map((h) => (
                      <Box key={h.name} component="span" sx={{
                        fontSize: 10.5, lineHeight: '13px', width: '100%', px: 0.25, borderRadius: 0.5, textAlign: 'center', wordBreak: 'break-word',
                        overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', flexShrink: 0,
                        ...(h.strength === 'USUAL' ? { bgcolor: '#fff', color: '#14614A' }
                          : { bgcolor: MARKS[h.strength].bg, color: MARKS[h.strength].fg, border: '1px solid #fff' }),
                      }}>{h.strength === 'USUAL' ? '' : `${MARKS[h.strength].label} `}{h.name}</Box>
                    ))}
                  </ButtonBase>
                </Box>
              </Tooltip>
            );
          })}
        </Box>
      ))}
      </Box>
    </Box>
  );
}
