import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
    Box,
    Paper,
    TextField,
    Button,
    Typography,
    Grid,
    MenuItem,
    FormControl,
    InputLabel,
    Select,
    Autocomplete,
    Alert,
    Divider,
    FormControlLabel,
    Switch,
    CircularProgress,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    List,
    ListItem,
    ListItemText,
    Chip
} from '@mui/material';
import {
    Warning as WarningIcon,
    CheckCircle as CheckCircleIcon
} from '@mui/icons-material';
import axiosInstance from '../components/axiosInstance';
import ShiftTemplateGrid from '../components/ShiftTemplateGrid';
import { API_ENDPOINTS } from '../api/endpoint';
import { getChangedFields } from '../utils/shiftTemplateDiff';
import { breakProblems, fmtHM, workedMinutes, refusalText } from '../utils/breakRules';
import { validateShiftTemplate } from '../utils/shiftTemplateValidation';
import { locationHelpers, WHOLE_SERVICE_HINT } from '../utils/locationOptions';

const ShiftTemplateForm = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const isEditMode = Boolean(id);

    // Form data state
    const [formData, setFormData] = useState({
        location: '',
        region: '',
        shiftType: '',
        daysOfWeek: [],
        startTime: '',
        endTime: '',
        // Unpaid break in minutes; worked hours = (end - start) - break.
        breakMinutes: 0,
        // 'ANY' = no preference. Never blank: a blank gender used to make the solver
        // treat every carer as a mismatch and leave the slot empty.
        requiredGender: 'ANY',
        // Follower staffing ('' = shift type default = same carer as its leader shift).
        pairingMode: '',
        requiredSkills: [],
        empCount: 1,
        priority: 1,
        active: true
    });

    // Dropdown options
    const [regions, setRegions] = useState([]);
    const [locationOptions, setLocationOptions] = useState([]);
    const locationHelp = useMemo(() => locationHelpers(locationOptions), [locationOptions]);
    const { locations } = locationHelp;

    // Data-driven: loaded from GET /api/shift-types so new types (shift-lead, complex…)
    // appear without a code change. Each item: { code, displayName }.
    const [shiftTypes, setShiftTypes] = useState([]);
    const daysOfWeek = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
    const genders = ['ANY', 'MALE', 'FEMALE'];
    // Skills in use (employees, templates, shift types) - the spellings the solver matches on.
    const [skillOptions, setSkillOptions] = useState([]);

    // UI state
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);
    const [success, setSuccess] = useState(false);
    const [errors, setErrors] = useState({});

    // Grid mode: swap this single-template form for the type × weekday grid
    // (all shift types for the whole service at once). Available on create + edit.
    // Grid is the default (and only) editor for templates now — the single-template
    // form path is kept in code but no longer surfaced.
    // Create uses the bulk grid (gender + skills per shift-type row); Edit opens the full form
    // for the one template (gender, skills, staffing...). Was hard-wired to the grid for both,
    // so a template's gender/skills could not be set anywhere.
    const gridMode = !isEditMode;

    // ✅ NEW: Bulk edit state
    const [bulkEditMode, setBulkEditMode] = useState(false);
    const [affectedTemplates, setAffectedTemplates] = useState([]);
    const [leftOutTemplates, setLeftOutTemplates] = useState([]); // same house + type, other times
    const [loadingAffected, setLoadingAffected] = useState(false);
    const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
    const [originalFormData, setOriginalFormData] = useState(null);

    // Fetch regions + data-driven shift types on mount
    useEffect(() => {
        fetchRegions();
        fetchShiftTypes();
        axiosInstance.get(API_ENDPOINTS.skills).then((r) => setSkillOptions(r.data || [])).catch(() => {});
        if (isEditMode) {
            fetchShiftTemplate();
        }
    }, [id]);

    const fetchShiftTypes = async () => {
        try {
            const response = await axiosInstance.get(API_ENDPOINTS.shiftTypes, { params: { active: true } });
            setShiftTypes(response.data || []);
        } catch (err) {
            console.error('Failed to fetch shift types:', err);
        }
    };

    // Fetch locations when region changes
    useEffect(() => {
        if (formData.region) {
            fetchLocations(formData.region);
        }
    }, [formData.region]);

    // Fetch affected templates when bulk mode is enabled.
    //
    // The cohort is always the ORIGINALLY-loaded house, shift type and times:
    // house and type can be changed in bulk (applied to every day), so the
    // form's current values may be the new ones. The times pick one part of a
    // split shift (e.g. floats 12:00-20:00 and 16:00-20:00 on the same days),
    // so each day appears once and the parts are never merged.
    useEffect(() => {
        if (bulkEditMode && originalFormData?.location && originalFormData?.shiftType) {
            fetchAffectedTemplates();
        }
    }, [bulkEditMode, originalFormData]);

    const fetchRegions = async () => {
        try {
            const response = await axiosInstance.get(`${API_ENDPOINTS.shiftTemplates}/regions`);
            setRegions(response.data);
        } catch (err) {
            console.error('Failed to fetch regions:', err);
        }
    };

    const fetchLocations = async (region) => {
        try {
            const response = await axiosInstance.get(API_ENDPOINTS.locationOptions(region));
            setLocationOptions(response.data);
        } catch (err) {
            console.error('Failed to fetch locations:', err);
        }
    };

    const fetchShiftTemplate = async () => {
        setLoading(true);
        try {
            const response = await axiosInstance.get(`${API_ENDPOINTS.shiftTemplates}/${id}`);
            const template = response.data;

            const loadedData = {
                location: template.location || '',
                region: template.region || '',
                shiftType: template.shiftType || '',
                daysOfWeek: template.dayOfWeek ? [template.dayOfWeek] : [],
                startTime: template.startTime || '',
                endTime: template.endTime || '',
                breakMinutes: template.breakMinutes ?? 0,
                requiredGender: template.requiredGender || 'ANY',
                pairingMode: template.pairingMode || '',
                requiredSkills: template.requiredSkills || [],
                empCount: template.empCount || 1,
                priority: template.priority || 1,
                active: template.active !== undefined ? template.active : true
            };

            setFormData(loadedData);
            setOriginalFormData(loadedData); // ✅ Store original for comparison
        } catch (err) {
            console.error('Failed to fetch shift template:', err);
            setError('Failed to load shift template data.');
        } finally {
            setLoading(false);
        }
    };

    // The bulk-edit cohort as loaded: house + type + this part's times (see above).
    const bulkSelector = () => ({
        location: originalFormData?.location || formData.location,
        shiftType: originalFormData?.shiftType || formData.shiftType,
        region: originalFormData?.region || formData.region,
        startTime: originalFormData?.startTime || undefined,
        endTime: originalFormData?.endTime || undefined
    });

    // Fetch templates that will be affected by bulk edit (one per day for this part).
    const fetchAffectedTemplates = async () => {
        setLoadingAffected(true);
        try {
            const selector = bulkSelector();
            const [part, all] = await Promise.all([
                axiosInstance.get(`${API_ENDPOINTS.shiftTemplates}/match`, { params: selector }),
                axiosInstance.get(`${API_ENDPOINTS.shiftTemplates}/match`,
                    { params: { location: selector.location, shiftType: selector.shiftType, region: selector.region } }),
            ]);
            const cohort = part.data || [];
            const inCohort = new Set(cohort.map((t) => t.id));
            setAffectedTemplates(cohort);
            setLeftOutTemplates((all.data || []).filter((t) => !inCohort.has(t.id)));
        } catch (err) {
            console.error('Failed to fetch matching templates:', err);
            setAffectedTemplates([]);
            setLeftOutTemplates([]);
        } finally {
            setLoadingAffected(false);
        }
    };

    // Handle bulk mode toggle. House and shift type stay editable: in bulk
    // mode a change to either applies to every day of this shift.
    const handleBulkModeToggle = (event) => {
        const enabled = event.target.checked;
        setBulkEditMode(enabled);

        if (!enabled) {
            setAffectedTemplates([]);
            setLeftOutTemplates([]);
        }
    };

    const validate = () => {
        const newErrors = validateShiftTemplate(formData, bulkEditMode);
        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    // Follower types (set in Manage Shift Types, e.g. SLEEP_IN following LONG_DAY) mirror
    // their leader's carer unless this template gives them their own carer.
    const selectedType = shiftTypes.find((t) => t.code === formData.shiftType);
    const isFollowerType = !!selectedType?.defaultIsFollower;
    const leaderType = shiftTypes.find((t) => t.code === selectedType?.defaultPairsWith);
    const leaderName = leaderType?.displayName || selectedType?.defaultPairsWith || 'its leader shift';

    // Statutory break and daily-limit checks, previewed as you type; saving is blocked until they pass.
    const breakIssues = breakProblems(formData, selectedType);
    const worked = workedMinutes(formData.startTime, formData.endTime, formData.breakMinutes);

    const handleChange = (field) => (event) => {
        setFormData({
            ...formData,
            [field]: event.target.value
        });
        if (errors[field]) {
            setErrors({ ...errors, [field]: undefined });
        }
    };

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (!validate()) {
            setError('Please fix the validation errors before submitting.');
            return;
        }
        if (breakIssues.length > 0) {
            setError("This shift can't be saved until the break and hours are fixed.");
            return;
        }

        // ✅ NEW: If bulk edit mode and multiple templates, show confirmation
        if (isEditMode && bulkEditMode && affectedTemplates.length > 1) {
            setConfirmDialogOpen(true);
            return;
        }

        // Normal single update
        await performSave();
    };

    // ✅ NEW: Perform the actual save operation
    const performSave = async () => {
        setSaving(true);
        setError(null);
        setSuccess(false);

        try {
            const payload = {
                ...formData,
                requiredGender: formData.requiredGender || 'ANY',
                // Only follower types carry a staffing choice; '' is not a valid enum.
                pairingMode: isFollowerType ? (formData.pairingMode || null) : null,
                empCount: parseInt(formData.empCount),
                priority: parseInt(formData.priority),
                breakMinutes: parseInt(formData.breakMinutes, 10) || 0
            };

            if (isEditMode && bulkEditMode && affectedTemplates.length > 1) {
                // Bulk update: the cohort is the ORIGINAL house + type + this
                // part's times; a new house or type goes in updates and is
                // applied to every day.
                await axiosInstance.put(
                    `${API_ENDPOINTS.shiftTemplates}/bulk-update`,
                    {
                        ...bulkSelector(),
                        updates: {
                            location: formData.location !== originalFormData?.location ? formData.location : null,
                            shiftType: formData.shiftType !== originalFormData?.shiftType ? formData.shiftType : null,
                            startTime: formData.startTime,
                            endTime: formData.endTime,
                            breakMinutes: payload.breakMinutes,
                            requiredGender: formData.requiredGender || null,
                            requiredSkills: formData.requiredSkills,
                            empCount: payload.empCount,
                            priority: payload.priority,
                            active: formData.active
                        }
                    }
                );
                setSuccess(true);
                setTimeout(() => navigate('/shift-templates'), 2000);
            } else if (isEditMode) {
                // Single template update
                await axiosInstance.put(`${API_ENDPOINTS.shiftTemplates}/${id}`, {
                    ...payload,
                    dayOfWeek: formData.daysOfWeek[0]
                });
                setSuccess(true);
                setTimeout(() => navigate('/shift-templates'), 2000);
            } else {
                // Create mode - send daysOfWeek array to backend
                await axiosInstance.post(API_ENDPOINTS.shiftTemplates, payload);
                setSuccess(true);
                setTimeout(() => navigate('/shift-templates'), 2000);
            }
        } catch (err) {
            console.error('Failed to save shift template:', err);
            setError(refusalText(err, 'Failed to save shift template. Please try again.'));
        } finally {
            setSaving(false);
            setConfirmDialogOpen(false);
        }
    };

    // ✅ NEW: Handle bulk update confirmation
    const handleConfirmBulkUpdate = () => {
        performSave();
    };

    if (loading) {
        return (
            <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px">
                <CircularProgress />
            </Box>
        );
    }

    const changedFields = getChangedFields(formData, originalFormData);

    return (
        <Box sx={{ p: 3 }}>
            <Paper sx={{ p: 3 }}>
                <Typography variant="h5" gutterBottom>
                    {isEditMode ? 'Edit Shift Template' : 'Create Shift Template'}
                </Typography>
                <Divider sx={{ mb: 3 }} />

                {gridMode ? (
                    <ShiftTemplateGrid
                        initialRegion={formData.region}
                        initialLocation={formData.location}
                    />
                ) : (
                <>
                {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
                {success && <Alert severity="success" sx={{ mb: 2 }}>
                    Shift template {isEditMode && bulkEditMode ? `updated (${affectedTemplates.length} templates)` : isEditMode ? 'updated' : 'created'} successfully!
                </Alert>}

                {/* ✅ NEW: Bulk Edit Mode Toggle */}
                {isEditMode && (
                    <Paper 
                        elevation={0} 
                        sx={{ 
                            mb: 3, 
                            p: 2, 
                            bgcolor: bulkEditMode ? 'warning.light' : 'info.light',
                            border: 1,
                            borderColor: bulkEditMode ? 'warning.main' : 'info.main'
                        }}
                    >
                        <FormControlLabel
                            control={
                                <Switch
                                    checked={bulkEditMode}
                                    onChange={handleBulkModeToggle}
                                    color={bulkEditMode ? 'warning' : 'primary'}
                                />
                            }
                            label={
                                <Box>
                                    <Typography variant="body1" fontWeight="medium">
                                        {bulkEditMode ? '⚠️ Bulk Edit Mode Active' : 'Enable Bulk Edit Mode'}
                                    </Typography>
                                    <Typography variant="caption" color="text.secondary">
                                        {bulkEditMode 
                                            ? 'Changes, including house and shift type, apply to every day of this shift (same house, type and times)'
                                            : 'Apply changes to every day of this shift (same house, type and times)'
                                        }
                                    </Typography>
                                </Box>
                            }
                        />
                        
                        {bulkEditMode && (
                            <Box sx={{ mt: 2 }}>
                                {loadingAffected ? (
                                    <Box display="flex" alignItems="center" gap={1}>
                                        <CircularProgress size={20} />
                                        <Typography variant="body2">Loading affected templates...</Typography>
                                    </Box>
                                ) : affectedTemplates.length > 0 ? (
                                    <Alert severity="warning" icon={<WarningIcon />}>
                                        <Typography variant="body2" fontWeight="medium">
                                            <strong>{affectedTemplates.length} shift template{affectedTemplates.length !== 1 ? 's' : ''}</strong> will be updated:
                                        </Typography>
                                        <Box sx={{ mt: 1, display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                                            {affectedTemplates.map((template, idx) => (
                                                <Chip
                                                    key={idx}
                                                    label={`${template.dayOfWeek} ${String(template.startTime || '').slice(0, 5)}–${String(template.endTime || '').slice(0, 5)}`}
                                                    size="small"
                                                    variant="outlined"
                                                />
                                            ))}
                                        </Box>
                                        {leftOutTemplates.length > 0 && (
                                            <Typography variant="body2" sx={{ mt: 1 }}>
                                                <strong>Not included</strong> (different times, edit each one on its own):{' '}
                                                {leftOutTemplates
                                                    .map((t) => `${t.dayOfWeek} ${String(t.startTime || '').slice(0, 5)}–${String(t.endTime || '').slice(0, 5)}`)
                                                    .join(', ')}
                                            </Typography>
                                        )}
                                        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
                                            Switched-off days aren&apos;t included. To add or remove days, use the template grid.
                                        </Typography>
                                    </Alert>
                                ) : (
                                    <Alert severity="info">
                                        No matching templates found
                                    </Alert>
                                )}
                            </Box>
                        )}
                    </Paper>
                )}

                <form onSubmit={handleSubmit}>
                    {/* Basic Information */}
                    <Typography variant="h6" gutterBottom>
                        Basic Information
                    </Typography>
                    <Divider sx={{ mb: 2 }} />

                    <Grid container spacing={3}>
                        <Grid item xs={12} md={6}>
                            <FormControl fullWidth error={Boolean(errors.region)}>
                                <InputLabel>Region</InputLabel>
                                <Select
                                    value={formData.region}
                                    onChange={handleChange('region')}
                                    label="Region"
                                    disabled={bulkEditMode}
                                >
                                    {regions.map((region) => (
                                        <MenuItem key={region} value={region}>
                                            {region}
                                        </MenuItem>
                                    ))}
                                </Select>
                                {errors.region && (
                                    <Typography color="error" variant="caption">{errors.region}</Typography>
                                )}
                                {bulkEditMode && (
                                    <Typography variant="caption" color="warning.main">
                                        Read-only in bulk edit mode
                                    </Typography>
                                )}
                            </FormControl>
                        </Grid>

                        <Grid item xs={12} md={6}>
                            <Autocomplete
                                options={
                                    formData.location && !locations.includes(formData.location)
                                        ? [formData.location, ...locations]
                                        : locations
                                }
                                groupBy={locationHelp.groupOf}
                                getOptionLabel={locationHelp.labelOf}
                                value={formData.location || null}
                                onChange={(e, newValue) => {
                                    setFormData({ ...formData, location: newValue || '' });
                                    if (errors.location) {
                                        setErrors({ ...errors, location: undefined });
                                    }
                                }}
                                disabled={!formData.region}
                                renderInput={(params) => (
                                    <TextField
                                        {...params}
                                        label="Service Location"
                                        error={Boolean(errors.location)}
                                        helperText={
                                            bulkEditMode && !errors.location
                                                ? `Applies to all ${affectedTemplates.length} days`
                                                : errors.location
                                                    || (locationHelp.isWholeService(formData.location) ? WHOLE_SERVICE_HINT : 'Select a service location')
                                        }
                                    />
                                )}
                            />
                        </Grid>

                        <Grid item xs={12} md={6}>
                            <FormControl fullWidth error={Boolean(errors.shiftType)}>
                                <InputLabel>Shift Type</InputLabel>
                                <Select
                                    value={formData.shiftType}
                                    onChange={handleChange('shiftType')}
                                    label="Shift Type"
                                >
                                    {shiftTypes.map((t) => (
                                        <MenuItem key={t.code} value={t.code}>
                                            {t.displayName || t.code}
                                        </MenuItem>
                                    ))}
                                </Select>
                                {errors.shiftType && (
                                    <Typography color="error" variant="caption">{errors.shiftType}</Typography>
                                )}
                                {bulkEditMode && (
                                    <Typography variant="caption" color="warning.main">
                                        Applies to all {affectedTemplates.length} days
                                    </Typography>
                                )}
                            </FormControl>
                        </Grid>

                        {isFollowerType && (
                            <Grid item xs={12} md={6}>
                                <FormControl fullWidth>
                                    <InputLabel>Staffing</InputLabel>
                                    <Select
                                        value={formData.pairingMode}
                                        onChange={handleChange('pairingMode')}
                                        label="Staffing"
                                        disabled={bulkEditMode}
                                    >
                                        <MenuItem value="">Same carer as {leaderName} (default)</MenuItem>
                                        <MenuItem value="STANDALONE">Own carer (separate from {leaderName})</MenuItem>
                                    </Select>
                                    <Typography variant="caption" color="text.secondary">
                                        {bulkEditMode
                                            ? 'Change this per template, not in bulk edit mode'
                                            : `Use "Own carer" when the LA package needs a different person from the ${leaderName} carer`}
                                    </Typography>
                                </FormControl>
                            </Grid>
                        )}

                        <Grid item xs={12} md={6}>
                            <Autocomplete
                                multiple
                                options={daysOfWeek}
                                value={formData.daysOfWeek}
                                onChange={(e, value) => {
                                    setFormData({ ...formData, daysOfWeek: value });
                                    if (errors.daysOfWeek) {
                                        setErrors({ ...errors, daysOfWeek: undefined });
                                    }
                                }}
                                disabled={bulkEditMode}
                                renderInput={(params) => (
                                    <TextField
                                        {...params}
                                        label="Days of Week"
                                        error={Boolean(errors.daysOfWeek)}
                                        helperText={
                                            bulkEditMode 
                                                ? `Applies to all days (${affectedTemplates.length} templates)`
                                                : errors.daysOfWeek
                                        }
                                    />
                                )}
                            />
                        </Grid>
                    </Grid>

                    {/* Time Details */}
                    <Typography variant="h6" gutterBottom sx={{ mt: 4 }}>
                        Time Details
                    </Typography>
                    <Divider sx={{ mb: 2 }} />

                    <Grid container spacing={3}>
                        <Grid item xs={12} md={3}>
                            <TextField
                                fullWidth
                                label="Start Time"
                                type="time"
                                value={formData.startTime}
                                onChange={handleChange('startTime')}
                                error={Boolean(errors.startTime)}
                                helperText={errors.startTime}
                                InputLabelProps={{ shrink: true }}
                            />
                        </Grid>

                        <Grid item xs={12} md={3}>
                            <TextField
                                fullWidth
                                label="End Time"
                                type="time"
                                value={formData.endTime}
                                onChange={handleChange('endTime')}
                                error={Boolean(errors.endTime)}
                                helperText={errors.endTime}
                                InputLabelProps={{ shrink: true }}
                            />
                        </Grid>

                        <Grid item xs={12} md={3}>
                            <TextField
                                fullWidth
                                label="Break (minutes)"
                                type="number"
                                value={formData.breakMinutes}
                                onChange={handleChange('breakMinutes')}
                                inputProps={{ step: 5, min: 0 }}
                                helperText="Unpaid break, taken off worked hours"
                            />
                        </Grid>

                        <Grid item xs={12} md={3}>
                            <TextField
                                fullWidth
                                label="Worked hours"
                                value={formData.startTime && formData.endTime ? fmtHM(worked) : ''}
                                InputProps={{ readOnly: true }}
                                helperText="End − start − break"
                            />
                        </Grid>

                        {breakIssues.length > 0 && (
                            <Grid item xs={12}>
                                <Alert severity="error">
                                    {breakIssues.map((p) => <div key={p}>{p}</div>)}
                                </Alert>
                            </Grid>
                        )}
                    </Grid>

                    {/* Requirements */}
                    <Typography variant="h6" gutterBottom sx={{ mt: 4 }}>
                        Requirements
                    </Typography>
                    <Divider sx={{ mb: 2 }} />

                    <Grid container spacing={3}>
                        <Grid item xs={12} md={4}>
                            <FormControl fullWidth>
                                <InputLabel>Required Gender</InputLabel>
                                <Select
                                    value={formData.requiredGender}
                                    onChange={handleChange('requiredGender')}
                                    label="Required Gender"
                                >
                                    {genders.map((gender) => (
                                        <MenuItem key={gender} value={gender}>
                                            {gender}
                                        </MenuItem>
                                    ))}
                                </Select>
                            </FormControl>
                        </Grid>

                        <Grid item xs={12} md={8}>
                            <Autocomplete
                                multiple
                                options={skillOptions}
                                value={formData.requiredSkills}
                                onChange={(e, value) => setFormData({ ...formData, requiredSkills: value })}
                                renderInput={(params) => (
                                    <TextField {...params} label="Required Skills" />
                                )}
                            />
                        </Grid>

                        <Grid item xs={12} md={4}>
                            <TextField
                                fullWidth
                                label="Employee Count"
                                type="number"
                                value={formData.empCount}
                                onChange={handleChange('empCount')}
                                error={Boolean(errors.empCount)}
                                helperText={errors.empCount || 'Number of employees needed'}
                                inputProps={{ min: '1' }}
                            />
                        </Grid>

                        <Grid item xs={12} md={4}>
                            <TextField
                                fullWidth
                                label="Priority"
                                type="number"
                                value={formData.priority}
                                onChange={handleChange('priority')}
                                error={Boolean(errors.priority)}
                                helperText={errors.priority || 'Allocation priority (lower = higher priority)'}
                                inputProps={{ min: '1' }}
                            />
                        </Grid>

                        <Grid item xs={12} md={4}>
                            <FormControlLabel
                                control={
                                    <Switch
                                        checked={formData.active}
                                        onChange={(e) => setFormData({ ...formData, active: e.target.checked })}
                                    />
                                }
                                label="Active"
                            />
                        </Grid>
                    </Grid>

                    {/* Action Buttons */}
                    <Box sx={{ mt: 4, display: 'flex', gap: 2 }}>
                        <Button
                            type="submit"
                            variant="contained"
                            color={bulkEditMode ? "warning" : "primary"}
                            disabled={saving || (formData.active && breakIssues.length > 0)}
                            startIcon={saving && <CircularProgress size={20} />}
                        >
                            {saving 
                                ? 'Saving...' 
                                : bulkEditMode && affectedTemplates.length > 1
                                    ? `Update All (${affectedTemplates.length})`
                                    : isEditMode ? 'Update' : 'Create'
                            }
                        </Button>
                        <Button
                            variant="outlined"
                            onClick={() => navigate('/shift-templates')}
                            disabled={saving}
                        >
                            Cancel
                        </Button>
                    </Box>
                    {!saving && formData.active && breakIssues.length > 0 && (
                        <Typography variant="body2" color="error" sx={{ mt: 1 }}>
                            {isEditMode ? 'Update' : 'Create'} is switched off until this is fixed: {breakIssues[0]}
                            {breakIssues.length > 1 && ` (and ${breakIssues.length - 1} more, shown above)`}
                        </Typography>
                    )}
                </form>
                </>
                )}
            </Paper>

            {/* ✅ NEW: Bulk Update Confirmation Dialog */}
            <Dialog
                open={confirmDialogOpen}
                onClose={() => !saving && setConfirmDialogOpen(false)}
                maxWidth="md"
                fullWidth
            >
                <DialogTitle>
                    <Box display="flex" alignItems="center" gap={1}>
                        <WarningIcon color="warning" />
                        <Typography variant="h6">
                            Confirm Bulk Update
                        </Typography>
                    </Box>
                </DialogTitle>
                
                <DialogContent>
                    <Alert severity="warning" sx={{ mb: 2 }}>
                        You are about to update <strong>{affectedTemplates.length} shift templates</strong>
                    </Alert>

                    <Typography variant="subtitle1" fontWeight="medium" gutterBottom>
                        Affected Templates:
                    </Typography>
                    <Paper variant="outlined" sx={{ p: 2, mb: 2, maxHeight: 200, overflow: 'auto' }}>
                        <List dense>
                            {affectedTemplates.map((template, idx) => (
                                <ListItem key={idx} sx={{ py: 0.5 }}>
                                    <ListItemText
                                        primary={`${formData.location} - ${formData.shiftType} (${template.dayOfWeek})`}
                                        secondary={`${template.startTime} - ${template.endTime}`}
                                    />
                                </ListItem>
                            ))}
                        </List>
                    </Paper>

                    {changedFields.length > 0 && (
                        <>
                            <Typography variant="subtitle1" fontWeight="medium" gutterBottom>
                                Changes to Apply:
                            </Typography>
                            <Paper variant="outlined" sx={{ p: 2 }}>
                                <List dense>
                                    {changedFields.map((change, idx) => (
                                        <ListItem key={idx} sx={{ py: 0.5 }}>
                                            <ListItemText
                                                primary={change.field}
                                                secondary={
                                                    <Box component="span" display="flex" alignItems="center" gap={1}>
                                                        <span style={{ textDecoration: 'line-through', color: 'gray' }}>
                                                            {change.from}
                                                        </span>
                                                        <span>→</span>
                                                        <span style={{ fontWeight: 'bold', color: 'green' }}>
                                                            {change.to}
                                                        </span>
                                                    </Box>
                                                }
                                            />
                                        </ListItem>
                                    ))}
                                </List>
                            </Paper>
                        </>
                    )}
                </DialogContent>

                <DialogActions sx={{ p: 2 }}>
                    <Button 
                        onClick={() => setConfirmDialogOpen(false)} 
                        disabled={saving}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        color="warning"
                        onClick={handleConfirmBulkUpdate}
                        disabled={saving}
                        startIcon={saving ? <CircularProgress size={20} /> : <CheckCircleIcon />}
                    >
                        {saving ? 'Updating...' : `Confirm Update (${affectedTemplates.length} templates)`}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

export default ShiftTemplateForm;