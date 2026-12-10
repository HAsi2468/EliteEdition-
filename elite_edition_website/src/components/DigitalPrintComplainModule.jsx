import React, { useState, useEffect } from 'react';
import { api, getBaseUrl } from '../services/api';
import {
  AlertTriangle, PlusCircle, Search, RefreshCw, Edit2, Trash2, X, Save, Image as ImageIcon,
  CheckCircle, ShieldAlert, Download, Filter, Eye, AlertCircle, Clock, CheckCircle2, User, FileText, ArrowRight, Calendar, MessageSquare,
  Tag, ChevronDown, ChevronRight
} from 'lucide-react';
import imageCompression from 'browser-image-compression';
import { triggerEliteAlert, triggerEliteConfirm } from './EliteModalDialog';
import DateRangePicker, { getDatePresetRange, DATE_PRESETS } from './DateRangePicker';
import { toLocalYMD } from '../utils/dateUtils';
import UnifiedFilterPopover from './common/UnifiedFilterPopover';
import QuickActionMenu from './common/QuickActionMenu';
import { EntityBrandBadge } from './common/EntityBrandBadge';
import {
  ERP_DEEPLINK_EVENT,
  peekErpDeepLink,
  clearErpDeepLink,
  normalizeDeepLinkEntity,
} from '../utils/erpDeepLink';

const CATEGORIES = [
  'Printing Defect',
  'Color Matching / Shade Difference',
  'Fabric Damage',
  'Quantity Shortage',
  'Delivery Delay',
  'Billing Issue',
  'Other'
];

const SUB_CATEGORIES = {
  'Printing Defect': [
    'Line Defect', 'Ink Spot', 'Ghost Printing', 'Streaks', 'Smudge', 'Misalignment', 'White Specks', 'Paper Wrinkle', 'Other Printing Defect'
  ],
  'Color Matching / Shade Difference': [
    'Lighter Shade', 'Darker Shade', 'Tone Variation', 'Color Bleeding', 'Sample Mismatch', 'Shade Variation Across Width', 'Other Shade Issue'
  ],
  'Fabric Damage': [
    'Hole / Tear', 'Stains / Spots', 'Shrinkage', 'Weaving Flaw', 'Panna Variation', 'Other Fabric Defect'
  ],
  'Quantity Shortage': [
    'Meter Shortage', 'Piece Count Shortage', 'Partial Delivery', 'Missing Roll', 'Other Shortage'
  ],
  'Delivery Delay': [
    'Late Dispatch', 'Transit Delay', 'Missing Parcel', 'Wrong Address Delivery'
  ],
  'Billing Issue': [
    'Rate Mismatch', 'Discount Missing', 'GST Calculation Error', 'Duplicate Bill'
  ],
  'Other': [
    'General Customer Issue', 'Packaging Defect', 'Miscellaneous'
  ]
};

const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];
const STATUSES = ['Open', 'In Progress', 'Hold', 'Pending', 'Feedback', 'Close'];

const PRESET_OPTIONS = DATE_PRESETS;

export default function DigitalPrintComplainModule({ companyEntity = 'Elite Digital Print' }) {
  const [complaints, setComplaints] = useState([]);
  const [parties, setParties] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [dynamicCategories, setDynamicCategories] = useState(CATEGORIES);
  const [dynamicSubCategories, setDynamicSubCategories] = useState(SUB_CATEGORIES);
  const [analytics, setAnalytics] = useState({
    total: 0, open: 0, hold: 0, close: 0, feedback: 0, urgent: 0, totalDefectiveMeters: 0, totalExpectedAmount: 0
  });
  const [loading, setLoading] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [complaintFilters, setComplaintFilters] = useState({ status: [], priority: [], category: [] });
  const pendingDeepLinkRef = React.useRef(null);

  useEffect(() => {
    const applyDeepLink = (dl) => {
      if (!dl || dl.moduleKey !== 'complaints') return;
      const targetEntity = normalizeDeepLinkEntity(dl.companyEntity);
      if (targetEntity && normalizeDeepLinkEntity(companyEntity) !== targetEntity) return;
      if (dl.recordRef || dl.docNumber) setSearch(String(dl.recordRef || dl.docNumber));
      pendingDeepLinkRef.current = dl;
      const targetId = String(dl.recordId || dl.docId || '');
      const match = (complaints || []).find(
        (c) => (targetId && String(c._id) === targetId) || (dl.recordRef && c.complaintNo === dl.recordRef)
      );
      if (match) {
        handleOpenEdit(match);
        pendingDeepLinkRef.current = null;
        clearErpDeepLink(dl.recordId || dl.recordRef);
      }
    };
    const pending = peekErpDeepLink('complaints');
    if (pending) applyDeepLink(pending);
    const onDeepLink = (e) => applyDeepLink(e?.detail || peekErpDeepLink('complaints'));
    window.addEventListener(ERP_DEEPLINK_EVENT, onDeepLink);
    return () => window.removeEventListener(ERP_DEEPLINK_EVENT, onDeepLink);
  }, [companyEntity, complaints]);

  const complaintFilterCategories = React.useMemo(() => [
    {
      id: 'status',
      name: 'Status',
      multi: true,
      options: (STATUSES || []).map(st => ({ value: st, label: st }))
    },
    {
      id: 'priority',
      name: 'Priority',
      multi: true,
      options: (PRIORITIES || []).map(p => ({ value: p, label: p }))
    },
    {
      id: 'category',
      name: 'Category',
      multi: true,
      options: (Array.isArray(dynamicCategories) && dynamicCategories.length > 0 ? dynamicCategories : CATEGORIES).map(c => ({ value: c, label: c }))
    }
  ], [dynamicCategories]);
  const [complaintViewMode, setComplaintViewMode] = useState('cards');
  const [activeComplaintTab, setActiveComplaintTab] = useState('All');
  const [datePreset, setDatePreset] = useState('all');
  const [customDateStart, setCustomDateStart] = useState('');
  const [customDateEnd, setCustomDateEnd] = useState('');
  const [isDateDropdownOpen, setIsDateDropdownOpen] = useState(false);

  const activeRange = getDatePresetRange(datePreset, customDateStart, customDateEnd);
  const dateStart = activeRange?.dateStart || (activeRange?.start ? toLocalYMD(activeRange.start) : '');
  const dateEnd = activeRange?.dateEnd || (activeRange?.end ? toLocalYMD(activeRange.end) : '');

  // Modals
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null); // null = create
  const [showViewModal, setShowViewModal] = useState(null);
  const [zoomImg, setZoomImg] = useState(null);

  // Form State
  const [formVal, setFormVal] = useState({
    complaintNo: '',
    date: toLocalYMD(new Date()),
    partyName: '',
    assignedTo: '',
    responsiblePerson: '',
    responsiblePersons: [],
    jobCardNo: '',
    challanNo: '',
    invoiceNo: '',
    designNo: '',
    category: 'Printing Defect',
    subCategory: 'Line Defect',
    priority: 'Medium',
    status: 'Open',
    defectiveMeters: 0,
    expectedAmount: 0,
    description: '',
    photoUrls: [],
    actionTaken: ''
  });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupMsg, setLookupMsg] = useState(null);

  // CMP-ESC: Handle Escape key to dismiss active modals
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (zoomImg) {
          setZoomImg(null);
        } else if (showViewModal) {
          setShowViewModal(null);
        } else if (showModal) {
          setShowModal(false);
          setEditingItem(null);
        } else if (isDateDropdownOpen) {
          setIsDateDropdownOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [zoomImg, showViewModal, showModal, isDateDropdownOpen]);

  const handleOrderLookup = async (searchTerm) => {
    if (!searchTerm || searchTerm.trim().length < 2) return;
    setLookupLoading(true);
    setLookupMsg(null);

    try {
      const res = await api.lookupOrderDetails(searchTerm);
      if (res && res.success && res.data) {
        const d = res.data;
        setFormVal(prev => ({
          ...prev,
          partyName: d.partyName || prev.partyName,
          jobCardNo: d.jobCardNo || prev.jobCardNo,
          challanNo: d.challanNo || prev.challanNo,
          invoiceNo: d.invoiceNo || prev.invoiceNo,
          designNo: d.designNo || prev.designNo,
          defectiveMeters: (prev.defectiveMeters === 0 && d.totalMeters > 0) ? d.totalMeters : prev.defectiveMeters
        }));

        if (d.partyName && !parties.includes(d.partyName)) {
          setParties(prev => [...prev, d.partyName]);
        }

        setLookupMsg({
          type: 'success',
          text: `✨ Linked Order Found! Auto-filled details from ${d.foundIn || 'Database'} (Customer: ${d.partyName || 'Found'})`
        });
      } else {
        setLookupMsg({
          type: 'error',
          text: `⚠️ No matching Job Card, Challan, or Invoice found for "${searchTerm}".`
        });
      }
    } catch (err) {
      console.warn('Order lookup failed:', err);
    } finally {
      setLookupLoading(false);
    }
  };

  useEffect(() => {
    fetchComplaints();
    fetchAnalytics();
    fetchParties();
  }, [search, complaintFilters, dateStart, dateEnd, companyEntity]);

  const fetchComplaints = async () => {
    setLoading(true);
    try {
      const currentUser = api.getCurrentUser();
      const isAdmin = Boolean(
        currentUser &&
        (currentUser.role === 'admin' || currentUser.role === 'super_admin' || currentUser.isAdmin || currentUser.isMainAdmin)
      );
      const currentUserName = currentUser ? (currentUser.name || currentUser.fullName || currentUser.username || '') : '';

      const effectiveStatus = complaintFilters.status && complaintFilters.status.length > 0 ? complaintFilters.status.join(',') : 'All';
      const effectivePriority = complaintFilters.priority && complaintFilters.priority.length > 0 ? complaintFilters.priority.join(',') : 'All';
      const effectiveCategory = complaintFilters.category && complaintFilters.category.length > 0 ? complaintFilters.category.join(',') : 'All';

      const params = {
        companyEntity,
        search,
        status: effectiveStatus,
        priority: effectivePriority,
        category: effectiveCategory,
        dateStart,
        dateEnd,
        limit: 500
      };

      if (!isAdmin && currentUserName) {
        params.assignedTo = currentUserName;
      }

      const res = await api.getComplaints(params);
      let list = Array.isArray(res) ? res : (res && Array.isArray(res.data) ? res.data : []);
      if (!isAdmin && currentUserName) {
        const normName = currentUserName.toLowerCase().trim();
        list = list.filter(item => {
          const aTo = (item.assignedTo || '').toLowerCase();
          const rPerson = (item.responsiblePerson || '').toLowerCase();
          const rPersons = Array.isArray(item.responsiblePersons)
            ? item.responsiblePersons.map(p => (p || '').toLowerCase())
            : [];

          return (
            aTo.includes(normName) ||
            rPerson.includes(normName) ||
            rPersons.some(p => p.includes(normName))
          );
        });
      }
      setComplaints(list);
    } catch (err) {
      console.error('Failed to fetch complaints:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchAnalytics = async () => {
    try {
      const currentUser = api.getCurrentUser();
      const isAdmin = Boolean(
        currentUser &&
        (currentUser.role === 'admin' || currentUser.role === 'super_admin' || currentUser.isAdmin || currentUser.isMainAdmin)
      );
      const currentUserName = currentUser ? (currentUser.name || currentUser.fullName || currentUser.username || '') : '';

      const params = { companyEntity, dateStart, dateEnd };
      if (!isAdmin && currentUserName) {
        params.assignedTo = currentUserName;
      }

      const data = await api.getComplaintAnalytics(params);
      if (data) setAnalytics(data);
    } catch (e) {
      console.error('Failed to fetch complaint analytics:', e);
    }
  };

  const fetchParties = async () => {
    try {
      const [pRes, cfg, uRes] = await Promise.all([
        api.getParties({ limit: 1000 }).catch(() => ({ data: [] })),
        api.getPrintConfig(companyEntity).catch(() => ({})),
        api.getCommunicationStaff(300).catch(() => ({ results: [], data: [] }))
      ]);

      // 1. Party Names from Print Settings Parties (Clients) + Party Master
      const printConfigParties = (cfg && Array.isArray(cfg.parties)) ? cfg.parties : [];
      const partyMasterNames = (pRes && Array.isArray(pRes.data)) ? pRes.data.map(p => typeof p === 'string' ? p : (p.name || p.partyName)).filter(Boolean) : [];
      const mergedParties = Array.from(new Set([...printConfigParties, ...partyMasterNames]));
      setParties(mergedParties);

      // 2. Responsible Persons strictly from System Users & Admins
      let userList = [];
      if (Array.isArray(uRes)) userList = uRes;
      else if (uRes && Array.isArray(uRes.users?.rows)) userList = uRes.users.rows;
      else if (uRes && Array.isArray(uRes.results)) userList = uRes.results;
      else if (uRes && Array.isArray(uRes.data)) userList = uRes.data;

      const registeredUsers = userList
        .map(u => typeof u === 'string' ? u : (u.name || u.fullName || u.username))
        .filter(Boolean);

      const currentUser = api.getCurrentUser();
      const currentUserName = currentUser ? (currentUser.name || currentUser.fullName || currentUser.username || '') : '';

      const mergedStaff = Array.from(new Set([...registeredUsers, currentUserName])).filter(Boolean);
      setStaffList(mergedStaff);

      // 3. Dynamic Categories & Sub-Categories from Print Settings
      if (cfg && Array.isArray(cfg.complaintCategories) && cfg.complaintCategories.length > 0) {
        setDynamicCategories(cfg.complaintCategories);
      }
      if (cfg && cfg.complaintSubCategories && typeof cfg.complaintSubCategories === 'object') {
        setDynamicSubCategories(cfg.complaintSubCategories);
      }
    } catch (e) {
      console.warn('Failed to fetch metadata list:', e);
    }
  };

  const getSubCategoryOptions = (catName) => {
    let list = [];
    if (dynamicSubCategories) {
      if (Array.isArray(dynamicSubCategories[catName])) {
        list = dynamicSubCategories[catName];
      } else if (typeof dynamicSubCategories.get === 'function') {
        list = dynamicSubCategories.get(catName);
      }
    }
    if (!Array.isArray(list) || list.length === 0) {
      list = SUB_CATEGORIES[catName] || ['Other'];
    }
    return Array.isArray(list) ? list : ['Other'];
  };

  const handleOpenNew = () => {
    const currentUser = api.getCurrentUser();
    const currentUserName = currentUser ? (currentUser.name || currentUser.fullName || currentUser.username || '') : '';

    setEditingItem(null);
    const catList = Array.isArray(dynamicCategories) && dynamicCategories.length > 0 ? dynamicCategories : CATEGORIES;
    const defaultCat = catList[0] || 'Printing Defect';
    const subOptions = getSubCategoryOptions(defaultCat);

    setFormVal({
      companyEntity,
      complaintNo: 'Loading...',
      date: toLocalYMD(new Date()),
      partyName: '',
      assignedTo: currentUserName,
      responsiblePerson: '',
      responsiblePersons: [],
      jobCardNo: '',
      challanNo: '',
      invoiceNo: '',
      designNo: '',
      category: defaultCat,
      subCategory: subOptions[0] || '',
      priority: 'Medium',
      status: 'Open',
      defectiveMeters: 0,
      expectedAmount: 0,
      description: '',
      photoUrls: [],
      actionTaken: ''
    });

    setShowModal(true);

    api.getNextComplaintNumber(companyEntity).then(res => {
      if (res && res.nextComplaintNo) {
        setFormVal(prev => ({ ...prev, complaintNo: res.nextComplaintNo }));
      } else {
        setFormVal(prev => ({ ...prev, complaintNo: 'COMP-1001' }));
      }
    }).catch(err => {
      console.warn('Failed to fetch next complaint number:', err);
      setFormVal(prev => ({ ...prev, complaintNo: 'COMP-1001' }));
    });
  };

  const handleOpenEdit = (item) => {
    setEditingItem(item);
    const cat = item.category || 'Printing Defect';
    const subOpts = SUB_CATEGORIES[cat] || ['Other'];

    const respList = Array.isArray(item.responsiblePersons) && item.responsiblePersons.length > 0
      ? item.responsiblePersons
      : (item.responsiblePerson ? item.responsiblePerson.split(',').map(s => s.trim()).filter(Boolean) : []);

    setFormVal({
      companyEntity: item.companyEntity || companyEntity,
      complaintNo: item.complaintNo || '',
      date: item.date || toLocalYMD(new Date()),
      partyName: item.partyName || '',
      assignedTo: item.assignedTo || '',
      responsiblePerson: item.responsiblePerson || respList.join(', '),
      responsiblePersons: respList,
      jobCardNo: item.jobCardNo || '',
      challanNo: item.challanNo || '',
      invoiceNo: item.invoiceNo || '',
      designNo: item.designNo || '',
      category: cat,
      subCategory: item.subCategory || subOpts[0] || '',
      priority: item.priority || 'Medium',
      status: item.status || 'Open',
      defectiveMeters: item.defectiveMeters || 0,
      expectedAmount: item.expectedAmount || 0,
      description: item.description || '',
      photoUrls: item.photoUrls || [],
      actionTaken: item.actionTaken || ''
    });
    setShowModal(true);
  };

  const handleOpenViewModal = async (item) => {
    setShowViewModal(item);
    try {
      const freshDoc = await api.getComplaintById(item._id);
      if (freshDoc) {
        setShowViewModal(freshDoc);
      }
    } catch (e) {
      console.warn('Failed to fetch fresh complaint details:', e);
    }
  };

  const getDepartmentFolder = (coEntity, cat) => {
    let deptName = 'General';
    if (cat) {
      if (cat.includes('Printing') || cat.includes('Color')) deptName = 'Digital_Print';
      else if (cat.includes('Fabric')) deptName = 'Fabric';
      else if (cat.includes('Billing')) deptName = 'Billing';
      else if (cat.includes('Stitching')) deptName = 'Stitching';
      else if (cat.includes('Garment')) deptName = 'Garment';
      else if (cat.includes('Delivery') || cat.includes('Quantity')) deptName = 'Logistics';
    } else if (coEntity) {
      if (coEntity.includes('Digital')) deptName = 'Digital_Print';
      else if (coEntity.includes('Fabtex') || coEntity.includes('Fabric')) deptName = 'Fabric';
      else if (coEntity.includes('Stitching')) deptName = 'Stitching';
      else if (coEntity.includes('Garment')) deptName = 'Garment';
    }
    return deptName;
  };

  const handlePhotoUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    setUploading(true);
    const uploadedUrls = [...(formVal.photoUrls || [])];
    const deptName = getDepartmentFolder(companyEntity, formVal.category);

    for (let file of files) {
      try {
        let uploadFile = file;
        if (file.type && file.type.startsWith('image/')) {
          try {
            const options = { maxSizeMB: 1.5, maxWidthOrHeight: 2048, useWebWorker: true };
            uploadFile = await imageCompression(file, options);
          } catch (e) {
            uploadFile = file;
          }
        }

        const res = await api.uploadComplaintAttachment(uploadFile, deptName);
        if (res && res.url) {
          uploadedUrls.push(res.url);
        }
      } catch (err) {
        triggerEliteAlert('Upload Error', 'Failed to upload attachment: ' + err.message, 'error');
      }
    }

    setFormVal(prev => ({ ...prev, photoUrls: uploadedUrls }));
    setUploading(false);
  };


  const handleRemovePhoto = (idx) => {
    setFormVal(prev => ({
      ...prev,
      photoUrls: prev.photoUrls.filter((_, i) => i !== idx)
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formVal.partyName.trim()) {
      triggerEliteAlert('Validation Error', 'Party Name is required.', 'warning');
      return;
    }
    if (Number(formVal.expectedAmount) < 0 || Number(formVal.defectiveMeters) < 0) {
      triggerEliteAlert('Validation Error', 'Claim amount and defective meters cannot be negative.', 'warning');
      return;
    }

    const payload = {
      ...formVal,
      expectedAmount: Math.max(0, parseFloat(formVal.expectedAmount) || 0),
      defectiveMeters: Math.max(0, parseFloat(formVal.defectiveMeters) || 0)
    };

    setSaving(true);
    try {
      if (editingItem) {
        const res = await api.updateComplaint(editingItem._id, payload);
        if (res?.requiresApproval) {
          triggerEliteAlert('Sent for Approval', `Update for ${formVal.complaintNo} is awaiting Admin approval.`, 'info');
        } else {
          triggerEliteAlert('Complaint Updated', `Ticket ${formVal.complaintNo} updated.`, 'success');
        }
      } else {
        await api.createComplaint(payload);
        triggerEliteAlert('Complaint Logged', `New ticket ${formVal.complaintNo} created.`, 'success');
      }
      setShowModal(false);
      fetchComplaints();
      fetchAnalytics();
    } catch (err) {
      triggerEliteAlert('Save Error', err.message || 'Failed to save complaint.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id, no) => {
    const confirmed = await triggerEliteConfirm({
      title: 'Delete Complaint Ticket',
      message: `Are you sure you want to delete complaint ticket "${no}"? This cannot be undone.`,
      confirmText: 'Delete Ticket',
      type: 'danger'
    });
    if (!confirmed) return;

    try {
      const res = await api.deleteComplaint(id);
      if (res?.requiresApproval) {
        triggerEliteAlert('Sent for Approval', `Delete request for "${no}" is awaiting Admin approval.`, 'info');
      }
      fetchComplaints();
      fetchAnalytics();
    } catch (err) {
      triggerEliteAlert('Delete Failed', err.message || 'Failed to delete ticket.', 'error');
    }
  };

  const handleClearAllComplaints = async () => {
    const confirmed = await triggerEliteConfirm({
      title: 'Clear All Complaint Records',
      message: 'Are you sure you want to delete ALL complaint ticket records? This will clear all test tickets and reset complaints data.',
      confirmText: 'Clear All Complaints',
      type: 'danger'
    });
    if (!confirmed) return;

    try {
      const res = await api.clearAllComplaints({ companyEntity });
      triggerEliteAlert('Complaints Cleared', res.message || 'All complaint records have been cleared.', 'success');
      fetchComplaints();
      fetchAnalytics();
    } catch (err) {
      triggerEliteAlert('Clear Error', err.message || 'Failed to clear complaints.', 'error');
    }
  };

  const handleQuickStatusUpdate = async (item, newStatus) => {
    try {
      const currentUser = api.getCurrentUser();
      const currentUserName = currentUser ? (currentUser.name || currentUser.fullName || currentUser.username || 'User') : 'User';
      const res = await api.updateComplaint(item._id, { status: newStatus, updatedBy: currentUserName });
      if (res?.requiresApproval) {
        triggerEliteAlert('Sent for Approval', `Status change to "${newStatus}" is awaiting Admin approval.`, 'info');
        return;
      }
      fetchComplaints();
      fetchAnalytics();
      if (showViewModal && showViewModal._id === item._id) {
        setShowViewModal(res || { ...showViewModal, status: newStatus });
      }
    } catch (err) {
      triggerEliteAlert('Update Failed', err.message || 'Failed to update status.', 'error');
    }
  };

  const [newCommentText, setNewCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const handleAddComment = async (complaintId) => {
    if (!newCommentText.trim()) return;
    setPostingComment(true);
    try {
      const currentUser = api.getCurrentUser();
      const currentUserName = currentUser ? (currentUser.name || currentUser.fullName || currentUser.username || 'Staff User') : 'Staff User';
      const updated = await api.addComplaintComment(complaintId, {
        text: newCommentText.trim(),
        userName: currentUserName
      });
      if (updated?.requiresApproval) {
        triggerEliteAlert('Sent for Approval', 'Comment submitted for Admin approval.', 'info');
        return;
      }
      setNewCommentText('');
      fetchComplaints();
      if (showViewModal && showViewModal._id === complaintId) {
        setShowViewModal(updated);
      }
      triggerEliteAlert('Comment Added', 'Your remark was logged to ticket activity timeline.', 'success');
    } catch (err) {
      triggerEliteAlert('Comment Error', err.message || 'Failed to add comment.', 'error');
    } finally {
      setPostingComment(false);
    }
  };

  const handleExportPDF = () => {
    if (!complaints.length) {
      triggerEliteAlert('Export Notice', 'No complaint records to export.', 'warning');
      return;
    }
    const printWin = window.open('', '_blank');
    if (!printWin) {
      triggerEliteAlert('Export Notice', 'Please allow popups in your browser to view/download PDF.', 'warning');
      return;
    }

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Digital Print Complaints Report - Elite Edition ERP</title>
        <style>
          body { font-family: 'Helvetica Neue', Arial, sans-serif; padding: 25px; color: #1e293b; background: #fff; margin: 0; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #f43f5e; padding-bottom: 12px; margin-bottom: 20px; }
          .company-title { font-size: 20px; font-weight: 900; color: #0f172a; letter-spacing: 0.5px; }
          .report-title { font-size: 13px; font-weight: 700; color: #f43f5e; text-transform: uppercase; margin-top: 4px; }
          .meta-info { font-size: 11px; color: #64748b; text-align: right; }
          
          table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 11px; }
          th { background: #2563eb; color: #fff; text-transform: uppercase; font-size: 10px; font-weight: 800; padding: 8px 10px; text-align: left; }
          td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; color: #334155; }
          tr:nth-child(even) { background: #f8fafc; }
          
          .footer { margin-top: 25px; padding-top: 10px; border-top: 1px solid #e2e8f0; font-size: 10px; color: #94a3b8; display: flex; justify-content: space-between; }
          @media print { body { padding: 0; } }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="company-title">ELITE DIGITAL PRINTS</div>
            <div class="report-title">QUALITY COMPLAINTS & TICKETS REPORT</div>
          </div>
          <div class="meta-info">
            <div><strong>Date Range:</strong> ${activeRange.labelText}</div>
            <div><strong>Generated On:</strong> ${new Date().toLocaleString('en-IN')}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Ticket No</th>
              <th>Date</th>
              <th>Customer Party</th>
              <th>Category</th>
              <th>Priority</th>
              <th>Status</th>
              <th>Assigned By</th>
              <th>Responsible Person</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            ${complaints.map(c => `
              <tr>
                <td><strong>${c.complaintNo || ''}</strong></td>
                <td>${c.date || ''}</td>
                <td>${c.partyName || ''}</td>
                <td>${c.category || ''}</td>
                <td>${c.priority || ''}</td>
                <td>${c.status || ''}</td>
                <td>${c.assignedTo || ''}</td>
                <td>${c.responsiblePerson || ''}</td>
                <td>${c.description || ''}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div class="footer">
          <div>Elite Edition ERP System &bull; Confidential Quality Report</div>
          <div>Report Generated Successfully</div>
        </div>

        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 300);
          };
        </script>
      </body>
      </html>
    `;

    printWin.document.open();
    printWin.document.write(htmlContent);
    printWin.document.close();
  };

  const getPriorityMeta = (p) => {
    switch (p) {
      case 'Urgent':
        return { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca', dot: '#ef4444', label: 'Urgent' };
      case 'High':
        return { bg: '#fff7ed', color: '#c2410c', border: '#fed7aa', dot: '#f97316', label: 'High' };
      case 'Medium':
        return { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', dot: '#3b82f6', label: 'Medium' };
      case 'Low':
      default:
        return { bg: '#f8fafc', color: '#475569', border: '#e2e8f0', dot: '#94a3b8', label: p || 'Low' };
    }
  };

  const getPriorityColor = (p) => {
    return getPriorityMeta(p).dot;
  };

  const getStatusBadge = (s) => {
    switch (s) {
      case 'Open':
      case 'Pending':
        return { bg: '#fffbeb', color: '#b45309', border: '#fde68a', dot: '#f59e0b', icon: <Clock size={12} /> };
      case 'Hold':
      case 'In Progress':
        return { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', dot: '#3b82f6', icon: <AlertCircle size={12} /> };
      case 'Close':
      case 'Resolved':
        return { bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0', dot: '#22c55e', icon: <CheckCircle2 size={12} /> };
      case 'Feedback':
        return { bg: '#faf5ff', color: '#7e22ce', border: '#e9d5ff', dot: '#a855f7', icon: <FileText size={12} /> };
      default:
        return { bg: '#f8fafc', color: '#475569', border: '#e2e8f0', dot: '#94a3b8', icon: <Clock size={12} /> };
    }
  };

  const currentUser = api.getCurrentUser();
  const perms = currentUser?.permissions || [];
  const isAdmin = !currentUser || currentUser.role === 'admin';

  // Permission 1: Dashboard View
  const canViewDashboard = isAdmin || perms.includes('complaint_dashboard') || perms.includes('jobcards_complain') || perms.includes('jobcards');
  // Permission 2: Create Complaint
  const canCreateComplaint = isAdmin || perms.includes('complaint_create') || perms.includes('jobcards_complain') || perms.includes('jobcards');

  return (
    <div className="ent-screen-container">
      
      {/* ── TIER 1: UNIFIED GLASS SCREEN HEADER ── */}
      <div className="glass-screen-header">
        <div className="glass-title-capsule">
          <AlertTriangle size={20} color="#f43f5e" />
          <span style={{ fontSize: '1.25rem', fontWeight: 800, color: '#ffffff', letterSpacing: '-0.02em' }}>
            {companyEntity ? `${companyEntity} — Quality Complaints` : 'Quality Complaints'}
          </span>
          <EntityBrandBadge entityId={companyEntity} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          {canCreateComplaint && (
            <button
              onClick={handleOpenNew}
              className="glass-btn-primary"
              style={{
                background: 'linear-gradient(135deg, rgba(244, 63, 94, 0.9), rgba(225, 29, 72, 0.85))',
                boxShadow: '0 4px 14px rgba(244, 63, 94, 0.35)',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: '0.84rem',
                padding: '0.55rem 1.1rem',
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                border: '1px solid rgba(255, 255, 255, 0.15)',
                cursor: 'pointer'
              }}
            >
              <PlusCircle size={15} /> New Ticket
            </button>
          )}
          {canViewDashboard && (
            <button
              onClick={handleExportPDF}
              className="glass-subtab-btn"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 0.9rem', fontSize: '0.84rem' }}
            >
              <FileText size={14} color="#f43f5e" /> Export PDF
            </button>
          )}
          <QuickActionMenu />
        </div>
      </div>

      {/* ── TIER 2: SUB-SCREENS / STATUS TABS ── */}
      <div className="glass-subtabs-bar" style={{ marginTop: '0.75rem' }}>
        {[
          { id: 'All', label: `All Complaints (${analytics.total || complaints.length})` },
          { id: 'Open', label: `Open Tickets (${analytics.open || 0})` },
          { id: 'Hold', label: `On Hold (${analytics.hold || 0})` },
          { id: 'Close', label: `Resolved (${analytics.close || 0})` },
          { id: 'Feedback', label: `Feedback (${analytics.feedback || 0})` }
        ].map(tab => (
          <button
            key={tab.id}
            type="button"
            className={`glass-subtab-btn ${activeComplaintTab === tab.id ? 'active' : ''}`}
            onClick={() => {
              setActiveComplaintTab(tab.id);
              if (tab.id === 'All') {
                setComplaintFilters(prev => ({ ...prev, status: [] }));
              } else {
                setComplaintFilters(prev => ({ ...prev, status: [tab.id] }));
              }
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Dashboard View (Scoped by Permission) */}
      {canViewDashboard ? (
        <>
          {/* ── TIER 3: HORIZONTAL CALCULATION CARDS SCROLL TRACK ── */}
          <div className="glass-scroll-track" style={{ marginTop: '0.85rem' }}>
            <div className="glass-calc-card">
              <span className="glass-calc-title">Total Complaints</span>
              <span className="glass-calc-value" style={{ color: '#ffffff' }}>{analytics.total || 0}</span>
              <span className="glass-calc-sub">All-time tickets</span>
            </div>

            <div className="glass-calc-card">
              <span className="glass-calc-title">Open Tickets</span>
              <span className="glass-calc-value" style={{ color: '#fbbf24' }}>{analytics.open || 0}</span>
              <span className="glass-calc-sub">Action required</span>
            </div>

            <div className="glass-calc-card">
              <span className="glass-calc-title">On Hold</span>
              <span className="glass-calc-value" style={{ color: '#fb923c' }}>{analytics.hold || 0}</span>
              <span className="glass-calc-sub">Pending review</span>
            </div>

            <div className="glass-calc-card">
              <span className="glass-calc-title">Resolved</span>
              <span className="glass-calc-value" style={{ color: '#34d399' }}>{analytics.close || 0}</span>
              <span className="glass-calc-sub">Closed tickets</span>
            </div>

            <div className="glass-calc-card">
              <span className="glass-calc-title">Feedback</span>
              <span className="glass-calc-value" style={{ color: '#c084fc' }}>{analytics.feedback || 0}</span>
              <span className="glass-calc-sub">Customer notes</span>
            </div>

            <div className="glass-calc-card">
              <span className="glass-calc-title">Complaint Rate</span>
              <span className="glass-calc-value" style={{ color: '#f87171' }}>{analytics.complaintRate || '0.00'}%</span>
              <span className="glass-calc-sub">% defective output</span>
            </div>

            <div className="glass-calc-card">
              <span className="glass-calc-title">Resolution TAT</span>
              <span className="glass-calc-value" style={{ color: '#38bdf8' }}>{analytics.avgTatFormatted || 'N/A'}</span>
              <span className="glass-calc-sub">Avg turnaround</span>
            </div>
          </div>

          {/* ── TIER 4: ACTION TOOLBAR WITH VIEW TOGGLE ── */}
          <div className="glass-panel" style={{ padding: '0.85rem 1.25rem', marginTop: '0.85rem', overflow: 'visible', position: 'relative', zIndex: 100 }}>
            <div style={{ display: 'flex', gap: '0.8rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', flex: '1 1 200px' }}>
                <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search Ticket, Party, Job Card, Invoice No..."
                  style={{ paddingLeft: 32, width: '100%', fontSize: '0.82rem' }}
                />
              </div>

              <DateRangePicker
                preset={datePreset}
                onChange={({ preset: p }) => setDatePreset(p)}
                customStart={customDateStart}
                customEnd={customDateEnd}
                onCustomChange={(s, e) => {
                  setCustomDateStart(s);
                  setCustomDateEnd(e);
                }}
              />

              {/* Unified Filters Popover */}
              <UnifiedFilterPopover
                categories={complaintFilterCategories}
                activeFilters={complaintFilters}
                onChange={setComplaintFilters}
                placeholder="Filters"
              />

              {/* View Toggle */}
              <div className="glass-view-toggle" style={{ marginLeft: 'auto' }}>
                <button
                  type="button"
                  className={complaintViewMode === 'cards' ? 'active' : ''}
                  onClick={() => setComplaintViewMode('cards')}
                >
                  🎴 Cards
                </button>
                <button
                  type="button"
                  className={complaintViewMode === 'table' ? 'active' : ''}
                  onClick={() => setComplaintViewMode('table')}
                >
                  📄 Table
                </button>
              </div>
            </div>
          </div>

          {/* Complaints Grid / Table */}
          {loading ? (
            <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center' }}>
              <RefreshCw size={30} className="spin-loader" color="var(--primary)" />
              <p style={{ marginTop: '0.75rem', color: 'var(--text-muted)' }}>Loading complaint tickets...</p>
            </div>
          ) : complaints.length === 0 ? (
            <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center' }}>
              <CheckCircle size={48} color="#4ade80" style={{ opacity: 0.5 }} />
              <h3 style={{ marginTop: '1rem', color: 'var(--text-primary)' }}>No Complaints Logged</h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: 4 }}>There are no quality complaints matching your selected filters.</p>
            </div>
          ) : complaintViewMode === 'table' ? (
            /* ── TIER 5: TABLE VIEW ── */
            <div className="glass-table-container">
              <table className="glass-table">
                <thead>
                  <tr>
                    <th>Ticket #</th>
                    <th>Date</th>
                    <th>Party / Customer</th>
                    <th>Assigned / Resp</th>
                    <th>Linkage</th>
                    <th>Category</th>
                    <th>Priority</th>
                    <th>Defect</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {complaints.map(item => {
                    const statusMeta = getStatusBadge(item?.status) || { bg: 'rgba(255,255,255,0.08)', color: '#94a3b8', border: 'rgba(255,255,255,0.15)', dot: '#94a3b8' };
                    const priorityMeta = getPriorityMeta(item?.priority);
                    const statusOptions = Array.from(new Set([...STATUSES, item?.status].filter(Boolean)));

                    return (
                      <tr key={item._id}>
                        <td>
                          <span style={{ fontFamily: 'ui-monospace, monospace', fontWeight: 800, color: '#38bdf8' }}>
                            {item.complaintNo}
                          </span>
                        </td>
                        <td style={{ color: 'rgba(255, 255, 255, 0.7)', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                          {item.date ? new Date(item.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—'}
                        </td>
                        <td>
                          <strong style={{ color: '#ffffff', fontSize: '0.86rem' }}>{item.partyName || 'N/A'}</strong>
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '0.72rem' }}>
                            {item.assignedTo && (
                              <span style={{ color: '#38bdf8' }}>By: {item.assignedTo}</span>
                            )}
                            {item.responsiblePerson && (
                              <span style={{ color: '#f87171' }}>Resp: {item.responsiblePerson}</span>
                            )}
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '0.72rem' }}>
                            {item.jobCardNo && <span style={{ color: '#ffffff' }}>JC: {item.jobCardNo}</span>}
                            {item.challanNo && <span style={{ color: '#38bdf8' }}>CH: {item.challanNo}</span>}
                            {item.invoiceNo && <span style={{ color: 'rgba(255, 255, 255, 0.65)' }}>INV: {item.invoiceNo}</span>}
                          </div>
                        </td>
                        <td>
                          <span style={{ fontSize: '0.72rem', color: '#c084fc', background: 'rgba(192, 132, 252, 0.15)', padding: '2px 6px', borderRadius: '4px', border: '1px solid rgba(192, 132, 252, 0.3)' }}>
                            {item.category}
                          </span>
                        </td>
                        <td>
                          <span style={{
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '9999px',
                            background: priorityMeta.bg,
                            color: priorityMeta.color,
                            border: `1px solid ${priorityMeta.border}`,
                            whiteSpace: 'nowrap'
                          }}>
                            {item.priority || 'Medium'}
                          </span>
                        </td>
                        <td>
                          {item.defectiveMeters > 0 ? (
                            <span style={{ color: '#f87171', fontWeight: 700, fontSize: '0.78rem' }}>
                              {item.defectiveMeters} Mtr
                            </span>
                          ) : '—'}
                        </td>
                        <td>
                          <select
                            className="complaint-status-select"
                            value={item.status || 'Open'}
                            onChange={e => handleQuickStatusUpdate(item, e.target.value)}
                            style={{
                              background: statusMeta.bg,
                              color: statusMeta.color,
                              border: `1px solid ${statusMeta.border}`
                            }}
                          >
                            {statusOptions.map(st => (
                              <option key={st} value={st} style={{ background: '#0f172a', color: '#ffffff' }}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '4px' }}>
                            <button
                              type="button"
                              onClick={() => handleOpenViewModal(item)}
                              className="glass-action-btn"
                              title="View & Resolve"
                              style={{ padding: '4px 8px', fontSize: '0.72rem', color: '#38bdf8' }}
                            >
                              <Eye size={13} />
                            </button>
                            {canCreateComplaint && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEdit(item)}
                                  className="glass-action-btn"
                                  title="Edit Ticket"
                                  style={{ padding: '4px 8px', fontSize: '0.72rem', color: '#fbbf24' }}
                                >
                                  <Edit2 size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(item._id, item.complaintNo)}
                                  className="glass-action-btn"
                                  title="Delete Ticket"
                                  style={{ padding: '4px 8px', fontSize: '0.72rem', color: '#f87171' }}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '1.25rem' }}>
              {complaints.map(item => {
                const statusMeta = getStatusBadge(item?.status) || { bg: '#f8fafc', color: '#475569', border: '#e2e8f0', dot: '#94a3b8' };
                const priorityMeta = getPriorityMeta(item?.priority);
                const statusOptions = Array.from(new Set([...STATUSES, item?.status].filter(Boolean)));

                return (
                  <div
                    key={item._id}
                    className="complaint-modern-card"
                  >
                    {/* Priority Accent Stripe */}
                    <div style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      height: '4px',
                      background: priorityMeta.dot
                    }} />

                    {/* Header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <span style={{
                            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                            fontSize: '1rem',
                            fontWeight: 800,
                            color: '#ffffff',
                            letterSpacing: '-0.02em',
                            whiteSpace: 'nowrap'
                          }}>
                            {item.complaintNo}
                          </span>
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '9999px',
                            background: priorityMeta.bg,
                            color: priorityMeta.color,
                            border: `1px solid ${priorityMeta.border}`,
                            whiteSpace: 'nowrap'
                          }}>
                            <span style={{ width: 6, height: 6, borderRadius: '50%', background: priorityMeta.dot }} />
                            {item.priority || 'Medium'}
                          </span>
                        </div>
                        
                        {/* Submitter & Date */}
                        <div style={{
                          fontSize: '0.73rem',
                          color: 'rgba(255, 255, 255, 0.65)',
                          marginTop: '5px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          flexWrap: 'wrap'
                        }}>
                          {item.date && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 500 }}>
                              <Calendar size={12} style={{ color: '#94a3b8' }} />
                              {new Date(item.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                            </span>
                          )}
                          <span style={{ color: 'rgba(255, 255, 255, 0.3)' }}>•</span>
                          <span style={{
                            fontSize: '0.7rem',
                            color: '#38bdf8',
                            background: 'rgba(56, 189, 248, 0.15)',
                            border: '1px solid rgba(56, 189, 248, 0.3)',
                            padding: '1px 7px',
                            borderRadius: '6px',
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}>
                            <User size={11} /> {item.createdByName || item.createdBy || 'Staff User'}
                          </span>
                          {item.updatedByName && item.updatedByName !== (item.createdByName || item.createdBy) && (
                            <span style={{
                              fontSize: '0.68rem',
                              color: 'rgba(255, 255, 255, 0.75)',
                              background: 'rgba(255, 255, 255, 0.08)',
                              border: '1px solid rgba(255, 255, 255, 0.15)',
                              padding: '1px 6px',
                              borderRadius: '6px'
                            }}>
                              Edited: {item.updatedByName}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Interactive Status Select Dropdown on Card Header */}
                      <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
                        <span style={{
                          position: 'absolute',
                          left: '10px',
                          width: '7px',
                          height: '7px',
                          borderRadius: '50%',
                          background: statusMeta.dot,
                          pointerEvents: 'none'
                        }} />
                        <select
                          className="complaint-status-select"
                          value={item.status || 'Open'}
                          onChange={e => handleQuickStatusUpdate(item, e.target.value)}
                          onClick={e => e.stopPropagation()}
                          style={{
                            background: statusMeta.bg,
                            color: statusMeta.color,
                            border: `1.5px solid ${statusMeta.border}`,
                            boxShadow: '0 1px 2px rgba(0,0,0,0.03)'
                          }}
                        >
                          {statusOptions.map(st => (
                            <option key={st} value={st} style={{ background: '#0f172a', color: '#ffffff' }}>
                              {st}
                            </option>
                          ))}
                        </select>
                        <ChevronDown size={13} style={{ position: 'absolute', right: '8px', pointerEvents: 'none', color: statusMeta.color, opacity: 0.8 }} />
                      </div>
                    </div>

                    {/* Customer, Assigned To & Responsible Person */}
                    <div style={{
                      background: 'rgba(255, 255, 255, 0.05)',
                      borderRadius: '10px',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      padding: '0.75rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.45rem'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'rgba(255, 255, 255, 0.6)', fontWeight: 600 }}>Customer:</span>
                          <strong style={{ fontSize: '0.85rem', color: '#ffffff', fontWeight: 700 }}>{item.partyName || 'N/A'}</strong>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'rgba(255, 255, 255, 0.6)', fontWeight: 600 }}>Assigned By:</span>
                          <span style={{
                            fontSize: '0.73rem',
                            fontWeight: 600,
                            color: '#38bdf8',
                            background: 'rgba(56, 189, 248, 0.15)',
                            border: '1px solid rgba(56, 189, 248, 0.3)',
                            padding: '1px 8px',
                            borderRadius: '6px'
                          }}>
                            {item.assignedTo || 'Unassigned'}
                          </span>
                        </div>
                      </div>

                      {/* Responsible Person Tags */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', paddingTop: '5px', borderTop: '1px dashed rgba(255, 255, 255, 0.15)' }}>
                        <span style={{ fontSize: '0.7rem', color: '#f87171', fontWeight: 700 }}>Responsible:</span>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                          {(() => {
                            const persons = Array.isArray(item.responsiblePersons) && item.responsiblePersons.length > 0
                              ? item.responsiblePersons
                              : (item.responsiblePerson ? item.responsiblePerson.split(',').map(s => s.trim()).filter(Boolean) : []);
                            if (persons.length === 0) {
                              return (
                                <span style={{ fontSize: '0.72rem', color: '#94a3b8', fontStyle: 'italic' }}>Unassigned</span>
                              );
                            }
                            return persons.map((person, pIdx) => (
                              <span
                                key={pIdx}
                                style={{
                                  fontSize: '0.72rem',
                                  fontWeight: 600,
                                  color: '#fca5a5',
                                  background: 'rgba(244, 63, 94, 0.16)',
                                  border: '1px solid rgba(244, 63, 94, 0.3)',
                                  padding: '1px 8px',
                                  borderRadius: '6px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px'
                                }}
                              >
                                <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#f43f5e' }} />
                                {person}
                              </span>
                            ));
                          })()}
                        </div>
                      </div>
                    </div>

                    {/* Linkage Info Badges */}
                    {(item.jobCardNo || item.challanNo || item.invoiceNo || item.defectiveMeters > 0 || item.expectedAmount > 0) && (
                      <div style={{ display: 'flex', gap: '0.4rem', fontSize: '0.72rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        {item.jobCardNo && (
                          <span style={{ background: 'rgba(255, 255, 255, 0.07)', border: '1px solid rgba(255, 255, 255, 0.12)', padding: '2px 8px', borderRadius: '6px', color: 'rgba(255, 255, 255, 0.7)' }}>
                            Job: <strong style={{ color: '#ffffff' }}>{item.jobCardNo}</strong>
                          </span>
                        )}
                        {item.challanNo && (
                          <span style={{ background: 'rgba(56, 189, 248, 0.12)', border: '1px solid rgba(56, 189, 248, 0.25)', padding: '2px 8px', borderRadius: '6px', color: '#38bdf8' }}>
                            Challan: <strong style={{ color: '#38bdf8' }}>{item.challanNo}</strong>
                          </span>
                        )}
                        {item.invoiceNo && (
                          <span style={{ background: 'rgba(255, 255, 255, 0.07)', border: '1px solid rgba(255, 255, 255, 0.12)', padding: '2px 8px', borderRadius: '6px', color: 'rgba(255, 255, 255, 0.7)' }}>
                            Invoice: <strong style={{ color: '#ffffff' }}>{item.invoiceNo}</strong>
                          </span>
                        )}
                        {item.defectiveMeters > 0 && (
                          <span style={{ background: 'rgba(239, 68, 68, 0.16)', border: '1px solid rgba(239, 68, 68, 0.3)', padding: '2px 8px', borderRadius: '6px', color: '#fca5a5', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <AlertTriangle size={11} /> {item.defectiveMeters} Mtr
                          </span>
                        )}
                        {item.expectedAmount > 0 && (
                          <span style={{ background: 'rgba(34, 197, 94, 0.16)', border: '1px solid rgba(34, 197, 94, 0.3)', padding: '2px 8px', borderRadius: '6px', color: '#86efac', fontWeight: 700 }}>
                            ₹{Number(item.expectedAmount).toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Category & Sub-Category & Description */}
                    <div style={{
                      background: 'rgba(255, 255, 255, 0.05)',
                      borderRadius: '10px',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      padding: '0.75rem 0.85rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span style={{
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          color: '#c084fc',
                          background: 'rgba(192, 132, 252, 0.15)',
                          border: '1px solid rgba(192, 132, 252, 0.3)',
                          padding: '1px 7px',
                          borderRadius: '4px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          textTransform: 'uppercase',
                          letterSpacing: '0.03em'
                        }}>
                          <Tag size={10} />
                          {item.category}
                        </span>
                        {item.subCategory && (
                          <>
                            <ChevronRight size={12} style={{ color: '#94a3b8' }} />
                            <span style={{ fontSize: '0.73rem', fontWeight: 600, color: 'rgba(255, 255, 255, 0.85)' }}>
                              {item.subCategory}
                            </span>
                          </>
                        )}
                      </div>
                      <p style={{
                        margin: 0,
                        fontSize: '0.82rem',
                        lineHeight: 1.45,
                        color: 'rgba(255, 255, 255, 0.9)',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}>
                        {item.description || 'No description provided.'}
                      </p>
                    </div>

                    {/* Photos Thumbnails */}
                    {item.photoUrls && item.photoUrls.length > 0 && (
                      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.7rem', color: 'rgba(255, 255, 255, 0.65)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <ImageIcon size={12} /> Proof ({item.photoUrls.length}):
                        </span>
                        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                          {item.photoUrls.slice(0, 4).map((url, idx) => (
                            <img
                              key={idx}
                              src={url}
                              alt="Defect proof"
                              onClick={() => setZoomImg(url)}
                              style={{
                                width: 32,
                                height: 32,
                                borderRadius: 6,
                                objectFit: 'cover',
                                cursor: 'zoom-in',
                                border: '1px solid rgba(255, 255, 255, 0.2)',
                                boxShadow: '0 1px 2px rgba(0,0,0,0.2)',
                                transition: 'transform 0.15s ease'
                              }}
                              onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.08)'}
                              onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Resolution Summary if Action Taken */}
                    {item.actionTaken && (
                      <div style={{
                        fontSize: '0.74rem',
                        color: '#86efac',
                        background: 'rgba(34, 197, 94, 0.16)',
                        padding: '0.5rem 0.75rem',
                        borderRadius: '8px',
                        border: '1px solid rgba(34, 197, 94, 0.3)',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '6px'
                      }}>
                        <CheckCircle2 size={13} style={{ marginTop: '2px', flexShrink: 0, color: '#4ade80' }} />
                        <div>
                          <strong style={{ color: '#86efac' }}>Action Taken:</strong> {item.actionTaken}
                        </div>
                      </div>
                    )}

                    {/* Actions Footer */}
                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      paddingTop: '0.65rem',
                      borderTop: '1px solid rgba(255, 255, 255, 0.1)',
                      marginTop: 'auto'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenViewModal(item)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            background: '#0284c7',
                            color: '#ffffff',
                            border: 'none',
                            padding: '5px 12px',
                            borderRadius: '8px',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            boxShadow: '0 1px 2px rgba(2, 132, 199, 0.2)',
                            transition: 'all 0.15s ease'
                          }}
                          onMouseEnter={e => e.currentTarget.style.background = '#0369a1'}
                          onMouseLeave={e => e.currentTarget.style.background = '#0284c7'}
                        >
                          <Eye size={13} /> View & Resolve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenViewModal(item)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            background: 'rgba(255, 255, 255, 0.08)',
                            border: '1px solid rgba(255, 255, 255, 0.15)',
                            color: '#ffffff',
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            borderRadius: '8px',
                            padding: '4px 10px',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          <MessageSquare size={12} style={{ color: '#38bdf8' }} />
                          <span>{item.comments?.length || 0}</span>
                        </button>
                      </div>

                      {canCreateComplaint && (
                        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(item)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              width: '28px',
                              height: '28px',
                              borderRadius: '6px',
                              border: '1px solid rgba(255, 255, 255, 0.15)',
                              background: 'rgba(255, 255, 255, 0.08)',
                              color: '#cbd5e1',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease'
                            }}
                            title="Edit Complaint"
                          >
                            <Edit2 size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item._id, item.complaintNo)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              width: '28px',
                              height: '28px',
                              borderRadius: '6px',
                              border: '1px solid rgba(239, 68, 68, 0.3)',
                              background: 'rgba(239, 68, 68, 0.15)',
                              color: '#f87171',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease'
                            }}
                            title="Delete Ticket"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : canCreateComplaint ? (
        /* Fallback View for Users with ONLY Create Complaint Permission */
        <div className="glass-panel" style={{ padding: '3rem 2rem', textAlign: 'center', maxWidth: 600, margin: '2rem auto' }}>
          <AlertTriangle size={56} color="#f43f5e" style={{ margin: '0 auto 1rem auto' }} />
          <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 0.5rem 0' }}>
            New Complaint Ticket
          </h2>
          <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginBottom: '1.5rem', lineHeight: 1.5 }}>
            You have access to log new quality complaints and defect reports for Elite Digital Prints. Click below to submit a new ticket.
          </p>
          <button
            onClick={handleOpenNew}
            style={{
              padding: '0.75rem 2rem', fontSize: '0.95rem', fontWeight: 800, borderRadius: '10px',
              border: 'none', background: 'linear-gradient(135deg, #f43f5e, #e11d48)', color: '#fff',
              cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.6rem', boxShadow: '0 6px 18px rgba(244,63,94,0.4)'
            }}
          >
            <PlusCircle size={20} /> + New Complaint Ticket
          </button>
        </div>
      ) : (
        /* No Permission Fallback */
        <div className="glass-panel" style={{ padding: '3rem 2rem', textAlign: 'center', maxWidth: 600, margin: '2rem auto' }}>
          <ShieldAlert size={56} color="#ef4444" style={{ margin: '0 auto 1rem auto' }} />
          <h2 style={{ fontSize: '1.3rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 0.5rem 0' }}>
            Access Restricted
          </h2>
          <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>
            You do not have permission to view or create complaints. Please contact your system administrator.
          </p>
        </div>
      )}

      {/* CREATE / EDIT COMPLAINT MODAL */}
      {showModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.8)',
          backdropFilter: 'blur(5px)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1200, padding: '1rem'
        }}>
          <div style={{
            background: 'var(--bg-card, #1f2937)', border: '1px solid var(--border-light)', borderRadius: '12px',
            width: '100%', maxWidth: '650px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden'
          }}>
            <div style={{
              background: 'linear-gradient(135deg, rgba(244,63,94,0.2), rgba(251,146,60,0.2))', padding: '1.1rem 1.5rem',
              borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center'
            }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertTriangle size={20} color="#f43f5e" />
                {editingItem ? `Edit Complaint (${formVal.complaintNo})` : 'New Complaint Ticket'}
              </h3>
              <button onClick={() => setShowModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '1.2rem', cursor: 'pointer' }}>✕</button>
            </div>

            <form onSubmit={handleSubmit} style={{ padding: '1.25rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
              
              {/* SECTION 1: BASIC DETAILS */}
              <div style={{ background: 'var(--bg-main, #111827)', padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid var(--border-light)' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--primary)', textTransform: 'uppercase', marginBottom: '0.65rem' }}>
                  📌 Basic Details
                </div>
                <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Ticket ID (Auto)</label>
                    <input type="text" value={formVal.complaintNo} readOnly style={{ width: '100%', padding: '0.45rem', fontSize: '0.85rem', fontWeight: 800, background: 'rgba(255,255,255,0.04)' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Date *</label>
                    <input type="date" value={formVal.date} onChange={e => setFormVal({ ...formVal, date: e.target.value })} required style={{ width: '100%', padding: '0.45rem', fontSize: '0.85rem' }} />
                  </div>
                </div>

                <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem', marginTop: '0.65rem' }}>
                  {/* Customer Name Dropdown */}
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Customer Name *</label>
                    <select
                      value={formVal.partyName}
                      onChange={e => setFormVal({ ...formVal, partyName: e.target.value })}
                      required
                      style={{ width: '100%', padding: '0.45rem', fontSize: '0.85rem' }}
                    >
                      <option value="">-- Select Customer / Party --</option>
                      {parties.map((pName, idx) => (
                        <option key={idx} value={pName}>{pName}</option>
                      ))}
                    </select>
                  </div>

                  {/* Assigned By (Dropdown with all ERP Users) */}
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#60a5fa', textTransform: 'uppercase' }}>Assigned By *</label>
                    <select
                      value={formVal.assignedTo}
                      onChange={e => setFormVal({ ...formVal, assignedTo: e.target.value })}
                      style={{ width: '100%', padding: '0.45rem', fontSize: '0.85rem' }}
                    >
                      <option value="">-- Select Assigned By (ERP User) --</option>
                      {staffList.map((sName, idx) => (
                        <option key={idx} value={sName}>{sName}</option>
                      ))}
                      {formVal.assignedTo && !staffList.includes(formVal.assignedTo) && (
                        <option value={formVal.assignedTo}>{formVal.assignedTo}</option>
                      )}
                    </select>
                  </div>

                  {/* Responsible Person (Multi-Select Pills for ERP Users) */}
                  <div style={{ marginTop: '0.75rem', gridColumn: '1 / -1' }}>
                    {(() => {
                      const safeRespPersons = Array.isArray(formVal.responsiblePersons)
                        ? formVal.responsiblePersons
                        : (typeof formVal.responsiblePerson === 'string' && formVal.responsiblePerson.trim()
                            ? formVal.responsiblePerson.split(',').map(s => s.trim()).filter(Boolean)
                            : []);
                      const safeStaffList = Array.isArray(staffList) ? staffList : [];

                      return (
                        <>
                          <label style={{ fontSize: '0.72rem', fontWeight: 800, color: '#f43f5e', textTransform: 'uppercase', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                            <span>👥 Responsible Person (Select One or Multiple ERP Users) *</span>
                            <span style={{ fontSize: '0.68rem', color: '#f43f5e', fontWeight: 900, background: 'rgba(244,63,94,0.15)', padding: '2px 8px', borderRadius: '10px', border: '1px solid rgba(244,63,94,0.3)' }}>
                              {safeRespPersons.length} Selected
                            </span>
                          </label>

                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', background: 'rgba(255,255,255,0.03)', padding: '0.6rem', borderRadius: '8px', border: '1px solid rgba(244,63,94,0.3)', maxHeight: '130px', overflowY: 'auto' }}>
                            {safeStaffList.map((sName, idx) => {
                              const isSelected = safeRespPersons.includes(sName);
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => {
                                    let nextList = [...safeRespPersons];
                                    if (isSelected) {
                                      nextList = nextList.filter(n => n !== sName);
                                    } else {
                                      nextList.push(sName);
                                    }
                                    setFormVal(prev => ({
                                      ...prev,
                                      responsiblePersons: nextList,
                                      responsiblePerson: nextList.join(', ')
                                    }));
                                  }}
                                  style={{
                                    padding: '0.35rem 0.75rem', fontSize: '0.75rem', fontWeight: 700, borderRadius: '20px',
                                    border: isSelected ? '1px solid #f43f5e' : '1px solid var(--border-light)',
                                    background: isSelected ? 'linear-gradient(135deg, #f43f5e, #e11d48)' : 'rgba(255,255,255,0.05)',
                                    color: isSelected ? '#ffffff' : 'var(--text-muted)',
                                    cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.35rem',
                                    boxShadow: isSelected ? '0 3px 10px rgba(244,63,94,0.3)' : 'none',
                                    transition: 'all 0.15s'
                                  }}
                                >
                                  {isSelected ? '✓ ' : '+ '} {sName}
                                </button>
                              );
                            })}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {/* SECTION 2: ORDER LINKAGE WITH AUTO-FETCH */}
              <div style={{ background: 'var(--bg-main, #111827)', padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid var(--border-light)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                    🔗 Order Linkage (Type any No. to Auto-Fill Data)
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const term = formVal.jobCardNo || formVal.challanNo || formVal.invoiceNo;
                      handleOrderLookup(term);
                    }}
                    disabled={lookupLoading}
                    style={{
                      padding: '0.25rem 0.65rem', fontSize: '0.72rem', fontWeight: 800, borderRadius: '4px',
                      border: '1px solid rgba(56,189,248,0.4)', background: 'rgba(56,189,248,0.12)', color: '#38bdf8',
                      cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.3rem'
                    }}
                  >
                    {lookupLoading ? <RefreshCw size={12} className="spin-loader" /> : <Search size={12} />}
                    ⚡ Auto-Fetch Details
                  </button>
                </div>

                <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Job Card No.</label>
                    <input
                      type="text"
                      placeholder="e.g. JC-1001"
                      value={formVal.jobCardNo}
                      onChange={e => setFormVal({ ...formVal, jobCardNo: e.target.value })}
                      onBlur={e => handleOrderLookup(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleOrderLookup(e.target.value); } }}
                      style={{ width: '100%', padding: '0.45rem', fontSize: '0.85rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Challan No.</label>
                    <input
                      type="text"
                      placeholder="e.g. EDP-CH-1001"
                      value={formVal.challanNo}
                      onChange={e => setFormVal({ ...formVal, challanNo: e.target.value })}
                      onBlur={e => handleOrderLookup(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleOrderLookup(e.target.value); } }}
                      style={{ width: '100%', padding: '0.45rem', fontSize: '0.85rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Invoice No.</label>
                    <input
                      type="text"
                      placeholder="e.g. EDP-INV-1001"
                      value={formVal.invoiceNo}
                      onChange={e => setFormVal({ ...formVal, invoiceNo: e.target.value })}
                      onBlur={e => handleOrderLookup(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleOrderLookup(e.target.value); } }}
                      style={{ width: '100%', padding: '0.45rem', fontSize: '0.85rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Design No. (Optional)</label>
                    <input
                      type="text"
                      placeholder="e.g. ED-101"
                      value={formVal.designNo}
                      onChange={e => setFormVal({ ...formVal, designNo: e.target.value })}
                      style={{ width: '100%', padding: '0.45rem', fontSize: '0.85rem' }}
                    />
                  </div>
                </div>

                {/* Auto-Fetch Status Message */}
                {lookupMsg && (
                  <div style={{
                    marginTop: '0.65rem', padding: '0.45rem 0.75rem', borderRadius: '6px', fontSize: '0.78rem', fontWeight: 700,
                    background: lookupMsg.type === 'success' ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
                    color: lookupMsg.type === 'success' ? '#4ade80' : '#f87171',
                    border: lookupMsg.type === 'success' ? '1px solid rgba(34,197,94,0.3)' : '1px solid rgba(239,68,68,0.3)'
                  }}>
                    {lookupMsg.text}
                  </div>
                )}
              </div>

              {/* SECTION 3: COMPLAINT CATEGORY & SUB-CATEGORY */}
              <div style={{ background: 'var(--bg-main, #111827)', padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid var(--border-light)' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#f59e0b', textTransform: 'uppercase', marginBottom: '0.65rem' }}>
                  🏷️ Complaint Category & Sub-Category
                </div>
                <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Complaint Category *</label>
                    <select
                      value={formVal.category}
                      onChange={e => {
                        const newCat = e.target.value;
                        const subOpts = dynamicSubCategories[newCat] || SUB_CATEGORIES[newCat] || ['Other'];
                        setFormVal({ ...formVal, category: newCat, subCategory: subOpts[0] || '' });
                      }}
                      style={{ width: '100%', padding: '0.45rem', fontSize: '0.85rem' }}
                    >
                      {dynamicCategories.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Sub-Category *</label>
                    <select
                      value={formVal.subCategory}
                      onChange={e => setFormVal({ ...formVal, subCategory: e.target.value })}
                      style={{ width: '100%', padding: '0.45rem', fontSize: '0.85rem' }}
                    >
                      {(dynamicSubCategories[formVal.category] || SUB_CATEGORIES[formVal.category] || ['Other']).map(sub => (
                        <option key={sub} value={sub}>{sub}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* SECTION 4: SEVERITY / PRIORITY & CLAIMED VALUE */}
              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1.3fr', gap: '0.85rem' }}>
                {/* Severity */}
                <div style={{ background: 'var(--bg-main, #111827)', padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid var(--border-light)' }}>
                  <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '0.5rem' }}>Severity / Priority</label>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    {['Low', 'Medium', 'High', 'Urgent'].map(p => {
                      const active = formVal.priority === p;
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setFormVal({ ...formVal, priority: p })}
                          style={{
                            flex: 1, padding: '0.35rem 0', fontSize: '0.72rem', fontWeight: 800, borderRadius: '4px',
                            border: active ? '1px solid var(--primary)' : '1px solid var(--border-light)',
                            background: active ? 'var(--primary)' : 'transparent',
                            color: active ? '#fff' : 'var(--text-muted)', cursor: 'pointer'
                          }}
                        >
                          {p}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Claimed Value */}
                <div style={{ background: 'var(--bg-main, #111827)', padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid var(--border-light)' }}>
                  <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                    <div>
                      <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Defective Mtr / Qty</label>
                      <input type="number" min="0" step="0.01" value={formVal.defectiveMeters} onChange={e => setFormVal({ ...formVal, defectiveMeters: parseFloat(e.target.value) || 0 })} style={{ width: '100%', padding: '0.45rem', fontSize: '0.85rem' }} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Expected Claim (₹)</label>
                      <input type="number" min="0" step="1" placeholder="₹ Amount" value={formVal.expectedAmount} onChange={e => setFormVal({ ...formVal, expectedAmount: parseFloat(e.target.value) || 0 })} style={{ width: '100%', padding: '0.45rem', fontSize: '0.85rem', fontWeight: 700, color: '#4ade80' }} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Description */}
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Complaint Details / Description</label>
                <textarea rows={3} placeholder="Describe the defect, shade difference, or customer issue..." value={formVal.description} onChange={e => setFormVal({ ...formVal, description: e.target.value })} style={{ width: '100%', padding: '0.5rem', fontSize: '0.85rem' }} />
              </div>

              {/* Attachments Section - Cloudflare R2 Storage (Complaints/<Department>/) */}
              <div style={{ background: 'var(--bg-main, #111827)', padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid var(--border-light)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                  <label style={{ fontSize: '0.72rem', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <ImageIcon size={14} /> Attachments / Defect Proof (Cloudflare R2 Storage)
                  </label>
                  <span style={{ fontSize: '0.68rem', color: '#a7f3d0', background: 'rgba(16,185,129,0.15)', padding: '2px 8px', borderRadius: '10px', border: '1px solid rgba(16,185,129,0.3)', fontWeight: 700 }}>
                    ☁️ Cloudflare R2: Complaints/{getDepartmentFolder(companyEntity, formVal.category)}/
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <input
                    type="file"
                    multiple
                    accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.zip"
                    onChange={handlePhotoUpload}
                    disabled={uploading}
                    id="complaint-file-upload"
                    style={{ display: 'none' }}
                  />
                  <label
                    htmlFor="complaint-file-upload"
                    style={{
                      padding: '0.45rem 1rem', fontSize: '0.8rem', fontWeight: 800, borderRadius: '6px',
                      background: 'linear-gradient(135deg, #0284c7, #0369a1)', color: '#fff', cursor: uploading ? 'wait' : 'pointer',
                      display: 'inline-flex', alignItems: 'center', gap: '0.4rem', border: 'none'
                    }}
                  >
                    {uploading ? <RefreshCw size={14} className="animate-spin" /> : <PlusCircle size={14} />}
                    {uploading ? 'Uploading to R2...' : '+ Add Files / Photos'}
                  </label>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Supports Images, PDFs, and Documents</span>
                </div>

                {/* Uploaded File Previews */}
                {formVal.photoUrls && formVal.photoUrls.length > 0 && (
                  <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
                    {formVal.photoUrls.map((url, idx) => {
                      const isImage = url.match(/\.(jpeg|jpg|png|webp|gif|svg)($|\?)/i) || !url.match(/\.(pdf|doc|docx|xls|xlsx|zip)($|\?)/i);
                      return (
                        <div key={idx} style={{ position: 'relative', width: 70, height: 70, borderRadius: 6, overflow: 'hidden', border: '1px solid var(--border-light)', background: '#f8fafc' }}>
                          {isImage ? (
                            <img src={url} alt="Attachment" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            <a href={url} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#38bdf8', textDecoration: 'none', padding: 4 }}>
                              <FileText size={22} />
                              <span style={{ fontSize: '0.55rem', fontWeight: 800, textTransform: 'uppercase', marginTop: 2 }}>Document</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemovePhoto(idx)}
                            style={{ position: 'absolute', top: 2, right: 2, background: 'rgba(239,68,68,0.9)', color: '#fff', border: 'none', borderRadius: '50%', width: 18, height: 18, fontSize: '10px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                            title="Remove file"
                          >
                            ✕
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>


              {/* Status & Resolution for Edit Mode */}
              {editingItem && (
                <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                  <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                    <div>
                      <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Ticket Status</label>
                      <select value={formVal.status} onChange={e => setFormVal({ ...formVal, status: e.target.value })} style={{ width: '100%', padding: '0.5rem', fontSize: '0.85rem' }}>
                        {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Assigned To</label>
                      <input type="text" placeholder="e.g. Quality Inspector" value={formVal.assignedTo} onChange={e => setFormVal({ ...formVal, assignedTo: e.target.value })} style={{ width: '100%', padding: '0.5rem', fontSize: '0.85rem' }} />
                    </div>
                  </div>
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Action Taken / Corrective Resolution</label>
                    <textarea rows={2} placeholder="Log root cause, reprint approval, credit note or replacement details..." value={formVal.actionTaken} onChange={e => setFormVal({ ...formVal, actionTaken: e.target.value })} style={{ width: '100%', padding: '0.5rem', fontSize: '0.85rem' }} />
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => setShowModal(false)} style={{ padding: '0.5rem 1rem', background: 'none', border: '1px solid var(--border-light)', color: 'var(--text-primary)', borderRadius: '6px', cursor: 'pointer' }}>Cancel</button>
                <button type="submit" disabled={saving} style={{ padding: '0.5rem 1.25rem', background: 'linear-gradient(135deg, #f43f5e, #e11d48)', color: '#fff', border: 'none', borderRadius: '6px', fontWeight: 800, cursor: 'pointer' }}>
                  {saving ? 'Saving...' : editingItem ? 'Update Complaint' : 'Log Ticket 🚨'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW & RESOLVE MODAL */}
      {showViewModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)',
          backdropFilter: 'blur(5px)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1200, padding: '1rem'
        }}>
          <div style={{
            background: 'var(--bg-card, #1f2937)', border: '1px solid var(--border-light)', borderRadius: '12px',
            width: '100%', maxWidth: '700px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden'
          }}>
            <div style={{
              background: 'var(--bg-main, #111827)', padding: '1.25rem', borderBottom: '1px solid var(--border-light)',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center'
            }}>
              <div>
                <span style={{ fontSize: '1.2rem', fontWeight: 900, color: 'var(--primary)' }}>{showViewModal.complaintNo}</span>
                <div style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--text-primary)' }}>{showViewModal.partyName}</div>
              </div>
              <button onClick={() => setShowViewModal(null)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '1.3rem', cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ padding: '1.25rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Status Change Toolbar */}
              <div style={{ background: 'var(--bg-main, #111827)', padding: '0.75rem 1rem', borderRadius: '8px', border: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 700 }}>Quick Status Transition:</span>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  {STATUSES.map(st => (
                    <button
                      key={st}
                      onClick={() => handleQuickStatusUpdate(showViewModal, st)}
                      style={{
                        padding: '0.3rem 0.65rem', fontSize: '0.75rem', fontWeight: 700, borderRadius: '4px',
                        border: showViewModal.status === st ? '1px solid var(--primary)' : '1px solid var(--border-light)',
                        background: showViewModal.status === st ? 'var(--primary)' : 'transparent',
                        color: showViewModal.status === st ? '#fff' : 'var(--text-muted)', cursor: 'pointer'
                      }}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Info Details */}
              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', fontSize: '0.82rem' }}>
                <div><strong>Category:</strong> {showViewModal.category}</div>
                <div><strong>Sub-Category:</strong> {showViewModal.subCategory || 'N/A'}</div>
                <div><strong>Severity / Priority:</strong> {showViewModal.priority}</div>
                <div><strong>Assigned By:</strong> {showViewModal.assignedTo || 'Unassigned'}</div>
                <div style={{ color: '#f43f5e', fontWeight: 700 }}>
                  <strong>Responsible Person:</strong> {' '}
                  {Array.isArray(showViewModal.responsiblePersons) && showViewModal.responsiblePersons.length > 0
                    ? showViewModal.responsiblePersons.join(', ')
                    : (showViewModal.responsiblePerson || 'Unassigned')}
                </div>
                <div><strong>Job Card No:</strong> {showViewModal.jobCardNo || 'N/A'}</div>
                <div><strong>Challan No:</strong> {showViewModal.challanNo || 'N/A'}</div>
                <div><strong>Invoice No:</strong> {showViewModal.invoiceNo || 'N/A'}</div>
                <div><strong>Defective Quantity:</strong> {showViewModal.defectiveMeters} Mtr</div>
                <div><strong>Expected Claim (₹):</strong> {showViewModal.expectedAmount ? `₹${showViewModal.expectedAmount}` : 'N/A'}</div>
                <div><strong>Date Logged:</strong> {showViewModal.date}</div>
              </div>

              {/* Description */}
              <div style={{ background: 'var(--bg-main, #111827)', padding: '0.85rem', borderRadius: '8px', border: '1px solid var(--border-light)', fontSize: '0.85rem' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>Complaint Description</div>
                {showViewModal.description || 'No detailed description provided.'}
              </div>

              {/* Photos Gallery & Document Attachments */}
              {showViewModal.photoUrls && showViewModal.photoUrls.length > 0 && (
                <div style={{ background: 'var(--bg-main, #111827)', padding: '0.85rem', borderRadius: '8px', border: '1px solid var(--border-light)' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', marginBottom: 8, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <ImageIcon size={14} /> Uploaded Defect Proof & Attachments ({showViewModal.photoUrls.length})
                  </div>
                  <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                    {showViewModal.photoUrls.map((url, i) => {
                      const isImage = url.match(/\.(jpeg|jpg|png|webp|gif|svg)($|\?)/i) || !url.match(/\.(pdf|doc|docx|xls|xlsx|zip)($|\?)/i);
                      return isImage ? (
                        <img
                          key={i}
                          src={url}
                          alt="Defect proof"
                          onClick={() => setZoomImg(url)}
                          style={{ width: 85, height: 85, borderRadius: 6, objectFit: 'cover', cursor: 'zoom-in', border: '1px solid var(--border-light)' }}
                        />
                      ) : (
                        <a
                          key={i}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: '0.5rem', padding: '0.6rem 0.9rem',
                            borderRadius: '6px', background: 'rgba(56,189,248,0.1)', border: '1px solid rgba(56,189,248,0.3)',
                            color: '#38bdf8', textDecoration: 'none', fontSize: '0.8rem', fontWeight: 700
                          }}
                        >
                          <FileText size={18} /> Open Document Attachment #{i + 1}
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}


              {/* Action Taken */}
              <div style={{ background: 'rgba(34,197,94,0.06)', padding: '0.85rem', borderRadius: '8px', border: '1px solid rgba(34,197,94,0.2)', fontSize: '0.85rem' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#4ade80', textTransform: 'uppercase', marginBottom: 4 }}>Action Taken / Corrective Resolution</div>
                {showViewModal.actionTaken || 'No corrective action recorded yet. Click Edit to add resolution notes.'}
              </div>

              {/* COMMENTS & ACTIVITY TIMELINE */}
              <div style={{ background: 'var(--bg-main, #111827)', padding: '0.85rem', borderRadius: '8px', border: '1px solid var(--border-light)', marginTop: '0.2rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#60a5fa', textTransform: 'uppercase', marginBottom: '0.6rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <MessageSquare size={16} /> Ticket Activity & Comments Timeline ({showViewModal.comments?.length || 0})
                </div>

                {/* Comments List */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', maxHeight: '200px', overflowY: 'auto', marginBottom: '0.75rem', paddingRight: '0.25rem' }}>
                  {!showViewModal.comments || showViewModal.comments.length === 0 ? (
                    <div style={{ fontSize: '0.75rem', color: '#475569', fontStyle: 'italic', padding: '0.5rem', background: '#ffffff', borderRadius: '6px', border: '1px solid #e2e8f0' }}>No remarks or activity comments yet. Add the first comment below.</div>
                  ) : (
                    showViewModal.comments.map((cm, idx) => (
                      <div key={idx} style={{ background: '#ffffff', color: '#000000', padding: '0.6rem 0.85rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem', boxShadow: '0 1px 3px rgba(0,0,0,0.08)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                          <span style={{ fontWeight: 800, color: cm.userName === 'System' ? '#d97706' : '#1e40af' }}>
                            👤 {cm.userName}
                          </span>
                          <span style={{ fontSize: '0.68rem', color: '#475569', fontWeight: 600 }}>
                            📅 {cm.createdAt ? new Date(cm.createdAt).toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Just now'}
                          </span>
                        </div>
                        <div style={{ color: '#000000', fontWeight: 500, wordBreak: 'break-word', whiteSpace: 'pre-wrap', lineHeight: 1.4 }}>{cm.text}</div>
                      </div>
                    ))
                  )}
                </div>

                {/* Add Comment Input */}
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input
                    type="text"
                    placeholder="Add progress remark or comment with date & time..."
                    value={newCommentText}
                    onChange={e => setNewCommentText(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') handleAddComment(showViewModal._id); }}
                    style={{ flex: 1, padding: '0.55rem 0.85rem', fontSize: '0.82rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#000000', fontWeight: 500 }}
                  />
                  <button
                    type="button"
                    onClick={() => handleAddComment(showViewModal._id)}
                    disabled={postingComment || !newCommentText.trim()}
                    style={{
                      padding: '0.55rem 1.1rem', fontSize: '0.78rem', fontWeight: 800, borderRadius: '6px',
                      background: 'linear-gradient(135deg, #2563eb, #1d4ed8)', color: '#fff', border: 'none',
                      cursor: postingComment || !newCommentText.trim() ? 'not-allowed' : 'pointer', opacity: postingComment || !newCommentText.trim() ? 0.5 : 1
                    }}
                  >
                    {postingComment ? 'Posting...' : '💬 Post Comment'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Image Zoom Modal */}
      {zoomImg && (
        <div onClick={() => setZoomImg(null)} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.9)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1400, cursor: 'zoom-out' }}>
          <img src={zoomImg} alt="Zoom" style={{ maxHeight: '90vh', maxWidth: '90vw', borderRadius: 8, boxShadow: 'var(--shadow-xl)' }} />
        </div>
      )}

    </div>
  );
}
