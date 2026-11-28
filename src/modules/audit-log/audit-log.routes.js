const { Router } = require('express');
const { authorize } = require('../../middleware/auth.middleware');
const controller = require('./audit-log.controller');

const router = Router();
router.get('/', authorize('ADMIN'), controller.getAuditLog);
module.exports = router;
