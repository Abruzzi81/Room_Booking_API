
class ReservationsRepositoryMemory {
  constructor(initialReservations = []) {
    this.reservations = initialReservations.map(r => ({ ...r }));
    this.nextId = this.reservations.length
      ? Math.max(...this.reservations.map(r => r.id)) + 1
      : 1;
  }

  async findAll() {
    return this.reservations;
  }

  async findByRoomId(roomId) {
    return this.reservations.filter(
      r => Number(r.roomId) === Number(roomId)
    );
  }

  async findById(id) {
    return this.reservations.find(
      r => Number(r.id) === Number(id)
    ) || null;
  }

  async findByIdWithRoomAndBuilding(id) {
    return this.findById(id);
  }

  async findPage(filters = {}) {
    let results = [...this.reservations];

    if (filters.userId !== undefined) {
      results = results.filter(
        r => Number(r.userId) === Number(filters.userId)
      );
    }

    if (filters.roomId !== undefined) {
      results = results.filter(
        r => Number(r.roomId) === Number(filters.roomId)
      );
    }

    return {
      data: results,
      meta: {
        total: results.length
      }
    };
  }

  async createWithRoomLock(data) {
    const conflict = this.reservations.find(r =>
      Number(r.roomId) === Number(data.roomId) &&
      r.status === 'CONFIRMED' &&
      new Date(r.startTime) < new Date(data.endTime) &&
      new Date(r.endTime) > new Date(data.startTime)
    );

    if (conflict) {
      const ConflictError = require('../../errors/conflict.error');
      throw new ConflictError(
        'Room is already booked',
        'ROOM_ALREADY_BOOKED'
      );
    }

    const reservation = {
      id: this.nextId++,
      ...data,
      status: 'CONFIRMED',
      createdAt: new Date().toISOString(),
      cancelledAt: null
    };

    this.reservations.push(reservation);
    return reservation;
  }

  async updateStatus(id, status, cancelledAt = null) {
    const reservation = await this.findById(id);

    if (!reservation) return null;

    reservation.status = status;

    if (status === 'CANCELLED') {
      reservation.cancelledAt = cancelledAt;
    }

    return reservation;
  }
}

module.exports = ReservationsRepositoryMemory;
