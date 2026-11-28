const db = require('../../db');

async function findPage({ eventType, page = 1, limit = 20 } = {}) {
  const base = () => {
    const q = db('audit_log');
    if (eventType) q.where({ event_type: eventType });
    return q;
  };
  const [{ count }] = await base().count('* as count');
  const rows = await base().select('id', 'event_type as eventType', 'payload', 'created_at as createdAt')
    .orderBy('created_at', 'desc').orderBy('id', 'desc')
    .limit(limit).offset((page - 1) * limit);
  const total = Number(count);
  return { data: rows, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

module.exports = { findPage };
