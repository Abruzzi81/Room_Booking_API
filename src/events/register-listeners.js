const db = require('../db');
const eventBus = require('./event-bus');

let registered = false;

function registerListeners() {
  if (registered) return;
  registered = true;

  eventBus.on('reservation.created', async (payload) => {
    await db('audit_log').insert({ event_type: 'reservation.created', payload });
  });

  eventBus.on('reservation.cancelled', async (payload) => {
    await db('audit_log').insert({ event_type: 'reservation.cancelled', payload });
  });

  eventBus.on('reservation.cancelled', async (payload) => {
    if (String(payload.cancelledByRole).toUpperCase() !== 'ADMIN' ||
        Number(payload.cancelledBy) === Number(payload.userId)) return;

    const owner = await db('users').select('email').where({ id: payload.userId }).first();
    if (owner) {
      console.log(`[notification] to: ${owner.email} reservation ${payload.reservationId} was cancelled by ADMIN`);
    }
  });
}

module.exports = registerListeners;
