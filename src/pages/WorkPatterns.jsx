import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert, Box, Button, Chip, CircularProgress, FormControl, InputAdornment, InputLabel, MenuItem, Paper, Select, Snackbar, Table,
  TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import { EventRepeat as EventRepeatIcon, Search as SearchIcon } from '@mui/icons-material';
import axiosInstance from '../components/axiosInstance';
import { API_ENDPOINTS } from '../api/endpoint';
import { useAuth } from '../contexts/AuthContext';
import { usePersistedState, useSharedRegion } from '../hooks/usePersistedState';
import { MiniWeekGrid } from '../components/WorkPatternGrid';
import WorkPatternEditor from '../components/WorkPatternEditor';
import WorkPatternSuggest from '../components/WorkPatternSuggest';
import { MARKS, dayLong, patternStatus, suggestedCount, toEditor } from '../utils/workPatterns';

const FILTERS = [['ALL', 'All carers'], ['TO_CONFIRM', 'To confirm'], ['CONFIRMED', 'Confirmed'], ['NONE', 'No pattern']];

function StatusChip({ carer }) {
  if (carer.status === 'NONE') return <Typography variant="body2" color="text.secondary">No pattern</Typography>;
  if (carer.status === 'CONFIRMED') return <Chip size="small" color="success" label="Confirmed" />;
  return <Chip size="small" color="warning" label={`${suggestedCount(carer.lines)} to confirm`} />;
}

function Legend() {
  const swatch = (bg, border = bg) => <Box sx={{ width: 16, height: 16, borderRadius: 0.5, bgcolor: bg, border: '1px solid', borderColor: border }} />;
  const item = (key, box, label) => <Box key={key} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>{box}<Typography variant="body2" color="text.secondary">{label}</Typography></Box>;
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2.5, rowGap: 0.5, mb: 1.5 }}>
      {item('u', swatch(MARKS.USUAL.bg), 'Usual day')}
      {item('o', swatch('#EEF1F4', 'divider'), 'Not a usual day')}
      {item('a', swatch(MARKS.AVOID.bg), 'Avoid: only to fill a gap')}
      {item('n', swatch(MARKS.NEVER.bg), 'Never: firm rule')}
      {item('b', swatch('#4A4F57'), 'Barred on employee record')}
      {item('h', <Box sx={{ width: 16, height: 16, borderBottom: '4px solid #1B9E77' }} />, 'Usual house that day')}
      {item('hn', <Box sx={{ width: 16, height: 16, borderBottom: `4px solid ${MARKS.NEVER.bg}` }} />, 'Never at a house that day')}
      {item('ha', <Box sx={{ width: 16, height: 16, borderBottom: '4px solid #E09B1A' }} />, 'Avoid a house that day')}
    </Box>
  );
}

export default function WorkPatterns() {
  const { canManagePeople } = useAuth();
  const [params, setParams] = useSearchParams();
  const [regions, setRegions] = useState([]);
  const [region, setRegion] = useSharedRegion();
  const [shiftTypes, setShiftTypes] = useState([]);
  const [data, setData] = useState({ carers: [], houses: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);
  const [version, setVersion] = useState(0); // goes up to load the region again
  const [filter, setFilter] = usePersistedState('ui:workPatterns:filter', 'ALL');
  const [search, setSearch] = usePersistedState('ui:workPatterns:search', '');
  // The open carer is in the address, so the employee form can link straight to one.
  const openId = Number(params.get('carer')) || null;
  const setOpenId = (id) => setParams(id ? { carer: String(id) } : {}, { replace: true });

  useEffect(() => {
    axiosInstance.get(`${API_ENDPOINTS.shiftTemplates}/regions`).then((r) => setRegions(r.data || [])).catch(() => {});
    axiosInstance.get(API_ENDPOINTS.shiftTypes).then((r) => setShiftTypes(r.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (!region) { setData({ carers: [], houses: [] }); return undefined; }
    let current = true; // a slow answer for the last region must not replace this one's
    setLoading(true);
    setError(null);
    axiosInstance.get(API_ENDPOINTS.workPatterns, { params: { region } })
      .then((r) => { if (current) setData(r.data); })
      .catch((e) => { if (current) { setData({ carers: [], houses: [] }); setError(e.response?.data?.error || 'Failed to load work patterns'); } })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [region, version]);

  const carers = useMemo(() => data.carers.map((c) => ({ ...c, status: patternStatus(c.lines), view: toEditor(c.lines) })), [data]);
  const count = (key) => (key === 'ALL' ? carers.length : carers.filter((c) => c.status === key).length);
  const shown = useMemo(() => {
    const text = search.trim().toLowerCase();
    return carers.filter((c) => (filter === 'ALL' || c.status === filter) && (!text || c.carer.toLowerCase().includes(text)));
  }, [carers, filter, search]);

  const openCarer = carers.find((c) => c.employeeId === openId) || null;
  // The next carer to confirm, in name order, going back to the top after the last one.
  const nextToConfirm = (id) => {
    const at = carers.findIndex((c) => c.employeeId === id);
    return [...carers.slice(at + 1), ...carers.slice(0, Math.max(at, 0))].find((c) => c.status === 'TO_CONFIRM');
  };

  const saved = (id, lines, message, goNext) => {
    const next = goNext ? nextToConfirm(id) : null;
    setData((d) => ({ ...d, carers: d.carers.map((c) => (c.employeeId === id ? { ...c, lines } : c)) }));
    setToast({ message, severity: 'success' });
    setOpenId(next ? next.employeeId : null);
  };

  const ruleText = (r) => {
    const types = r.types.map((t) => shiftTypes.find((s) => s.code === t)?.displayName || t).join(', ');
    return `${MARKS[r.strength].label}: ${types || 'all shifts'}${r.location ? ` at ${r.location}` : ''}${r.day ? ` on ${dayLong(r.day)}s` : ''}`;
  };

  return (
    // minmax(0, 1fr): on a narrow screen the table scrolls in its own box instead of stretching the page
    <Box sx={{ p: { xs: 1, sm: 3 }, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <Paper sx={{ p: { xs: 2, sm: 3 } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
          <EventRepeatIcon />
          <Typography variant="h5" component="h1">Work Patterns</Typography>
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          The days, houses and shifts each carer usually works, avoids or never works. The solver follows confirmed patterns
          from the next solve. Rotas already saved don&apos;t change.
        </Typography>

        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2, mb: 2 }}>
          <FormControl size="small" sx={{ minWidth: 200 }}>
            <InputLabel>Region</InputLabel>
            <Select label="Region" value={regions.includes(region) ? region : ''} onChange={(e) => { setOpenId(null); setRegion(e.target.value); }}>
              {regions.map((r) => <MenuItem key={r} value={r}>{r}</MenuItem>)}
            </Select>
          </FormControl>
          <TextField size="small" placeholder="Find a carer" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ minWidth: 220 }}
            inputProps={{ 'aria-label': 'Find a carer' }}
            InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }} />
          <ToggleButtonGroup exclusive size="small" value={filter} onChange={(e, v) => v && setFilter(v)} aria-label="Show" sx={{ flexWrap: 'wrap' }}>
            {FILTERS.map(([key, label]) => <ToggleButton key={key} value={key} sx={{ textTransform: 'none', px: 1.5 }}>{label} ({count(key)})</ToggleButton>)}
          </ToggleButtonGroup>
          {canManagePeople && region && !loading && data.peoplePlanner && (
            <WorkPatternSuggest region={region} source={data.peoplePlanner} waiting={count('TO_CONFIRM')}
              onDone={(message) => { setToast({ message, severity: 'success' }); setVersion((v) => v + 1); }} />
          )}
        </Box>

        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {loading && <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}><CircularProgress /></Box>}
        {!region && <Alert severity="info">Choose a region.</Alert>}

        {!loading && !error && region && (shown.length === 0 ? <Alert severity="info">No carers match.</Alert> : (
          <>
            <Legend />
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell><strong>Carer</strong></TableCell>
                    <TableCell><strong>Days</strong></TableCell>
                    <TableCell><strong>Shift rules</strong></TableCell>
                    <TableCell><strong>Status</strong></TableCell>
                    <TableCell />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {shown.map((c) => (
                    <TableRow key={c.employeeId} hover sx={{ cursor: 'pointer' }} onClick={() => setOpenId(c.employeeId)}>
                      <TableCell>
                        {c.carer}
                        <Typography variant="caption" color="text.secondary" component="div">{(c.contractType || '').replaceAll('_', ' ').toLowerCase()}</Typography>
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {c.view.cycle > 1 && <Typography variant="caption" color="text.secondary" component="div">{c.view.cycle}-week rota</Typography>}
                        <MiniWeekGrid editor={c.view} barredDays={c.barredDays} />
                      </TableCell>
                      <TableCell>
                        {c.view.rules.slice(0, 2).map((r) => <Typography key={r.key} variant="body2">{ruleText(r)}</Typography>)}
                        {c.view.rules.length > 2 && <Typography variant="caption" color="text.secondary">and {c.view.rules.length - 2} more</Typography>}
                      </TableCell>
                      <TableCell><StatusChip carer={c} /></TableCell>
                      <TableCell align="right">
                        <Button size="small" onClick={(e) => { e.stopPropagation(); setOpenId(c.employeeId); }} aria-label={`Open ${c.carer}'s pattern`}>
                          {!canManagePeople ? 'View' : c.status === 'TO_CONFIRM' ? 'Review' : c.status === 'NONE' ? 'Add' : 'Edit'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </>
        ))}
      </Paper>

      {openCarer && (
        <WorkPatternEditor key={openCarer.employeeId} carer={openCarer} houses={data.houses} shiftTypes={shiftTypes} readOnly={!canManagePeople}
          hasNext={!!nextToConfirm(openCarer.employeeId)} onClose={() => setOpenId(null)} onSaved={saved}
          onError={(message) => setToast({ message, severity: 'error' })} />
      )}

      <Snackbar open={!!toast} autoHideDuration={4500} onClose={() => setToast(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
        {toast ? <Alert severity={toast.severity} variant="filled" onClose={() => setToast(null)}>{toast.message}</Alert> : undefined}
      </Snackbar>
    </Box>
  );
}
