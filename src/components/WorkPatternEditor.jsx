import { useEffect, useMemo, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, Chip, CircularProgress, Divider, Drawer, IconButton, MenuItem, Paper, Popover, TextField,
  ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import { Add as AddIcon, Close as CloseIcon, DeleteOutline as DeleteIcon } from '@mui/icons-material';
import axiosInstance from './axiosInstance';
import { API_ENDPOINTS } from '../api/endpoint';
import WorkPatternGrid from './WorkPatternGrid';
import {
  DAYS, MARKS, cellAt, dayLong, isDirty, isSuggested, newRule, problem, setCell, setCycle, toEditor, toLines,
} from '../utils/workPatterns';

const NOT_SET = 'NONE';

/** Usual / Avoid / Never, in the same colours as the grid. */
function StrengthButtons({ value, onChange, options, disabled }) {
  return (
    <ToggleButtonGroup exclusive size="small" value={value} disabled={disabled} onChange={(e, v) => v && onChange(v)}>
      {options.map((o) => (
        <ToggleButton key={o} value={o} sx={{
          textTransform: 'none', px: 1.5,
          '&.Mui-selected, &.Mui-selected:hover': MARKS[o] ? { bgcolor: MARKS[o].bg, color: MARKS[o].fg } : {},
        }}>{MARKS[o]?.label || 'No preference'}</ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

function Suggested() {
  return <Chip size="small" color="warning" variant="outlined" label="Suggested" />;
}

/** One carer's work pattern, in a panel beside the list. */
export default function WorkPatternEditor({ carer, houses, shiftTypes, readOnly, hasNext, onClose, onSaved, onError }) {
  const [editor, setEditor] = useState(null);
  const [picked, setPicked] = useState(null); // { anchor, week, day }
  const [saving, setSaving] = useState(false);

  useEffect(() => { setEditor(carer ? toEditor(carer.lines) : null); setPicked(null); }, [carer]);

  const houseOptions = useMemo(() => {
    const used = (carer?.lines || []).map((l) => l.location).filter(Boolean);
    return [...new Set([...houses, ...used])].sort((a, b) => a.localeCompare(b));
  }, [houses, carer]);
  const typeName = (code) => shiftTypes.find((t) => t.code === code)?.displayName || code;

  if (!carer || !editor) return null;

  const suggested = carer.lines.filter(isSuggested);
  const gridSuggested = !editor.gridDirty && editor.gridLines.some(isSuggested);
  const notes = [...new Set(editor.gridLines.map((l) => l.note).filter(Boolean))];
  const changed = isDirty(editor);
  const blocked = problem(editor);
  const cell = picked && cellAt(editor, picked.week, picked.day);
  const lastChange = carer.lines.filter((l) => l.updatedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];

  const setRule = (key, change) => setEditor((e) => ({
    ...e, rules: e.rules.map((r) => (r.key === key ? { ...r, ...change, dirty: true } : r)),
  }));
  const removeRule = (key) => setEditor((e) => ({ ...e, removed: true, rules: e.rules.filter((r) => r.key !== key) }));

  const close = () => {
    if (changed && !window.confirm(`Leave without saving the changes to ${carer.carer}'s pattern?`)) return;
    onClose();
  };

  const send = async (lines, message, goNext) => {
    setSaving(true);
    try {
      const r = await axiosInstance.put(API_ENDPOINTS.workPatternByCarer(carer.employeeId), { knownIds: carer.lines.map((l) => l.id), lines });
      onSaved(carer.employeeId, r.data, message, goNext);
    } catch (e) {
      onError(e.response?.data?.error || 'Save failed');
    } finally {
      setSaving(false);
    }
  };
  const save = (goNext) => send(toLines(editor), `Saved ${carer.carer}'s pattern`, goNext);
  const dismiss = () => {
    if (!window.confirm(`Dismiss the suggestions for ${carer.carer}? Anything already confirmed stays.`)) return;
    send(carer.lines.filter((l) => !isSuggested(l)), `Dismissed the suggestions for ${carer.carer}`, hasNext);
  };

  return (
    <Drawer anchor="right" open onClose={close} PaperProps={{ sx: { width: { xs: '100%', sm: 660 }, display: 'flex', flexDirection: 'column' } }}>
      <Box sx={{ px: 3, py: 2, display: 'flex', alignItems: 'flex-start', gap: 1 }}>
        <Box sx={{ flexGrow: 1 }}>
          <Typography variant="h6" component="h2">{carer.carer}</Typography>
          <Typography variant="body2" color="text.secondary">
            {(carer.contractType || '').replaceAll('_', ' ').toLowerCase()}
            {lastChange && ` · last changed by ${lastChange.updatedBy}, ${new Date(lastChange.updatedAt).toLocaleDateString('en-GB')}`}
          </Typography>
        </Box>
        <IconButton aria-label="Close" onClick={close}><CloseIcon /></IconButton>
      </Box>
      <Divider />

      <Box sx={{ px: 3, py: 2, flexGrow: 1, overflowY: 'auto' }}>
        {suggested.length > 0 && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            Suggestions from People Planner. They don&apos;t affect rotas until you confirm them. Check with the carer or their
            manager first: it shows what they worked, not what they can work.
          </Alert>
        )}

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5, flexWrap: 'wrap' }}>
          <Typography variant="subtitle1" component="h3" fontWeight={600}>Days</Typography>
          {gridSuggested && <Suggested />}
          <Box sx={{ flexGrow: 1 }} />
          <TextField select size="small" label="Repeats" value={editor.cycle} disabled={readOnly} sx={{ minWidth: 150 }}
            onChange={(e) => setEditor(setCycle(editor, Number(e.target.value)))}>
            <MenuItem value={1}>Every week</MenuItem>
            <MenuItem value={2}>Every 2 weeks</MenuItem>
            <MenuItem value={4}>Every 4 weeks</MenuItem>
          </TextField>
        </Box>
        <WorkPatternGrid editor={editor} barredDays={carer.barredDays} readOnly={readOnly}
          onPick={(anchor, week, day) => setPicked({ anchor, week, day })} />
        {editor.cycle > 1 && (
          <Typography variant="caption" color="text.secondary" component="p">
            {editor.cycle === 2 ? 'Week 1 is weeks 1 and 3 of each pay period; week 2 is weeks 2 and 4.' : 'Weeks 1 to 4 are the weeks of each pay period.'}
          </Typography>
        )}
        {notes.map((n) => <Typography key={n} variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{n}</Typography>)}
        {carer.barredDays.length > 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Barred days come from Restricted Days on the employee record. Change them there.
          </Typography>
        )}

        <Divider sx={{ my: 3 }} />
        <Typography variant="subtitle1" component="h3" fontWeight={600}>Shift rules</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Shifts this carer avoids or never does, at one house or everywhere.
        </Typography>
        {editor.rules.length === 0 && <Typography variant="body2" sx={{ mb: 1.5 }}>None.</Typography>}
        {editor.rules.map((r) => (
          <Paper key={r.key} variant="outlined" sx={{ p: 1.5, mb: 1.5 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
              <StrengthButtons value={r.strength} options={['AVOID', 'NEVER']} disabled={readOnly} onChange={(strength) => setRule(r.key, { strength })} />
              {!r.dirty && r.lines.some(isSuggested) && <Suggested />}
              <Box sx={{ flexGrow: 1 }} />
              {!readOnly && <Tooltip title="Remove this rule"><IconButton size="small" aria-label="Remove this rule" onClick={() => removeRule(r.key)}><DeleteIcon fontSize="small" /></IconButton></Tooltip>}
            </Box>
            <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
              <Autocomplete size="small" options={houseOptions} value={r.location || null} disabled={readOnly}
                onChange={(e, v) => setRule(r.key, { location: v || '' })}
                renderInput={(p) => <TextField {...p} label="House" placeholder="Any house" InputLabelProps={{ ...p.InputLabelProps, shrink: true }} />} />
              <TextField select size="small" label="Day" value={r.day} disabled={readOnly} InputLabelProps={{ shrink: true }}
                SelectProps={{ displayEmpty: true }} onChange={(e) => setRule(r.key, { day: e.target.value })}>
                <MenuItem value="">Any day</MenuItem>
                {DAYS.map((d) => <MenuItem key={d} value={d}>{dayLong(d)}</MenuItem>)}
              </TextField>
              <Autocomplete multiple size="small" options={shiftTypes.map((t) => t.code)} value={r.types} disabled={readOnly} getOptionLabel={typeName}
                sx={{ gridColumn: '1 / -1' }} onChange={(e, v) => setRule(r.key, { types: v })}
                renderInput={(p) => <TextField {...p} label="Shift types" placeholder={r.types.length ? '' : 'Any shift type'} InputLabelProps={{ ...p.InputLabelProps, shrink: true }} />} />
            </Box>
            {r.lines[0]?.note && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{r.lines[0].note}</Typography>}
          </Paper>
        ))}
        {!readOnly && <Button size="small" startIcon={<AddIcon />} onClick={() => setEditor((e) => ({ ...e, rules: [...e.rules, newRule()] }))}>Add a shift rule</Button>}
        {carer.barredShiftTypes.length > 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            Already barred everywhere on the employee record: {carer.barredShiftTypes.map(typeName).join(', ')}.
          </Typography>
        )}
      </Box>

      {!readOnly && (
        <>
          <Divider />
          <Box sx={{ px: 3, py: 2, display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            {suggested.length > 0 && <Button color="inherit" onClick={dismiss} disabled={saving}>Dismiss suggestions</Button>}
            <Typography variant="body2" color="error" sx={{ flexGrow: 1 }}>{blocked}</Typography>
            {hasNext && suggested.length > 0 && (
              <Button variant="outlined" onClick={() => save(true)} disabled={saving || !!blocked}>Confirm and next</Button>
            )}
            <Button variant="contained" onClick={() => save(false)} disabled={saving || !!blocked || (!changed && !suggested.length)}
              startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}>
              {suggested.length > 0 ? 'Confirm and save' : 'Save'}
            </Button>
          </Box>
        </>
      )}

      <Popover open={!!picked} anchorEl={picked?.anchor} onClose={() => setPicked(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
        {picked && (
          <Box sx={{ p: 2, width: 380 }}>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>{dayLong(picked.day)}{editor.cycle > 1 ? `, week ${picked.week}` : ''}</Typography>
            <StrengthButtons value={cell.mark || NOT_SET} options={[NOT_SET, 'USUAL', 'AVOID', 'NEVER']}
              onChange={(v) => {
                const mark = v === NOT_SET ? null : v;
                // a house to be at makes no sense on a day they don't work
                setEditor(setCell(editor, picked.week, picked.day, { mark, houses: mark === 'AVOID' || mark === 'NEVER' ? [] : cell.houses }));
              }} />
            <Typography variant="caption" component="p" color="text.secondary" sx={{ mt: 1, minHeight: 20 }}>
              {cell.mark ? MARKS[cell.mark].hint : 'The solver can use this day freely.'}
            </Typography>
            {cell.mark !== 'AVOID' && cell.mark !== 'NEVER' && (
              <Autocomplete multiple size="small" options={houseOptions} value={cell.houses} sx={{ mt: 1.5 }}
                onChange={(e, v) => setEditor(setCell(editor, picked.week, picked.day, { ...cell, houses: v }))}
                renderInput={(p) => <TextField {...p} label="Usually at" placeholder={cell.houses.length ? '' : 'Any house'} InputLabelProps={{ ...p.InputLabelProps, shrink: true }} />} />
            )}
            <Box sx={{ textAlign: 'right', mt: 1.5 }}><Button size="small" onClick={() => setPicked(null)}>Done</Button></Box>
          </Box>
        )}
      </Popover>
    </Drawer>
  );
}
