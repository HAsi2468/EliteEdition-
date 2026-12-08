const express = require('express');
const signedDocumentController = require('../../controllers/signedDocument.controller');

const router = express.Router();

// 1. Upload signed copy (up to 2 images)
router.post('/upload', signedDocumentController.uploadSignedCopy);

// 2. Get signed documents for review / queue
router.get('/approvals', signedDocumentController.getSignedDocuments);

// 3. Bulk approve or reject signed documents (admin only)
router.patch('/bulk-approval', signedDocumentController.bulkUpdateApprovalStatus);

// 4. Approve or reject signed document (admin only)
router.patch('/:docType/:id/approval', signedDocumentController.updateApprovalStatus);

// 5. Resolve a signed document by docType and id for chat deep-linking
router.get('/resolve/:docType/:id', signedDocumentController.resolveSignedDocument);

module.exports = router;
