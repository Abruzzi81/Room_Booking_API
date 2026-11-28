const ReservationsService = require('../../src/modules/reservations/reservations.service');
const ConflictError = require('../../src/errors/conflict.error');

describe('ReservationsService event publishing', () => {
  const now = () => new Date('2035-01-01T08:00:00.000Z');
  const rooms = { findById: jest.fn().mockResolvedValue({ id: 3, capacity: 10 }) };
  const eventBus = { publish: jest.fn().mockResolvedValue(undefined) };
  const reservation = {
    id: 12, roomId: 3, userId: 7, status: 'CONFIRMED',
    startTime: '2035-01-01T10:00:00.000Z', endTime: '2035-01-01T11:00:00.000Z'
  };

  beforeEach(() => jest.clearAllMocks());

  test('publishes reservation.created after successful creation', async () => {
    const repo = { createWithRoomLock: jest.fn().mockResolvedValue(reservation) };
    const service = new ReservationsService(repo, rooms, now, eventBus);
    await service.createReservation({
      roomId: 3, title: 'Test', participants: 2,
      startTime: reservation.startTime, endTime: reservation.endTime
    }, 7);
    expect(eventBus.publish).toHaveBeenCalledWith('reservation.created', expect.objectContaining({
      reservationId: 12, roomId: 3, userId: 7
    }));
  });

  test('does not publish reservation.created when creation fails', async () => {
    const repo = {
      createWithRoomLock: jest.fn().mockRejectedValue(
        new ConflictError('collision', 'ROOM_ALREADY_BOOKED'))
    };
    const service = new ReservationsService(repo, rooms, now, eventBus);
    await expect(service.createReservation({
      roomId: 3, title: 'Test', participants: 2,
      startTime: reservation.startTime, endTime: reservation.endTime
    }, 7)).rejects.toThrow();
    expect(eventBus.publish).not.toHaveBeenCalled();
  });

  test('publishes cancellation only once; repeated cancellation is idempotent', async () => {
    const repo = {
      findById: jest.fn().mockResolvedValueOnce(reservation).mockResolvedValueOnce({ ...reservation, status: 'CANCELLED' }),
      updateStatus: jest.fn().mockResolvedValue({ ...reservation, status: 'CANCELLED' })
    };
    const service = new ReservationsService(repo, rooms, now, eventBus);
    await service.cancelReservation(12, { id: 99, role: 'ADMIN' });
    await service.cancelReservation(12, { id: 99, role: 'ADMIN' });
    expect(eventBus.publish).toHaveBeenCalledTimes(1);
    expect(eventBus.publish).toHaveBeenCalledWith('reservation.cancelled', expect.objectContaining({
      reservationId: 12, cancelledBy: 99
    }));
  });
});
