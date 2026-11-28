const ReservationsService = require('../../src/modules/reservations/reservations.service');
const ReservationsRepositoryFake = require('./helpers/reservations.repository.fake');
const RoomsRepositoryFake = require('./helpers/rooms.repository.fake');

const NOW = new Date('2030-01-01T08:00:00.000Z');
const future = (mins) => new Date(NOW.getTime() + mins * 60000);
const iso = (mins) => future(mins).toISOString();
const user = { id: 7, role: 'USER' };
const admin = { id: 99, role: 'ADMIN' };
const owner = 7;

function setup({ reservations = [], rooms } = {}) {
  const reservationsRepository = new ReservationsRepositoryFake(reservations);
  const roomsRepository = new RoomsRepositoryFake(rooms);
  const service = new ReservationsService(reservationsRepository, roomsRepository, () => new Date(NOW));
  return { service, reservationsRepository, roomsRepository };
}
function reservation(overrides = {}) {
  return {
    id: 1, roomId: 1, userId: owner, title: 'Test',
    startTime: iso(60), endTime: iso(120), status: 'CONFIRMED', cancelledAt: null,
    ...overrides
  };
}
function createData(start = 60, end = 120, overrides = {}) {
  return { roomId: 1, title: 'New reservation', startTime: iso(start), endTime: iso(end), participants: 3, ...overrides };
}

describe('ReservationsService – createReservation', () => {
  test.each([
    ['partial overlap', 90, 150],
    ['contained in existing', 70, 110],
    ['contains existing', 30, 180],
  ])('rejects %s', async (_name, start, end) => {
    const { service } = setup({ reservations: [reservation()] });
    await expect(service.createReservation(createData(start, end), user.id))
      .rejects.toMatchObject({ code: 'RESERVATION_OVERLAP' });
  });

  test('allows intervals that touch exactly at an endpoint', async () => {
    const { service } = setup({ reservations: [reservation()] });
    await expect(service.createReservation(createData(120, 180), user.id)).resolves.toMatchObject({ status: 'CONFIRMED' });
  });

  test('allows reservation in a different room at the same time', async () => {
    const { service } = setup({ reservations: [reservation()], rooms: [{id:1,capacity:30},{id:2,capacity:15}] });
    await expect(service.createReservation(createData(60, 120, { roomId: 2 }), user.id)).resolves.toMatchObject({ roomId: 2 });
  });

  test('CANCELLED reservation does not block the time slot', async () => {
    const { service } = setup({ reservations: [reservation({ status: 'CANCELLED' })] });
    await expect(service.createReservation(createData(), user.id)).resolves.toMatchObject({ status: 'CONFIRMED' });
  });

  test('participants equal to room capacity are allowed', async () => {
    const { service } = setup({ rooms: [{ id: 1, capacity: 3 }] });
    await expect(service.createReservation(createData(60, 120, { participants: 3 }), user.id)).resolves.toMatchObject({ roomId: 1 });
  });

  test('capacity + 1 participants are rejected', async () => {
    const { service } = setup({ rooms: [{ id: 1, capacity: 3 }] });
    await expect(service.createReservation(createData(60, 120, { participants: 4 }), user.id))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  test.each([
    ['minimum 15 minutes', 15, true],
    ['maximum 8 hours', 480, true],
    ['14 minutes', 14, false],
    ['8 hours and 1 minute', 481, false],
  ])('duration rule: %s', async (_name, duration, allowed) => {
    const { service } = setup();
    const call = service.createReservation(createData(60, 60 + duration), user.id);
    if (allowed) await expect(call).resolves.toMatchObject({ status: 'CONFIRMED' });
    else await expect(call).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  test('rejects a start time in the past or at now', async () => {
    const { service } = setup();
    await expect(service.createReservation(createData(-1, 30), user.id))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});

describe('ReservationsService – cancelReservation', () => {
  test('rejects cancellation after reservation has started', async () => {
    const { service } = setup({ reservations: [reservation({ startTime: iso(-30), endTime: iso(60) })] });
    await expect(service.cancelReservation(1, user))
      .rejects.toMatchObject({ code: 'RESERVATION_ALREADY_STARTED' });
  });

  test('cancelling twice is idempotent and cancelledAt remains unchanged', async () => {
    const { service, reservationsRepository } = setup({ reservations: [reservation()] });
    const first = await service.cancelReservation(1, user);
    const cancelledAt = first.cancelledAt;
    const second = await service.cancelReservation(1, user);
    expect(second.status).toBe('CANCELLED');
    expect(second.cancelledAt).toBe(cancelledAt);
  });

  test('USER cannot cancel another user reservation', async () => {
    const { service } = setup({ reservations: [reservation({ userId: 88 })] });
    await expect(service.cancelReservation(1, user)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  test('ADMIN can cancel another user reservation', async () => {
    const { service } = setup({ reservations: [reservation({ userId: 88 })] });
    await expect(service.cancelReservation(1, admin)).resolves.toMatchObject({ status: 'CANCELLED' });
  });
});


describe('ReservationsService – event publishing (Zadanie 4)', () => {
  function setupWithEventBus({ reservations = [], rooms } = {}) {
    const reservationsRepository = new ReservationsRepositoryFake(reservations);
    const roomsRepository = new RoomsRepositoryFake(rooms);
    const eventBus = { publish: jest.fn().mockResolvedValue(undefined) };
    const service = new ReservationsService(
      reservationsRepository,
      roomsRepository,
      () => new Date(NOW),
      eventBus
    );
    return { service, eventBus };
  }

  test('publishes reservation.created after successful creation', async () => {
    const { service, eventBus } = setupWithEventBus();
    const created = await service.createReservation(createData(), user.id);

    expect(eventBus.publish).toHaveBeenCalledTimes(1);
    expect(eventBus.publish).toHaveBeenCalledWith('reservation.created', {
      reservationId: created.id,
      roomId: created.roomId,
      userId: created.userId,
      startTime: created.startTime,
      endTime: created.endTime
    });
  });

  test('does not publish reservation.created when creation fails', async () => {
    const { service, eventBus } = setupWithEventBus({
      reservations: [reservation()]
    });

    await expect(
      service.createReservation(createData(90, 150), user.id)
    ).rejects.toMatchObject({ code: 'RESERVATION_OVERLAP' });

    expect(eventBus.publish).not.toHaveBeenCalled();
  });

  test('publishes reservation.cancelled once; repeated cancellation publishes nothing more', async () => {
    const { service, eventBus } = setupWithEventBus({
      reservations: [reservation()]
    });

    await service.cancelReservation(1, user);
    await service.cancelReservation(1, user);

    expect(eventBus.publish).toHaveBeenCalledTimes(1);
    expect(eventBus.publish).toHaveBeenCalledWith('reservation.cancelled', {
      reservationId: 1,
      roomId: 1,
      userId: owner,
      cancelledBy: user.id,
      cancelledByRole: user.role
    });
  });

  test('does not publish reservation.cancelled when cancellation fails', async () => {
    const { service, eventBus } = setupWithEventBus({
      reservations: [reservation({ startTime: iso(-30), endTime: iso(60) })]
    });

    await expect(service.cancelReservation(1, user))
      .rejects.toMatchObject({ code: 'RESERVATION_ALREADY_STARTED' });

    expect(eventBus.publish).not.toHaveBeenCalled();
  });
});
