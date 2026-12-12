const db = require('../db/models');
const logger = require('../config/logger');
const { normalizeImageUrl } = require('../utils/imageUrlHelper');
const TtlCache = require('../utils/ttlCache');

const designListCache = new TtlCache({ maxEntries: 80, defaultTtlMs: 15000 });

const getAll = async (req, res) => {
  try {
    const { search, category, colors, status, page = 1, limit = 50, sortBy, sortOrder, department, party } = req.query;
    const filter = {};
    if (status && status !== 'All') filter.status = status;
    if (category && category !== 'All') {
      const catItems = String(category).split(',').map(c => c.trim()).filter(Boolean);
      if (catItems.length > 1) {
        filter.category = { $in: catItems.map(c => new RegExp(`^${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')) };
      } else if (catItems.length === 1) {
        const escaped = catItems[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.category = { $regex: `^${escaped}$`, $options: 'i' };
      }
    }
    if (colors && colors !== 'All') {
      const colorItems = String(colors).split(',').map(c => c.trim()).filter(Boolean);
      if (colorItems.length > 1) {
        const colorOrs = colorItems.map(c => ({ colors: { $regex: c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }));
        if (!filter.$and) filter.$and = [];
        filter.$and.push({ $or: colorOrs });
      } else if (colorItems.length === 1) {
        filter.colors = { $regex: colorItems[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      }
    }
    if (party && party !== 'All') {
      const partyItems = String(party)
        .split(',')
        .map(p => p.trim())
        .filter(Boolean);

      const partyRegexes = partyItems.map(p => {
        const escaped = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`^\\s*${escaped}\\s*$`, 'i');
      });

      const partyFilter = {
        $or: [
          { parties: { $in: partyRegexes } },
          { party: { $in: partyRegexes } }
        ]
      };
      if (!filter.$and) filter.$and = [];
      filter.$and.push(partyFilter);
    }

    let deptOr = null;
    if (department === 'stitching') {
      deptOr = [
        { department: 'stitching' },
        { category: { $regex: 'stitching', $options: 'i' } },
        { designName: { $regex: '^PKD-', $options: 'i' } }
      ];
    } else if (department === 'ethno_wear') {
      deptOr = [
        { department: 'ethno_wear' },
        { companyEntity: { $regex: '^ethno\\s*wear$', $options: 'i' } },
        { designName: { $regex: '^EW-', $options: 'i' } }
      ];
    } else if (department === 'digital_print') {
      filter.department = { $nin: ['stitching', 'ethno_wear'] };
      filter.companyEntity = { $nin: ['Ethno wear', 'Ethnowear', 'Elite Stitching'] };
      if (!filter.category) {
        filter.category = { $ne: 'Stitching' };
      }
      // Allow all digital print designs (including sample designs like SM-18), only exclude stitching PKD- and ethno wear EW- prefixes
      filter.designName = { $not: /^(PKD|EW)-/i };
    } else if (department) {
      filter.department = department;
    }

    if (deptOr) {
      if (!filter.$and) filter.$and = [];
      filter.$and.push({ $or: deptOr });
    }

    if (search && typeof search === 'string' && search.trim()) {
      const cleanSearch = search.trim().slice(0, 100);
      const tokens = cleanSearch.split(/\s+/).filter(Boolean);
      tokens.forEach(tok => {
        const safeTok = tok.replace(/[/\-\\^$*+?.()|[\]{}]/g, '\\$&');
        const searchOr = [
          { designName:     { $regex: safeTok, $options: 'i' } },
          { designerName:   { $regex: safeTok, $options: 'i' } },
          { fabricName:     { $regex: safeTok, $options: 'i' } },
          { colourMatching: { $regex: safeTok, $options: 'i' } },
          { category:       { $regex: safeTok, $options: 'i' } },
          { colors:         { $regex: safeTok, $options: 'i' } },
          { parties:        { $regex: safeTok, $options: 'i' } },
          { partySkuId:     { $regex: safeTok, $options: 'i' } },
        ];
        if (!filter.$and) filter.$and = [];
        filter.$and.push({ $or: searchOr });
      });
    }
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(2000, Math.max(1, Number(limit) || 50));
    const skip = (pageNum - 1) * limitNum;

    // Deterministic sorting with _id tiebreaker so infinite scroll never skips or repeats designs
    let sort = { designName: -1, _id: -1 };
    if (sortBy) {
      const order = sortOrder === 'asc' ? 1 : -1;
      if (sortBy === 'createdAt' || sortBy === 'created_date_time') {
        sort = { created_date_time: order, _id: order };
      } else {
        sort = { [sortBy]: order, _id: order };
      }
    }

    const cacheKey = `designs:${req.originalUrl}`;
    const responsePayload = await designListCache.withCache(cacheKey, 15000, async () => {
      const findQuery = db.Design.find(filter);
      if (!sortBy || sortBy === 'designName' || sortBy === 'category' || sortBy === 'fabricName' || sortBy === 'designerName') {
        findQuery.collation({ locale: 'en_US', numericOrdering: true });
      }

      const [docs, total] = await Promise.all([
        findQuery.sort(sort).skip(skip).limit(limitNum).lean(),
        db.Design.countDocuments(filter),
      ]);

      const normalizedDocs = docs.map(d => ({
        ...d,
        imageUrl: normalizeImageUrl(d.imageUrl, d.designName),
        imageUrl2: normalizeImageUrl(d.imageUrl2, d.designName ? `${d.designName}-2` : ''),
      }));

      return {
        data: normalizedDocs,
        total,
        page: pageNum,
        limit: limitNum,
        pages: Math.max(1, Math.ceil(total / limitNum)),
      };
    });

    res.json(responsePayload);
  } catch (err) {
    logger.error('design.getAll error: %o', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
};

const getOne = async (req, res) => {
  try {
    const doc = await db.Design.findById(req.params.id).lean();
    if (!doc) return res.status(404).json({ error: 'Design not found' });
    doc.imageUrl = normalizeImageUrl(doc.imageUrl, doc.designName);
    doc.imageUrl2 = normalizeImageUrl(doc.imageUrl2, doc.designName ? `${doc.designName}-2` : '');
    res.json(doc);
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error' });
  }
};

const create = async (req, res) => {
  try {
    const body = { ...req.body };
    const reqUser = req.user || {};
    const roleStr = String(reqUser.role || '').toLowerCase();
    const unameStr = String(reqUser.username || '').toLowerCase();
    const isAdminUser = Boolean(
      reqUser.isMainAdmin ||
      reqUser.isAdmin === true ||
      roleStr === 'admin' ||
      roleStr === 'master_admin' ||
      roleStr === 'master' ||
      unameStr === 'admin' ||
      unameStr === 'master'
    );

    if (!isAdminUser) {
      const sampleTaskId = body.sampleTaskId;
      if (!sampleTaskId) {
        return res.status(403).json({
          error: 'Only admins can directly add designs to Design Catalog. Please create a Sample Design first and add it from there.',
        });
      }
      const sampleDoc = db.DesignerTask ? await db.DesignerTask.findById(sampleTaskId).select('_id').lean().catch(() => null) : null;
      if (!sampleDoc) {
        return res.status(403).json({
          error: 'Valid Sample Design is required before adding to Design Catalog.',
        });
      }
    }
    delete body.sampleTaskId;

    if (body.imageUrl) body.imageUrl = normalizeImageUrl(body.imageUrl, body.designName);
    if (body.imageUrl2) body.imageUrl2 = normalizeImageUrl(body.imageUrl2, body.designName ? `${body.designName}-2` : '');

    // Ethnowear strict isolation: zero party info, strictly isolated
    if (body.department === 'ethno_wear' || /^EW-/i.test(body.designName || '')) {
      body.department = 'ethno_wear';
      body.companyEntity = 'Ethno wear';
      body.parties = [];
      body.party = '';
      body.partySkuId = '';
    } else {
      if (body.parties !== undefined) {
        body.parties = Array.isArray(body.parties)
          ? body.parties.map(p => String(p).trim()).filter(Boolean)
          : (typeof body.parties === 'string' && body.parties.trim() ? [body.parties.trim()] : []);
        if (!body.party && body.parties.length > 0) {
          body.party = body.parties[0];
        }
      } else if (body.party && !body.parties) {
        body.parties = typeof body.party === 'string' ? body.party.split(',').map(p => p.trim()).filter(Boolean) : [body.party];
      }
      if (body.party && (!body.parties || body.parties.length === 0)) {
        body.parties = [body.party.trim()];
      }
    }
    const doc = await db.Design.create(body);
    designListCache.clear();
    const result = doc.toObject ? doc.toObject() : doc;
    result.imageUrl = normalizeImageUrl(result.imageUrl, result.designName);
    result.imageUrl2 = normalizeImageUrl(result.imageUrl2, result.designName ? `${result.designName}-2` : '');
    res.status(201).json(result);
  } catch (err) {
    logger.error('design.create error: %o', err);
    if (err.code === 11000) return res.status(400).json({ error: `Design name "${req.body.designName}" already exists.` });
    res.status(500).json({ error: err.message || 'Internal Server Error' });
  }
};

const update = async (req, res) => {
  try {
    const body = { ...req.body };
    if (body.imageUrl) body.imageUrl = normalizeImageUrl(body.imageUrl, body.designName);
    if (body.imageUrl2) body.imageUrl2 = normalizeImageUrl(body.imageUrl2, body.designName ? `${body.designName}-2` : '');

    // Ethnowear strict isolation: zero party info, strictly isolated
    if (body.department === 'ethno_wear' || /^EW-/i.test(body.designName || '')) {
      body.department = 'ethno_wear';
      body.companyEntity = 'Ethno wear';
      body.parties = [];
      body.party = '';
      body.partySkuId = '';
    } else if (body.parties !== undefined) {
      body.parties = Array.isArray(body.parties)
        ? body.parties.map(p => String(p).trim()).filter(Boolean)
        : (typeof body.parties === 'string' && body.parties.trim() ? [body.parties.trim()] : []);
    }
    const doc = await db.Design.findByIdAndUpdate(req.params.id, body, { new: true, runValidators: true }).lean();
    if (!doc) return res.status(404).json({ error: 'Design not found' });
    designListCache.clear();
    doc.imageUrl = normalizeImageUrl(doc.imageUrl, doc.designName);
    doc.imageUrl2 = normalizeImageUrl(doc.imageUrl2, doc.designName ? `${doc.designName}-2` : '');
    res.json(doc);
  } catch (err) {
    logger.error('design.update error: %o', err);
    res.status(500).json({ error: err.message || 'Internal Server Error' });
  }
};

const remove = async (req, res) => {
  try {
    const doc = await db.Design.findByIdAndDelete(req.params.id);
    if (!doc) return res.status(404).json({ error: 'Design not found' });
    designListCache.clear();
    res.json({ message: 'Deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error' });
  }
};

// Get next sequential design number (PKD-1001 for stitching, EW-1 for ethno_wear, ED-709 for digital_print)
const getNextDesignNumber = async (req, res) => {
  try {
    const { department = 'digital_print' } = req.query;
    let prefix = 'ED';
    let filter = {};

    if (department === 'stitching') {
      prefix = 'PKD';
      filter = { $or: [{ department: 'stitching' }, { category: /stitching/i }, { designName: /^PKD/i }] };
    } else if (department === 'ethno_wear') {
      prefix = 'EW';
      filter = { $or: [{ department: 'ethno_wear' }, { designName: /^EW/i }] };
    } else {
      prefix = 'ED';
      filter = { department: { $nin: ['stitching', 'ethno_wear'] }, designName: /^ED/i };
    }

    const designs = await db.Design.find(filter, { designName: 1 }).lean();

    let maxNo = department === 'stitching' ? 1000 : 0;
    designs.forEach(d => {
      if (!d.designName) return;
      const match = String(d.designName).match(new RegExp(`^${prefix}[-_\\s]*(\\d+)`, 'i'));
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNo) maxNo = num;
      }
    });

    const nextNo = `${prefix}-${maxNo + 1}`;
    res.json({
      nextDesignNo: nextNo,
      nextNumber: nextNo,
      nextDesignNumber: nextNo
    });
  } catch (err) {
    logger.error('design.getNextDesignNumber error: %o', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
};
// Get all distinct categories for filter dropdown
const getCategories = async (req, res) => {
  try {
    const { department } = req.query;
    const filter = {};
    if (department === 'stitching') {
      filter.$or = [{ department: 'stitching' }, { category: /stitching/i }, { designName: /^PKD/i }];
    } else if (department === 'ethno_wear') {
      filter.$or = [{ department: 'ethno_wear' }, { designName: /^EW/i }];
    } else if (department === 'digital_print') {
      filter.department = { $nin: ['stitching', 'ethno_wear'] };
      filter.designName = { $not: /^(PKD|EW)-/i };
    }
    const rawCats = await db.Design.distinct('category', Object.keys(filter).length ? filter : undefined);
    const defaultCats = department === 'stitching'
      ? ['SUIT', 'KURTI', 'DUPATTA', 'TOP', 'BOTTOM', 'LEHENGA', 'STITCHING SET', 'KIDS', 'ETHNIC', 'OTHER']
      : department === 'ethno_wear'
      ? ['SUIT', 'KURTI', 'DUPATTA', 'SAREE', 'LEHENGA', 'TOP', 'BOTTOM', 'ETHNIC', 'OTHER']
      : [
          'SUIT', 'KURTI', 'DUPATTA', 'TOP', 'BOTTOM', 'LEHENGA', 'STITCHING SET', 'KIDS', 'ETHNIC',
          'Cotton', 'Polyester', 'Silk', 'Stitching', 'Digital Print'
        ];
    const combined = new Set();
    [...defaultCats, ...(rawCats || [])].forEach(c => {
      if (c && typeof c === 'string' && c.trim()) {
        combined.add(c.trim());
      }
    });
    const sorted = Array.from(combined).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    res.json(sorted);
  } catch (err) {
    logger.error('design.getCategories error: %o', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
};

// Bulk Import PKD Orders with duplicate prevention
const importPKDOrders = async (req, res) => {
  try {
    const { items = [] } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'No items provided for import' });
    }

    // Fetch existing designs to perform fast in-memory duplicate check
    const existingDesigns = await db.Design.find({}, { designName: 1, imageUrl: 1 }).lean();
    const existingNameSet = new Set(existingDesigns.map(d => (d.designName || '').toLowerCase().trim()));
    const existingUrlSet = new Set(existingDesigns.map(d => (d.imageUrl || '').trim()).filter(Boolean));

    const toCreate = [];
    const skippedDetails = [];

    items.forEach((item, index) => {
      let rawOrderNo = String(item.orderNo || item.designName || '').trim();
      let rawPhoto = String(item.photo || item.imageUrl || '').trim();

      if (!rawOrderNo) {
        skippedDetails.push({ row: index + 1, orderNo: 'N/A', reason: 'Missing Order No' });
        return;
      }

      // System Naming Normalization: e.g. "1001" -> "PKD-1001", "pkd 1002" -> "PKD-1002"
      let normalizedName = rawOrderNo.toUpperCase();
      if (!normalizedName.startsWith('PKD-')) {
        const numOnly = normalizedName.replace(/[^0-9]/g, '');
        if (numOnly && !normalizedName.startsWith('ED')) {
          normalizedName = `PKD-${numOnly || normalizedName}`;
        } else if (!normalizedName.includes('-')) {
          normalizedName = `PKD-${normalizedName}`;
        }
      }

      const lowerName = normalizedName.toLowerCase();

      // Check Name Duplicate
      if (existingNameSet.has(lowerName)) {
        skippedDetails.push({ row: index + 1, orderNo: rawOrderNo, normalizedName, reason: `Design Name "${normalizedName}" already exists` });
        return;
      }

      // Check Image Duplicate (if photo provided)
      if (rawPhoto && existingUrlSet.has(rawPhoto)) {
        skippedDetails.push({ row: index + 1, orderNo: rawOrderNo, normalizedName, reason: `Image URL already exists in system` });
        return;
      }

      // Add to set to prevent internal duplicates within the same batch upload
      existingNameSet.add(lowerName);
      if (rawPhoto) existingUrlSet.add(rawPhoto);

      toCreate.push({
        designName: normalizedName,
        imageUrl: rawPhoto,
        department: 'stitching',
        category: 'Stitching',
        status: 'Active',
        notes: `Imported via PKD Orders Sheet (${new Date().toLocaleDateString('en-IN')})`
      });
    });

    let createdDocs = [];
    if (toCreate.length > 0) {
      createdDocs = await db.Design.insertMany(toCreate);
      designListCache.clear();
    }

    res.json({
      success: true,
      createdCount: createdDocs.length,
      skippedCount: skippedDetails.length,
      skippedDetails,
      message: `Successfully imported ${createdDocs.length} PKD Orders (${skippedDetails.length} duplicates skipped).`
    });
  } catch (err) {
    logger.error('design.importPKDOrders error: %o', err);
    res.status(500).json({ error: err.message || 'Failed to import PKD orders' });
  }
};

module.exports = { getAll, getOne, create, update, remove, getCategories, getNextDesignNumber, importPKDOrders };
