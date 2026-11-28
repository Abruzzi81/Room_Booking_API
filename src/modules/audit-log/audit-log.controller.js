const repository = require('./audit-log.repository.knex');

async function getAuditLog(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const eventType = req.query.eventType;
    const result = await repository.findPage({ page, limit, eventType });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

module.exports = { getAuditLog };
