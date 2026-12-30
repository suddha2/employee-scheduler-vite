import { useEffect, useMemo, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, Chip, CircularProgress, Divider, Drawer, IconButton, MenuItem, Paper, TextField,
  ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import { Add as AddIcon, Close as CloseIcon, DeleteOutline as DeleteIcon } from '@mui/icons-material';
import axiosInstance from './axiosInstance';
import { API_ENDPOINTS } from '../api/endpoint';
import WorkPatternGrid from './WorkPatternGrid';
import {
  DAYS, EDITOR_WEEKS, MARKS, applyToCells, dayLong, isDirty, isSuggested, newRule, problem, toEditor, toLines,
} from '../utils/workPatterns';

const CLEAR = 'CLEAR';

/** Usual / Avoid / Never, in the same colours as the grid. */
function StrengthButtons({ value, onChange, options, disabled }) {
  return (
    <ToggleButtonGroup exclusive size="small" value={value} disabled={disabled} onChange={(e, v) => v && onChange(v)}>
      {options.map((o) => (
        <ToggleButton key={o} value={o} sx={{
          textTransform: 'none', px: 1.5,
          '&.Mui-selected, &.Mui-selected:hover': MARKS[o] ? { bgcolor: MARKS[o].bg, color: MARKS[o].fg } : {},
        }}>{MARKS[o]?.label || 'Clear'}</ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

function Suggested() {
  return <Chip size="small" color="warning" variant="outlined" label="Suggested" />;
}

const HINTS = {
  USUAL: ['Usual days: preferred, at any house.', 'Usual days, normally at the house chosen.'],
  AVOID: ['Used only to fill a gap.', 'That house only to fill a gap. The rest of the day stays as it is.'],
  NEVER: ['Firm rule: a shift can be left empty because of it.', 'Never at that house. The rest of the day stays as it is.'],
  CLEAR: ['Removes everything set on the days, houses included.', 'Removes only that house from the days.'],
};
const NO_DAYS = new Set();

/** Sets every selected day in one go: usual, avoid or never, anywhere or at chosen houses. */
function DaysBar({ selected, houseOptions, message, canUndo, onApply, onUndo, onSelectAll, onSelectNone }) {
  const [strength, setStrength] = useState('USUAL');
  const [houses, setHouses] = useState([]);
  const n = selected.size;
  const days = `${n} day${n === 1 ? '' : 's'}`;
  const apply = () => onApply(strength, houses,
    `${strength === CLEAR ? 'Cleared' : MARKS[strength].label}${houses.length ? ` at ${houses.join(', ')}` : ''} on ${days}. Not saved yet.`);
  return (
    <Box sx={{ bgcolor: 'action.hover', borderRadius: 1, p: 1.5, mb: 1.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1.5 }}>
        <Typography variant="body2" fontWeight={600} aria-live="polite" sx={{ flexGrow: 1 }}>{n ? `${days} selected` : 'Select days below'}</Typography>
        <Button size="small" onClick={onSelectAll}>All 4 weeks</Button>
        <Button size="small" onClick={onSelectNone} disabled={!n}>Clear selection</Button>
        <Button size="small" onClick={onUndo} disabled={!canUndo}>Undo</Button>
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, flexWrap: 'wrap' }}>
        <StrengthButtons value={strength} options={['USUAL', 'AVOID', 'NEVER', CLEAR]} onChange={setStrength} />
        <Autocomplete multiple size="small" options={houseOptions} value={houses} onChange={(e, v) => setHouses(v)} sx={{ flex: '1 1 200px', bgcolor: 'background.paper' }}
          renderInput={(p) => <TextField {...p} label="At" placeholder={houses.length ? '' : 'Any house'} InputLabelProps={{ ...p.InputLabelProps, shrink: true }} />} />
        <Button variant="contained" onClick={apply} disabled={!n} sx={{ height: 40 }}>Apply</Button>
      </Box>
      <Typography variant="caption" component="p" color="text.secondary" aria-live="polite" sx={{ mt: 1, minHeight: 20 }}>
        {message || HINTS[strength][houses.length ? 1 : 0]}
      </Typography>
    </Box>
  );
}

/** One carer's work pattern, in a panel beside the list. */
export default function WorkPatternEditor({ carer, houses, shiftTypes, readOnly, hasNext, onClose, onSaved, onError }) {
  const [editor, setEditor] = useState(null);
  const [selected, setSelected] = useState(NO_DAYS); // cell keys
  const [undo, setUndo] = useState([]); // the grid before each apply
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { setEditor(carer ? toEditor(carer.lines, EDITOR_WEEKS) : null); setSelected(NO_DAYS); setUndo([]); setMessage(''); }, [carer]);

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
  const lastChange = carer.lines.filter((l) => l.updatedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];

  const select = (keys) => { setSelected(keys); setMessage(''); };
  const selectAll = () => select(new Set(Object.keys(editor.cells).filter((key) => !carer.barredDays.some((d) => key.endsWith(`-${d}`)))));
  const applyDays = (strength, atHouses, done) => {
    setUndo((u) => [...u, { cells: editor.cells, gridDirty: editor.gridDirty }]);
    setEditor(applyToCells(editor, selected, strength, atHouses));
    setMessage(done);
  };
  const undoDays = () => {
    setEditor({ ...editor, ...undo[undo.length - 1] });
    setUndo(undo.slice(0, -1));
    setMessage('Last change undone.');
  };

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
    <Drawer anchor="right" open onClose={close} PaperProps={{ sx: { width: { xs: '100%', sm: 760 }, display: 'flex', flexDirection: 'column' } }}>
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
        </Box>
        {!readOnly && (
          <DaysBar selected={selected} houseOptions={houseOptions} message={message} canUndo={undo.length > 0}
            onApply={applyDays} onUndo={undoDays} onSelectAll={selectAll} onSelectNone={() => select(NO_DAYS)} />
        )}
        <WorkPatternGrid editor={editor} barredDays={carer.barredDays} readOnly={readOnly} selected={selected} onSelect={select} />
        <Typography variant="caption" color="text.secondary" component="p">
          Weeks 1 to 4 are the weeks of each pay period.
          {!readOnly && ' Drag or Shift-click for a block, Ctrl-click to add days, or click a day name or week.'}
          {' '}Days and houses set here don&apos;t affect shift-lead shifts.
        </Typography>
        {notes.map((n) => <Typography key={n} variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{n}</Typography>)}
        {carer.barredDays.length > 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Barred days come from Restricted Days on the employee record. Change them there.
          </Typography>
        )}

        <Divider sx={{ my: 3 }} />
        <Typography variant="subtitle1" component="h3" fontWeight={600}>Shift rules</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Shift types this carer avoids or never does, or a house on every day. Set a house on certain days in the grid above.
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
    </Drawer>
  );
}
