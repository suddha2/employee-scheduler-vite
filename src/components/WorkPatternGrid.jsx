import { Box, ButtonBase, Tooltip, Typography } from '@mui/material';
import { Lock as LockIcon } from '@mui/icons-material';
import { DAYS, MARKS, cellAt, dayLong, dayShort } from '../utils/workPatterns';

const NOT_USUAL = { bg: '#EEF1F4', fg: '#5B6570' };
const BLANK = { bg: 'transparent', fg: '#5B6570' };

/** What a day shows, in words and colour. */
const describe = (editor, week, day, barred) => {
  const cell = cellAt(editor, week, day);
  if (barred) return { text: 'Barred', style: { bg: '#4A4F57', fg: '#fff' }, hint: 'Restricted day on the employee record: a firm rule', cell };
  if (cell.mark) return { text: MARKS[cell.mark].label, style: MARKS[cell.mark], hint: MARKS[cell.mark].hint, cell };
  const hasUsual = Object.values(editor.cells).some((c) => c.mark === 'USUAL');
  return hasUsual
    // the usual house only counts on a usual day
    ? { text: 'Not usual', style: NOT_USUAL, hint: 'Used only when needed', cell: { ...cell, houses: [] } }
    : { text: '', style: BLANK, hint: 'No preference', cell };
};

const columns = (first) => `${first} repeat(7, minmax(0, 1fr))`;

/** The small, read-only grid in the carer list: one square per day, one row per week of the rota. */
export function MiniWeekGrid({ editor, barredDays = [] }) {
  const weeks = Array.from({ length: editor.cycle }, (_, i) => i + 1);
  return (
    <Box sx={{ display: 'inline-grid', gridTemplateColumns: 'repeat(7, 34px)', gap: '3px' }}>
      {weeks.map((week) => DAYS.map((day) => {
        const { text, style, hint, cell } = describe(editor, week, day, barredDays.includes(day));
        const label = `${editor.cycle > 1 ? `Week ${week}, ` : ''}${dayLong(day)}: ${text || 'no preference'}`;
        return (
          <Tooltip key={`${week}-${day}`} title={<>{label}{cell.houses.length > 0 && <><br />Usually at {cell.houses.join(', ')}</>}<br />{hint}</>}>
            <Box aria-label={label} sx={{
              height: 22, borderRadius: 0.5, bgcolor: style.bg, color: style.fg, fontSize: 11, fontWeight: 600, lineHeight: '20px',
              textAlign: 'center', border: '1px solid', borderColor: style.bg === 'transparent' ? 'divider' : style.bg,
              boxShadow: cell.houses.length ? 'inset 0 -3px 0 #1B9E77' : 'none',
            }}>{dayShort(day)}</Box>
          </Tooltip>
        );
      }))}
    </Box>
  );
}

/** The full grid in the editor. A day opens its choices when clicked. */
export default function WorkPatternGrid({ editor, barredDays = [], onPick, readOnly }) {
  const weeks = Array.from({ length: editor.cycle }, (_, i) => i + 1);
  const first = editor.cycle > 1 ? '56px' : '0px';
  return (
    <Box role="group" aria-label="Days of the week">
      <Box sx={{ display: 'grid', gridTemplateColumns: columns(first), gap: 0.75, mb: 0.5 }}>
        <span />
        {DAYS.map((d) => <Typography key={d} variant="caption" align="center" color="text.secondary" fontWeight={600}>{dayShort(d)}</Typography>)}
      </Box>
      {weeks.map((week) => (
        <Box key={week} sx={{ display: 'grid', gridTemplateColumns: columns(first), gap: 0.75, mb: 0.75 }}>
          <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'center', overflow: 'hidden', whiteSpace: 'nowrap' }}>
            {editor.cycle > 1 ? `Week ${week}` : ''}
          </Typography>
          {DAYS.map((day) => {
            const barred = barredDays.includes(day);
            const { text, style, hint, cell } = describe(editor, week, day, barred);
            const blank = style.bg === 'transparent';
            return (
              <Tooltip key={day} title={hint} enterDelay={400}>
                <span>
                  <ButtonBase disabled={readOnly || barred} onClick={(e) => onPick(e.currentTarget, week, day)}
                    aria-label={`${editor.cycle > 1 ? `Week ${week} ` : ''}${dayLong(day)}: ${text || 'no preference'}`}
                    sx={{
                      width: '100%', height: 58, p: 0.5, borderRadius: 1, flexDirection: 'column', bgcolor: style.bg, color: style.fg,
                      border: '1px solid', borderColor: blank ? 'divider' : style.bg, borderStyle: blank ? 'dashed' : 'solid',
                      '&:hover': { outline: '2px solid', outlineColor: 'primary.light' },
                      '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'primary.main', outlineOffset: 1 },
                    }}>
                    <Typography component="span" sx={{ fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 0.25 }}>
                      {barred && <LockIcon sx={{ fontSize: 12 }} />}{text || (readOnly ? '' : 'Set')}
                    </Typography>
                    {cell.houses.length > 0 && (
                      <Typography component="span" title={cell.houses.join(', ')} sx={{
                        fontSize: 10.5, lineHeight: 1.15, width: '100%', textAlign: 'center', overflow: 'hidden', wordBreak: 'break-word',
                        display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
                      }}>{cell.houses.join(', ')}</Typography>
                    )}
                  </ButtonBase>
                </span>
              </Tooltip>
            );
          })}
        </Box>
      ))}
    </Box>
  );
}
