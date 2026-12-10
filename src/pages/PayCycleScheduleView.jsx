import { useState, useEffect, useMemo } from 'react';
import {
    Box,
    Select,
    MenuItem,
    InputLabel,
    FormControl,
    Card,
    CardContent,
    Typography,
    Grid,
    CircularProgress,
    Alert,
    Autocomplete, TextField, Button, LinearProgress,
    ToggleButton, ToggleButtonGroup, Tooltip,
    Dialog, DialogTitle, DialogContent, DialogActions

} from '@mui/material';
import { Autorenew as RegenerateIcon, Psychology as LearnIcon ,Home  , People,FileDownload } from '@mui/icons-material';

import { DatePicker } from '@mui/x-date-pickers';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
import { useRequestUpdates } from '../components/useRequestUpdates';
import { useSharedRegion, readPersisted, writePersisted } from '../hooks/usePersistedState';

import { API_ENDPOINTS } from '../api/endpoint';
import axiosInstance from '../components/axiosInstance';
import { safeStorage } from '../utils/safeStorage';
import { fmtDate } from '../utils/dates';
import { SOLVE_PROFILES, solveProfile } from '../utils/solveProfiles';


// Usual solve time: the solver stops after 2 minutes without a better rota, or at 5 minutes.
const USUAL_SOLVE = 'Usually 2–5 minutes';
const SLOW_AFTER_SECS = 6 * 60;

// The server sends LocalDateTime as an ISO string (local time); an array form is accepted too.
function toMillis(value) {
    if (!value) return null;
    if (typeof value === 'number') return value;
    if (Array.isArray(value)) {
        const [y, mo, d, h = 0, mi = 0, sec = 0] = value;
        return new Date(y, mo - 1, d, h, mi, sec).getTime();
    }
    const ms = dayjs(value).valueOf();
    return Number.isFinite(ms) ? ms : null;
}

/** Shown inside a period card while its rota is being generated: a moving bar and the time so far. */
function GeneratingIndicator({ since }) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);
    const start = toMillis(since);
    const secs = start == null ? null : Math.max(0, Math.floor((now - start) / 1000));
    const clock = secs == null ? null : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const slow = secs != null && secs > SLOW_AFTER_SECS;
    return (
        <Box sx={{ mt: 1.5 }}>
            <LinearProgress aria-label="Generating rota" sx={{ height: 8, borderRadius: 4 }} />
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 1, mt: 0.75 }}>
                <Typography variant="body2" sx={{ fontWeight: 500 }}>Generating rota…</Typography>
                {clock && (
                    <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                        {clock}
                    </Typography>
                )}
            </Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                {slow ? 'Taking longer than usual: another rota may be generating first' : USUAL_SOLVE}.
                {' '}It carries on if you leave this page.
            </Typography>
        </Box>
    );
}

export default function PayCycleSchedule() {
    // The region is shared with the other screens (Services, Standing Pins,
    // Archived...), so picking it once carries across.
    const [region, setRegion] = useSharedRegion();
    const [locations, setLocations] = useState([]);
    const location = useMemo(
        () => (region ? locations.find((l) => l.label === region) || { value: null, label: region } : null),
        [region, locations]
    );
    const [periods, setPeriods] = useState([]);
    const [loadingLocations, setLoadingLocations] = useState(true);
    const [loadingPeriods, setLoadingPeriods] = useState(false);
    const [error, setError] = useState(null);
    const [submissionStatus, setSubmissionStatus] = useState({});
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(false);



    const [regenerateLoading, setRegenerateLoading] = useState(false);
    const [learnLoading, setLearnLoading] = useState(false);
    // Solve-mode picker shown AFTER clicking Generate / Re-Generate.
    // { open, period, action: 'generate'|'regenerate', profile }
    const [modeDialog, setModeDialog] = useState({ open: false, period: null, action: null, profile: 'SPREAD' });

    const openModeDialog = (period, action) =>
        setModeDialog({ open: true, period, action, profile: 'SPREAD' });
    const closeModeDialog = () => setModeDialog((d) => ({ ...d, open: false }));
    const confirmModeDialog = () => {
        const { period, action, profile } = modeDialog;
        closeModeDialog();
        if (action === 'generate') handleCardSubmit(period, profile);
        else if (action === 'regenerate') handleRegenerate(period, profile);
    };

    // Custom (ad-hoc) date range — VIEW: open the schedule for this region+period.
    // If it's already solved, the view shows it (edit/save as usual); if it's a fresh
    // period, the view opens in an unsolved state where the user runs auto mode.
    // Remembered for this browser tab (only complete, valid dates are saved).
    const restoreDate = (key) => {
        const s = readPersisted(key, null);
        return s ? dayjs(s).toDate() : null;
    };
    const [customStart, setCustomStart] = useState(() => restoreDate('ui:paycycle:customStart'));
    const [customEnd, setCustomEnd] = useState(() => restoreDate('ui:paycycle:customEnd'));
    useEffect(() => {
        const save = (key, d) => writePersisted(key, d && dayjs(d).isValid() ? dayjs(d).format('YYYY-MM-DD') : null);
        save('ui:paycycle:customStart', customStart);
        save('ui:paycycle:customEnd', customEnd);
    }, [customStart, customEnd]);

    const handleCustomView = async () => {
        if (!location) { setError('Pick a location first'); return; }
        if (!customStart || !customEnd) return;
        const days = dayjs(customEnd).diff(dayjs(customStart), 'day');
        if (days < 1 || days > 30) { setError('Custom range must be 1–30 days'); return; }
        setError(null);
        const s = dayjs(customStart).format('YYYY-MM-DD');
        const e = dayjs(customEnd).format('YYYY-MM-DD');
        try {
            const r = await axiosInstance.get(API_ENDPOINTS.rotaFind(location.label, s, e));
            if (r.data?.rotaId) {
                navigate(`/schedules?id=${r.data.rotaId}`);
            } else {
                navigate(`/schedules?region=${encodeURIComponent(location.label)}&startDate=${s}&endDate=${e}`);
            }
        } catch {
            navigate(`/schedules?region=${encodeURIComponent(location.label)}&startDate=${s}&endDate=${e}`);
        }
    };

    const updateRequestStatus = (periodUpdateList) => {
        if (!Array.isArray(periodUpdateList) || periodUpdateList.length === 0) return;

        const periodUpdate = periodUpdateList[0]; // extract the single object. This is required since the backend sends an array.

        // Only apply update if this period exists in current view
        setPeriods(prev => {
            const periodExists = prev.some(p => p.id === periodUpdate.id);
            if (!periodExists) {
                console.log(`Ignoring update for period ${periodUpdate.id} - not in current view`);
                return prev; // Ignore updates for periods not in current location
            }
            return prev.map(p => (p.id === periodUpdate.id ? { ...p, ...periodUpdate } : p));
        });

        // Only update submission status if period is in current view
        setPeriods(currentPeriods => {
            const shouldUpdate = currentPeriods.some(p => p.id === periodUpdate.id);
            if (shouldUpdate) {
                setSubmissionStatus(prev => ({
                    ...prev,
                    [periodUpdate.id]: {
                        loading: false,
                        success: true,
                        error: null,
                        reloadedPeriod: periodUpdate,
                        showUpdateIndicator: true
                    }
                }));
                setTimeout(() => {
                    setSubmissionStatus(prev => ({
                        ...prev,
                        [periodUpdate.id]: {
                            ...prev[periodUpdate.id],
                            showUpdateIndicator: false
                        }
                    }));
                }, 2000);
            }
            return currentPeriods; // Return unchanged
        });
    };
    const navigate = useNavigate();
    const ws = useRequestUpdates(setRequests, updateRequestStatus);

    function loadCardData(location, signal) {
        if (!location) return;

        setLoadingPeriods(true);
        setError(null); // Clear any previous errors
        axiosInstance
            .get(`${API_ENDPOINTS.payCycleSchedule}?location=${location.label}`, {
                signal // Pass abort signal to axios
            })
            .then((res) => setPeriods(res.data))
            .catch((err) => {
                // Ignore abort errors
                if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') {
                    console.log('Request cancelled');
                    return;
                }
                console.error(err);
                setError('Failed to load schedule periods');
            })
            .finally(() => setLoadingPeriods(false));
    }

    // Fetch available locations on mount
    useEffect(() => {
        const abortController = new AbortController();

        axiosInstance
            .get(API_ENDPOINTS.locations, {
                headers: {
                    Authorization: `Bearer ${safeStorage.get('token')}`,
                    'Content-Type': 'application/json',
                },
                signal: abortController.signal
            })
            .then((res) => {
                const formatted = res.data.map((loc) => ({
                    value: loc.id,
                    label: loc.region,
                }));
                setLocations(formatted);
            })
            .catch((err) => {
                if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') {
                    console.log('Locations request cancelled');
                    return;
                }
                console.error(err);
                setError('Failed to load locations');
            })
            .finally(() => setLoadingLocations(false));

        return () => {
            abortController.abort(); // Cancel request on unmount
        };
    }, []);

    // Reload card data when location changes
    useEffect(() => {
        const abortController = new AbortController();

        if (location) {
            setPeriods([]); // Clear old data to prevent showing stale data
            setSubmissionStatus({}); // Clear submission status from previous location
            loadCardData(location, abortController.signal);
        } else {
            setPeriods([]); // Clear data when no location is selected
            setSubmissionStatus({}); // Clear submission status
        }

        return () => {
            abortController.abort(); // Cancel pending request when location changes
        };
    }, [location?.label]);

    // A remembered region that no longer exists is dropped.
    useEffect(() => {
        if (locations.length && region && !locations.some((l) => l.label === region)) setRegion('');
    }, [locations]);
    // const handleViewClick = (id) => {
    //     console.log("handleViewClick = ", id);
    //     //navigate(`/schedules?id=${id}`);
    //     window.open(`/schedules?id=${id}`, '_blank');
    // }

    const handleViewClick = (period) => {
        navigate(`/schedules?id=${period.rotaId}`, {  // ✅ Same tab navigation
            state: {
                periodId: period.id,
                periodName: period.name,
                location: location.label,
                returnTo: '/paycycleSchedule'
            }
        });
    };

    const handleServiceStatsClick = (period) => {
        // console.log("handleViewClick = ", id);
        // //navigate(`/schedules?id=${id}`);
        // window.open(`/servicestats?id=${id}`, '_blank');
        navigate(`/servicestats?id=${period.rotaId}`, {  // ✅ Same tab navigation
            state: {
                periodId: period.id,
                periodName: period.name,
                location: location.label,
                returnTo: '/paycycleSchedule'
            }
        });
    }



    const handleEmpStatsClick = (period) => {
        // console.log("handleViewClick = ", id);
        // //navigate(`/schedules?id=${id}`);
        // window.open(`/empstats?id=${id}`, '_blank');
        navigate(`/empstats?id=${period.rotaId}`, {
            state: {
                periodId: period.id,
                periodName: period.name,
                location: location.label,
                returnTo: '/paycycleSchedule'
            }
        });


    }

    const handleDownloadClick = async (rotaId) => {
        try {
            const response = await axiosInstance.get(`${API_ENDPOINTS.csvDownload}?id=${rotaId}`, {
                responseType: "blob",
            });

            // Extract filename from Content-Disposition header
            const disposition = response.headers["content-disposition"];
            let filename = `rota-${rotaId}.csv`; // fallback

            if (disposition && disposition.includes("filename=")) {
                const match = disposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
                if (match && match[1]) {
                    filename = match[1].replace(/['"]/g, ""); // remove quotes
                }
            }

            const blob = new Blob([response.data], { type: "text/csv" });
            const url = window.URL.createObjectURL(blob);

            const link = document.createElement("a");
            link.href = url;
            link.setAttribute("download", filename);
            document.body.appendChild(link);
            link.click();
            link.remove();

            window.URL.revokeObjectURL(url);
        } catch (err) {
            console.error("CSV download failed", err);
        }
    };

    const handleExportStatsClick = async (rotaId) => {
        try {
            setLoading(true);
            const response = await axiosInstance.get(`${API_ENDPOINTS.exportStats}`, {
                params: { id: rotaId },
                responseType: "blob",
                withCredentials: true, // include cookies if your backend uses session auth
                headers: {
                    Accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                }
            });

            // Extract filename from Content-Disposition header (supports filename* and filename)
            const disposition = response.headers["content-disposition"] || "";
            let filename = `rota-${rotaId}.xlsx`; // fallback

            // RFC5987 filename* example: filename*=UTF-8''stats%20(1).xlsx
            const filenameStarMatch = disposition.match(/filename\*\s*=\s*([^;]+)/i);
            if (filenameStarMatch) {
                try {
                    const value = filenameStarMatch[1].trim().replace(/^UTF-8''/i, "");
                    filename = decodeURIComponent(value.replace(/(^"|"$)/g, ""));
                } catch (e) {
                    // fall back to raw value if decode fails
                    filename = filenameStarMatch[1].trim().replace(/(^"|"$)/g, "");
                }
            } else {
                const filenameMatch = disposition.match(/filename\s*=\s*("?)([^";]+)\1/i);
                if (filenameMatch) {
                    filename = filenameMatch[2];
                }
            }

            // Use correct mime type for XLSX
            const blob = new Blob([response.data], {
                type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            });

            const url = window.URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.setAttribute("download", filename);
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
        } catch (err) {
            console.error("Export download failed", err);
            // Show user-friendly feedback as needed
        } finally {
            setLoading(false);
        }
    };

    const handleCardSubmit = async (period, profile = 'SPREAD') => {
        const { startDate, endDate } = period;

        setSubmissionStatus(prev => ({
            ...prev,
            [period.id]: { loading: true, success: false, error: null, reloadedPeriod: null, clickedAt: Date.now() }
        }));

        try {
            const payload = {
                location: location.label,
                startDate,
                endDate,
                profile
            };

            const response = await fetch(API_ENDPOINTS.enqueueRequest, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${safeStorage.get('token')}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(payload),
            });

            if (!response.ok) throw new Error('Submission failed');

            // Re-fetch just this period
            const refreshed = await axiosInstance.get(`${API_ENDPOINTS.payCycleSchedule}?location=${location.label}`, {
                headers: {
                    Authorization: `Bearer ${safeStorage.get('token')}`,
                    'Content-Type': 'application/json',
                },
            });
            const updatedPeriod = refreshed.data.find(p => p.id === period.id);

            setSubmissionStatus(prev => ({
                ...prev,
                [period.id]: {
                    ...prev[period.id],
                    loading: false,
                    success: true,
                    error: null,
                    reloadedPeriod: updatedPeriod || null
                }
            }));
        } catch (err) {
            setSubmissionStatus(prev => ({
                ...prev,
                [period.id]: { loading: false, success: false, error: err.message, reloadedPeriod: null }
            }));
        }
    };
    const handleRegenerate = async (period, profile = 'SPREAD') => {
        const { startDate, endDate } = period;

        setSubmissionStatus(prev => ({
            ...prev,
            [period.id]: { loading: true, success: false, error: null, reloadedPeriod: null, clickedAt: Date.now() }
        }));

        try {
            const payload = {
                location: location.label,
                startDate,
                endDate,
                profile
            };

            const response = await fetch(`${API_ENDPOINTS.regenerateSchedule}`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${safeStorage.get('token')}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(payload),
            });

            if (!response.ok) throw new Error('Regeneration failed');

            // Re-fetch just this period (SAME as handleCardSubmit)
            const refreshed = await axiosInstance.get(
                `${API_ENDPOINTS.payCycleSchedule}?location=${location.label}`,
                {
                    headers: {
                        Authorization: `Bearer ${safeStorage.get('token')}`,
                        'Content-Type': 'application/json',
                    },
                }
            );
            const updatedPeriod = refreshed.data.find(p => p.id === period.id);

            setSubmissionStatus(prev => ({
                ...prev,
                [period.id]: {
                    ...prev[period.id],
                    loading: false,
                    success: true,
                    error: null,
                    reloadedPeriod: updatedPeriod || null
                }
            }));

        } catch (err) {
            setSubmissionStatus(prev => ({
                ...prev,
                [period.id]: {
                    loading: false,
                    success: false,
                    error: err.message,
                    reloadedPeriod: null
                }
            }));

            alert('❌ Regeneration Failed\n\n' + err.message);
        }
    };

    const handleAutoLearn = async (period) => {
        const { id: rotaId } = period;
        const { startDate, endDate } = period;
        // Confirmation dialog
        const confirmed = window.confirm(
            '🧠 Learn from this Schedule?\n\n' +
            'This will:\n' +
            '• Analyze all manual changes you made\n' +
            '• Identify patterns in your corrections\n' +
            '• Update employee preferences automatically (if confidence > 80%)\n' +
            '• Help improve future solver results\n\n' +
            'Continue?'
        );

        if (!confirmed) return;

        setLearnLoading(true);

        try {
            const response = await fetch(`${API_ENDPOINTS.learningSchedule}?startDate=${startDate}&endDate=${endDate}`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${safeStorage.get('token')}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({}),
            });

            if (!response.ok) throw new Error('Learning failed');

            const data = await response.text();

            alert(
                '✅ Learning Complete!\n\n' +data+'\n\n' +
                'Employee preferences have been updated to improve future schedules!'
            );

        } catch (err) {
            console.error('Learning failed:', err);
            alert('❌ Learning Failed\n\n' + err.message);
        } finally {
            setLearnLoading(false);
        }
    };

    return (
        <Box sx={{ p: 2 }}>
            {error && (
                <Alert severity="error" sx={{ mb: 2 }}>
                    {error}
                </Alert>
            )}

            {loadingLocations ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', my: 4 }}>
                    <CircularProgress />
                </Box>
            ) : (
                <Box sx={{ mb: 3, pt: 10, pb: 2, minWidth: 300 }}>

                    <Autocomplete
                        options={locations}
                        getOptionLabel={(opt) => opt.label || ''}
                        value={locations.find((l) => l.label === region) || null}
                        onChange={(e, val) => {
                            const matched = locations.find(loc => loc.value === val?.value);
                            // The effect on location reloads the periods.
                            setRegion(matched?.label || '');
                        }}
                        isOptionEqualToValue={(opt, val) => opt.value === val?.value}
                        renderInput={(params) => (
                            <TextField
                                {...params}
                                label="Location"
                                fullWidth
                            />
                        )}
                    />

                    {location && (
                        <Card variant="outlined" sx={{ mt: 2 }}>
                            <CardContent>
                                <Typography variant="subtitle1" gutterBottom>Custom period</Typography>
                                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
                                    View an ad-hoc date range (1–30 days). If it hasn’t been solved yet, you can
                                    generate it (auto mode) from the schedule screen.
                                </Typography>
                                <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
                                    <DatePicker label="Start" value={customStart} onChange={setCustomStart} format="dd/MM/yyyy"
                                        slotProps={{ textField: { size: 'small' } }} />
                                    <DatePicker label="End" value={customEnd} onChange={setCustomEnd} format="dd/MM/yyyy"
                                        slotProps={{ textField: { size: 'small' } }} />
                                    <Button variant="contained" disabled={!customStart || !customEnd} onClick={handleCustomView}>
                                        View
                                    </Button>
                                </Box>
                            </CardContent>
                        </Card>
                    )}
                </Box>
            )}

            {loadingPeriods ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', my: 4 }}>
                    <CircularProgress />
                </Box>
            ) : (
                <Grid container spacing={2}>
                    {periods.map((period, index) => {
                        const currentPeriod = submissionStatus[period.id]?.reloadedPeriod || period;

                        // Overall coverage excludes SLEEP_IN: it is auto-paired to its
                        // LONG_DAY post-solve and never independently allocated, so
                        // counting it would inflate coverage. Both sides sum per-type
                        // ShiftAssignment counts, so the ratio is like-for-like and
                        // cannot exceed 100%.
                        const coverageRatio = (() => {
                            const stats = currentPeriod.shiftStats || {};
                            const assigned = currentPeriod.shiftAssignmentStats || {};
                            let total = 0;
                            let filled = 0;
                            for (const [type, count] of Object.entries(stats)) {
                                if (type === 'SLEEP_IN') continue;
                                total += count || 0;
                                filled += assigned[type] || 0;
                            }
                            return total > 0 ? filled / total : 0;
                        })();
                        const coveragePercent = Math.round(coverageRatio * 100);
                        // Generate / Re-Generate clicked and the rota isn't back yet.
                        const generating = !!submissionStatus[period.id]?.loading
                            || (currentPeriod.hasSolveRequest && currentPeriod.solevReqStatus !== 'COMPLETED');
                        const generatingSince = currentPeriod.solveRequestedAt || submissionStatus[period.id]?.clickedAt;

                        return (
                            <Grid item xs={12} sm={6} md={4} key={`${location?.value}-${period.id}`}>
                                <Card variant="outlined" aria-busy={generating} sx={{
                                    position: 'relative',
                                    ...(generating && {
                                        borderColor: 'primary.main',
                                        boxShadow: (theme) => `0 0 0 1px ${theme.palette.primary.main}`,
                                    }),
                                    animation: submissionStatus[period.id]?.showUpdateIndicator ? 'pulse 1s ease-in-out infinite' : 'none',
                                    '@keyframes pulse': {
                                        '0%': { transform: 'scale(1)', boxShadow: '0 0 5px #4caf50' },
                                        '50%': { transform: 'scale(1.02)', boxShadow: '0 0 15px #81c784' },
                                        '100%': { transform: 'scale(1)', boxShadow: '0 0 5px #4caf50' },
                                    },
                                }} >
                                    <CardContent sx={{ position: 'relative' }}>
                                        {submissionStatus[currentPeriod.id]?.showUpdateIndicator && (
                                            <Box
                                                sx={{
                                                    position: 'absolute',
                                                    top: 8,
                                                    right: 8,
                                                    backgroundColor: 'success.main',
                                                    color: 'white',
                                                    px: 1,
                                                    py: 0.5,
                                                    borderRadius: 1,
                                                    fontSize: '0.75rem',
                                                    zIndex: 10,
                                                    animation: 'pulse 1s ease-in-out infinite',
                                                    '@keyframes pulse': {
                                                        '0%': { transform: 'scale(1)', opacity: 1 },
                                                        '50%': { transform: 'scale(1.1)', opacity: 0.7 },
                                                        '100%': { transform: 'scale(1)', opacity: 1 },
                                                    },
                                                }}
                                            >
                                                Updated
                                            </Box>
                                        )}
                                        {/* Use currentPeriod instead of period below */}
                                        <Typography variant="h6">
                                            {location.label} | {currentPeriod.name || `Period ${index + 1}`}
                                        </Typography>

                                        <Typography variant="body2" color="text.secondary">
                                            {fmtDate(currentPeriod.startDate)} → {fmtDate(currentPeriod.endDate)}
                                        </Typography>

                                        <Box sx={{ mt: 1 }}>
                                            <Alert
                                                severity={currentPeriod.hasSolveRequest ? 'success' : 'warning'}
                                                sx={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    '& .MuiAlert-icon': {
                                                        fontSize: '3rem',
                                                        mr: 2
                                                    }
                                                }}
                                            >
                                                <Typography variant="body2" sx={{ flexGrow: 1 }}>
                                                    {currentPeriod.scheduleStatus}
                                                </Typography>

                                                {submissionStatus[currentPeriod.id]?.loading ? (
                                                    <CircularProgress size={24} />
                                                ) : submissionStatus[currentPeriod.id]?.error ? (
                                                    <Alert severity="error">{submissionStatus[currentPeriod.id].error}</Alert>
                                                ) : currentPeriod.hasSolveRequest && currentPeriod.solevReqStatus !== 'COMPLETED' ? (
                                                    <CircularProgress size={24} aria-label="Generating" />
                                                ) : currentPeriod.hasSolveRequest && currentPeriod.solevReqStatus === 'COMPLETED' ? (
                                                    <Box display="flex" gap={1} flexWrap="wrap" alignItems={"right"}>
                                                        <Button
                                                            variant="contained"
                                                            color="primary"
                                                            size="small"
                                                            startIcon={<Home  />}
                                                            sx={{ px: 2, py: 0.5 }}
                                                            onClick={() => handleServiceStatsClick(currentPeriod)}
                                                        >
                                                            Service
                                                        </Button>
                                                        <Button
                                                            variant="contained"
                                                            color="primary"
                                                            size="small"
                                                            startIcon={<People />}
                                                            sx={{ px: 2, py: 0.5 }}
                                                            onClick={() => handleEmpStatsClick(currentPeriod)}
                                                        >
                                                            Employee
                                                        </Button>
                                                        <Button
                                                            variant="contained"
                                                            color="primary"
                                                            size="small"
                                                            sx={{ px: 2, py: 0.5 }}
                                                            onClick={() => handleViewClick(currentPeriod)}
                                                        >
                                                            View
                                                        </Button>
                                                        <Button
                                                            variant="contained"
                                                            color="primary"
                                                            size="small"
                                                            startIcon={<FileDownload />}
                                                            sx={{ px: 2, py: 0.5 }}
                                                            onClick={() => handleExportStatsClick(currentPeriod.rotaId)}
                                                            disabled={loading}
                                                        >
                                                            {loading ? (
                                                                <CircularProgress size={16} sx={{ mr: 1 }} />
                                                            ) : null}
                                                            {loading ? "Downloading..." : "Export"}
                                                        </Button>
                                                        <Button
                                                            variant="contained"
                                                            color="warning"
                                                            size="small"
                                                            startIcon={<RegenerateIcon />}
                                                            sx={{ px: 2, py: 0.5 }}
                                                            onClick={() => openModeDialog(period, 'regenerate')}
                                                        >
                                                            Re-Generate
                                                        </Button>
                                                        <Button
                                                            variant="contained"
                                                            color="info"
                                                            size="small" 
                                                            startIcon={<LearnIcon />}
                                                            sx={{ px: 2, py: 0.5 }}
                                                            onClick={() => handleAutoLearn(period)}
                                                        >
                                                            Learn
                                                        </Button>
                                                    </Box>
                                                ) : (
                                                    <Button variant="contained" color="primary" onClick={() => openModeDialog(period, 'generate')}>
                                                        Generate
                                                    </Button>
                                                )}

                                            </Alert>
                                        </Box>

                                        {generating && <GeneratingIndicator since={generatingSince} />}

                                        {currentPeriod.hasSolveRequest && currentPeriod.solevReqStatus === "COMPLETED" && (
                                            <>
                                                <Typography variant="body2" sx={{ mt: 1 }}>
                                                    🧑 Employees: {currentPeriod.employeeCount}
                                                </Typography>
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                                                    <Typography variant="body2">
                                                        🗓️ Shifts: {currentPeriod.shiftCount}
                                                    </Typography>
                                                    <Box sx={{ position: 'relative', flexGrow: 1 }}>
                                                        <LinearProgress
                                                            variant="determinate"
                                                            value={coveragePercent}
                                                            sx={{
                                                                height: 16,
                                                                borderRadius: 8,
                                                                bgcolor: '#eee',
                                                                '& .MuiLinearProgress-bar': {
                                                                    backgroundColor:
                                                                        coverageRatio >= 0.8
                                                                            ? 'success.main'
                                                                            : coverageRatio >= 0.5
                                                                                ? 'warning.main'
                                                                                : 'error.main',
                                                                },
                                                            }}
                                                        />
                                                        <Typography
                                                            variant="body2"
                                                            sx={{
                                                                position: 'absolute',
                                                                top: 0,
                                                                left: '50%',
                                                                transform: 'translateX(-50%)',
                                                                height: '100%',
                                                                display: 'flex',
                                                                alignItems: 'center',
                                                                justifyContent: 'center',
                                                                color: coverageRatio > 0.8 ? 'common.white' : 'text.primary',
                                                                fontWeight: 500,
                                                            }}
                                                        >
                                                            {coveragePercent}%
                                                        </Typography>
                                                    </Box>
                                                </Box>
                                                {currentPeriod.shiftStats &&
                                                    Object.entries(currentPeriod.shiftStats).map(([type, count]) => (
                                                        <Box key={`${location?.value}-${period.id}-${type}`} sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                                                            <Typography variant="body2" key={type} sx={{ pl: 2 }}>
                                                                • {type}: {count}
                                                            </Typography>
                                                            <Box sx={{ position: 'relative', width: 180, ml: 'auto' }}>

                                                                <LinearProgress
                                                                    variant="determinate"
                                                                    value={Math.round((currentPeriod.shiftAssignmentStats[type] / count) * 100)}
                                                                    sx={{
                                                                        width: '100%',
                                                                        height: 16,
                                                                        borderRadius: 8,
                                                                        bgcolor: '#eee',
                                                                        '& .MuiLinearProgress-bar': {
                                                                            backgroundColor:
                                                                                currentPeriod.shiftAssignmentStats[type] / count >= 0.8
                                                                                    ? 'success.main'
                                                                                    : currentPeriod.shiftAssignmentStats[type] / count >= 0.5
                                                                                        ? 'warning.main'
                                                                                        : 'error.main',
                                                                        },
                                                                    }}
                                                                />
                                                                <Typography
                                                                    variant="body2"
                                                                    sx={{
                                                                        position: 'absolute',
                                                                        top: 0,
                                                                        left: '50%',
                                                                        transform: 'translateX(-50%)',
                                                                        height: '100%',
                                                                        display: 'flex',
                                                                        alignItems: 'center',
                                                                        justifyContent: 'center',
                                                                        color: currentPeriod.shiftAssignmentStats[type] / count > 0.6 ? 'common.white' : 'text.primary',
                                                                        fontWeight: 500,
                                                                    }}
                                                                >
                                                                    {Math.round((currentPeriod.shiftAssignmentStats[type] / count) * 100)}%
                                                                </Typography>
                                                            </Box>
                                                        </Box>
                                                    ))}
                                                <Typography variant="body2">
                                                    📋 Services: {currentPeriod.locationCount}
                                                </Typography>
                                            </>
                                        )}
                                    </CardContent>
                                </Card>
                            </Grid>
                        );
                    })}
                </Grid>

            )}

            {/* Solve-mode picker shown after clicking Generate / Re-Generate */}
            <Dialog open={modeDialog.open} onClose={closeModeDialog} maxWidth="xs" fullWidth>
                <DialogTitle>
                    {modeDialog.action === 'regenerate' ? 'Re-Generate' : modeDialog.action === 'custom' ? 'Custom period' : 'Generate'} — choose solve mode
                </DialogTitle>
                <DialogContent>
                    {modeDialog.action === 'custom' && modeDialog.period && (
                        <Typography variant="body2" sx={{ mb: 1 }}>
                            {fmtDate(modeDialog.period.startDate)} → {fmtDate(modeDialog.period.endDate)}
                        </Typography>
                    )}
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                        Which objective should the solver optimise for this run?
                    </Typography>
                    <ToggleButtonGroup
                        value={modeDialog.profile}
                        exclusive
                        fullWidth
                        onChange={(e, val) => { if (val) setModeDialog((d) => ({ ...d, profile: val })); }}
                    >
                        {SOLVE_PROFILES.map((p) => (
                            <ToggleButton key={p.value} value={p.value}>{p.label}</ToggleButton>
                        ))}
                    </ToggleButtonGroup>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
                        {solveProfile(modeDialog.profile).help}
                    </Typography>
                    {modeDialog.action === 'regenerate' && (
                        <Alert severity="warning" sx={{ mt: 2 }}>
                            Re-queues the solve (several minutes). Current assignments stay until the new solution is ready.
                        </Alert>
                    )}
                </DialogContent>
                <DialogActions>
                    <Button onClick={closeModeDialog}>Cancel</Button>
                    <Button variant="contained" onClick={confirmModeDialog}>
                        {modeDialog.action === 'regenerate' ? 'Re-Generate' : 'Generate'}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}