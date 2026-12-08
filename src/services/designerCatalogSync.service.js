const mongoose = require('mongoose');
const db = require('../db/models');
const logger = require('../config/logger');
const { normalizeImageUrl } = require('../utils/imageUrlHelper');
const { emitSocketEvent } = require('../utils/socketEmitHelper');

/**
 * Determine whether a DesignerTask is currently in an Approved state.
 */
function isTaskApproved(task) {
  if (!task) return false;
  const st = String(task.status || '').trim().toUpperCase();
  const fn = String(task.finalDesignStatus || '').trim().toUpperCase();
  return st === 'APPROVED' || fn === 'APPROVED' || fn === 'APPROVED SAMPLE';
}

/**
 * Normalize an array or comma-separated string into a unique trimmed string list.
 */
function normalizeList(arrVal, strVal) {
  const items = Array.isArray(arrVal)
    ? arrVal
    : (typeof strVal === 'string' ? strVal.split(',') : []);
  const seen = new Set();
  const out = [];
  for (const raw of items) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

/**
 * Collect ordered unique image URLs from all DesignerTask stages.
 */
function collectTaskImages(task) {
  const candidates = [
    ...(Array.isArray(task?.finalDesignImages) ? task.finalDesignImages : []),
    task?.outputImage,
    ...(Array.isArray(task?.outputImages) ? task.outputImages : []),
    ...(Array.isArray(task?.colourMatchingImages) ? task.colourMatchingImages : []),
    ...(Array.isArray(task?.drowDesignImages) ? task.drowDesignImages : []),
    task?.sampleImage,
  ];
  const seen = new Set();
  const urls = [];
  for (const raw of candidates) {
    const clean = String(raw || '').trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    urls.push(clean);
  }
  return urls;
}

/**
 * Idempotently push an Approved DesignerTask into Design Catalogue (`Design` collection).
 * Safe to invoke repeatedly from controllers, 1-click UI actions, or automated bots.
 */
async function syncApprovedTaskToCatalog({ req = null, task, source = 'auto_approval' } = {}) {
  try {
    if (!task || !isTaskApproved(task)) {
      return { synced: false, reason: 'not_approved' };
    }

    const designName = String(task.designName || task.taskNo || '').trim();
    if (!designName) {
      return { synced: false, reason: 'missing_design_name' };
    }

    const images = collectTaskImages(task);
    const primaryImg = images[0] ? normalizeImageUrl(images[0], designName) : '';
    const secondaryImg = images[1] ? normalizeImageUrl(images[1], `${designName}-2`) : '';

    const designersList = normalizeList(task.designers, task.designerName);
    const cmList = normalizeList(task.colourMatches, task.colourMatching);
    const fabricsList = normalizeList(task.fabrics, task.fabricName);
    const partiesList = normalizeList(task.parties, task.party);

    const designerNameStr = designersList.join(', ');
    const cmStr = cmList.join(', ');
    const fabricNameStr = fabricsList.join(', ');

    let existingDesign = null;
    if (task.catalogDesignId && mongoose.Types.ObjectId.isValid(String(task.catalogDesignId))) {
      existingDesign = await db.Design.findById(task.catalogDesignId);
    }
    if (!existingDesign) {
      existingDesign = await db.Design.findOne({ designName }).collation({ locale: 'en', strength: 2 });
    }

    let resultDesign = existingDesign;
    let created = false;
    let catalogModified = false;

    if (existingDesign) {
      if (!existingDesign.imageUrl && primaryImg) {
        existingDesign.imageUrl = primaryImg;
        catalogModified = true;
      }
      if (!existingDesign.imageUrl2 && secondaryImg) {
        existingDesign.imageUrl2 = secondaryImg;
        catalogModified = true;
      }
      if (!existingDesign.designerName && designerNameStr) {
        existingDesign.designerName = designerNameStr;
        catalogModified = true;
      }
      if (!existingDesign.colourMatching && cmStr) {
        existingDesign.colourMatching = cmStr;
        catalogModified = true;
      }
      if (!existingDesign.fabricName && fabricNameStr) {
        existingDesign.fabricName = fabricNameStr;
        catalogModified = true;
      }
      if (!existingDesign.colors && task.colors) {
        existingDesign.colors = String(task.colors).trim();
        catalogModified = true;
      }
      if (!existingDesign.category && task.category) {
        existingDesign.category = String(task.category).trim();
        catalogModified = true;
      }
      if ((!Array.isArray(existingDesign.parties) || existingDesign.parties.length === 0) && partiesList.length > 0) {
        existingDesign.parties = partiesList;
        catalogModified = true;
      }
      if (catalogModified) {
        await existingDesign.save();
      }
    } else {
      const catalogPayload = {
        designName,
        designerName: designerNameStr,
        colourMatching: cmStr,
        fabricName: fabricNameStr,
        colors: String(task.colors || '').trim(),
        category: String(task.category || 'ALLOWER').trim() || 'ALLOWER',
        department: 'digital_print',
        imageUrl: primaryImg,
        imageUrl2: secondaryImg,
        notes: String(task.notes || '').trim(),
        status: 'Active',
        parties: partiesList,
        party: partiesList[0] || '',
      };

      try {
        resultDesign = await db.Design.create(catalogPayload);
        created = true;
        catalogModified = true;
      } catch (createErr) {
        if (createErr?.code === 11000) {
          resultDesign = await db.Design.findOne({ designName }).collation({ locale: 'en', strength: 2 });
        } else {
          throw createErr;
        }
      }
    }

    if (resultDesign) {
      const targetId = String(resultDesign._id);
      let taskChanged = false;
      if (!task.isCatalogUploaded) {
        task.isCatalogUploaded = true;
        taskChanged = true;
      }
      if (String(task.catalogDesignId || '') !== targetId) {
        task.catalogDesignId = targetId;
        taskChanged = true;
      }
      if (taskChanged && typeof task.save === 'function') {
        await task.save();
      }

      if (req && catalogModified) {
        const plainDesign = resultDesign.toObject ? resultDesign.toObject() : resultDesign;
        emitSocketEvent(req, 'design-updated', {
          ...plainDesign,
          source,
          created,
        });
      }

      logger.info(
        `[DesignerCatalogSync] Task ${task.taskNo || task._id} (${designName}) ${created ? 'created' : 'linked'} -> Design ${targetId} (${source})`
      );
      return { synced: true, created, design: resultDesign };
    }

    return { synced: false, reason: 'unresolved_catalog_doc' };
  } catch (err) {
    logger.error('[DesignerCatalogSync] Failed syncing approved task to Design Catalogue: %o', err);
    return { synced: false, error: err.message };
  }
}

module.exports = {
  isTaskApproved,
  syncApprovedTaskToCatalog,
};
