const mongoose = require('mongoose');
const { ChatRoom, ChatMessage, user: User } = require('../db/models');
const { syncCommunicationGroups } = require('../utils/syncCommunicationGroups');
const { publishActivity } = require('../utils/activityEvent');
const { sanitizeChatMessage, validateAttachment } = require('../utils/sanitizeChat');
const { decodeUnicodeFileName } = require('../utils/unicodeFileHelper');
const webPushService = require('../services/webPush.service');
const { dispatchChatMessage } = require('./chatController');

const getMemberIdString = (m) => {
  if (!m) return '';
  if (typeof m === 'object') {
    if (m._id) return String(m._id);
    return m.toString ? m.toString() : String(m);
  }
  return String(m);
};

const isRoomGroupAdmin = (req, room, userId) => {
  const isSuperOrAdmin = Boolean(
    req?.user &&
    (req.user.role === 'admin' ||
      req.user.role === 'super_admin' ||
      req.user.isAdmin === true ||
      req.user.isMainAdmin === true)
  );
  if (isSuperOrAdmin) return true;
  if (!room || !userId) return false;
  const uid = String(userId);
  if (room.createdBy && String(room.createdBy) === uid) return true;
  return Array.isArray(room.groupAdmins) && room.groupAdmins.some((id) => String(id?._id || id) === uid);
};

// High-performance in-memory cache for getGroups with 15s TTL
const groupsCache = new Map();
const invalidateGroupsCache = () => { groupsCache.clear(); };

// High-performance in-memory cache for group messages with 8s TTL
const groupMessagesCache = new Map();
const invalidateGroupMessagesCache = (groupId) => {
  if (groupId) {
    const prefix = `${String(groupId)}_`;
    for (const key of groupMessagesCache.keys()) {
      if (key === String(groupId) || key.startsWith(prefix)) {
        groupMessagesCache.delete(key);
      }
    }
  } else {
    groupMessagesCache.clear();
  }
};

/**
 * Get all communication groups accessible to the user
 */
const getGroups = async (req, res) => {
  try {
    const rawUserId = req.user ? req.user._id : (req.headers['x-user-id'] || req.query.userId || req.body?.userId);
    let currentUser = null;

    if (rawUserId && mongoose.Types.ObjectId.isValid(rawUserId)) {
      currentUser = await User.findById(rawUserId);
    }

    const currentUserId = currentUser ? currentUser._id : (rawUserId && mongoose.Types.ObjectId.isValid(rawUserId) ? new mongoose.Types.ObjectId(rawUserId) : null);
    const currentUserIdStr = currentUserId ? String(currentUserId) : (rawUserId ? String(rawUserId) : null);

    const isClient = req.user && (req.user.isClient || req.user.role === 'Client');
    const requesterEmail = (req.user?.email || currentUser?.email || '').toLowerCase();
    const isMainOrMasterAdmin = Boolean(
      req.user?.isMainAdmin === true ||
      currentUser?.isMainAdmin === true ||
      req.user?.role === 'super_admin' ||
      req.user?.role === 'main_admin' ||
      requesterEmail === 'harshitsidapara2468@gmail.com'
    );
    const isSuperOrAdmin = Boolean(
      isMainOrMasterAdmin ||
      (req.user && (req.user.role === 'admin' || req.user.isAdmin === true || req.headers['x-is-admin'] === 'true'))
    );
    const isCompanyAdmin = isSuperOrAdmin && !isMainOrMasterAdmin;
    const allowedCompanies = Array.isArray(req.user?.allowedCompanies) && req.user.allowedCompanies.length > 0
      ? req.user.allowedCompanies
      : (Array.isArray(currentUser?.allowedCompanies) ? currentUser.allowedCompanies : []);

    const scopeSig = isMainOrMasterAdmin ? 'main_admin' : isCompanyAdmin ? `cadm_${allowedCompanies.join(',')}` : isClient ? 'client' : 'staff';
    const cacheKey = `${rawUserId || 'anon'}_${scopeSig}`;
    const cachedEntry = groupsCache.get(cacheKey);
    if (cachedEntry && (Date.now() - cachedEntry.time < 15000)) {
      return res.json({ success: true, data: cachedEntry.data, cached: true });
    }
    let query;

    if (isClient) {
      // Multi-tenancy guard: External Clients ONLY see channels where they are an explicit member
      query = {
        isArchived: { $ne: true },
        members: currentUserId,
        isInternalOnly: { $ne: true }
      };
    } else if (isMainOrMasterAdmin) {
      // Main / Master Administrators oversee all company group channels, and their own direct rooms
      if (currentUserId || currentUserIdStr) {
        const userMemberFilter = { $in: [currentUserId, currentUserIdStr].filter(Boolean) };
        query = {
          isArchived: { $ne: true },
          $or: [
            { type: { $ne: 'direct' } },
            { members: userMemberFilter }
          ]
        };
      } else {
        query = {
          isArchived: { $ne: true },
          type: { $ne: 'direct' }
        };
      }
    } else if (isCompanyAdmin) {
      // C-003: Company Admins only see groups they belong to OR groups explicitly scoped to their allowedCompanies
      const userMemberFilter = { $in: [currentUserId, currentUserIdStr].filter(Boolean) };
      const companyRegexes = allowedCompanies.map(c => new RegExp(`^${String(c).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'));
      query = {
        isArchived: { $ne: true },
        $or: [
          { members: userMemberFilter },
          ...(companyRegexes.length > 0 ? [{ companyEntity: { $in: companyRegexes }, type: { $ne: 'direct' } }] : [])
        ]
      };
    } else if (currentUserId || currentUserIdStr) {
      // Standard staff members ONLY see groups and chats where they are an explicit member
      const userMemberFilter = { $in: [currentUserId, currentUserIdStr].filter(Boolean) };
      query = {
        isArchived: { $ne: true },
        members: userMemberFilter
      };
    } else {
      // If user identity is missing, do NOT expose any communication channels
      query = {
        isArchived: { $ne: true },
        _id: null
      };
    }

    let rooms = await ChatRoom.find(query)
      .populate('members', 'name username email avatarUrl')
      .sort({ updatedAt: -1 })
      .lean();

    if (rooms.length === 0) {
      await syncCommunicationGroups();
      rooms = await ChatRoom.find(query)
        .populate('members', 'name username email avatarUrl')
        .sort({ updatedAt: -1 })
        .lean();
    }

    // Fetch unread count & latest message snippet for each room using fast parallel indexed queries
    const roomIds = rooms.map((r) => r._id);
    const lastMsgMap = {};
    const unreadMap = {};

    if (roomIds.length > 0) {
      const targetUserId = currentUser ? currentUser._id : (rawUserId && mongoose.Types.ObjectId.isValid(rawUserId) ? rawUserId : null);
      const targetUserObjId = targetUserId && mongoose.Types.ObjectId.isValid(targetUserId)
        ? (typeof targetUserId === 'object' ? targetUserId : new mongoose.Types.ObjectId(targetUserId))
        : null;

      // Batch point lookups for latest message (parallel single-doc indexed finds, no per-room populate) + 1 batched sender lookup + 1 batched unread aggregation
      const lastMsgsRaw = await Promise.all(
        rooms.map((r) =>
          ChatMessage.findOne({ roomId: r._id })
            .sort({ _id: -1 })
            .select('_id roomId content type senderId senderName msgType priority createdAt isDeleted attachment readBy')
            .maxTimeMS(1200)
            .lean()
            .catch(() => null)
        )
      );

      const senderIdsToResolve = [];
      const unreadNeededRoomIds = [];
      const targetIdStr = String(targetUserObjId || '');

      rooms.forEach((r, idx) => {
        const lastMsg = lastMsgsRaw[idx];
        const rIdStr = String(r._id);
        if (!lastMsg) {
          if (r.lastMessage) lastMsgMap[rIdStr] = r.lastMessage;
          unreadMap[rIdStr] = 0;
          return;
        }
        if (lastMsg.isDeleted) {
          lastMsg.content = 'This message was deleted';
          lastMsg.attachment = null;
        }
        if (lastMsg.senderId && typeof lastMsg.senderId !== 'object') {
          senderIdsToResolve.push(lastMsg.senderId);
        }
        lastMsgMap[rIdStr] = lastMsg;

        const senderIdStr = String(lastMsg.senderId?._id || lastMsg.senderId || '');
        const hasReadLastMsg = !targetUserObjId || senderIdStr === targetIdStr || (Array.isArray(lastMsg.readBy) && lastMsg.readBy.some((id) => String(id) === targetIdStr));
        if (hasReadLastMsg) {
          unreadMap[rIdStr] = 0;
        } else {
          unreadNeededRoomIds.push(r._id);
        }
      });

      const [resolvedSenders, unreadAgg] = await Promise.all([
        senderIdsToResolve.length > 0
          ? User.find({ _id: { $in: senderIdsToResolve } }).select('_id name username email avatarUrl').maxTimeMS(1200).lean().catch(() => [])
          : Promise.resolve([]),
        unreadNeededRoomIds.length > 0 && targetUserObjId
          ? ChatMessage.aggregate([
              {
                $match: {
                  roomId: { $in: unreadNeededRoomIds },
                  senderId: { $ne: targetUserObjId },
                  readBy: { $ne: targetUserObjId },
                  isDeleted: { $ne: true }
                }
              },
              { $group: { _id: '$roomId', count: { $sum: 1 } } }
            ]).option({ maxTimeMS: 1500 }).catch(() => [])
          : Promise.resolve([])
      ]);

      const senderMap = new Map();
      resolvedSenders.forEach((u) => {
        let senderAvatar = u.avatarUrl;
        if (senderAvatar && typeof senderAvatar === 'string' && (senderAvatar.length > 2048 || senderAvatar.startsWith('data:'))) {
          senderAvatar = '';
        }
        senderMap.set(String(u._id), { ...u, avatarUrl: senderAvatar });
      });

      Object.values(lastMsgMap).forEach((m) => {
        if (m && m.senderId && typeof m.senderId !== 'object') {
          const resolved = senderMap.get(String(m.senderId));
          if (resolved) m.senderId = resolved;
        }
      });

      unreadNeededRoomIds.forEach((id) => {
        unreadMap[String(id)] = 0;
      });
      unreadAgg.forEach((row) => {
        unreadMap[String(row._id)] = row.count || 0;
      });
    }

    const roomsWithMeta = rooms.map((room) => {
      let safeAvatar = room.avatarUrl;
      if (safeAvatar && typeof safeAvatar === 'string' && safeAvatar.length > 2048 && safeAvatar.startsWith('data:')) {
        safeAvatar = ''; // Strip massive 8-10MB base64 data URIs that freeze mobile network transfers
      }

      const safeMembers = Array.isArray(room.members) ? room.members.map(m => {
        if (!m || typeof m !== 'object') return m;
        let memberAvatar = m.avatarUrl;
        if (memberAvatar && typeof memberAvatar === 'string' && memberAvatar.length > 2048 && memberAvatar.startsWith('data:')) {
          memberAvatar = '';
        }
        return { ...m, avatarUrl: memberAvatar };
      }) : room.members;

      return {
        ...room,
        avatarUrl: safeAvatar,
        members: safeMembers,
        lastMessage: lastMsgMap[String(room._id)] || null,
        unreadCount: unreadMap[String(room._id)] || 0
      };
    });

    // WhatsApp-Style Recency Sort:
    // Sort all rooms by the timestamp of their latest message, or fall back to room.updatedAt / createdAt
    roomsWithMeta.sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      const timeA = new Date(a.lastMessage?.createdAt || a.updatedAt || a.createdAt || 0).getTime();
      const timeB = new Date(b.lastMessage?.createdAt || b.updatedAt || b.createdAt || 0).getTime();
      return timeB - timeA;
    });

    groupsCache.set(cacheKey, { time: Date.now(), data: roomsWithMeta });
    res.json({ success: true, data: roomsWithMeta });
  } catch (error) {
    console.error('Error fetching communication groups:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch communication groups', error: error.message });
  }
};

/**
 * Get messages for a specific group with pagination & type filter
 */
const getGroupMessages = async (req, res) => {
  try {
    const { groupId } = req.params;
    if (!groupId || !mongoose.Types.ObjectId.isValid(groupId)) {
      return res.status(400).json({ success: false, message: 'Invalid or missing Group ID' });
    }

    const { page = 1, limit = 50, msgType, beforeSeq, before, afterSeq, after } = req.query;

    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100);
    const skip = (beforeSeq || before || afterSeq || after) ? 0 : (pageNum - 1) * limitNum;

    const room = await ChatRoom.findById(groupId).select('_id type isPrivate permissionScope members');
    if (!room) {
      return res.status(404).json({ success: false, message: 'Group not found' });
    }

    const rawReqUserId = req.user ? req.user._id : (req.headers['x-user-id'] || req.query.userId || req.body?.userId);
    const reqUserIdStr = rawReqUserId ? String(rawReqUserId) : '';

    if (reqUserIdStr) {
      const isMember = room.members && room.members.some((m) => {
        if (!m) return false;
        const memberIdStr = getMemberIdString(m);
        return memberIdStr === reqUserIdStr || String(m) === reqUserIdStr;
      });

      const userRole = (req.user?.role || req.headers['x-user-role'] || '').toLowerCase();
      const isSuperOrAdmin = Boolean(
        (req.user && (
          req.user.role === 'admin' ||
          req.user.role === 'super_admin' ||
          req.user.isAdmin === true ||
          req.user.isMainAdmin === true
        )) ||
        userRole === 'admin' ||
        userRole === 'super_admin' ||
        req.headers['x-operator-override'] === 'true' ||
        req.headers['x-is-admin'] === 'true'
      );

      const isDirectRoom = room.type === 'direct' || room.permissionScope === 'direct_msg';
      if (!isMember) {
        if (isDirectRoom) {
          // Strictly prevent non-members from viewing private 1-on-1 direct rooms, even if admin!
          return res.status(403).json({ success: false, message: 'Access denied to direct message conversation' });
        }
        if (room.isPrivate && !isSuperOrAdmin) {
          return res.status(403).json({ success: false, message: 'Access denied: You are not a member of this private group' });
        }
      }
    }


    const reqUserObjId = rawReqUserId && mongoose.Types.ObjectId.isValid(rawReqUserId) ? new mongoose.Types.ObjectId(rawReqUserId) : null;
    const reqUserMembers = [reqUserObjId, rawReqUserId ? String(rawReqUserId) : null].filter(Boolean);

    const roomObjId = mongoose.Types.ObjectId.isValid(groupId) ? new mongoose.Types.ObjectId(groupId) : groupId;
    const query = { roomId: roomObjId };
    if (reqUserMembers.length > 0) {
      query.deletedFor = { $nin: reqUserMembers };
    }

    // Cursor-based pagination filtering (older messages: before / beforeSeq; newer messages: after / afterSeq)
    if (before && mongoose.Types.ObjectId.isValid(before)) {
      query._id = { $lt: new mongoose.Types.ObjectId(before) };
    } else if (beforeSeq) {
      query.roomSeq = { $lt: parseInt(beforeSeq, 10) };
    } else if (after && mongoose.Types.ObjectId.isValid(after)) {
      query._id = { $gt: new mongoose.Types.ObjectId(after) };
    } else if (afterSeq) {
      query.roomSeq = { $gt: parseInt(afterSeq, 10) };
    }

    if (msgType === 'human') {
      query.$or = [{ msgType: 'human' }, { msgType: { $exists: false } }, { msgType: null }, { msgType: '' }];
    } else if (msgType === 'system_activity') {
      query.msgType = 'system_activity';
    }

    // Filter by search query if provided (supports ?search=, ?q=, or ?query=)
    const searchTerm = (req.query.search || req.query.q || req.query.query || '').trim();
    if (searchTerm) {
      query.isDeleted = { $ne: true };
      const escaped = searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const searchCondition = [
        { content: { $regex: escaped, $options: 'i' } },
        { 'attachment.fileName': { $regex: escaped, $options: 'i' } }
      ];
      if (query.$or) {
        query.$and = [{ $or: query.$or }, { $or: searchCondition }];
        delete query.$or;
      } else {
        query.$or = searchCondition;
      }
    }

    const isDefaultFirstPage = pageNum === 1 && !searchTerm && !before && !beforeSeq && !after && !afterSeq && !msgType;

    query.isScheduled = { $ne: true };
    const messages = await ChatMessage.find(query)
      .populate({ path: 'senderId', select: 'name username email role', options: { strictPopulate: false } })
      .populate({ path: 'mentions', select: 'name username email', options: { strictPopulate: false } })
      .populate({ path: 'pinnedBy', select: 'name username email', options: { strictPopulate: false } })
      .populate({ path: 'pollMeta.options.votes', select: 'name username email', options: { strictPopulate: false } })
      .populate({
        path: 'reactions.user',
        select: 'name username email',
        options: { strictPopulate: false }
      })
      .populate({
        path: 'replyTo',
        populate: { path: 'senderId', select: 'name username email', options: { strictPopulate: false } },
        options: { strictPopulate: false }
      })
      .sort({ _id: -1 })
      .skip(skip)
      .limit(limitNum)
      .maxTimeMS(8000)
      .lean();

    // Avoid redundant countDocuments on page 1 when fewer than a full page are returned
    const total = (isDefaultFirstPage && messages.length < limitNum)
      ? messages.length
      : await ChatMessage.countDocuments(query).maxTimeMS(1500).catch(() => messages.length || limitNum);

    // Return in monotonic chronological order (ascending by timestamp and _id)
    messages.sort((a, b) => {
      const tA = new Date(a.createdAt || 0).getTime();
      const tB = new Date(b.createdAt || 0).getTime();
      if (tA !== tB) return tA - tB;
      return String(a._id).localeCompare(String(b._id));
    });

    const paginationData = {
      total: total ?? messages.length,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil((total ?? messages.length) / limitNum)
    };

    res.json({
      success: true,
      data: messages,
      pagination: paginationData
    });
  } catch (error) {
    console.error('[getGroupMessages ERROR]:', error.message, error.stack);
    res.status(500).json({ success: false, message: 'Failed to fetch messages: ' + error.message, error: error.message });
  }
};

/**
 * Vote on a poll option in a chat message
 */
const votePollMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { optionId, optionIndex } = req.body;
    const rawUserId = req.user ? req.user._id : (req.headers['x-user-id'] || req.body.userId || req.query.userId);

    if (!rawUserId || (optionId === undefined && optionIndex === undefined)) {
      return res.status(400).json({ success: false, message: 'User ID and option ID (or optionIndex) are required' });
    }

    const message = await ChatMessage.findById(messageId);
    if (!message || message.type !== 'poll' || !message.pollMeta) {
      return res.status(404).json({ success: false, message: 'Poll message not found' });
    }

    const pollRoom = await ChatRoom.findById(message.roomId).select('members type').lean();
    const isAdminUser = ['admin', 'super_admin'].includes(String(req.user?.role || '').toLowerCase());
    if (pollRoom && !isAdminUser && Array.isArray(pollRoom.members) && pollRoom.members.length > 0) {
      const isMember = pollRoom.members.some((m) => String(m?._id || m) === String(rawUserId));
      if (!isMember) {
        return res.status(403).json({ success: false, message: 'Access denied: You are not a member of this room' });
      }
    }

    if (message.pollMeta.isClosed) {
      return res.status(400).json({ success: false, message: 'This poll is closed' });
    }

    const userIdStr = String(rawUserId);
    const isMultiSelect = !!message.pollMeta.isMultiSelect;

    message.pollMeta.options.forEach((opt, idx) => {
      opt.votes = opt.votes || [];
      const userIndex = opt.votes.findIndex((v) => String(v._id || v) === userIdStr);
      const isTargetOption = (optionId !== undefined && opt.id === optionId) || (optionIndex !== undefined && Number(optionIndex) === idx) || (optionId !== undefined && String(idx) === String(optionId));
      if (isTargetOption) {
        if (userIndex > -1) {
          opt.votes.splice(userIndex, 1);
        } else {
          opt.votes.push(rawUserId);
        }
      } else if (!isMultiSelect) {
        if (userIndex > -1) {
          opt.votes.splice(userIndex, 1);
        }
      }
    });

    message.markModified('pollMeta');
    await message.save();
    invalidateGroupMessagesCache(message.roomId);

    const updatedMessage = await ChatMessage.findById(messageId)
      .populate('senderId', 'name username email role')
      .populate('pollMeta.options.votes', 'name username email');

    const io = req.app.get('io') || req.app.get('socketio') || global.io;
    if (io) {
      io.to(String(message.roomId)).emit('poll-updated', { messageId: message._id, pollMeta: updatedMessage.pollMeta });
    }

    res.json({ success: true, data: updatedMessage });
  } catch (error) {
    console.error('Error voting on poll:', error);
    res.status(500).json({ success: false, message: 'Failed to vote on poll', error: error.message });
  }
};

/**
 * Forward an existing message to another chat room (or multiple rooms)
 */
const forwardMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { targetRoomId, roomIds } = req.body;
    const rawSenderId = req.user ? req.user._id : (req.headers['x-user-id'] || req.body.senderId || req.body.userId);

    const targetRoomList = Array.isArray(roomIds) && roomIds.length > 0
      ? roomIds
      : (targetRoomId ? [targetRoomId] : []);

    if (targetRoomList.length === 0 || !rawSenderId) {
      return res.status(400).json({ success: false, message: 'Target room ID (or roomIds) and sender ID are required' });
    }

    const origMessage = await ChatMessage.findById(messageId)
      .select('content type attachment pollMeta activityMeta recordMentions forwardCount senderId roomId')
      .populate('senderId', 'name username')
      .lean();

    if (!origMessage) {
      return res.status(404).json({ success: false, message: 'Original message not found' });
    }

    let origRoomName = 'Channel';
    if (origMessage.roomId) {
      const origRoom = await ChatRoom.findById(origMessage.roomId).select('name').lean();
      if (origRoom) origRoomName = origRoom.name;
    }

    const senderName = origMessage.senderId
      ? (origMessage.senderId.name || origMessage.senderId.username)
      : 'Staff';

    const forwardedMessages = [];
    const io = req.app.get('io') || req.app.get('socketio') || global.io;

    await Promise.all(targetRoomList.map(async (tRoomId) => {
      if (!tRoomId || !mongoose.Types.ObjectId.isValid(tRoomId)) return;

      const updatedTargetRoom = await ChatRoom.findByIdAndUpdate(
        tRoomId,
        { $inc: { lastSeq: 1 }, updatedAt: new Date() },
        { new: true, select: 'name members lastSeq' }
      ).lean();

      const roomSeq = updatedTargetRoom?.lastSeq || 1;

      const newForwardedMsg = await ChatMessage.create({
        roomId: tRoomId,
        roomSeq,
        senderId: rawSenderId,
        content: origMessage.content,
        type: origMessage.type || 'text',
        msgType: 'human',
        attachment: origMessage.attachment || undefined,
        pollMeta: origMessage.pollMeta || undefined,
        activityMeta: origMessage.activityMeta || undefined,
        recordMentions: origMessage.recordMentions || undefined,
        forwardedFrom: {
          senderName,
          originalRoomName: origRoomName
        },
        forwardCount: (origMessage.forwardCount || 0) + 1,
        readBy: [rawSenderId],
        createdAt: new Date()
      });

      // Atomic update for lastMessage to avoid full room save
      await ChatRoom.findByIdAndUpdate(tRoomId, {
        $set: { lastMessage: newForwardedMsg._id, updatedAt: new Date() }
      });

      const populatedMsg = await ChatMessage.findById(newForwardedMsg._id)
        .populate('senderId', 'name username email role')
        .populate('readBy', 'name username email')
        .lean();

      forwardedMessages.push(populatedMsg);

      if (io && updatedTargetRoom) {
        let broadcast = io.to(String(tRoomId));
        if (Array.isArray(updatedTargetRoom.members)) {
          updatedTargetRoom.members.forEach((m) => {
            const mIdStr = getMemberIdString(m);
            if (mIdStr) broadcast = broadcast.to(`user_${mIdStr}`);
          });
        }
        broadcast.emit('receive-message', populatedMsg);
      }
      invalidateGroupMessagesCache(tRoomId);
    }));

    invalidateGroupsCache();
    const responseData = targetRoomList.length === 1 ? forwardedMessages[0] : forwardedMessages;
    return res.json({ success: true, data: responseData });
  } catch (error) {
    console.error('Error forwarding message:', error);
    res.status(500).json({ success: false, message: 'Failed to forward message', error: error.message });
  }
};

/**
 * Send a message to a communication group via HTTP POST endpoint
 */
const postGroupMessage = async (req, res) => {
  try {
    const { groupId } = req.params;
    let rawSenderId = req.user ? req.user._id : (req.headers['x-user-id'] || req.body.senderId || req.body.userId || req.query.userId);
    let resolvedSenderName = req.user?.name || req.body.senderName || null;

    if (!rawSenderId) {
      const fallbackUser = await User.findOne({ role: 'admin' }) || await User.findOne();
      if (fallbackUser) {
        rawSenderId = fallbackUser._id;
        if (!resolvedSenderName) resolvedSenderName = fallbackUser.name;
      } else {
        return res.status(400).json({ success: false, message: 'Sender ID is required' });
      }
    }

    const { content, replyTo, attachment, priority, type, activityMeta, pollMeta, recordMentions: inRecordMentions, mentionedUserIds: inMentionedUserIds, clientMsgId: inClientMsgId, viewOnce, locationMeta, contactMeta, transcript, eventMeta, callLinkMeta, isEncrypted, encryptedPayload } = req.body;
    const clientMsgId = req.headers['idempotency-key'] || req.headers['x-idempotency-key'] || inClientMsgId || null;

    const rawContent = typeof content === 'string' ? content : (content != null ? String(content) : '');
    const trimmedContent = rawContent.trim();

    if (!trimmedContent && !attachment && type !== 'poll' && type !== 'location' && type !== 'contact' && type !== 'event' && type !== 'call-link') {
      return res.status(400).json({ success: false, message: 'Message content cannot be empty' });
    }

    if (rawContent.length > 10000) {
      return res.status(400).json({
        success: false,
        message: 'Message content exceeds maximum allowable limit of 10,000 characters'
      });
    }

    // Validate replyTo: allow same-room replies OR cross-room Reply Privately when sender belongs to the source room
    let cleanReplyTo = null;
    if (replyTo) {
      if (!mongoose.Types.ObjectId.isValid(replyTo)) {
        return res.status(400).json({ success: false, message: 'Invalid replyTo message ID' });
      }
      let referencedMsg = await ChatMessage.findOne({ _id: replyTo, roomId: groupId }).lean();
      if (!referencedMsg) {
        const crossRoomMsg = await ChatMessage.findById(replyTo).lean();
        if (crossRoomMsg) {
          const srcRoom = await ChatRoom.findById(crossRoomMsg.roomId).select('members type').lean();
          const requesterRole = String(req.user?.role || '').toLowerCase();
          const isAdminUser = Boolean(req.user?.isMainAdmin || req.user?.isAdmin || ['admin', 'master_admin', 'master'].includes(requesterRole));
          const hasSourceAccess = Boolean(
            srcRoom && (
              isAdminUser ||
              srcRoom.type === 'broadcast' ||
              srcRoom.type === 'community' ||
              (Array.isArray(srcRoom.members) && srcRoom.members.some((m) => {
                const candidateId = m && typeof m === 'object' ? (m._id || m.id || m.userId || m.user) : m;
                return candidateId && String(candidateId) === String(rawSenderId);
              }))
            )
          );
          if (hasSourceAccess) {
            referencedMsg = crossRoomMsg;
          }
        }
      }
      if (!referencedMsg) {
        return res.status(400).json({ success: false, message: 'Referenced replyTo message not found in this room' });
      }
      cleanReplyTo = referencedMsg._id;
    }

    // Idempotency: Return existing message on retry or duplicate POST instead of creating duplicate DB document
    if (clientMsgId) {
      const existingMsg = await ChatMessage.findOne({ roomId: groupId, clientMsgId })
        .populate('senderId', 'name username email role')
        .populate('readBy', 'name username email')
        .populate('pollMeta.options.votes', 'name username email')
        .populate({ path: 'reactions.user', select: 'name username email' })
        .populate({ path: 'replyTo', populate: { path: 'senderId', select: 'name username email' } })
        .lean();
      if (existingMsg) {
        return res.status(200).json({ success: true, data: existingMsg, duplicate: true });
      }
    }

    // Attachment security validation & multi-language Unicode decoding
    if (attachment && typeof attachment === 'object') {
      if (attachment.fileName) attachment.fileName = decodeUnicodeFileName(attachment.fileName);
      if (attachment.originalName) attachment.originalName = decodeUnicodeFileName(attachment.originalName);
      if (attachment.name) attachment.name = decodeUnicodeFileName(attachment.name);
      const attachCheck = validateAttachment(attachment);
      if (!attachCheck.valid) {
        return res.status(400).json({ success: false, message: attachCheck.error });
      }
    }

    const targetRoom = await ChatRoom.findById(groupId);
    if (!targetRoom) {
      return res.status(404).json({ success: false, message: 'Group not found' });
    }

    const senderObjId = mongoose.Types.ObjectId.isValid(rawSenderId) ? new mongoose.Types.ObjectId(rawSenderId) : rawSenderId;
    const strSender = String(senderObjId);

    const isMember = targetRoom.members && targetRoom.members.some((m) => {
      if (!m) return false;
      const memberIdStr = getMemberIdString(m);
      return memberIdStr === strSender;
    });

    const isSuperOrAdmin = req.user && (
      req.user.role === 'admin' ||
      req.user.role === 'super_admin' ||
      req.user.isAdmin === true ||
      req.user.isMainAdmin === true
    );

    if (!isMember) {
      if (targetRoom.type === 'direct') {
        return res.status(403).json({ success: false, message: 'You are not a member of this direct conversation' });
      }
      if (targetRoom.isPrivate && !isSuperOrAdmin) {
        return res.status(403).json({ success: false, message: 'Access denied: You are not a member of this private group' });
      }
      targetRoom.members = targetRoom.members || [];
      targetRoom.members.push(senderObjId);
      await targetRoom.save();
    }

    const canBypassGroupLocks = isRoomGroupAdmin(req, targetRoom, senderObjId);
    if (targetRoom.onlyAdminsCanSend && !canBypassGroupLocks) {
      return res.status(403).json({
        success: false,
        code: 'ONLY_ADMINS_CAN_SEND',
        message: 'Only group admins can send messages in this group.'
      });
    }

    if (targetRoom.slowModeSec > 0 && !canBypassGroupLocks && targetRoom.type !== 'direct') {
      const lastMsg = await ChatMessage.findOne({
        roomId: groupId,
        senderId: senderObjId,
        isDeleted: { $ne: true },
        msgType: 'human',
      })
        .sort({ createdAt: -1 })
        .select('createdAt')
        .lean();

      if (lastMsg && lastMsg.createdAt) {
        const elapsedSec = Math.floor((Date.now() - new Date(lastMsg.createdAt).getTime()) / 1000);
        if (elapsedSec < targetRoom.slowModeSec) {
          const retryAfterSec = targetRoom.slowModeSec - elapsedSec;
          return res.status(429).json({
            success: false,
            code: 'SLOW_MODE_ACTIVE',
            retryAfterSec,
            message: `Slow mode active. Wait ${retryAfterSec}s before sending another message.`
          });
        }
      }
    }

    // Sanitize content against Stored XSS and malicious script injection (trimmed)
    const sanitizedContent = sanitizeChatMessage(trimmedContent || '').trim();

    // Parse user mentions (supports explicit mentionedUserIds, @first_name, @full_name, @username, and @all / @everyone)
    let mentions = Array.isArray(inMentionedUserIds) ? [...inMentionedUserIds] : [];
    const isMentionAll = /\b@(all|everyone)\b/i.test(sanitizedContent) || mentions.includes('ALL_MEMBERS');
    if (isMentionAll && targetRoom && Array.isArray(targetRoom.members)) {
      targetRoom.members.forEach((m) => {
        const mIdStr = String(typeof m === 'object' ? (m._id || m.id) : m);
        if (mIdStr && !mentions.includes(mIdStr)) {
          mentions.push(mIdStr);
        }
      });
      mentions = mentions.filter((id) => id !== 'ALL_MEMBERS');
    }

    if (sanitizedContent) {
      try {
        const usersInDb = await User.find({}).select('_id name username').lean();
        const mentionTokens = (sanitizedContent.match(/@([a-zA-Z0-9_.-]+)/g) || []).map(t => t.slice(1).toLowerCase());

        usersInDb.forEach((u) => {
          const uIdStr = String(u._id);
          const fullName = (u.name || '').toLowerCase().trim();
          const firstName = fullName.split(/\s+/)[0] || '';
          const username = (u.username || '').toLowerCase().trim();

          const isMatch = mentionTokens.some(token => (
            (firstName && token === firstName) ||
            (username && token === username) ||
            (fullName && token === fullName)
          )) ||
          (fullName && sanitizedContent.toLowerCase().includes(`@${fullName}`)) ||
          (firstName && new RegExp(`@${firstName}\\b`, 'i').test(sanitizedContent)) ||
          (username && new RegExp(`@${username}\\b`, 'i').test(sanitizedContent));

          if (isMatch && !mentions.includes(uIdStr)) {
            mentions.push(uIdStr);
          }
        });
      } catch (err) {
        console.warn('[postGroupMessage mention resolution error]:', err.message);
      }
      mentions = Array.from(new Set(mentions)).filter((id) => id !== 'ALL_MEMBERS');
    }

    const mentionObjectIds = mentions
      .filter((id) => id && mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    // Parse record mentions
    const recordMentions = inRecordMentions || [];
    if (!inRecordMentions && sanitizedContent) {
      const recordRegex = /@(JC|DES|INV)-([a-zA-Z0-9_-]+)/gi;
      const recordMatches = [...sanitizedContent.matchAll(recordRegex)];
      recordMatches.forEach((m) => {
        const prefix = m[1].toUpperCase();
        const refVal = m[0].replace(/^@/, '');
        const rType = prefix === 'JC' ? 'jobcard' : prefix === 'DES' ? 'design' : 'invoice';
        recordMentions.push({ recordType: rType, recordRef: refVal });
      });
    }

    const msgType = type || (attachment && attachment.fileType === 'audio' ? 'audio-voice' : 'text');

    // Monotonic room sequence increment
    const updatedRoom = await ChatRoom.findByIdAndUpdate(
      groupId,
      { $inc: { lastSeq: 1 }, updatedAt: new Date() },
      { new: true }
    );
    const roomSeq = updatedRoom?.lastSeq || 1;

    const messageContent = (sanitizedContent || '').trim() || (pollMeta ? pollMeta.question : (attachment?.fileName ? attachment.fileName : 'Message'));

    const expiresAt = updatedRoom?.disappearAfterSec > 0
      ? new Date(Date.now() + updatedRoom.disappearAfterSec * 1000)
      : null;

    const newMessage = await ChatMessage.create({
      roomId: groupId,
      senderId: senderObjId,
      senderName: resolvedSenderName,
      clientMsgId: clientMsgId || undefined,
      content: messageContent,
      replyTo: cleanReplyTo,
      type: msgType,
      msgType: 'human',
      priority: priority === 'urgent' ? 'urgent' : 'normal',
      attachment: attachment || undefined,
      pollMeta: pollMeta || undefined,
      activityMeta: activityMeta || undefined,
      recordMentions: recordMentions.length > 0 ? recordMentions : undefined,
      mentions: mentionObjectIds,
      readBy: [senderObjId],
      expiresAt,
      viewOnce: Boolean(viewOnce),
      locationMeta: locationMeta || undefined,
      contactMeta: contactMeta || undefined,
      transcript: transcript ? String(transcript).slice(0, 5000) : '',
      eventMeta: eventMeta || undefined,
      callLinkMeta: callLinkMeta || undefined,
      isEncrypted: Boolean(isEncrypted),
      encryptedPayload: encryptedPayload || undefined,
      createdAt: new Date(),
      roomSeq
    });

    const populatedMessage = await ChatMessage.findById(newMessage._id)
      .populate('senderId', 'name username email role')
      .populate('readBy', 'name username email')
      .populate({
        path: 'reactions.user',
        select: 'name username email'
      })
      .populate({
        path: 'replyTo',
        populate: { path: 'senderId', select: 'name username email' }
      })
      .populate('mentions', 'name username email');

    const io = req.app.get('io') || req.app.get('socketio') || global.io;

    // Intelligent Dispatch: Real-time WebSocket + selective background Web Push
    try {
      await dispatchChatMessage({
        io,
        roomId: groupId,
        populatedMessage,
        targetRoom,
        senderId: strSender,
        rawContent: content,
        priority: priority === 'urgent' ? 'urgent' : 'normal',
      });
    } catch (dispatchErr) {
      console.warn('[postGroupMessage dispatch warning]:', dispatchErr.message);
    }

    // Targeted notification for mentioned users
    if (mentions.length > 0 && io) {
      const recipientMentionIds = mentions
        .map(String)
        .filter(uId => uId !== strSender);

      recipientMentionIds.forEach(uId => {
        io.to(`user_${uId}`).emit('notification:mention', {
          messageId: newMessage._id,
          roomId: groupId,
          roomName: targetRoom?.name || 'Group Chat',
          sender: populatedMessage.senderId,
          content: sanitizedContent,
          timestamp: newMessage.createdAt
        });
      });

      if (recipientMentionIds.length > 0 && webPushService && typeof webPushService.sendPushToUsers === 'function') {
        const senderName = populatedMessage.senderId?.name || populatedMessage.senderId?.username || 'Team Member';
        webPushService.sendPushToUsers(recipientMentionIds, {
          title: `💬 @mentioned by ${senderName} in ${targetRoom?.name || 'Chat'}`,
          body: sanitizedContent ? (sanitizedContent.length > 80 ? sanitizedContent.slice(0, 80) + '...' : sanitizedContent) : 'You were mentioned in a message',
          icon: '/Logo.png',
          badge: '/Logo.png',
          tag: `mention-${newMessage._id}`,
          data: {
            url: '/communication',
            roomId: String(groupId),
            type: 'mention'
          }
        }, { urgency: 'high' }).catch(err => console.warn('[postGroupMessage mention push] warning:', err.message));
      }
    }

    // ERP-Core Orchestrator Autonomous Trigger
    try {
      const orchestratorController = require('./orchestrator.controller');
      orchestratorController.processChatMessage({
        room: targetRoom,
        message: newMessage,
        user: req.user,
        io
      }).catch((err) => console.warn('[postGroupMessage Orchestrator trigger error]:', err.message));
    } catch (orchErr) {
      console.warn('[postGroupMessage Orchestrator trigger error]:', orchErr.message);
    }

    // Signatured Copy Group Bot Trigger (local OCR + signature/stamp verification)
    try {
      const signedCopyBotService = require('../services/signedCopyBot.service');
      signedCopyBotService.processGroupImageMessage({
        room: targetRoom,
        message: newMessage,
        user: req.user,
        io
      }).catch((err) => console.warn('[postGroupMessage SignedCopyBot error]:', err.message));
    } catch (scErr) {
      console.warn('[postGroupMessage SignedCopyBot error]:', scErr.message);
    }

    // Sample Tracking Bot Trigger (Designer Screen uploads, stage replies, & catalog sync)
    try {
      const sampleTrackingBotService = require('../services/sampleTrackingBot.service');
      sampleTrackingBotService.processSampleTrackingMessage({
        room: targetRoom,
        message: newMessage,
        user: req.user,
        io
      }).catch((err) => console.warn('[postGroupMessage SampleTrackingBot error]:', err.message));
    } catch (stErr) {
      console.warn('[postGroupMessage SampleTrackingBot error]:', stErr.message);
    }

    // EDP Printing Department Bot Trigger (Executive Summary reports & shift digests)
    try {
      const edpPrintingBotService = require('../services/edpPrintingBot.service');
      edpPrintingBotService.processEdpPrintingMessage({
        room: targetRoom,
        message: newMessage,
        user: req.user,
        io
      }).catch((err) => console.warn('[postGroupMessage EdpPrintingBot error]:', err.message));
    } catch (epErr) {
      console.warn('[postGroupMessage EdpPrintingBot error]:', epErr.message);
    }

    invalidateGroupsCache();
    invalidateGroupMessagesCache(groupId);
    res.json({ success: true, data: populatedMessage });
  } catch (error) {
    if (error.code === 11000 && clientMsgId) {
      try {
        const existing = await ChatMessage.findOne({ roomId: groupId, clientMsgId })
          .populate('senderId', 'name username email role')
          .populate('readBy', 'name username email')
          .populate({ path: 'reactions.user', select: 'name username email' })
          .populate({ path: 'replyTo', populate: { path: 'senderId', select: 'name username email' } })
          .populate('mentions', 'name username email');
        if (existing) {
          return res.json({ success: true, data: existing, idempotent: true });
        }
      } catch (findErr) {
        console.warn('[postGroupMessage Idempotency fallback find error]:', findErr.message);
      }
    }
    console.error('[postGroupMessage ERROR]:', error.message, error.stack);
    res.status(500).json({ success: false, message: 'Failed to send message: ' + error.message, error: error.message });
  }
};

/**
 * Get members of a communication group
 */
const getGroupMembers = async (req, res) => {
  try {
    const { groupId } = req.params;
    const room = await ChatRoom.findById(groupId).populate('members', 'name email role permissions created_date_time');

    if (!room) {
      return res.status(404).json({ success: false, message: 'Group not found' });
    }

    res.json({ success: true, data: room.members || [] });
  } catch (error) {
    console.error('Error fetching group members:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch group members', error: error.message });
  }
};

/**
 * Trigger sync of communication groups based on user permissions
 */
const syncGroups = async (req, res) => {
  try {
    const result = await syncCommunicationGroups();
    res.json(result);
  } catch (error) {
    console.error('Error in group sync endpoint:', error);
    res.status(500).json({ success: false, message: 'Failed to sync communication groups', error: error.message });
  }
};

/**
 * Manually post a system activity event (for external integrations/webhooks)
 */
const postActivityEvent = async (req, res) => {
  try {
    const { action, module, recordRef, recordId, permissionScope, department, description } = req.body;
    const actorId = req.user ? req.user._id : req.body.actorId;
    const actorName = req.user ? req.user.name : req.body.actorName;

    const published = await publishActivity({
      actorId,
      actorName,
      action,
      module,
      recordRef,
      recordId,
      permissionScope,
      department,
      description
    });

    if (!published) {
      return res.status(400).json({ success: false, message: 'Failed to publish activity message' });
    }

    res.json({ success: true, data: published });
  } catch (error) {
    console.error('Error posting activity event:', error);
    res.status(500).json({ success: false, message: 'Failed to post activity event', error: error.message });
  }
};

/**
 * Acknowledge or update status on an activity/chat message
 */
const acknowledgeMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { action = 'acknowledged' } = req.body;
    const userId = req.user ? req.user._id : req.body.userId;
    const userName = req.user ? (req.user.name || req.user.username) : (req.body.userName || 'User');

    if (!userId) {
      return res.status(400).json({ success: false, message: 'User ID is required' });
    }

    const message = await ChatMessage.findById(messageId);
    if (!message) {
      return res.status(404).json({ success: false, message: 'Message not found' });
    }

    const ackRoom = await ChatRoom.findById(message.roomId).select('members').lean();
    const isAdminAck = ['admin', 'super_admin'].includes(String(req.user?.role || '').toLowerCase());
    if (ackRoom && !isAdminAck && Array.isArray(ackRoom.members) && ackRoom.members.length > 0) {
      if (!ackRoom.members.some((m) => String(m?._id || m) === String(req.user?._id || req.body?.userId || req.headers["x-user-id"]))) {
        return res.status(403).json({ success: false, message: 'Access denied: You are not a member of this room' });
      }
    }

    // Initialize acknowledgments array if missing
    if (!message.acknowledgments) message.acknowledgments = [];

    // Check if user already acknowledged this message
    const existingIndex = message.acknowledgments.findIndex(
      (a) => String(a.user) === String(userId)
    );

    if (existingIndex >= 0) {
      message.acknowledgments[existingIndex].action = action;
      message.acknowledgments[existingIndex].timestamp = new Date();
    } else {
      message.acknowledgments.push({
        user: userId,
        userName,
        action,
        timestamp: new Date()
      });
    }

    await message.save();

    // Broadcast via global socket if io is attached
    const io = req.app.get('io') || req.app.get('socketio') || global.io;
    if (io) {
      io.to(String(message.roomId)).emit('message-acknowledged', {
        messageId: message._id,
        roomId: message.roomId,
        acknowledgments: message.acknowledgments
      });
    }

    res.json({ success: true, data: message });
  } catch (error) {
    console.error('Error acknowledging message:', error);
    res.status(500).json({ success: false, message: 'Failed to acknowledge message', error: error.message });
  }
};

let dmUsersCache = null;
let dmUsersCacheTime = 0;
let dmUsersInFlightPromise = null;

/**
 * Get active users list for starting private 1-on-1 direct messages
 */
const getUsersForDM = async (req, res) => {
  try {
    const rawUserId = req.user ? req.user._id : req.query.userId;
    const now = Date.now();

    if (!dmUsersCache || (now - dmUsersCacheTime > 120000)) {
      if (!dmUsersInFlightPromise) {
        dmUsersInFlightPromise = User.find({
          name: { $not: /^TEST/i },
          username: { $not: /^TEST/i },
          email: { $not: /test-load|qa-bot|testbot/i },
          isTest: { $ne: true },
          status: { $nin: ['Inactive', 'Suspended'] }
        })
          .select('_id name username email role department avatarUrl allowedCompanies status isMainAdmin')
          .maxTimeMS(3000)
          .lean()
          .then((users) => {
            if (Array.isArray(users)) {
              // Strip massive base64 URIs to keep payload lightweight (< 25 KB)
              users = users
                .filter((u) => {
                  const n = (u.name || '').toLowerCase();
                  const e = (u.email || '').toLowerCase();
                  return !n.startsWith('test') && !n.includes('bot') && !e.includes('test-load');
                })
                .map((u) => {
                  let safeAvatar = u.avatarUrl;
                  if (safeAvatar && typeof safeAvatar === 'string' && safeAvatar.length > 2048 && safeAvatar.startsWith('data:')) {
                    safeAvatar = '';
                  }
                  return { ...u, avatarUrl: safeAvatar };
                });
              users.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
              dmUsersCache = users;
              dmUsersCacheTime = Date.now();
            }
            return dmUsersCache || [];
          })
          .catch((err) => {
            console.error('[getUsersForDM DB error]:', err.message);
            return dmUsersCache || [];
          })
          .finally(() => {
            dmUsersInFlightPromise = null;
          });
      }
      await dmUsersInFlightPromise;
    }

    const allUsers = dmUsersCache || [];
    const reqEmail = (req.user?.email || '').toLowerCase();
    const isMainOrMasterReq = Boolean(
      req.user?.isMainAdmin === true ||
      req.user?.role === 'super_admin' ||
      req.user?.role === 'main_admin' ||
      reqEmail === 'harshitsidapara2468@gmail.com'
    );
    const reqAllowed = Array.isArray(req.user?.allowedCompanies)
      ? req.user.allowedCompanies.map(c => String(c).trim().toLowerCase())
      : [];

    let filtered = rawUserId
      ? allUsers.filter(u => String(u._id) !== String(rawUserId))
      : allUsers;

    // C-003: Non-Main Admins only see active users within their assigned companies
    if (!isMainOrMasterReq && reqAllowed.length > 0) {
      filtered = filtered.filter((u) => {
        if (u.isMainAdmin || u.role === 'super_admin') return false;
        const uComps = Array.isArray(u.allowedCompanies)
          ? u.allowedCompanies.map(c => String(c).trim().toLowerCase())
          : [];
        return uComps.some(c => reqAllowed.includes(c));
      });
    }

    res.json({ success: true, data: filtered });
  } catch (error) {
    console.error('Error fetching users for DM:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch users', error: error.message });
  }
};

/**
 * Create or get an existing 1-on-1 direct message room between two users
 */
const createOrGetDirectRoom = async (req, res) => {
  try {
    const rawCurrentUserId = (req.user && req.user._id) ? req.user._id : (req.body.userId || req.query.userId);
    const { targetUserId } = req.body;

    if (!rawCurrentUserId || !targetUserId) {
      return res.status(400).json({ success: false, message: 'Current user ID and Target user ID are required' });
    }

    const currentUserId = mongoose.Types.ObjectId.isValid(rawCurrentUserId) ? new mongoose.Types.ObjectId(rawCurrentUserId) : rawCurrentUserId;
    const targetObjId = mongoose.Types.ObjectId.isValid(targetUserId) ? new mongoose.Types.ObjectId(targetUserId) : targetUserId;

    const strCurrent = String(currentUserId);
    const strTarget = String(targetObjId);

    let query;
    if (strCurrent === strTarget) {
      query = {
        type: 'direct',
        members: { $in: [currentUserId, strCurrent] }
      };
    } else {
      query = {
        type: 'direct',
        $and: [
          { members: { $in: [currentUserId, strCurrent] } },
          { members: { $in: [targetObjId, strTarget] } }
        ]
      };
    }

    // Check if direct room already exists between these 2 users
    let room = await ChatRoom.findOne(query).populate('members', 'name username email role permissions department');

    if (!room) {
      const u1 = await User.findById(currentUserId);
      const u2 = await User.findById(targetObjId);

      const name1 = u1 ? (u1.name || u1.username) : 'User';
      const name2 = u2 ? (u2.name || u2.username) : 'User';

      const membersArr = strCurrent === strTarget
        ? [currentUserId]
        : [currentUserId, targetObjId];

      room = await ChatRoom.create({
        name: strCurrent === strTarget ? `${name1} (Self)` : `${name1} & ${name2}`,
        type: 'direct',
        members: membersArr,
        department: u2 ? (u2.department || 'General') : 'General',
        permissionScope: 'direct_msg'
      });

      room = await ChatRoom.findById(room._id).populate('members', 'name username email role permissions department');
    }

    res.json({ success: true, data: room });
  } catch (error) {
    console.error('Error creating/getting direct room:', error);
    res.status(500).json({ success: false, message: 'Failed to create direct room', error: error.message });
  }
};

/**
 * Search message content across accessible rooms or fetch latest
 */
const searchMessages = async (req, res) => {
  try {
    const rawSearch = (req.query.search || req.query.q || req.query.query || '').trim();
    const { limit = 20, page = 1, before, roomId, groupId } = req.query;

    const rawUserId = req.user ? req.user._id : (req.headers['x-user-id'] || req.query.userId);
    const userObjId = rawUserId && mongoose.Types.ObjectId.isValid(rawUserId) ? new mongoose.Types.ObjectId(rawUserId) : null;
    const userStrId = rawUserId ? String(rawUserId) : null;
    const userMembers = [userObjId, userStrId].filter(Boolean);

    const isClient = req.user && (
      req.user.role === 'client' ||
      req.user.userType === 'client' ||
      req.headers['x-user-type'] === 'client'
    );

    const isSuperOrAdmin = req.user && (
      req.user.role === 'admin' ||
      req.user.role === 'super_admin' ||
      req.user.isAdmin === true ||
      req.user.isMainAdmin === true ||
      req.headers['x-is-admin'] === 'true'
    );

    let roomQuery = { isArchived: { $ne: true } };

    if (isClient) {
      if (userMembers.length === 0) {
        return res.status(200).json({ success: true, results: [], data: [], page: 1, limit: 20, total: 0, hasMore: false });
      }
      roomQuery.members = { $in: userMembers };
      roomQuery.isInternalOnly = { $ne: true };
    } else if (isSuperOrAdmin) {
      if (userMembers.length > 0) {
        roomQuery.$or = [
          { type: { $ne: 'direct' }, permissionScope: { $ne: 'direct_msg' } },
          { members: { $in: userMembers } }
        ];
      } else {
        roomQuery.type = { $ne: 'direct' };
        roomQuery.permissionScope = { $ne: 'direct_msg' };
      }
    } else if (userMembers.length > 0) {
      roomQuery.members = { $in: userMembers };
    } else {
      return res.status(200).json({ success: true, results: [], data: [], page: 1, limit: 20, total: 0, hasMore: false });
    }

    const targetRoomId = roomId || groupId;
    if (targetRoomId && mongoose.Types.ObjectId.isValid(targetRoomId)) {
      roomQuery._id = new mongoose.Types.ObjectId(targetRoomId);
    }

    const accessibleRooms = await ChatRoom.find(roomQuery).select('_id name title type permissionScope members').lean();
    const accessibleRoomIds = accessibleRooms
      .filter((r) => {
        const isDirect = r.type === 'direct' || r.permissionScope === 'direct_msg';
        if (isDirect) {
          if (!userStrId) return false;
          return (r.members || []).some((m) => {
            const mid = String(m && (m._id || m.id || m));
            return mid === userStrId;
          });
        }
        return true;
      })
      .map((r) => r._id);

    if (accessibleRoomIds.length === 0) {
      return res.status(200).json({ success: true, results: [], data: [], page: 1, limit: 20, total: 0, hasMore: false });
    }

    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitNum = Math.min(parseInt(limit, 10) || 20, 100);
    const skip = (pageNum - 1) * limitNum;

    const query = {
      roomId: { $in: accessibleRoomIds },
      isDeleted: { $ne: true },
      ...(userMembers.length > 0 ? { deletedFor: { $nin: userMembers } } : {})
    };

    if (rawSearch) {
      const escapedQuery = rawSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { content: { $regex: escapedQuery, $options: 'i' } },
        { 'attachment.fileName': { $regex: escapedQuery, $options: 'i' } },
        { 'attachment.originalName': { $regex: escapedQuery, $options: 'i' } },
        { 'attachment.name': { $regex: escapedQuery, $options: 'i' } }
      ];
    }

    if (before) {
      const beforeDate = new Date(before);
      if (!isNaN(beforeDate.getTime())) {
        query.createdAt = { $lt: beforeDate };
      }
    }

    const total = await ChatMessage.countDocuments(query);
    const results = await ChatMessage.find(query)
      .populate('senderId', 'name username email avatarUrl role')
      .populate('roomId', 'name title type')
      .populate('mentions', 'name username email')
      .populate({ path: 'pinnedBy', select: 'name username email', options: { strictPopulate: false } })
      .populate({
        path: 'reactions.user',
        select: 'name username email'
      })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean();

    const hasMore = skip + (results ? results.length : 0) < total;

    return res.status(200).json({
      success: true,
      results: results || [],
      data: results || [],
      page: pageNum,
      limit: limitNum,
      total,
      hasMore
    });
  } catch (error) {
    console.error('Error searching messages:', error);
    return res.status(200).json({ success: true, results: [], data: [], total: 0, hasMore: false, error: error.message });
  }
};

/**
 * Toggle reaction (emoji) on a chat message
 */
const toggleReaction = async (req, res) => {
  try {
    const messageId = req.params.messageId || req.body.messageId;
    const emoji = (req.body.emoji || req.body.reaction || '').trim();
    const rawUserId = req.user ? req.user._id : (req.headers['x-user-id'] || req.body.userId || req.body.senderId);

    if (!messageId || !mongoose.Types.ObjectId.isValid(messageId)) {
      return res.status(400).json({ success: false, message: 'Invalid or missing message ID' });
    }
    if (!emoji) {
      return res.status(400).json({ success: false, message: 'Emoji is required' });
    }
    if (!rawUserId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const userIdStr = String(rawUserId);
    const userObjId = mongoose.Types.ObjectId.isValid(rawUserId) ? new mongoose.Types.ObjectId(rawUserId) : rawUserId;

    const message = await ChatMessage.findById(messageId);
    if (!message) {
      return res.status(404).json({ success: false, message: 'Message not found' });
    }

    const ackRoom = await ChatRoom.findById(message.roomId).select('members').lean();
    const isAdminAck = ['admin', 'super_admin'].includes(String(req.user?.role || '').toLowerCase());
    if (ackRoom && !isAdminAck && Array.isArray(ackRoom.members) && ackRoom.members.length > 0) {
      if (!ackRoom.members.some((m) => String(m?._id || m) === String(req.user?._id || req.body?.userId || req.headers["x-user-id"]))) {
        return res.status(403).json({ success: false, message: 'Access denied: You are not a member of this room' });
      }
    }

    message.reactions = message.reactions || [];
    const existingIndex = message.reactions.findIndex(
      (r) => r.emoji === emoji && String(r.user?._id || r.user) === userIdStr
    );

    let action = 'added';
    if (existingIndex > -1) {
      message.reactions.splice(existingIndex, 1);
      action = 'removed';
    } else {
      message.reactions.push({ emoji, user: userObjId });
    }

    await message.save();

    const populatedMsg = await ChatMessage.findById(message._id)
      .populate('reactions.user', 'name username email')
      .populate('senderId', 'name username email role')
      .lean();

    const io = req.app.get('io') || req.app.get('socketio') || global.io;
    if (io && message.roomId) {
      io.to(String(message.roomId)).emit('message-reaction-updated', {
        messageId: String(message._id),
        roomId: String(message.roomId),
        reactions: populatedMsg.reactions,
        action,
        emoji,
        userId: userIdStr
      });
      io.to(String(message.roomId)).emit('receive-reaction', {
        messageId: String(message._id),
        reactions: populatedMsg.reactions
      });
    }

    invalidateGroupMessagesCache(message.roomId);

    return res.json({
      success: true,
      action,
      data: populatedMsg.reactions,
      reactions: populatedMsg.reactions,
      message: populatedMsg
    });
  } catch (error) {
    console.error('Error in toggleReaction:', error);
    res.status(500).json({ success: false, message: 'Failed to update reaction', error: error.message });
  }
};

/**
 * Toggle pin state on a chat message
 */
const togglePinMessage = async (req, res) => {
  try {
    const messageId = req.params.messageId || req.body.messageId;
    const rawUserId = req.user ? req.user._id : (req.headers['x-user-id'] || req.body.userId || req.body.senderId);

    if (!messageId || !mongoose.Types.ObjectId.isValid(messageId)) {
      return res.status(400).json({ success: false, message: 'Invalid or missing message ID' });
    }

    const message = await ChatMessage.findById(messageId);
    if (!message) {
      return res.status(404).json({ success: false, message: 'Message not found' });
    }

    const ackRoom = await ChatRoom.findById(message.roomId).select('members').lean();
    const isAdminAck = ['admin', 'super_admin'].includes(String(req.user?.role || '').toLowerCase());
    if (ackRoom && !isAdminAck && Array.isArray(ackRoom.members) && ackRoom.members.length > 0) {
      if (!ackRoom.members.some((m) => String(m?._id || m) === String(req.user?._id || req.body?.userId || req.headers["x-user-id"]))) {
        return res.status(403).json({ success: false, message: 'Access denied: You are not a member of this room' });
      }
    }

    const newPinnedState = !message.isPinned;
    message.isPinned = newPinnedState;
    message.pinnedBy = newPinnedState ? (mongoose.Types.ObjectId.isValid(rawUserId) ? new mongoose.Types.ObjectId(rawUserId) : rawUserId) : null;
    message.pinnedAt = newPinnedState ? new Date() : null;

    await message.save();

    const populatedMsg = await ChatMessage.findById(message._id)
      .populate('senderId', 'name username email role')
      .populate({ path: 'pinnedBy', select: 'name username email', options: { strictPopulate: false } })
      .lean();

    const io = req.app.get('io') || req.app.get('socketio') || global.io;
    if (io && message.roomId) {
      const pinPayload = {
        messageId: String(message._id),
        roomId: String(message.roomId),
        isPinned: newPinnedState,
        pinnedBy: message.pinnedBy,
        pinnedAt: message.pinnedAt
      };
      io.to(String(message.roomId)).emit('message-pin-updated', pinPayload);
      io.to(String(message.roomId)).emit('message-pinned-updated', pinPayload);
    }

    invalidateGroupMessagesCache(message.roomId);

    return res.json({
      success: true,
      isPinned: newPinnedState,
      data: populatedMsg,
      message: populatedMsg
    });
  } catch (error) {
    console.error('Error in togglePinMessage:', error);
    res.status(500).json({ success: false, message: 'Failed to update pinned state', error: error.message });
  }
};


/**
 * Admin option to create custom communication activity group
 */
const createGroup = async (req, res) => {
  try {
    const {
      name,
      description = '',
      department = 'General',
      companyEntity = '',
      permissionScope = 'general',
      subscribedModules = [],
      subscribedActions = [],
      memberIds: requestedMemberIds = [],
      members: requestedMembers = []
    } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Group name is required' });
    }

    const creatorId = req.user ? req.user._id : (req.body.userId || req.query.userId);
    if (!creatorId) {
      return res.status(401).json({ success: false, message: 'Authentication required to create a group' });
    }

    // External clients are restricted from creating internal communication channels
    if (req.user && (req.user.isClient || req.user.role === 'Client')) {
      return res.status(403).json({ success: false, message: 'Clients are not permitted to create internal operational groups' });
    }

    const sanitizedName = sanitizeChatMessage(name, 100);
    const sanitizedDesc = sanitizeChatMessage(description || '', 500);

    // If caller explicitly selected members, respect that exact member list!
    const explicitIds = (Array.isArray(requestedMemberIds) && requestedMemberIds.length > 0)
      ? requestedMemberIds
      : ((Array.isArray(requestedMembers) && requestedMembers.length > 0) ? requestedMembers : []);

    let finalMemberIds = [];

    if (explicitIds.length > 0) {
      finalMemberIds = Array.from(new Set(explicitIds.map(id => String(id).trim()))).filter(Boolean);
      if (creatorId && !finalMemberIds.includes(String(creatorId))) {
        finalMemberIds.push(String(creatorId));
      }
    } else {
      // Fallback: only if no explicit members were selected, match users by scope/company
      const allUsers = await User.find({}).lean();
      const scope = (permissionScope || '').toLowerCase();
      const targetComp = (companyEntity || '').trim().toLowerCase();

      const matchingUsers = allUsers.filter(u => {
        if (u.role === 'admin') return true;

        if (targetComp) {
          const userCompanies = Array.isArray(u.allowedCompanies)
            ? u.allowedCompanies.map(c => String(c).trim().toLowerCase())
            : [];
          if (userCompanies.length > 0 && !userCompanies.includes(targetComp) && !userCompanies.includes('all')) {
            return false;
          }
        }

        if (!u.permissions || !Array.isArray(u.permissions)) return false;
        if (!scope || scope === 'general' || scope === 'direct_msg') return true;

        return u.permissions.some(p => {
          const perm = (p || '').toLowerCase();
          return perm === scope || perm.startsWith(scope) || scope.startsWith(perm);
        });
      });

      finalMemberIds = matchingUsers.map(u => String(u._id));
      if (creatorId && !finalMemberIds.includes(String(creatorId))) {
        finalMemberIds.push(String(creatorId));
      }
    }

    const room = await ChatRoom.create({
      name: sanitizedName,
      description: sanitizedDesc,
      type: ['broadcast', 'community'].includes(req.body.type) ? req.body.type : 'group',
      communityId: req.body.communityId || null,
      isAnnouncementChannel: Boolean(req.body.isAnnouncementChannel),
      department: department.trim(),
      companyEntity: companyEntity.trim(),
      permissionScope: permissionScope.trim(),
      isSystemGroup: false,
      isPrivate: Boolean(req.body.isPrivate),
      createdBy: creatorId,
      subscribedModules: subscribedModules || [],
      subscribedActions: subscribedActions || [],
      members: finalMemberIds
    });

    const populatedRoom = await ChatRoom.findById(room._id).populate('members', 'name email role permissions department allowedCompanies');
    invalidateGroupsCache();

    res.json({ success: true, data: populatedRoom });
  } catch (error) {
    console.error('Error creating custom group:', error);
    res.status(500).json({ success: false, message: 'Failed to create custom group', error: error.message });
  }
};

/**
 * Update members of an existing group
 */
const updateGroupMembers = async (req, res) => {
  try {
    const { groupId } = req.params;
    const { memberIds = [] } = req.body;

    const room = await ChatRoom.findById(groupId);
    if (!room) {
      return res.status(404).json({ success: false, message: 'Group not found' });
    }

    const isSuperOrAdmin = req.user && (
      req.user.role === 'admin' ||
      req.user.role === 'super_admin' ||
      req.user.isAdmin === true ||
      req.user.isMainAdmin === true
    );
    const isCreator = req.user && room.createdBy && String(room.createdBy) === String(req.user._id);

    if (!isSuperOrAdmin && !isCreator) {
      return res.status(403).json({
        success: false,
        message: 'Only group creators or administrators can modify group members'
      });
    }

    if (!Array.isArray(memberIds) || memberIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
      return res.status(400).json({ success: false, message: 'memberIds must be an array of valid user IDs' });
    }

    const previousMemberIds = Array.isArray(room.members) ? room.members.map((m) => String(m?._id || m)) : [];
    room.members = memberIds.map((id) => new mongoose.Types.ObjectId(id));
    await room.save();
    invalidateGroupsCache();

    try {
      const { welcomeNewlyAddedMembers } = require('../services/botGroupManuals.service');
      welcomeNewlyAddedMembers({
        room,
        previousMemberIds,
        nextMemberIds: room.members,
        io: req.app?.get('io') || global.io,
      }).catch(() => {});
    } catch (_) {}

    const populatedRoom = await ChatRoom.findById(groupId).populate('members', 'name email role permissions department');
    res.json({ success: true, data: populatedRoom.members });
  } catch (error) {
    console.error('Error updating group members:', error);
    res.status(500).json({ success: false, message: 'Failed to update group members', error: error.message });
  }
};

/**
 * Delete / Archive a communication group permanently & clean up messages
 */
const deleteGroup = async (req, res) => {
  try {
    const { groupId } = req.params;

    const room = await ChatRoom.findById(groupId);
    if (!room) {
      return res.status(404).json({ success: false, message: 'Group not found' });
    }

    const isSuperOrAdmin = req.user && (
      req.user.role === 'admin' ||
      req.user.role === 'super_admin' ||
      req.user.isAdmin === true ||
      req.user.isMainAdmin === true
    );
    const isCreator = Boolean(
      req.user && room.createdBy && String(room.createdBy) === String(req.user._id || req.user.id)
    );
    const isMember = req.user && (
      (room.type === 'direct' && room.members?.some(m => String(m) === String(req.user._id)))
    );

    if (!isSuperOrAdmin && !isCreator && !isMember) {
      return res.status(403).json({
        success: false,
        message: 'Only group creators or administrators can delete this group'
      });
    }

    if (room.isSystemGroup) {
      return res.status(403).json({
        success: false,
        message: 'System department groups cannot be deleted'
      });
    }

    // Mark as archived so syncCommunicationGroups will NEVER resurrect it!
    room.isArchived = true;
    await room.save();

    // Clean up message history
    await ChatMessage.deleteMany({ roomId: groupId });
    invalidateGroupsCache();
    invalidateGroupMessagesCache(groupId);

    res.json({ success: true, message: 'Group and message history deleted successfully' });
  } catch (error) {
    console.error('Error deleting group:', error);
    res.status(500).json({ success: false, message: 'Failed to delete group', error: error.message });
  }
};

const clearGroupMessages = async (req, res) => {
  try {
    const { groupId } = req.params;

    const room = await ChatRoom.findById(groupId);
    if (!room) {
      return res.status(404).json({ success: false, message: 'Group not found' });
    }

    const isSuperOrAdmin = req.user && (
      req.user.role === 'admin' ||
      req.user.role === 'super_admin' ||
      req.user.isAdmin === true ||
      req.user.isMainAdmin === true
    );
    const isCreator = req.user && room.createdBy && String(room.createdBy) === String(req.user._id);
    const isDirectMember = room.type === 'direct' && req.user && room.members?.some(m => String(m) === String(req.user._id));

    if (!isSuperOrAdmin && !isCreator && !isDirectMember) {
      return res.status(403).json({
        success: false,
        message: 'Only group creators or administrators can clear messages in this group'
      });
    }

    await ChatMessage.deleteMany({ roomId: groupId });
    room.lastMessage = null;
    await room.save();

    invalidateGroupsCache();
    invalidateGroupMessagesCache(groupId);

    const io = req.app.get('io') || global.io;
    if (io) {
      io.to(String(groupId)).emit('chat-cleared', { roomId: groupId });
    }

    res.json({ success: true, message: 'Chat messages cleared successfully' });
  } catch (error) {
    console.error('Error clearing chat messages:', error);
    res.status(500).json({ success: false, message: 'Failed to clear chat', error: error.message });
  }
};

/**
 * Update basic details of an existing group (Name, Description, Department, AvatarUrl)
 */
const updateGroup = async (req, res) => {
  try {
    const { groupId } = req.params;
    if (!groupId || !mongoose.Types.ObjectId.isValid(groupId)) {
      return res.status(400).json({ success: false, message: 'Invalid or missing Group ID' });
    }

    const room = await ChatRoom.findById(groupId);
    if (!room) {
      return res.status(404).json({ success: false, message: 'Group not found' });
    }

    const isGroupAdmin = isRoomGroupAdmin(req, room, req.user?._id);
    const isMember = room.members && room.members.some((m) => getMemberIdString(m) === String(req.user?._id));

    if (!isGroupAdmin && !isMember) {
      return res.status(403).json({ success: false, message: 'Access denied: Only group members or admins can edit group details' });
    }

    const {
      name,
      description,
      department,
      avatarUrl,
      onlyAdminsCanSend,
      onlyAdminsEditSettings,
      slowModeSec,
      groupAdmins,
      toggleAdminUserId,
    } = req.body;

    if (room.onlyAdminsEditSettings && !isGroupAdmin) {
      return res.status(403).json({ success: false, message: 'Only group admins can edit group settings.' });
    }

    const isChangingRestrictions =
      onlyAdminsCanSend !== undefined ||
      onlyAdminsEditSettings !== undefined ||
      slowModeSec !== undefined ||
      groupAdmins !== undefined ||
      toggleAdminUserId !== undefined;

    if (isChangingRestrictions && !isGroupAdmin) {
      return res.status(403).json({ success: false, message: 'Only group admins can change group permissions.' });
    }

    if (name !== undefined && typeof name === 'string' && name.trim()) {
      room.name = sanitizeChatMessage(name, 100);
    }
    if (description !== undefined && typeof description === 'string') {
      room.description = sanitizeChatMessage(description, 500);
    }
    if (department !== undefined && typeof department === 'string' && department.trim()) {
      room.department = department.trim();
    }
    if (avatarUrl !== undefined && typeof avatarUrl === 'string') {
      room.avatarUrl = avatarUrl.trim();
    }
    if (typeof onlyAdminsCanSend === 'boolean') {
      room.onlyAdminsCanSend = onlyAdminsCanSend;
    }
    if (typeof onlyAdminsEditSettings === 'boolean') {
      room.onlyAdminsEditSettings = onlyAdminsEditSettings;
    }
    if (slowModeSec !== undefined && !Number.isNaN(Number(slowModeSec))) {
      room.slowModeSec = Math.max(0, Math.min(3600, Math.floor(Number(slowModeSec))));
    }
    if (Array.isArray(groupAdmins)) {
      room.groupAdmins = groupAdmins
        .filter((id) => mongoose.Types.ObjectId.isValid(id))
        .map((id) => new mongoose.Types.ObjectId(id));
    } else if (toggleAdminUserId && mongoose.Types.ObjectId.isValid(toggleAdminUserId)) {
      const targetAdminStr = String(toggleAdminUserId);
      const currentAdmins = (room.groupAdmins || []).map((id) => String(id?._id || id));
      if (currentAdmins.includes(targetAdminStr)) {
        room.groupAdmins = (room.groupAdmins || []).filter((id) => String(id?._id || id) !== targetAdminStr);
      } else {
        room.groupAdmins = [...(room.groupAdmins || []), new mongoose.Types.ObjectId(targetAdminStr)];
      }
    }

    await room.save();
    invalidateGroupsCache();

    const populatedRoom = await ChatRoom.findById(room._id)
      .populate('members', 'name email role permissions department allowedCompanies avatarUrl');

    const io = req.app.get('socketio') || global.io;
    if (io) {
      io.to(String(room._id)).emit('group-updated', {
        groupId: String(room._id),
        group: populatedRoom
      });
    }

    return res.json({ success: true, data: populatedRoom });
  } catch (error) {
    console.error('Error updating group details:', error);
    return res.status(500).json({ success: false, message: 'Failed to update group details', error: error.message });
  }
};

/**
 * Admin endpoint to broadcast force hard-reload signal to all connected Socket clients
 */
const forceReloadAllUsers = async (req, res) => {
  try {
    const io = req.app.get('socketio') || global.io;
    if (io) {
      io.emit('force-system-reload', {
        timestamp: Date.now(),
        by: req.user ? (req.user.name || req.user.username) : 'System Admin'
      });
    }
    res.json({ success: true, message: 'Hard reload signal broadcast to all connected clients.' });
  } catch (error) {
    console.error('Error broadcasting force reload:', error);
    res.status(500).json({ success: false, message: 'Failed to broadcast force reload signal', error: error.message });
  }
};

/**
 * Admin endpoint to clear all chat messages and reset communication department groups
 */
const clearAllData = async (req, res) => {
  try {
    await ChatMessage.deleteMany({});
    await ChatRoom.deleteMany({ isSystemGroup: false });
    await syncCommunicationGroups();
    invalidateGroupsCache();
    groupMessagesCache.clear();

    const io = req.app.get('io') || req.app.get('socketio') || global.io;
    if (io) {
      io.emit('communication-data-cleared', { timestamp: Date.now() });
    }

    res.json({ success: true, message: 'All communication data deleted and department groups reset successfully.' });
  } catch (error) {
    console.error('Error clearing communication data:', error);
    res.status(500).json({ success: false, message: 'Failed to clear communication data', error: error.message });
  }
};

/**
 * Admin endpoint to broadcast app version update notification to all connected clients
 */
const broadcastVersionUpdate = async (req, res) => {
  try {
    const io = req.app.get('io') || req.app.get('socketio') || global.io;
    const { version, releaseVersion, releaseName } = req.body || {};
    const payload = {
      version: version || 1791022781512,
      releaseVersion: releaseVersion || 'v2.8.0',
      releaseName: releaseName || 'v2.8.0 — Job Card Print Sheet & Production Suite',
      timestamp: Date.now()
    };
    if (io) {
      io.emit('app-version-updated', payload);
    }
    res.json({ success: true, message: 'Version update signal broadcast to all connected clients.', payload });
  } catch (error) {
    console.error('Error broadcasting version update:', error);
    res.status(500).json({ success: false, message: 'Failed to broadcast version update signal', error: error.message });
  }
};

/**
 * DELETE /v1/communication/messages/:messageId
 * Soft delete a single chat message and purge attached storage assets
 */
const deleteMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    if (!messageId || !mongoose.Types.ObjectId.isValid(messageId)) {
      if (typeof messageId === 'string' && messageId.startsWith('temp_')) {
        return res.json({ success: true, message: 'Temporary message dismissed' });
      }
      return res.status(400).json({ success: false, message: 'Invalid message ID' });
    }

    const userId = req.user ? (req.user._id || req.user.id) : null;
    const userRole = (req.user?.role || '').toLowerCase();
    const isMasterAdmin =
      userRole === 'admin' ||
      userRole === 'super_admin' ||
      Boolean(req.user?.isMainAdmin) ||
      Boolean(req.user?.isAdmin) ||
      req.headers['x-is-admin'] === 'true';

    const message = await ChatMessage.findById(messageId);
    if (!message) {
      return res.status(404).json({ success: false, message: 'Message not found' });
    }

    const ackRoom = await ChatRoom.findById(message.roomId).select('members').lean();
    const isAdminAck = ['admin', 'super_admin'].includes(String(req.user?.role || '').toLowerCase());
    if (ackRoom && !isAdminAck && Array.isArray(ackRoom.members) && ackRoom.members.length > 0) {
      if (!ackRoom.members.some((m) => String(m?._id || m) === String(req.user?._id || req.body?.userId || req.headers["x-user-id"]))) {
        return res.status(403).json({ success: false, message: 'Access denied: You are not a member of this room' });
      }
    }

    const scope = String(req.body?.scope || req.query?.scope || 'everyone').toLowerCase();
    const isSender = String(message.senderId) === String(userId);
    const messageAgeHours = (Date.now() - new Date(message.createdAt).getTime()) / (1000 * 60 * 60);

    if (scope === 'me') {
      if (!userId) {
        return res.status(401).json({ success: false, message: 'User context required to hide message' });
      }
      await ChatMessage.updateOne(
        { _id: message._id },
        { $addToSet: { deletedFor: userId } }
      );
      invalidateGroupMessagesCache(message.roomId);
      return res.json({
        success: true,
        scope: 'me',
        message: 'Message removed from your view',
        data: { messageId: message._id, roomId: message.roomId, scope: 'me' }
      });
    }

    if (!isMasterAdmin && (!isSender || messageAgeHours > 24)) {
      return res.status(403).json({
        success: false,
        message: isSender
          ? 'You can only delete messages for everyone within 24 hours of sending. Use Delete for Me instead.'
          : 'You do not have permission to delete this message for everyone.'
      });
    }

    // Purge attached media asset from Cloudflare R2 if present
    if (message.attachment && message.attachment.fileUrl) {
      try {
        const { deleteR2Object } = require('../utils/r2Storage');
        const url = new URL(message.attachment.fileUrl);
        const key = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
        if (key) {
          await deleteR2Object(key);
        }
      } catch (r2Err) {
        console.warn('[Communication] Error purging R2 media for deleted message:', r2Err.message);
      }
    }

    // Soft delete the message in MongoDB & purge edit history/attachments
    message.isDeleted = true;
    message.deletedBy = userId;
    message.deletedAt = new Date();
    message.content = 'This message was deleted';
    message.attachment = null;
    message.isEdited = false;
    message.editedAt = null;
    message.editHistory = [];
    message.reactions = [];
    await message.save();

    // If this was the room's latest message, update room.lastMessage to previous non-deleted message
    const room = await ChatRoom.findById(message.roomId);
    if (room && room.lastMessage && String(room.lastMessage._id || room.lastMessage) === String(message._id)) {
      const prevMsg = await ChatMessage.findOne({ roomId: message.roomId, isDeleted: { $ne: true } })
        .sort({ roomSeq: -1, createdAt: -1 })
        .populate('senderId', 'name username');
      room.lastMessage = prevMsg || null;
      await room.save();
    }

    // Real-time broadcast to room participants
    const io = req.app.get('io') || req.app.get('socketio') || global.io;
    if (io) {
      io.to(String(message.roomId)).emit('message-deleted', {
        messageId: message._id,
        roomId: message.roomId
      });
    }

    invalidateGroupMessagesCache(message.roomId);
    invalidateGroupsCache();

    res.json({
      success: true,
      message: 'Message deleted successfully',
      data: { messageId: message._id, roomId: message.roomId }
    });
  } catch (error) {
    console.error('[deleteMessage ERROR]:', error.message, error.stack);
    res.status(500).json({ success: false, message: 'Failed to delete message: ' + error.message, error: error.message });
  }
};

/**
 * PATCH /v1/communication/messages/:messageId
 * Edit an existing chat message content
 */
const editMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { content } = req.body;
    const userId = req.user ? (req.user._id || req.user.id) : null;
    const userRole = (req.user?.role || '').toLowerCase();
    const isMasterAdmin =
      userRole === 'admin' ||
      userRole === 'super_admin' ||
      Boolean(req.user?.isMainAdmin) ||
      Boolean(req.user?.isAdmin) ||
      req.headers['x-is-admin'] === 'true';

    if (!content || !content.trim()) {
      return res.status(400).json({ success: false, message: 'Message content cannot be empty' });
    }

    const sanitizedContent = sanitizeChatMessage(content, 10000);
    if (!sanitizedContent) {
      return res.status(400).json({ success: false, message: 'Message content cannot be empty after sanitization' });
    }

    const message = await ChatMessage.findById(messageId);
    if (!message) {
      return res.status(404).json({ success: false, message: 'Message not found' });
    }

    const ackRoom = await ChatRoom.findById(message.roomId).select('members').lean();
    const isAdminAck = ['admin', 'super_admin'].includes(String(req.user?.role || '').toLowerCase());
    if (ackRoom && !isAdminAck && Array.isArray(ackRoom.members) && ackRoom.members.length > 0) {
      if (!ackRoom.members.some((m) => String(m?._id || m) === String(req.user?._id || req.body?.userId || req.headers["x-user-id"]))) {
        return res.status(403).json({ success: false, message: 'Access denied: You are not a member of this room' });
      }
    }

    if (message.isDeleted) {
      return res.status(400).json({ success: false, message: 'Cannot edit a deleted message' });
    }

    const isSender = String(message.senderId) === String(userId);
    const messageAgeMinutes = (Date.now() - new Date(message.createdAt).getTime()) / (1000 * 60);

    if (!isSender || messageAgeMinutes > 45) {
      return res.status(403).json({
        success: false,
        message: isSender
          ? 'You can only edit messages within 45 minutes of sending.'
          : 'You do not have permission to edit this message.'
      });
    }

    message.content = sanitizedContent;
    message.isEdited = true;
    message.editedAt = new Date();
    await message.save();

    const targetRoomId = message.roomId || message.groupId;

    // Real-time broadcast to room participants
    const io = req.app.get('io') || req.app.get('socketio') || global.io;
    if (io && targetRoomId) {
      io.to(String(targetRoomId)).emit('message-edited', {
        messageId: message._id,
        newContent: message.content,
        roomId: targetRoomId
      });
    }

    invalidateGroupMessagesCache(targetRoomId);
    invalidateGroupsCache();

    res.json({
      success: true,
      message: 'Message edited successfully',
      data: message
    });
  } catch (error) {
    console.error('Error editing message:', error);
    res.status(500).json({ success: false, message: 'Failed to edit message', error: error.message });
  }
};

/**
 * Purge orphan chat files from Cloudflare R2 storage
 * (Files under Chat/ older than 1 hour with no live message reference)
 */
const purgeOrphanChatFiles = async (req, res) => {
  try {
    const { listR2Objects, deleteR2Object } = require('../utils/r2Storage');
    const objects = await listR2Objects({ folder: 'Chat' });
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    let deletedCount = 0;
    const deletedKeys = [];

    for (const obj of objects) {
      if (obj.lastModified && new Date(obj.lastModified) > oneHourAgo) {
        continue;
      }
      const keyEscaped = obj.key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const isReferenced = await ChatMessage.exists({
        isDeleted: { $ne: true },
        $or: [
          { 'attachment.fileUrl': { $regex: keyEscaped, $options: 'i' } },
          { 'attachment.fileName': obj.key.split('/').pop() }
        ]
      });

      if (!isReferenced) {
        await deleteR2Object(obj.key);
        deletedCount++;
        deletedKeys.push(obj.key);
      }
    }

    res.json({
      success: true,
      message: `Cleaned up ${deletedCount} orphan chat files from Cloudflare R2.`,
      deletedCount,
      deletedKeys
    });
  } catch (error) {
    console.error('Error purging orphan chat files:', error);
    res.status(500).json({ success: false, message: 'Failed to purge orphan chat files', error: error.message });
  }
};

/**
 * POST /v1/communication/groups/:groupId/read
 * Mark all messages in a group/room as read for the requesting user
 */
const markGroupAsRead = async (req, res) => {
  try {
    const groupId = req.params.groupId || req.params.id;
    if (!groupId || !mongoose.Types.ObjectId.isValid(groupId)) {
      return res.status(400).json({ success: false, message: 'Invalid or missing Group ID' });
    }

    const rawUserId = req.user ? req.user._id : (req.headers['x-user-id'] || req.body?.userId || req.query?.userId);
    if (!rawUserId) {
      return res.status(401).json({ success: false, message: 'User ID is required to mark messages as read' });
    }

    const userObjId = mongoose.Types.ObjectId.isValid(rawUserId) ? new mongoose.Types.ObjectId(rawUserId) : rawUserId;

    // Clear manual mark-as-unread flag
    await ChatRoom.updateOne({ _id: groupId }, { $pull: { unreadBy: userObjId } });

    // Respect user's Read Receipts privacy preference
    const { ChatUserPreference } = require('../db/models/chat.model');
    const userPref = await ChatUserPreference.findOne({ userId: userObjId }).select('privacy').lean();
    const sendReadReceipts = userPref?.privacy?.readReceipts !== false;

    const result = sendReadReceipts
      ? await ChatMessage.updateMany(
          { roomId: groupId, senderId: { $ne: userObjId }, readBy: { $ne: userObjId } },
          { $addToSet: { readBy: userObjId, deliveredTo: userObjId } }
        )
      : await ChatMessage.updateMany(
          { roomId: groupId, senderId: { $ne: userObjId }, deliveredTo: { $ne: userObjId } },
          { $addToSet: { deliveredTo: userObjId } }
        );

    const io = req.app.get('io') || req.app.get('socketio') || global.io;
    if (io && sendReadReceipts) {
      let broadcast = io.to(String(groupId));
      const targetRoom = await ChatRoom.findById(groupId).select('members');
      if (targetRoom && targetRoom.members && targetRoom.members.length > 0) {
        targetRoom.members.forEach((m) => {
          const mIdStr = getMemberIdString(m);
          if (mIdStr) broadcast = broadcast.to(`user_${mIdStr}`);
        });
      }
      broadcast.emit('room-messages-read', { roomId: groupId, userId: String(rawUserId) });
      broadcast.emit('messages-read', { roomId: groupId, conversationId: groupId, userId: String(rawUserId) });
    }

    invalidateGroupsCache();
    invalidateGroupMessagesCache(groupId);
    return res.json({
      success: true,
      message: 'Room marked as read',
      modifiedCount: result.modifiedCount || 0
    });
  } catch (error) {
    console.error('Error marking group as read:', error);
    return res.status(500).json({ success: false, message: 'Failed to mark group as read', error: error.message });
  }
};

module.exports = {
  getGroups,
  getGroupMessages,
  postGroupMessage,
  votePollMessage,
  forwardMessage,
  getGroupMembers,
  updateGroupMembers,
  syncGroups,
  postActivityEvent,
  acknowledgeMessage,
  getUsersForDM,
  createOrGetDirectRoom,
  createGroup,
  updateGroup,
  deleteGroup,
  clearGroupMessages,
  deleteMessage,
  editMessage,
  searchMessages,
  toggleReaction,
  togglePinMessage,
  markGroupAsRead,
  invalidateGroupsCache,
  invalidateGroupMessagesCache,
  purgeOrphanChatFiles,
  forceReloadAllUsers,
  clearAllData,
  broadcastVersionUpdate,
};




