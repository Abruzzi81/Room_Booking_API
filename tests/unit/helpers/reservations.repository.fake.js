class ReservationsRepositoryFake {
  constructor(initial = []) {
    this.reservations = initial.map(r => ({ ...r }));
    this.nextId = this.reservations.reduce((max, r) => Math.max(max, Number(r.id) || 0), 0) + 1;
  }
  async findById(id) { return this.reservations.find(r => Number(r.id) === Number(id)) || null; }
  async findByIdWithRoomAndBuilding(id) { return this.findById(id); }
  async findPage(filters = {}) {
    return this.reservations.filter(r =>
      filters.userId === undefined || Number(r.userId) === Number(filters.userId)
    );
  }
  async createWithRoomLock(data) {
    const conflict = this.reservations.some(r =>
      Number(r.roomId) === Number(data.roomId) && r.status !== 'CANCELLED' &&
      new Date(r.startTime) < new Date(data.endTime) &&
      new Date(r.endTime) >= new Date(data.startTime)
    );
    if (conflict) {
      const ConflictError = require('../../../src/errors/conflict.error');
      throw new ConflictError('Reservation overlaps', 'RESERVATION_OVERLAP');
    }
    const reservation = { id: this.nextId++, ...data, status: 'CONFIRMED', cancelledAt: null };
    this.reservations.push(reservation);
    return reservation;
  }
  async updateStatus(id, status) {
    const reservation = await this.findById(id);
    if (!reservation) return null;
    reservation.status = status;
    if (status === 'CANCELLED' && reservation.cancelledAt == null) {
      reservation.cancelledAt = new Date().toISOString();
    }
    return reservation;
  }
}
module.exports = ReservationsRepositoryFake;
