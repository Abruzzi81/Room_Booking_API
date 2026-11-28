
const ConflictError = require('../../errors/conflict.error');
const AppError = require('../../errors/app.error');
const NotFoundError = require('../../errors/not-found.error');
const defaultEventBus = require('../../events/event-bus');

class ReservationsService {
  constructor(reservationsRepository, roomsRepository, now = () => new Date(), eventBus = defaultEventBus) {
    this.reservationsRepository = reservationsRepository;
    this.roomsRepository = roomsRepository;
    this.now = now;
    this.eventBus = eventBus;
  }

  async getAllReservations(query = {}, currentUser) {
    if (currentUser.role === 'USER' && query.userId !== undefined) {
      throw new AppError(
        'USER cannot filter reservations by userId',
        403,
        'FORBIDDEN'
      );
    }

    const filters = { ...query };

    if (currentUser.role === 'USER') {
      filters.userId = Number(currentUser.id);
    }

    return this.reservationsRepository.findPage(filters);
  }

  async getReservationById(id, currentUser) {
    const reservation =
      await this.reservationsRepository.findByIdWithRoomAndBuilding(id);

    if (
      !reservation ||
      (
        currentUser.role !== 'ADMIN' &&
        Number(reservation.userId) !== Number(currentUser.id)
      )
    ) {
      throw new NotFoundError('Reservation not found');
    }

    return reservation;
  }

  async createReservation(data, userId) {
    const room = await this.roomsRepository.findById(data.roomId);

    if (!room) {
      throw new NotFoundError('Room not found');
    }

    const startTime = new Date(data.startTime);
    const endTime = new Date(data.endTime);
    const durationMs = endTime.getTime() - startTime.getTime();

    const MIN_DURATION = 15 * 60 * 1000;
    const MAX_DURATION = 8 * 60 * 60 * 1000;

    if (durationMs < MIN_DURATION || durationMs > MAX_DURATION) {
      throw new AppError(
        'Invalid reservation duration',
        400,
        'VALIDATION_ERROR'
      );
    }

    if (
      Number.isNaN(startTime.getTime()) ||
      Number.isNaN(endTime.getTime()) ||
      startTime >= endTime
    ) {
      throw new AppError(
        'Invalid reservation time range',
        400,
        'VALIDATION_ERROR'
      );
    }

    if (startTime <= this.now()) {
      throw new AppError(
        'Reservation must start in the future',
        400,
        'VALIDATION_ERROR'
      );
    }

    if (
      !Number.isInteger(data.participants) ||
      data.participants <= 0 ||
      data.participants > room.capacity
    ) {
      throw new AppError(
        'Invalid number of participants',
        400,
        'VALIDATION_ERROR'
      );
    }

    const created = await this.reservationsRepository.createWithRoomLock({
      roomId: data.roomId,
      userId: Number(userId),
      title: data.title,
      participants: data.participants,
      startTime,
      endTime
    });

    // createWithRoomLock resolves only after its transaction has committed.
    await this.eventBus.publish('reservation.created', {
      reservationId: created.id,
      roomId: created.roomId,
      userId: created.userId,
      startTime: created.startTime,
      endTime: created.endTime
    });

    return created;
  }

  async cancelReservation(id, currentUser) {
    const reservation = await this.reservationsRepository.findById(id);

    if (
      !reservation ||
      (
        currentUser.role !== 'ADMIN' &&
        Number(reservation.userId) !== Number(currentUser.id)
      )
    ) {
      throw new NotFoundError('Reservation not found');
    }

    if (reservation.status === 'CANCELLED') {
      return reservation;
    }

    if (reservation.status !== 'CONFIRMED') {
      throw new ConflictError(
        'Only confirmed reservations can be cancelled',
        'INVALID_STATE_TRANSITION'
      );
    }

    if (new Date(reservation.startTime).getTime() <= this.now().getTime()) {
      throw new ConflictError(
        'Cannot cancel a reservation that has already started',
        'RESERVATION_ALREADY_STARTED'
      );
    }

    const cancelled = await this.reservationsRepository.updateStatus(
      id,
      'CANCELLED',
      this.now().toISOString()
    );

    // Publish only after the status update succeeds. The early return above
    // keeps repeated (idempotent) cancellations from publishing again.
    await this.eventBus.publish('reservation.cancelled', {
      reservationId: cancelled.id,
      roomId: cancelled.roomId,
      userId: cancelled.userId,
      cancelledBy: Number(currentUser.id),
      cancelledByRole: currentUser.role
    });

    return cancelled;
  }
}

module.exports = ReservationsService;
