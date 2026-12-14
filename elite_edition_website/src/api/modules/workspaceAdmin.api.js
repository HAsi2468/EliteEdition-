import { request, authFetch, getBaseUrl, getInMemoryToken, setInMemoryToken } from '../client';
import { downloadOrPreviewPdf } from '../../utils/pdfDownloadService';

export const workspaceAdminApi = {
  // --- Workspace (Chat & Task) backwards compatibility with communication groups ---
  async getRooms(userId) {
    return this.getCommunicationGroups();
  },

  async createRoom(data) {
    return this.createCommunicationGroup(data);
  },

  async broadcastTodayData() {
    return request('/workspace/broadcast-today-data', {
      method: 'POST'
    });
  },

  async getRoomMessages(roomId, before = '') {
    return this.getCommunicationMessages(roomId);
  },

  async sendRoomMessage(roomId, data) {
    return this.sendCommunicationMessage(roomId, data);
  },

  async getWorkspaceTasks() {
    return request('/workspace/tasks');
  },

  async getPresignedUrl(fileType, fileName = 'upload.bin') {
    return request('/upload/presign', {
      method: 'POST',
      body: JSON.stringify({ fileName, fileType }),
    });
  },

  async uploadChatFile(file) {
    const formData = new FormData();
    formData.append('file', file);
    return request('/workspace/upload', {
      method: 'POST',
      body: formData,
    });
  },

  async uploadChatImage(file) {
    return this.uploadChatFile(file);
  },

  // Data Backup
  async downloadDataBackup({ startDate, endDate, department, format = 'json' }) {
    const baseUrl = getBaseUrl();
    const params = new URLSearchParams({
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : {}),
      ...(department ? { department } : {}),
      format
    });
    const res = await authFetch(`${baseUrl}/backup/download?${params.toString()}`);
    if (!res.ok) {
      throw new Error('Failed to generate data backup');
    }
    const blob = await res.blob();
    const filename = `Elite_Edition_Backup_${department || 'All'}_${startDate || 'Start'}_to_${endDate || 'End'}.${format === 'csv' ? 'csv' : 'json'}`;
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => {
      window.URL.revokeObjectURL(url);
    }, 2000);
  },

  async getDailyBackupHistory() {
    return request('/backup/history');
  },

  async downloadDailyBackupArchive(fileName) {
    const baseUrl = getBaseUrl();
    const res = await authFetch(`${baseUrl}/backup/download-archive/${encodeURIComponent(fileName)}`);
    if (!res.ok) {
      throw new Error(`Failed to download backup archive: ${res.statusText}`);
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => {
      window.URL.revokeObjectURL(url);
    }, 2000);
  },

  async sendBackupEmail({ fileName, recipients } = {}) {
    return request('/backup/send-email', {
      method: 'POST',
      body: JSON.stringify({ fileName, recipients }),
    });
  },

  async getImagesBackupHistory() {
    return request('/backup/images-history');
  },

  async downloadImagesBackupArchive(fileName) {
    const baseUrl = getBaseUrl();
    const res = await authFetch(`${baseUrl}/backup/download-images-archive/${encodeURIComponent(fileName)}`);
    if (!res.ok) {
      throw new Error(`Failed to download images archive: ${res.statusText}`);
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => {
      window.URL.revokeObjectURL(url);
    }, 2000);
  },

  async triggerR2Backup() {
    return request('/backup/trigger-r2', { method: 'POST' });
  },

  async listR2Backups() {
    return request('/backup/list-r2');
  },

  // ── Authority-Based Inter-Department Communication ───────────────────────
  async getCommunicationGroups(userId) {
    const user = this.getCurrentUser();
    const uId = userId || (user ? (user._id || user.id) : '');
    const qs = uId ? `?userId=${uId}` : '';
    return request(`/communication/groups${qs}`);
  },

  async getCommunicationMessages(groupId, params = {}, options = {}) {
    const queryParams = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') queryParams.append(k, v); });
    const qs = queryParams.toString() ? `?${queryParams.toString()}` : '';
    return request(`/communication/groups/${groupId}/messages${qs}`, { noCache: true, ...options });
  },

  async sendCommunicationMessage(groupId, data, options = {}) {
    const idempotencyKey = data?.clientMsgId || options.idempotencyKey;
    return request(`/communication/groups/${groupId}/messages`, {
      method: 'POST',
      body: JSON.stringify(data),
      idempotencyKey,
      ...options,
    });
  },

  async votePollMessage(messageId, optionId) {
    return request(`/communication/messages/${messageId}/poll-vote`, {
      method: 'POST',
      body: JSON.stringify({ optionId }),
    });
  },

  async forwardMessage(messageId, targetRoomId) {
    return request(`/communication/messages/${messageId}/forward`, {
      method: 'POST',
      body: JSON.stringify({ targetRoomId }),
    });
  },

  async toggleMuteChatRoom(groupId, muted = true, durationMinutes = null) {
    return request(`/communication/groups/${groupId}/mute`, {
      method: 'POST',
      body: JSON.stringify({ muted, durationMinutes }),
    });
  },

  async toggleArchiveChatRoom(groupId, archived = true) {
    return request(`/communication/groups/${groupId}/archive`, {
      method: 'POST',
      body: JSON.stringify({ archived }),
    });
  },

  async updateChatDisappearTimer(groupId, disappearAfterSec = 0) {
    return request(`/communication/groups/${groupId}/disappear`, {
      method: 'POST',
      body: JSON.stringify({ disappearAfterSec }),
    });
  },

  async toggleStarChatMessage(messageId) {
    return request(`/communication/messages/${messageId}/star`, { method: 'POST' });
  },

  async getStarredChatMessages() {
    return request('/communication/messages/starred');
  },

  async getChatThreadMessages(messageId) {
    return request(`/communication/messages/${messageId}/thread`);
  },

  async getChatMessageInfo(messageId) {
    return request(`/communication/messages/${messageId}/info`);
  },

  async bulkChatMessageAction(action, messageIds, targetRoomId = null) {
    return request('/communication/messages/bulk', {
      method: 'POST',
      body: JSON.stringify({ action, messageIds, targetRoomId }),
    });
  },

  async scheduleChatMessage(groupId, content, scheduledAt) {
    return request(`/communication/groups/${groupId}/schedule`, {
      method: 'POST',
      body: JSON.stringify({ content, scheduledAt }),
    });
  },

  async getScheduledChatMessages(groupId) {
    return request(`/communication/groups/${groupId}/scheduled`);
  },

  async cancelScheduledChatMessage(messageId) {
    return request(`/communication/messages/scheduled/${messageId}`, { method: 'DELETE' });
  },

  async getChatLinkPreview(url) {
    return request(`/communication/link-preview?url=${encodeURIComponent(url)}`);
  },

  async togglePinChatRoom(groupId) {
    return request(`/communication/groups/${groupId}/pin-room`, { method: 'POST' });
  },

  async toggleMarkChatUnread(groupId, unread) {
    return request(`/communication/groups/${groupId}/mark-unread`, {
      method: 'POST',
      body: JSON.stringify(typeof unread === 'boolean' ? { unread } : {}),
    });
  },

  async setChatRoomLock(groupId, pin, lock = true) {
    return request(`/communication/groups/${groupId}/lock`, {
      method: 'POST',
      body: JSON.stringify({ pin, lock }),
    });
  },

  async verifyChatRoomLock(groupId, pin) {
    return request(`/communication/groups/${groupId}/unlock`, {
      method: 'POST',
      body: JSON.stringify({ pin }),
    });
  },

  async getGroupInviteInfo(groupId) {
    return request(`/communication/groups/${groupId}/invite`);
  },

  async resetGroupInviteLink(groupId) {
    return request(`/communication/groups/${groupId}/invite/reset`, { method: 'POST' });
  },

  async updateGroupInviteSettings(groupId, requireJoinApproval) {
    return request(`/communication/groups/${groupId}/invite/settings`, {
      method: 'PATCH',
      body: JSON.stringify({ requireJoinApproval }),
    });
  },

  async handleGroupJoinRequest(groupId, targetUserId, action = 'approve') {
    return request(`/communication/groups/${groupId}/join-requests/${targetUserId}`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
  },

  async joinGroupByInviteToken(token) {
    return request(`/communication/invite/${encodeURIComponent(token)}/join`, { method: 'POST' });
  },

  async sendBroadcastMessage(groupId, payload) {
    return request(`/communication/broadcasts/${groupId}/send`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async markViewOnceOpened(messageId) {
    return request(`/communication/messages/${messageId}/view-once`, { method: 'POST' });
  },

  async saveVoiceMessageTranscript(messageId, transcript) {
    return request(`/communication/messages/${messageId}/transcript`, {
      method: 'PATCH',
      body: JSON.stringify({ transcript }),
    });
  },

  async transcribeVoiceMessage(messageId) {
    return request(`/communication/messages/${messageId}/transcribe`, {
      method: 'POST',
    });
  },

  async translateChatMessage(messageId, targetLanguage = 'English', text = undefined) {
    return request(`/communication/messages/${messageId}/translate`, {
      method: 'POST',
      body: JSON.stringify({ targetLanguage, ...(typeof text === 'string' ? { text } : {}) }),
    });
  },

  async getCommunicationStaff(limit = 150) {
    return request(`/communication/staff?limit=${encodeURIComponent(limit)}`);
  },

  async getChatPreferences() {
    return request('/communication/preferences');
  },

  async updateChatPreferences(payload) {
    return request('/communication/preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async getChatStorageUsage() {
    return request('/communication/storage');
  },

  async rsvpChatEvent(messageId, status) {
    return request(`/communication/messages/${messageId}/rsvp`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
  },

  async createChatCallLink(groupId, payload) {
    return request(`/communication/groups/${groupId}/call-link`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async toggleRoomE2EE(groupId, enabled) {
    return request(`/communication/groups/${groupId}/e2ee`, {
      method: 'POST',
      body: JSON.stringify(typeof enabled === 'boolean' ? { enabled } : {}),
    });
  },

  async createChatCommunity(payload) {
    return request('/communication/communities', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async linkChatCommunityGroups(communityId, subGroupIds) {
    return request(`/communication/communities/${communityId}/groups`, {
      method: 'POST',
      body: JSON.stringify({ subGroupIds }),
    });
  },

  async getSavedMessagesRoom() {
    return request('/communication/saved-messages', {
      method: 'POST',
    });
  },

  async createMessageReminder(messageId, payload) {
    return request(`/communication/messages/${messageId}/remind`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getMyChatReminders() {
    return request('/communication/reminders');
  },

  async deleteChatReminder(reminderId) {
    return request(`/communication/reminders/${reminderId}`, {
      method: 'DELETE',
    });
  },

  async toggleKeepMessage(messageId, keep) {
    return request(`/communication/messages/${messageId}/keep`, {
      method: 'POST',
      body: JSON.stringify(typeof keep === 'boolean' ? { keep } : {}),
    });
  },

  async getRoomMediaGallery(groupId, limit = 200) {
    return request(`/communication/groups/${groupId}/media-gallery?limit=${limit}`);
  },

  async updateLiveLocation(messageId, payload) {
    return request(`/communication/messages/${messageId}/location`, {
      method: 'PATCH',
      body: JSON.stringify(payload || {}),
    });
  },

  async publishChatPublicKey(publicKey, fingerprint) {
    return request('/communication/e2ee/public-key', {
      method: 'PUT',
      body: JSON.stringify({ publicKey, fingerprint }),
    });
  },

  async getRoomE2EEBundle(groupId) {
    return request(`/communication/groups/${groupId}/e2ee-keys`);
  },

  async wrapRoomE2EEKeys(groupId, wrappedKeys) {
    return request(`/communication/groups/${groupId}/e2ee-keys`, {
      method: 'POST',
      body: JSON.stringify({ wrappedKeys }),
    });
  },

  async getAdminControlOverview() {
    return request('/admin-control/overview');
  },

  async approveAdminSampleDesign(taskId, designName) {
    return request(`/admin-control/sample-approve/${taskId}`, {
      method: 'POST',
      body: JSON.stringify(designName ? { designName } : {}),
    });
  },

  async rejectAdminSampleDesign(taskId, reason) {
    return request(`/admin-control/sample-reject/${taskId}`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || '' }),
    });
  },

  async triggerAdminSync() {
    return request('/admin-control/trigger-sync', {
      method: 'POST',
    });
  },

  async saveAdminBooksLock(payload) {
    return request('/admin-control/books-lock', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async sendAdminBroadcast(payload) {
    return request('/admin-control/broadcast', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async applyAdminRoleTemplate(userId, templateName) {
    return request('/admin-control/apply-role-template', {
      method: 'POST',
      body: JSON.stringify({ userId, templateName }),
    });
  },

  async getAdminCompanyFinancials() {
    return request('/admin-control/company-financials');
  },

  async forceLogoutAdminUser(userId) {
    return request(`/admin-control/force-logout/${userId}`, {
      method: 'POST',
    });
  },

  async getAdminChatStorage() {
    return request('/admin-control/chat-storage');
  },

  async cleanupAdminChatStorage(days = 90) {
    return request('/admin-control/chat-storage/cleanup', {
      method: 'POST',
      body: JSON.stringify({ days }),
    });
  },

  async getPartyAgeing(companyEntity = 'ALL') {
    const qs = companyEntity && companyEntity !== 'ALL'
      ? `?companyEntity=${encodeURIComponent(companyEntity)}`
      : '';
    return request(`/admin-control/party-ageing${qs}`);
  },

  async sendPaymentReminder(payload) {
    return request('/admin-control/send-payment-reminder', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getAdminAuditLogs(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.append(k, v);
    });
    const q = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/admin-control/audit-logs${q}`);
  },

  async listBackupHistory() {
    return request('/backup/history');
  },

  async downloadAuthenticatedFile(endpoint, fallbackFilename) {
    const token = getInMemoryToken() || localStorage.getItem('elite_auth_token') || localStorage.getItem('token') || '';
    const base = getBaseUrl() || '/v1';
    const url = `${base}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
    const res = await fetch(url, {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(text || `Download failed (${res.status})`);
    }
    const blob = await res.blob();
    const cd = res.headers.get('content-disposition') || '';
    const match = cd.match(/filename="?([^";]+)"?/i);
    const filename = match?.[1] || fallbackFilename || 'download';
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objUrl), 1500);
    return { success: true, filename };
  },

  async deleteCommunicationMessage(messageId, scope = 'everyone') {
    return request(`/communication/messages/${messageId}`, {
      method: 'DELETE',
      body: JSON.stringify({ scope }),
    });
  },

  async editCommunicationMessage(messageId, content) {
    return request(`/communication/messages/${messageId}`, {
      method: 'PATCH',
      body: JSON.stringify({ content }),
    });
  },

  async searchCommunicationMessages(query, limit = 20, page = 1, before = null) {
    let url = `/communication/search?q=${encodeURIComponent(query)}&limit=${limit}&page=${page}`;
    if (before) url += `&before=${encodeURIComponent(before)}`;
    return request(url);
  },

  async getCommunicationMembers(groupId) {
    return request(`/communication/groups/${groupId}/members`);
  },

  async updateGroupMembers(groupId, memberIds) {
    return request(`/communication/groups/${groupId}/members`, {
      method: 'POST',
      body: JSON.stringify({ memberIds }),
    });
  },

  async syncCommunicationGroups() {
    return request('/communication/groups/sync', { method: 'POST' });
  },

  async clearAllCommunicationData() {
    return request('/communication/clear-all', { method: 'POST' });
  },

  async postActivityEvent(data) {
    return request('/communication/activity', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async acknowledgeCommunicationMessage(messageId, action = 'acknowledged', userData = {}) {
    return request(`/communication/messages/${messageId}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ action, ...userData }),
    });
  },

  async getCommunicationUsers(userId) {
    const user = this.getCurrentUser();
    const uId = userId || (user ? (user._id || user.id) : '');
    const qs = uId ? `?userId=${uId}` : '';
    return request(`/communication/users${qs}`);
  },

  async createOrGetDirectRoom(targetUserId, currentUserId) {
    const user = this.getCurrentUser();
    const uId = currentUserId || (user ? (user._id || user.id) : '');
    return request('/communication/direct', {
      method: 'POST',
      body: JSON.stringify({ targetUserId, userId: uId }),
    });
  },

  async createCommunicationGroup(data) {
    return request('/communication/groups', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateCommunicationGroup(groupId, updates) {
    return request(`/communication/groups/${groupId}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  async updateCurrentUserProfile(updates) {
    return request('/users/me', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  async deleteCommunicationGroup(groupId) {
    return request(`/communication/groups/${groupId}`, {
      method: 'DELETE',
    });
  },

  async clearCommunicationMessages(groupId) {
    return request(`/communication/groups/${groupId}/clear`, {
      method: 'POST',
    });
  },

  async forceReloadAllUsers() {
    return request('/communication/force-reload-all', {
      method: 'POST',
    });
  },

  // CRM Lead Management
  async getLeads(params = {}) {
    const query = new URLSearchParams(params).toString();
    return request(`/leads${query ? `?${query}` : ''}`);
  },

  async createLead(payload) {
    return request('/leads', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async updateLead(id, payload) {
    return request(`/leads/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  async deleteLead(id) {
    return request(`/leads/${id}`, { method: 'DELETE' });
  },

  // Customer Profiles Management (CRM Person & Business Directory)
  async getCustomerProfiles(params = {}) {
    const query = new URLSearchParams(params).toString();
    return request(`/customer-profiles${query ? `?${query}` : ''}`);
  },

  async getCustomerProfileById(id) {
    return request(`/customer-profiles/${id}`);
  },

  async createCustomerProfile(payload) {
    return request('/customer-profiles', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async updateCustomerProfile(id, payload) {
    return request(`/customer-profiles/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  async addCustomerProfileInteraction(id, payload) {
    return request(`/customer-profiles/${id}/interactions`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async deleteCustomerProfile(id) {
    return request(`/customer-profiles/${id}`, { method: 'DELETE' });
  },

  async syncAllCustomerProfiles() {
    return request('/customer-profiles/sync-all', { method: 'POST' });
  },

  // Business Connections (Master AI Agent & Directory)
  async parseBusinessConnectionAI(rawText) {
    return request('/business-connections/parse-ai', {
      method: 'POST',
      body: JSON.stringify({ raw_text: rawText })
    });
  },

  async getBusinessConnections(params = {}) {
    const query = new URLSearchParams(params).toString();
    return request(`/business-connections${query ? `?${query}` : ''}`);
  },

  async createBusinessConnection(payload) {
    return request('/business-connections', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async updateBusinessConnection(id, payload) {
    return request(`/business-connections/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  async deleteBusinessConnection(id) {
    return request(`/business-connections/${id}`, { method: 'DELETE' });
  },

  async addBusinessConnectionNote(id, noteData) {
    return request(`/business-connections/${id}/notes`, {
      method: 'POST',
      body: JSON.stringify(noteData)
    });
  },

  // Centralized Master AI Processing Agent
  async processMasterAiInput(payload) {
    return request('/ai/master-agent', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async upsertMasterAiRecord(recordData) {
    return request('/ai/upsert-record', {
      method: 'POST',
      body: JSON.stringify(recordData)
    });
  },

  // AI Production Measurement Calculation Agent
  async calculateAiMeasurement(payload) {
    return request('/ai/calculate-measurement', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  // ERP-Core Orchestrator Autonomous Agent
  async sendOrchestratorPrompt(payload) {
    return request('/ai/orchestrator', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async confirmOrchestratorAction(payload) {
    return request('/ai/orchestrator/confirm', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  // ── Task Management Module (TaskOPad) Endpoints ──
  async getTasks(params = {}) {
    const queryParams = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') queryParams.append(k, v);
    });
    const qs = queryParams.toString() ? `?${queryParams.toString()}` : '';
    return request(`/tasks${qs}`);
  },

  async getTaskById(id) {
    return request(`/tasks/${id}`);
  },

  async createTask(taskData) {
    return request('/tasks', {
      method: 'POST',
      body: JSON.stringify(taskData)
    });
  },

  async updateTask(id, taskData) {
    return request(`/tasks/${id}`, {
      method: 'PUT',
      body: JSON.stringify(taskData)
    });
  },

  async deleteTask(id) {
    return request(`/tasks/${id}`, {
      method: 'DELETE'
    });
  },

  async startTaskTimer(id, userId) {
    return request(`/tasks/${id}/timer/start`, {
      method: 'POST',
      body: JSON.stringify({ userId })
    });
  },

  async stopTaskTimer(id, payload = {}) {
    return request(`/tasks/${id}/timer/stop`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async addTaskTimeLog(id, logData) {
    return request(`/tasks/${id}/timelogs`, {
      method: 'POST',
      body: JSON.stringify(logData)
    });
  },

  async addTaskChecklistItem(id, itemData) {
    return request(`/tasks/${id}/checklist`, {
      method: 'POST',
      body: JSON.stringify(itemData)
    });
  },

  async toggleTaskChecklistItem(id, itemId, completed) {
    return request(`/tasks/${id}/checklist/${itemId}`, {
      method: 'PUT',
      body: JSON.stringify({ completed })
    });
  },

  async deleteTaskChecklistItem(id, itemId) {
    return request(`/tasks/${id}/checklist/${itemId}`, {
      method: 'DELETE'
    });
  },

  async addTaskComment(id, commentData) {
    return request(`/tasks/${id}/comments`, {
      method: 'POST',
      body: JSON.stringify(commentData)
    });
  },

  async editTaskComment(id, commentId, commentData) {
    return request(`/tasks/${id}/comments/${commentId}`, {
      method: 'PUT',
      body: JSON.stringify(commentData)
    });
  },

  async deleteTaskComment(id, commentId) {
    return request(`/tasks/${id}/comments/${commentId}`, {
      method: 'DELETE'
    });
  },

  async uploadTaskAttachment(file) {
    return this.uploadImage(file, 'tasks/attachments');
  },

  async addTaskAttachment(id, attachmentData) {
    return request(`/tasks/${id}/attachments`, {
      method: 'POST',
      body: JSON.stringify(attachmentData)
    });
  },

  async deleteTaskAttachment(id, attachmentId) {
    return request(`/tasks/${id}/attachments/${attachmentId}`, {
      method: 'DELETE'
    });
  },


  // ─── Signed Documents (Challan & Invoice) Verification & Approval ───
  async uploadSignedDocumentImage(file, docType = 'challan') {
    const folder = `signed_documents/${docType}s`;
    return this.uploadImage(file, folder);
  },

  async uploadSignedDocument({ docType, docId, images }) {
    return request('/signed-documents/upload', {
      method: 'POST',
      body: JSON.stringify({ docType, docId, images })
    });
  },

  async getSignedDocumentApprovals(params = {}) {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.docType) qs.set('docType', params.docType);
    if (params.search) qs.set('search', params.search);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/signed-documents/approvals${query}`);
  },

  async updateSignedDocumentApproval(docType, id, { action, rejectionReason = '' }) {
    return request(`/signed-documents/${docType}/${id}/approval`, {
      method: 'PATCH',
      body: JSON.stringify({ action, rejectionReason })
    });
  },

  async bulkUpdateSignedDocumentApprovals({ items, action, rejectionReason = '' }) {
    return request('/signed-documents/bulk-approval', {
      method: 'PATCH',
      body: JSON.stringify({ items, action, rejectionReason })
    });
  },

  async resolveSignedDocument(docType, id) {
    return request(`/signed-documents/resolve/${encodeURIComponent(docType)}/${encodeURIComponent(id)}`);
  },



  // ── Client Details & Accounts Management ──
  async getClients(params = {}) {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.companyCode) qs.set('companyCode', params.companyCode);
    if (params.status) qs.set('status', params.status);
    if (params.page) qs.set('page', params.page);
    if (params.limit) qs.set('limit', params.limit);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/clients${query}`);
  },

  async getMyClientProfile() {
    return request('/clients/me');
  },

  async getClientById(id) {
    return request(`/clients/${id}`);
  },

  async createClient(data) {
    return request('/clients', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  async updateClient(id, data) {
    return request(`/clients/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },

  async deleteClient(id) {
    return request(`/clients/${id}`, {
      method: 'DELETE'
    });
  },

  async uploadClientImage(file) {
    return this.uploadImage(file, 'clients/avatars');
  },

  async clientLogin({ mobile, password }) {
    const res = await request('/clients/login', {
      method: 'POST',
      body: JSON.stringify({ mobile, password }),
    });
    if (res && res.success) {
      const token = res.tokens?.access?.token || res.token;
      if (token) {
        setInMemoryToken(token);
      }
      localStorage.removeItem('elite_auth_token');
      localStorage.removeItem('token');
      localStorage.removeItem('elite_refresh_token');
      const user = res.user || { ...res.client, role: 'Client', isClient: true };
      localStorage.setItem('elite_user', JSON.stringify(user));
      localStorage.setItem('elite_is_client', 'true');
      localStorage.setItem('elite_client_data', JSON.stringify(res.client || user));
    }
    return res;
  },

  async updateClientProfile(id, data) {
    const res = await request(`/clients/profile/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
    if (res && res.success && res.data) {
      const existingUser = this.getCurrentUser() || {};
      const updatedUser = { ...existingUser, ...res.data, role: 'Client', isClient: true };
      localStorage.setItem('elite_user', JSON.stringify(updatedUser));
      localStorage.setItem('elite_client_data', JSON.stringify(res.data));
    }
    return res;
  },

  isClientUser() {
    try {
      const user = this.getCurrentUser();
      return !!(user?.isClient || user?.role === 'Client' || localStorage.getItem('elite_is_client') === 'true');
    } catch (e) {
      return false;
    }
  },

  getClientData() {
    try {
      const raw = localStorage.getItem('elite_client_data');
      return raw ? JSON.parse(raw) : this.getCurrentUser();
    } catch (e) {
      return this.getCurrentUser();
    }
  },

  // ─── DESIGNER MODULE & TASKS ──────────────────────────────────────────────
  async getDesignerTasks(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '' && v !== 'All') {
        query.append(k, v);
      }
    });
    const qs = query.toString();
    return request(`/designer-tasks${qs ? `?${qs}` : ''}`);
  },

  async getDesignerTask(id) {
    return request(`/designer-tasks/${id}`);
  },

  async getNextDesignerNumbers() {
    return request('/designer-tasks/next-numbers');
  },

  async createDesignerTask(data) {
    return request('/designer-tasks', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  async updateDesignerTask(id, data) {
    return request(`/designer-tasks/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },

  async addDesignerTaskComment(id, commentData) {
    return request(`/designer-tasks/${id}/comments`, {
      method: 'POST',
      body: JSON.stringify(commentData)
    });
  },

  async updateDesignerTaskStage(id, stageData) {
    return request(`/designer-tasks/${id}/stage`, {
      method: 'PUT',
      body: JSON.stringify(stageData)
    });
  },

  async deleteDesignerTask(id) {
    return request(`/designer-tasks/${id}`, {
      method: 'DELETE'
    });
  },

  async getDesignerStats(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '' && v !== 'All') {
        query.append(k, v);
      }
    });
    const qs = query.toString();
    return request(`/designer-tasks/stats${qs ? `?${qs}` : ''}`);
  },

  async globalSearch(q, companyId) {
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (companyId) qs.set('companyId', companyId);
    return request(`/search/global?${qs.toString()}`);
  },

  async triggerAsyncExport(type, params = {}) {
    return request('/jobs/export', {
      method: 'POST',
      body: JSON.stringify({ type, params })
    });
  },

  async getJobStatus(jobId) {
    return request(`/jobs/${jobId}`);
  },

  // ── Universal Change Review & Approvals ──
  async getChangeApprovals(params = {}) {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.module) qs.set('module', params.module);
    if (params.companyEntity) qs.set('companyEntity', params.companyEntity);
    if (params.search) qs.set('search', params.search);
    if (params.page) qs.set('page', params.page);
    if (params.limit) qs.set('limit', params.limit);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/change-approvals${query}`);
  },

  async getChangeApprovalStats(params = {}) {
    const qs = new URLSearchParams();
    if (params?.companyEntity) qs.set('companyEntity', params.companyEntity);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/change-approvals/stats${query}`);
  },

  async approveChangeRequest(id, notes = '') {
    return request(`/change-approvals/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ notes })
    });
  },

  async rejectChangeRequest(id, reason = '') {
    return request(`/change-approvals/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
  },

  async bulkApproveChangeRequests(ids, notes = '') {
    return request('/change-approvals/bulk-approve', {
      method: 'POST',
      body: JSON.stringify({ ids, notes })
    });
  },

  async bulkRejectChangeRequests(ids, reason = '') {
    return request('/change-approvals/bulk-reject', {
      method: 'POST',
      body: JSON.stringify({ ids, reason })
    });
  },

  async getChangeApprovalSettings(params = {}) {
    const qs = new URLSearchParams();
    if (params?.companyEntity) qs.set('companyEntity', params.companyEntity);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/change-approvals/settings${query}`);
  },

  async updateChangeApprovalSettings(settings) {
    return request('/change-approvals/settings', {
      method: 'PATCH',
      body: JSON.stringify(settings)
    });
  },

  async getUserDataEntries(params = {}) {
    const qs = new URLSearchParams();
    if (params.user) qs.set('user', params.user);
    if (params.module) qs.set('module', params.module);
    if (params.company) qs.set('company', params.company);
    if (params.department) qs.set('department', params.department);
    if (params.startDate) qs.set('startDate', params.startDate);
    if (params.endDate) qs.set('endDate', params.endDate);
    if (params.search) qs.set('search', params.search);
    if (params.page) qs.set('page', params.page);
    if (params.limit) qs.set('limit', params.limit);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/change-approvals/user-entries${query}`);
  },

  async getEntryUsersList() {
    return request('/change-approvals/entry-users');
  },

  // --- Document & Invoice Design Studio Engine ---
  async getDocumentTemplates(documentType) {
    const query = documentType ? `?documentType=${documentType}` : '';
    return request(`/document-templates${query}`);
  },

  async getRecentRecords(documentType) {
    const query = documentType ? `?documentType=${documentType}` : '';
    return request(`/document-templates/recent-records${query}`);
  },

  async getPrintLogs(documentType) {
    const query = documentType ? `?documentType=${documentType}` : '';
    return request(`/document-templates/print-logs${query}`);
  },

  async getDocumentTemplateById(id) {
    return request(`/document-templates/${id}`);
  },

  async createDocumentTemplate(data) {
    return request('/document-templates', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateDocumentTemplate(id, data) {
    return request(`/document-templates/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteDocumentTemplate(id) {
    return request(`/document-templates/${id}`, {
      method: 'DELETE',
    });
  },

  async setDefaultDocumentTemplate(id) {
    return request(`/document-templates/${id}/set-default`, {
      method: 'POST',
    });
  },

  async generateTemplatePdf(payload) {
    const baseUrl = getBaseUrl();
    const response = await authFetch(`${baseUrl}/document-templates/generate-pdf`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw new Error('Failed to generate template PDF');
    }
    const blob = await response.blob();
    return { data: blob };
  },

  async generateBatchPdf(payload) {
    const baseUrl = getBaseUrl();
    const response = await authFetch(`${baseUrl}/document-templates/batch-print-pdf`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw new Error('Failed to generate batch PDF booklet');
    }
    const blob = await response.blob();
    return { data: blob };
  },

  // ==========================================
  // LEDGER RECONCILIATION & GROK AI FORENSIC AUDIT
  // ==========================================
  async getReconciliationParties({ partyType = 'customer', search = '', companyEntity = '' } = {}) {
    const params = new URLSearchParams();
    if (partyType) params.append('partyType', partyType);
    if (search) params.append('search', search);
    if (companyEntity) params.append('companyEntity', companyEntity);
    return request(`/ledger-reconciliation/parties?${params.toString()}`);
  },

  async getErpLedger({ partyType = 'customer', partyName = '', partyId = '', startDate = '', endDate = '', companyEntity = '' } = {}) {
    const params = new URLSearchParams();
    if (partyType) params.append('partyType', partyType);
    if (partyName) params.append('partyName', partyName);
    if (partyId) params.append('partyId', partyId);
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    if (companyEntity) params.append('companyEntity', companyEntity);
    return request(`/ledger-reconciliation/erp-ledger?${params.toString()}`);
  },

  async parseReconciliationStatement({ rawText = '', imageBase64 = '', partyType = 'customer', partyName = '' }) {
    return request('/ledger-reconciliation/parse-statement', {
      method: 'POST',
      body: JSON.stringify({ rawText, imageBase64, partyType, partyName })
    });
  },

  async runReconciliationMatching(payload) {
    return request('/ledger-reconciliation/reconcile', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async reconcileDirectFiles(payload) {
    return request('/ledger-reconciliation/reconcile-direct', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async runGrokForensicAudit(payload) {
    return request('/ledger-reconciliation/ai-audit', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async draftSettlementNotice(payload) {
    return request('/ledger-reconciliation/draft-settlement-notice', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async sendGrokCopilotMessage({ query, conversationHistory = [], erpContext = {} }) {
    return request('/ledger-reconciliation/copilot-chat', {
      method: 'POST',
      body: JSON.stringify({ query, conversationHistory, erpContext })
    });
  },

  async saveReconciliationSession(sessionData) {
    return request('/ledger-reconciliation/save-session', {
      method: 'POST',
      body: JSON.stringify(sessionData)
    });
  },

  async getReconciliationHistory() {
    return request('/ledger-reconciliation/sessions-history');
  },

  // ── Multi-Company Job Challan Endpoints ──
  async getJobChallans(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.append(k, v);
    });
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/job-challans${query}`);
  },

  async getNextJobChallanNumber(companyEntity) {
    return request(`/job-challans/next-number?companyEntity=${encodeURIComponent(companyEntity || 'stitching')}`);
  },

  async lookupJobChallanDesign(query) {
    return request(`/job-challans/design-lookup?q=${encodeURIComponent(query || '')}`);
  },

  async createJobChallan(payload) {
    return request('/job-challans', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async updateJobChallan(id, payload) {
    return request(`/job-challans/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  async updateJobChallanStatus(id, status) {
    return request(`/job-challans/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
  },

  async deleteJobChallan(id) {
    return request(`/job-challans/${id}`, {
      method: 'DELETE'
    });
  },

  async downloadJobChallanPdf(id, challanNo = 'JobChallan') {
    const baseUrl = getBaseUrl();
    const url = `${baseUrl}/job-challans/${id}/pdf`;
    const resp = await authFetch(url);
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(errText || `Failed to generate PDF (HTTP ${resp.status})`);
    }
    const blob = await resp.blob();
    const fileName = `${String(challanNo || 'JobChallan').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    downloadOrPreviewPdf(blob, fileName, { title: `Job Challan - ${challanNo || ''}` });
    return { success: true };
  },

  // ── Balance Sheet & P&L Module (Company-Isolated) ──
  async getBalanceSheet({ companyEntity, fy, asOnDate } = {}) {
    const qs = new URLSearchParams();
    if (companyEntity) qs.append('companyEntity', companyEntity);
    if (fy) qs.append('fy', fy);
    if (asOnDate) qs.append('asOnDate', asOnDate);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/balance-sheet${query}`);
  },

  async saveBalanceSheetConfig(payload) {
    return request('/balance-sheet/config', {
      method: 'PUT',
      body: JSON.stringify(payload || {})
    });
  },

  async downloadBalanceSheetPdf({ companyEntity, fy, asOnDate, companyCode } = {}) {
    const qs = new URLSearchParams();
    if (companyEntity) qs.append('companyEntity', companyEntity);
    if (fy) qs.append('fy', fy);
    if (asOnDate) qs.append('asOnDate', asOnDate);
    const baseUrl = getBaseUrl();
    const url = `${baseUrl}/balance-sheet/pdf?${qs.toString()}`;
    const resp = await authFetch(url);
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(errText || `Failed to generate Balance Sheet PDF (HTTP ${resp.status})`);
    }
    const blob = await resp.blob();
    const safeCode = String(companyCode || 'Company').replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeFy = String(fy || 'FY').replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = `BalanceSheet_${safeCode}_FY_${safeFy}.pdf`;
    downloadOrPreviewPdf(blob, fileName, { title: `Balance Sheet — ${safeCode} (FY ${fy || ''})` });
    return { success: true };
  },

  // ── Employee Onboarding & Positions Module ──
  async getPositions(includeInactive = false) {
    const qs = includeInactive ? '?includeInactive=true' : '';
    return request(`/positions${qs}`);
  },

  async createPosition(payload) {
    return request('/positions', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    });
  },

  async updatePosition(id, payload) {
    return request(`/positions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload || {}),
    });
  },

  async deletePosition(id) {
    return request(`/positions/${id}`, { method: 'DELETE' });
  },

  async getEmployees(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.append(k, String(v));
    });
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/employees${query}`);
  },

  async getEmployee(id) {
    return request(`/employees/${id}`);
  },

  async createEmployee(payload) {
    return request('/employees', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    });
  },

  async updateEmployee(id, payload) {
    return request(`/employees/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload || {}),
    });
  },

  async reviewEmployeeOnboarding(id, action, reviewNote = '') {
    return request(`/employees/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ action, reviewNote }),
    });
  },

  async deleteEmployee(id) {
    return request(`/employees/${id}`, { method: 'DELETE' });
  },

  async syncExistingUsersToEmployees() {
    return request('/employees/sync-users', { method: 'POST', body: '{}' });
  },

  async getMyEmployeeOnboarding() {
    return request('/employees/me');
  },

  async saveMyEmployeeOnboarding(payload) {
    return request('/employees/me', {
      method: 'PUT',
      body: JSON.stringify(payload || {}),
    });
  },

  async submitMyEmployeeOnboarding(payload) {
    return request('/employees/me/submit', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    });
  },

  async changeMyEmployeePin(currentPin, newPin) {
    return request('/employees/me/change-pin', {
      method: 'POST',
      body: JSON.stringify({ currentPin, newPin }),
    });
  },

  async uploadEmployeeAsset(file, employeeCode = 'staff') {
    const cleanCode = String(employeeCode || 'staff').replace(/[^a-zA-Z0-9_-]/g, '_');
    return this.uploadImage(file, `employees/${cleanCode}`);
  },

  async lookupIfscDetails(ifscCode) {
    const clean = String(ifscCode || '').trim().toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(clean)) return null;
    try {
      const res = await fetch(`https://ifsc.razorpay.com/${clean}`);
      if (!res.ok) return null;
      const data = await res.json();
      return {
        bankName: data.BANK || '',
        branchName: data.BRANCH || '',
      };
    } catch {
      return null;
    }
  },
};
