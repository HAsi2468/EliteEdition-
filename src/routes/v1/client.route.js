const express = require('express');
const clientController = require('../../controllers/client.controller');
const { requireAdmin: tenancyRequireAdmin, guardClientSelfAccess } = require('../../middlewares/clientTenancyGuard');
const { requireAdmin } = require('../../middlewares/auth.middleware');
const { authLimiter } = require('../../middlewares/rateLimiter');

const router = express.Router();

router.post('/login', authLimiter, clientController.clientLogin);
router.get('/me', guardClientSelfAccess, clientController.getMyClientProfile);
router.put('/profile/:id', guardClientSelfAccess, clientController.updateClientProfile);

router.get('/', tenancyRequireAdmin, requireAdmin, clientController.getClients);
router.post('/', tenancyRequireAdmin, requireAdmin, clientController.createClient);
router.get('/:id', guardClientSelfAccess, clientController.getClientById);
router.put('/:id', tenancyRequireAdmin, requireAdmin, clientController.updateClient);
router.delete('/:id', tenancyRequireAdmin, requireAdmin, clientController.deleteClient);

module.exports = router;

