import { useState } from 'react';
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Typography } from '@mui/material';
import { AutoAwesome as SuggestIcon } from '@mui/icons-material';
import axiosInstance from './axiosInstance';
import { API_ENDPOINTS } from '../api/endpoint';

const longDate = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const carers = (n) => `${n} carer${n === 1 ? '' : 's'}`;

// What the page knows about the nightly copy of People Planner's shifts.
function sourceText({ enabled, downloading, dataTo, problem }) {
  if (dataTo) return `Shifts up to ${longDate(dataTo)}${downloading ? ', newer ones downloading' : problem ? '. The last download failed' : ''}`;
  if (downloading) return 'Downloading shifts, about an hour';
  if (!enabled) return 'People Planner is not connected';
  return problem ? 'The download failed. It tries again tonight' : 'Shifts not downloaded yet';
}

/** The "Suggest from People Planner" button, with a check before it replaces what is waiting. */
export default function WorkPatternSuggest({ region, source, waiting, onDone }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await axiosInstance.post(API_ENDPOINTS.workPatternSuggest, null, { params: { region } });
      setOpen(false);
      onDone(data.suggested ? `Suggestions ready for ${carers(data.suggested)}` : 'No new patterns found');
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to work out suggestions');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1.5, rowGap: 0.5 }}>
      <Button variant="outlined" startIcon={<SuggestIcon />} disabled={!source.dataTo} onClick={() => { setError(null); setOpen(true); }}
        sx={{ textTransform: 'none' }}>
        Suggest from People Planner
      </Button>
      <Typography variant="caption" color="text.secondary">{sourceText(source)}</Typography>
      <Dialog open={open} onClose={() => !busy && setOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Suggest patterns for {region}?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            This looks at the 12 weeks up to {source.dataTo && longDate(source.dataTo)} for days, houses and shifts each carer keeps to.
            {waiting > 0 && ` Suggestions still waiting for ${carers(waiting)} are replaced.`}
          </DialogContentText>
          <DialogContentText sx={{ mt: 1.5 }}>
            Carers with a confirmed pattern stay as they are, and dismissed suggestions don&apos;t come back. The solver uses nothing until you
            confirm it.
          </DialogContentText>
          {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
          <Button variant="contained" onClick={run} disabled={busy} startIcon={busy ? <CircularProgress size={16} color="inherit" /> : null}>
            Suggest
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
