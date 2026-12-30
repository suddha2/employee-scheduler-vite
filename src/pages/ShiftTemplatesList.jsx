import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePersistedState, getSharedRegion, setSharedRegion } from '../hooks/usePersistedState';

const BLANK_FILTERS = { region: '', location: '', shiftType: '', dayOfWeek: '', showInactive: false, needsFix: false };
import {
    Box,
    Paper,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    Button,
    IconButton,
    Typography,
    Chip,
    Alert,
    CircularProgress,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    FormControl,
    InputLabel,
    Select,
    MenuItem,
    TextField,
    Tooltip
} from '@mui/material';
import {
    Edit as EditIcon,
    Delete as DeleteIcon,
    Add as AddIcon,
    Visibility as VisibilityIcon,
    VisibilityOff as VisibilityOffIcon,
    ErrorOutline as ErrorOutlineIcon
} from '@mui/icons-material';
import axiosInstance from '../components/axiosInstance';
import { API_ENDPOINTS } from '../api/endpoint';
import { useAuth } from '../contexts/AuthContext';
import { breakProblems, refusalText } from '../utils/breakRules';

// A service's name can differ from its rota name: "35 Golders Rise" is GOLDERS RISE on the rota.
const serviceKey = (region, location) => `${region}|${(location || '').trim().toUpperCase()}`;

const ShiftTemplatesList = () => {
    const navigate = useNavigate();
    // Role-gated: only people-managers (ADMIN/OPS_MANAGER) see Create/Edit/
    // Toggle/Delete controls. Everyone else still sees the templates table.
    const { canManagePeople } = useAuth();

    // State
    const [templates, setTemplates] = useState([]);
    const [filteredTemplates, setFilteredTemplates] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const [templateToDelete, setTemplateToDelete] = useState(null);

    // Filter state
    // Remembered for this browser tab, so editing a template and coming back
    // keeps the filters. First visit starts on the region last used elsewhere.
    const [filters, setFilters] = usePersistedState('ui:templates:filters', () => ({
        ...BLANK_FILTERS,
        region: getSharedRegion(),
    }));
    const hasFilters = !!(filters.region || filters.location || filters.shiftType || filters.dayOfWeek || filters.showInactive || filters.needsFix);

    const [regions, setRegions] = useState([]);
    const [serviceNames, setServiceNames] = useState({}); // serviceKey -> service names
    // Data-driven: loaded from GET /api/shift-types (all, incl. inactive — old
    // templates may still reference a retired type and must stay filterable).
    const [shiftTypes, setShiftTypes] = useState([]);
    const shiftTypeLabel = useMemo(() => {
        const m = {};
        shiftTypes.forEach((t) => { m[t.code] = t.displayName || t.code; });
        return (code) => m[code] || (code || '').replace(/_/g, ' ');
    }, [shiftTypes]);
    // Active templates that fail the save checks (statutory break, daily limit). They keep
    // working until edited, but can't be saved again until fixed. Declared before the
    // filter effect below, which lists typeByCode as a dependency.
    const typeByCode = useMemo(() => Object.fromEntries(shiftTypes.map((t) => [t.code, t])), [shiftTypes]);
    const issuesOf = (t) => breakProblems(t, typeByCode[t.shiftType]);
    const daysOfWeek = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
    // Rank lookup so we can sort rows by day-of-week in calendar order
    // rather than the alphabetical default a string sort would give.
    const dayRank = useMemo(() => {
        const r = {};
        daysOfWeek.forEach((d, i) => { r[d] = i; });
        return r;
    }, []);

    // Group filtered templates by Service (location). Within each group
    // sort by day-of-week then start time so the rows read chronologically.
    // Group order is alphabetical by service name.
    const groupedByService = useMemo(() => {
        const groups = new Map();
        filteredTemplates.forEach((t) => {
            const key = t.location || '(Unassigned service)';
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(t);
        });
        groups.forEach((items) => {
            items.sort((a, b) => {
                const da = dayRank[a.dayOfWeek] ?? 99;
                const db = dayRank[b.dayOfWeek] ?? 99;
                if (da !== db) return da - db;
                return (a.startTime || '').localeCompare(b.startTime || '');
            });
        });
        return Array.from(groups.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([service, items]) => ({ service, items }));
    }, [filteredTemplates, dayRank]);

    useEffect(() => {
        fetchRegions();
        fetchShiftTypes();
        fetchTemplates();
    }, []);

    useEffect(() => {
        applyFilters();
    }, [templates, filters, typeByCode, serviceNames]);

    // Service names for the search. Without them it still searches rota names.
    useEffect(() => {
        let current = true;
        Promise.all(regions.map((region) => axiosInstance.get(API_ENDPOINTS.manageServices, { params: { region } })
            .then((r) => (r.data || []).filter((s) => s.staffrotaLocation && s.name).map((s) => [serviceKey(region, s.staffrotaLocation), s.name]))
            .catch(() => []))).then((found) => {
            if (!current) return;
            const names = {};
            found.flat().forEach(([key, name]) => { names[key] = [...(names[key] || []), name]; });
            setServiceNames(names);
        });
        return () => { current = false; };
    }, [regions]);

    // A remembered region that no longer exists falls back to All.
    useEffect(() => {
        if (regions.length && filters.region && !regions.includes(filters.region)) {
            setFilters((f) => ({ ...f, region: '' }));
        }
    }, [regions]);

    const fetchRegions = async () => {
        try {
            const response = await axiosInstance.get(`${API_ENDPOINTS.shiftTemplates}/regions`);
            setRegions(response.data);
        } catch (err) {
            console.error('Failed to fetch regions:', err);
        }
    };

    const fetchShiftTypes = async () => {
        try {
            const response = await axiosInstance.get(API_ENDPOINTS.shiftTypes);
            setShiftTypes(response.data || []);
        } catch (err) {
            console.error('Failed to fetch shift types:', err);
        }
    };

    const fetchTemplates = async () => {
        setLoading(true);
        setError(null);
        try {
            const response = await axiosInstance.get(API_ENDPOINTS.shiftTemplates);
            setTemplates(response.data);
        } catch (err) {
            console.error('Failed to fetch shift templates:', err);
            setError('Failed to load shift templates. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const applyFilters = () => {
        let filtered = [...templates];

        if (filters.needsFix) {
            filtered = filtered.filter((t) => issuesOf(t).length > 0);
        }

        // Filter by active status
        if (!filters.showInactive) {
            filtered = filtered.filter(t => t.active);
        }

        // Filter by region
        if (filters.region) {
            filtered = filtered.filter(t => t.region === filters.region);
        }

        // Filter by location: the rota name or the service's own name
        const wanted = (filters.location || '').trim().toLowerCase();
        if (wanted) {
            filtered = filtered.filter((t) => [t.location || '', ...(serviceNames[serviceKey(t.region, t.location)] || [])]
                .some((name) => name.toLowerCase().includes(wanted)));
        }

        // Filter by shift type
        if (filters.shiftType) {
            filtered = filtered.filter(t => t.shiftType === filters.shiftType);
        }

        // Filter by day
        if (filters.dayOfWeek) {
            filtered = filtered.filter(t => t.dayOfWeek === filters.dayOfWeek);
        }

        setFilteredTemplates(filtered);
    };

    // The service's own name, shown beside a rota name it differs from.
    const otherNames = (t) => (serviceNames[serviceKey(t.region, t.location)] || [])
        .filter((name) => name.trim().toUpperCase() !== (t.location || '').trim().toUpperCase()).join(', ');

    const handleDelete = async () => {
        if (!templateToDelete) return;

        try {
            await axiosInstance.delete(`${API_ENDPOINTS.shiftTemplates}/${templateToDelete.id}`);
            setTemplates(templates.filter(t => t.id !== templateToDelete.id));
            setDeleteDialogOpen(false);
            setTemplateToDelete(null);
        } catch (err) {
            console.error('Failed to delete shift template:', err);
            setError('Failed to delete shift template. Please try again.');
        }
    };

    const handleToggleActive = async (template) => {
        try {
            await axiosInstance.patch(
                `${API_ENDPOINTS.shiftTemplates}/${template.id}/toggle-active`
            );
            fetchTemplates();
        } catch (err) {
            console.error('Failed to toggle active status:', err);
            setError(refusalText(err, 'Failed to update template. Please try again.'));
        }
    };

    const openDeleteDialog = (template) => {
        setTemplateToDelete(template);
        setDeleteDialogOpen(true);
    };

    const formatTime = (time) => {
        if (!time) return '-';
        return time.substring(0, 5); // HH:MM
    };

    const getShiftTypeColor = (shiftType) => {
        const colors = {
            'LONG_DAY': 'primary',
            'DAY': 'info',
            'SLEEP_IN': 'secondary',
            'WAKING_NIGHT': 'warning',
            'FLOATING': 'default'
        };
        return colors[shiftType] || 'default';
    };

    if (loading) {
        return (
            <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px">
                <CircularProgress />
            </Box>
        );
    }

    return (
        <Box sx={{ p: 3 }}>
            <Paper sx={{ p: 3 }}>
                {/* Header */}
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
                    <Typography variant="h5">Shift Templates</Typography>
                    {canManagePeople && (
                    <Box sx={{ display: 'inline-flex', gap: 1 }}>
                    <Button
                        variant="contained"
                        startIcon={<AddIcon />}
                        onClick={() => navigate('/shift-templates/new')}
                    >
                        Create Template
                    </Button>
                    </Box>
                    )}
                </Box>

                {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

                {/* Filters */}
                <Box sx={{ mb: 3, display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                    <FormControl sx={{ minWidth: 150 }}>
                        <InputLabel>Region</InputLabel>
                        <Select
                            value={filters.region}
                            onChange={(e) => { setFilters({ ...filters, region: e.target.value }); setSharedRegion(e.target.value); }}
                            label="Region"
                        >
                            <MenuItem value="">All</MenuItem>
                            {regions.map((region) => (
                                <MenuItem key={region} value={region}>{region}</MenuItem>
                            ))}
                        </Select>
                    </FormControl>

                    <TextField
                        label="Service Location"
                        value={filters.location}
                        onChange={(e) => setFilters({ ...filters, location: e.target.value })}
                        sx={{ minWidth: 200 }}
                    />

                    <FormControl sx={{ minWidth: 150 }}>
                        <InputLabel>Shift Type</InputLabel>
                        <Select
                            value={filters.shiftType}
                            onChange={(e) => setFilters({ ...filters, shiftType: e.target.value })}
                            label="Shift Type"
                        >
                            <MenuItem value="">All</MenuItem>
                            {shiftTypes.map((t) => (
                                <MenuItem key={t.code} value={t.code}>
                                    {t.displayName || t.code}{t.active ? '' : ' (inactive)'}
                                </MenuItem>
                            ))}
                        </Select>
                    </FormControl>

                    <FormControl sx={{ minWidth: 150 }}>
                        <InputLabel>Day</InputLabel>
                        <Select
                            value={filters.dayOfWeek}
                            onChange={(e) => setFilters({ ...filters, dayOfWeek: e.target.value })}
                            label="Day"
                        >
                            <MenuItem value="">All</MenuItem>
                            {daysOfWeek.map((day) => (
                                <MenuItem key={day} value={day}>{day}</MenuItem>
                            ))}
                        </Select>
                    </FormControl>

                    <Button
                        variant={filters.showInactive ? 'contained' : 'outlined'}
                        onClick={() => setFilters({ ...filters, showInactive: !filters.showInactive })}
                        startIcon={filters.showInactive ? <VisibilityIcon /> : <VisibilityOffIcon />}
                    >
                        {filters.showInactive ? 'Showing All' : 'Active Only'}
                    </Button>

                    <Button
                        variant={filters.needsFix ? 'contained' : 'outlined'}
                        color="error"
                        onClick={() => setFilters({ ...filters, needsFix: !filters.needsFix })}
                        startIcon={<ErrorOutlineIcon />}
                    >
                        Needs fixing
                    </Button>

                    {hasFilters && (
                        <Button color="error" onClick={() => setFilters(BLANK_FILTERS)}>
                            Clear filters
                        </Button>
                    )}
                </Box>

                {(() => {
                    const n = filteredTemplates.filter((t) => issuesOf(t).length > 0).length;
                    return n > 0 && !filters.needsFix ? (
                        <Alert severity="warning" sx={{ mb: 2 }}>
                            {n} active template{n === 1 ? '' : 's'} here can't be saved until fixed: no statutory break,
                            or more hours than the shift type allows in a day. They keep working until edited.
                            Use "Needs fixing" to list them.
                        </Alert>
                    ) : null;
                })()}

                {/* Table */}
                <TableContainer>
                    <Table>
                        <TableHead>
                            <TableRow>
                                <TableCell><strong>Region</strong></TableCell>
                                <TableCell><strong>Service</strong></TableCell>
                                <TableCell><strong>Day</strong></TableCell>
                                <TableCell><strong>Shift Type</strong></TableCell>
                                <TableCell><strong>Time</strong></TableCell>
                                <TableCell><strong>Hours</strong></TableCell>
                                <TableCell><strong>Emp Count</strong></TableCell>
                                <TableCell><strong>Priority</strong></TableCell>
                                <TableCell><strong>Status</strong></TableCell>
                                <TableCell><strong>Actions</strong></TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {groupedByService.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={10} align="center">
                                        <Typography variant="body2" color="text.secondary" sx={{ py: 3 }}>
                                            No shift templates found
                                        </Typography>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                groupedByService.map(({ service, items }) => (
                                    <React.Fragment key={service}>
                                        <TableRow
                                            sx={{
                                                backgroundColor: 'grey.100',
                                                '& td': { borderBottom: '2px solid', borderColor: 'divider' },
                                            }}
                                        >
                                            <TableCell colSpan={10} sx={{ py: 1 }}>
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                                                        {service}
                                                    </Typography>
                                                    {otherNames(items[0]) && (
                                                        <Typography variant="body2" color="text.secondary">{otherNames(items[0])}</Typography>
                                                    )}
                                                    <Chip
                                                        label={`${items.length} template${items.length === 1 ? '' : 's'}`}
                                                        size="small"
                                                        variant="outlined"
                                                    />
                                                </Box>
                                            </TableCell>
                                        </TableRow>
                                        {items.map((template) => (
                                            <TableRow key={template.id}>
                                                <TableCell>{template.region}</TableCell>
                                                <TableCell>{template.location}</TableCell>
                                                <TableCell>{template.dayOfWeek}</TableCell>
                                                <TableCell>
                                                    <Chip
                                                        label={shiftTypeLabel(template.shiftType)}
                                                        color={getShiftTypeColor(template.shiftType)}
                                                        size="small"
                                                    />
                                                </TableCell>
                                                <TableCell>
                                                    {formatTime(template.startTime)} - {formatTime(template.endTime)}
                                                    <Typography variant="caption" color="text.secondary" display="block">
                                                        {template.breakMinutes ? `${template.breakMinutes} min break` : 'No break'}
                                                    </Typography>
                                                </TableCell>
                                                <TableCell>
                                                    {template.totalHours || '-'}
                                                    {issuesOf(template).length > 0 && (
                                                        <Tooltip title={issuesOf(template).join(' ')}>
                                                            <ErrorOutlineIcon color="error" fontSize="small" sx={{ ml: 0.5, verticalAlign: 'middle' }} />
                                                        </Tooltip>
                                                    )}
                                                </TableCell>
                                                <TableCell>{template.empCount}</TableCell>
                                                <TableCell>{template.priority}</TableCell>
                                                <TableCell>
                                                    <Chip
                                                        label={template.active ? 'Active' : 'Inactive'}
                                                        color={template.active ? 'success' : 'default'}
                                                        size="small"
                                                    />
                                                </TableCell>
                                                <TableCell>
                                                    {canManagePeople ? (
                                                        <>
                                                            <IconButton
                                                                color="primary"
                                                                onClick={() => navigate(`/shift-templates/edit/${template.id}`)}
                                                                size="small"
                                                            >
                                                                <EditIcon />
                                                            </IconButton>
                                                            <IconButton
                                                                color={template.active ? 'warning' : 'success'}
                                                                onClick={() => handleToggleActive(template)}
                                                                size="small"
                                                                title={template.active ? 'Deactivate' : 'Activate'}
                                                            >
                                                                {template.active ? <VisibilityOffIcon /> : <VisibilityIcon />}
                                                            </IconButton>
                                                            <IconButton
                                                                color="error"
                                                                onClick={() => openDeleteDialog(template)}
                                                                size="small"
                                                            >
                                                                <DeleteIcon />
                                                            </IconButton>
                                                        </>
                                                    ) : (
                                                        <Typography variant="caption" color="text.secondary">—</Typography>
                                                    )}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </React.Fragment>
                                ))
                            )}
                        </TableBody>
                    </Table>
                </TableContainer>

                <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                    Showing {filteredTemplates.length} of {templates.length} templates
                </Typography>
            </Paper>

            {/* Delete Confirmation Dialog */}
            <Dialog open={deleteDialogOpen} onClose={() => setDeleteDialogOpen(false)}>
                <DialogTitle>Confirm Delete</DialogTitle>
                <DialogContent>
                    Are you sure you want to delete this shift template?
                    {templateToDelete && (
                        <Box sx={{ mt: 2 }}>
                            <Typography variant="body2">
                                <strong>Region:</strong> {templateToDelete.region}<br />
                                <strong>Service:</strong> {templateToDelete.location}<br />
                                <strong>Day:</strong> {templateToDelete.dayOfWeek}<br />
                                <strong>Shift:</strong> {templateToDelete.shiftType}
                            </Typography>
                        </Box>
                    )}
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setDeleteDialogOpen(false)}>Cancel</Button>
                    <Button onClick={handleDelete} color="error" variant="contained">
                        Delete
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

export default ShiftTemplatesList;