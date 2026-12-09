const Client = require('../db/models/client.model');
const tokenService = require('../services/token.service');
const { setAuthCookies, clearAuthCookies } = require('./auth.controller');
const { encryptData, decryptData } = require('../utils/auth');

function escapeRegExp(str) {
  return String(str || '').slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripClientPassword(doc) {
  if (!doc) return doc;
  const obj = doc.toObject ? doc.toObject() : { ...doc };
  delete obj.password;
  return obj;
}

async function verifyClientPassword(storedPassword, plainInput) {
  const stored = String(storedPassword || '');
  const plain = String(plainInput || '').trim();
  if (!stored || !plain) return { match: false, needsRehash: false };
  if (/^\$2[aby]\$\d{2}\$/.test(stored)) {
    const match = await decryptData(plain, stored).catch(() => false);
    return { match: Boolean(match), needsRehash: false };
  }
  const match = stored.trim() === plain;
  return { match, needsRehash: match };
}

/**
 * Get all clients with search and filter
 */
const getClients = async (req, res) => {
  try {
    const { search, companyCode, status, page = 1, limit = 100 } = req.query;
    const query = {};

    if (companyCode && companyCode !== 'All') {
      query.companyCode = companyCode;
    }

    if (status && status !== 'All') {
      query.status = status;
    }

    if (search && search.trim()) {
      const escapedTerm = escapeRegExp(search.trim());
      query.$or = [
        { username: { $regex: escapedTerm, $options: 'i' } },
        { mobile: { $regex: escapedTerm, $options: 'i' } },
        { companyName: { $regex: escapedTerm, $options: 'i' } },
        { companyCode: { $regex: escapedTerm, $options: 'i' } },
      ];
    }

    const pageNum = parseInt(page, 10) || 1;
    const limitNum = Math.min(parseInt(limit, 10) || 100, 200);
    const skip = (pageNum - 1) * limitNum;

    const total = await Client.countDocuments(query);
    const clients = await Client.find(query)
      .select('-password')
      .sort({ created_date_time: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean();

    res.json({
      success: true,
      data: clients,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum) || 1,
      },
    });
  } catch (error) {
    console.error('Error fetching clients:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch clients', error: error.message });
  }
};

/**
 * Get single client by ID
 */
const getClientById = async (req, res) => {
  try {
    const { id } = req.params;
    const mongoose = require('mongoose');
    let client = null;

    if (mongoose.Types.ObjectId.isValid(id)) {
      client = await Client.findById(id).select('-password').lean();
    }

    if (!client) {
      client = await Client.findOne({
        $or: [
          { mobile: id },
          { username: id },
          { companyName: id }
        ]
      }).select('-password').lean();
    }

    if (!client) {
      return res.status(404).json({ success: false, message: 'Client not found' });
    }

    res.json({ success: true, data: stripClientPassword(client) });
  } catch (error) {
    console.error('Error fetching client details:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch client details', error: error.message });
  }
};

/**
 * Create a new client
 */
const createClient = async (req, res) => {
  try {
    const {
      username,
      mobile,
      companyName,
      companyCode,
      password,
      image = '',
      status = 'Active',
      notes = '',
    } = req.body;

    if (!username || !username.trim()) {
      return res.status(400).json({ success: false, message: 'Username is required' });
    }
    if (!mobile || !mobile.trim()) {
      return res.status(400).json({ success: false, message: 'Mobile number is required' });
    }
    if (!companyName || !companyName.trim()) {
      return res.status(400).json({ success: false, message: 'Company name is required' });
    }
    if (!companyCode || !companyCode.trim()) {
      return res.status(400).json({ success: false, message: 'Company code is required' });
    }
    if (!password || !password.trim()) {
      return res.status(400).json({ success: false, message: 'Password is required' });
    }

    // Check if username already exists
    const existing = await Client.findOne({
      username: { $regex: new RegExp(`^${escapeRegExp(username.trim())}$`, 'i') },
    });
    if (existing) {
      return res.status(400).json({ success: false, message: `Username "${username.trim()}" is already registered` });
    }

    const hashedPassword = await encryptData(password.trim());
    const client = await Client.create({
      username: username.trim(),
      mobile: mobile.trim(),
      companyName: companyName.trim(),
      companyCode: companyCode.trim(),
      password: hashedPassword,
      image: (image || '').trim(),
      status: status || 'Active',
      notes: (notes || '').trim(),
    });

    res.status(201).json({ success: true, data: stripClientPassword(client), message: 'Client created successfully' });
  } catch (error) {
    console.error('Error creating client:', error);
    res.status(500).json({ success: false, message: 'Failed to create client', error: error.message });
  }
};

/**
 * Update client details
 */
const updateClient = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      username,
      mobile,
      companyName,
      companyCode,
      password,
      image,
      status,
      notes,
    } = req.body;

    const client = await Client.findById(id);
    if (!client) {
      return res.status(404).json({ success: false, message: 'Client not found' });
    }

    if (username && username.trim() !== client.username) {
      const existing = await Client.findOne({
        _id: { $ne: id },
        username: { $regex: new RegExp(`^${escapeRegExp(username.trim())}$`, 'i') },
      });
      if (existing) {
        return res.status(400).json({ success: false, message: `Username "${username.trim()}" is already taken` });
      }
      client.username = username.trim();
    }

    if (mobile !== undefined) client.mobile = mobile.trim();
    if (companyName !== undefined) client.companyName = companyName.trim();
    if (companyCode !== undefined) client.companyCode = companyCode.trim();
    if (password && password.trim()) client.password = await encryptData(password.trim());
    if (image !== undefined) client.image = (image || '').trim();
    if (status !== undefined) client.status = status;
    if (notes !== undefined) client.notes = (notes || '').trim();
    client.modified_date_time = new Date();

    await client.save();

    res.json({ success: true, data: stripClientPassword(client), message: 'Client updated successfully' });
  } catch (error) {
    console.error('Error updating client:', error);
    res.status(500).json({ success: false, message: 'Failed to update client', error: error.message });
  }
};

/**
 * Delete a client
 */
const deleteClient = async (req, res) => {
  try {
    const { id } = req.params;
    const deleted = await Client.findByIdAndDelete(id);

    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Client not found' });
    }

    res.json({ success: true, message: 'Client deleted successfully' });
  } catch (error) {
    console.error('Error deleting client:', error);
    res.status(500).json({ success: false, message: 'Failed to delete client', error: error.message });
  }
};

/**
 * Client Login with Mobile Number and Password
 */
const clientLogin = async (req, res) => {
  try {
    const { mobile, password } = req.body;

    if (!mobile || !String(mobile).trim()) {
      return res.status(400).json({ success: false, message: 'Please enter your mobile number.' });
    }
    if (!password || !String(password).trim()) {
      return res.status(400).json({ success: false, message: 'Please enter your password.' });
    }

    const cleanInput = String(mobile).trim();
    const digitsOnly = cleanInput.replace(/\D/g, '');

    // Search client by mobile (raw, exact last-10 suffix, or escaped username)
    const mobileQueries = [{ mobile: cleanInput }];
    if (digitsOnly.length >= 10) {
      const last10 = escapeRegExp(digitsOnly.slice(-10));
      mobileQueries.push({ mobile: { $regex: `${last10}$`, $options: 'i' } });
    }
    mobileQueries.push({ username: { $regex: `^${escapeRegExp(cleanInput)}$`, $options: 'i' } });

    const client = await Client.findOne({ $or: mobileQueries });

    if (!client) {
      clearAuthCookies(res);
      return res.status(401).json({
        success: false,
        message: 'No client account found with this mobile number. Please check your number or contact support.'
      });
    }

    if (client.status === 'Inactive') {
      clearAuthCookies(res);
      return res.status(403).json({
        success: false,
        message: 'Your client account is currently marked inactive. Please contact Elite Edition administration.'
      });
    }

    const { match: passwordValid, needsRehash } = await verifyClientPassword(client.password, password);
    if (!passwordValid) {
      clearAuthCookies(res);
      return res.status(401).json({
        success: false,
        message: 'Incorrect password. Please verify your password and try again.'
      });
    }

    // Transparently upgrade legacy plaintext password to bcrypt upon successful login
    if (needsRehash) {
      client.password = await encryptData(String(password).trim());
      await client.save().catch(() => {});
    }

    // Generate authentication tokens
    let tokens = null;
    try {
      tokens = await tokenService.generateAuthTokens({ userId: client.id || client._id });
      setAuthCookies(res, tokens);
    } catch (tokenErr) {
      console.warn('Could not generate JWT tokens for client:', tokenErr.message);
    }

    const clientData = client.toObject ? client.toObject() : { ...client };
    delete clientData.password;

    res.json({
      success: true,
      message: 'Login successful! Welcome back.',
      client: clientData,
      user: {
        ...clientData,
        id: clientData._id,
        role: 'Client',
        isClient: true,
        name: clientData.username || clientData.companyName,
        email: `${clientData.username}@client.eliteedition.in`,
      },
      tokens,
      token: tokens?.access?.token || `client_session_${client._id}_${Date.now()}`,
    });
  } catch (error) {
    console.error('Error in clientLogin:', error);
    res.status(500).json({ success: false, message: 'Server error during login', error: error.message });
  }
};

/**
 * Client update own profile (e.g. upload/update picture)
 */
const updateClientProfile = async (req, res) => {
  try {
    const { id } = req.params;
    const { image, mobile, password } = req.body;

    const client = await Client.findById(id);
    if (!client) {
      return res.status(404).json({ success: false, message: 'Client not found' });
    }

    if (image !== undefined) client.image = (image || '').trim();
    if (mobile && mobile.trim()) client.mobile = mobile.trim();
    if (password && password.trim()) client.password = await encryptData(password.trim());
    client.modified_date_time = new Date();

    await client.save();

    const clientData = client.toObject ? client.toObject() : { ...client };
    delete clientData.password;

    res.json({
      success: true,
      message: 'Profile updated successfully',
      data: clientData,
      client: clientData,
    });
  } catch (error) {
    console.error('Error updating client profile:', error);
    res.status(500).json({ success: false, message: 'Failed to update profile', error: error.message });
  }
};

const getMyClientProfile = async (req, res) => {
  try {
    const clientId = req.user?._id || req.user?.id || null;
    if (!clientId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    const client = await Client.findById(clientId).select('-password').lean();
    if (!client) {
      return res.status(404).json({ success: false, message: 'Client account not found' });
    }
    res.json({ success: true, data: stripClientPassword(client) });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to load profile' });
  }
};

module.exports = {
  getClients,
  getMyClientProfile,
  getClientById,
  createClient,
  updateClient,
  deleteClient,
  clientLogin,
  updateClientProfile,
};
