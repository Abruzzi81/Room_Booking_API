const request = require('supertest');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { createApp } = require('../../src/app');
const db = require('../../src/db');
const config = require('../../src/config');

const app = createApp();
const future = (hours) => new Date(Date.now() + hours * 3600000).toISOString();
const reservationBody = (roomId, offsetHours = 2) => ({
  roomId,
  title: 'Integration reservation',
  participants: 4,
  startTime: future(offsetHours),
  endTime: future(offsetHours + 1),
});

let buildingId;
let roomId;
let adminId;
let adminToken;

async function registerAndLogin(email, password = 'IntegrationPass123') {
  const register = await request(app).post('/api/auth/register').send({ email, password });
  expect(register.status).toBe(201);
  const login = await request(app).post('/api/auth/login').send({ email, password });
  expect(login.status).toBe(200);
  return { user: register.body, token: login.body.accessToken };
}

async function createReservation(token, body) {
  return request(app).post('/api/reservations').set('Authorization', `Bearer ${token}`).send(body);
}

beforeAll(async () => {
  await db.migrate.latest({ directory: './migrations' });
});

beforeEach(async () => {
  // Wyczyść wyłącznie tabelę w bazie testowej, cascade resetuje dane zależne.
  await db.raw('TRUNCATE TABLE reservations, rooms, buildings, users RESTART IDENTITY CASCADE');
  const [building] = await db('buildings').insert({ name: 'Integration Building', address: 'Test Street 1' }).returning('id');
  buildingId = building.id;
  const [room] = await db('rooms').insert({ building_id: buildingId, name: 'INT-101', capacity: 20 }).returning('id');
  roomId = room.id;
  const passwordHash = await bcrypt.hash('AdminIntegrationPass123', 4);
  const [admin] = await db('users').insert({ email: 'admin.integration@example.test', password_hash: passwordHash, role: 'ADMIN' }).returning('id');
  adminId = admin.id;
  adminToken = jwt.sign({ role: 'ADMIN' }, config.JWT_SECRET, { subject: String(adminId), expiresIn: '1h', algorithm: 'HS256' });
});

afterAll(async () => {
  await db.destroy();
});

test('registration, login and GET /api/auth/me', async () => {
  const { user, token } = await registerAndLogin('first.integration@example.test');
  expect(user).toMatchObject({ email: 'first.integration@example.test', role: 'USER' });
  const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
  expect(me.status).toBe(200);
  expect(me.body).toMatchObject({ id: user.id, email: user.email, role: 'USER' });
});

test('POST reservation returns 201, Location and row exists in database', async () => {
  const { token, user } = await registerAndLogin('reservation.integration@example.test');
  const response = await createReservation(token, reservationBody(roomId));
  expect(response.status).toBe(201);
  expect(response.headers.location).toBe(`/api/reservations/${response.body.id}`);
  const row = await db('reservations').where({ id: response.body.id }).first();
  expect(row).toMatchObject({ room_id: roomId, user_id: user.id, title: 'Integration reservation', status: 'CONFIRMED' });
});

test('invalid request body returns 400 with validation details', async () => {
  const { token } = await registerAndLogin('invalid.integration@example.test');
  const response = await createReservation(token, { roomId, title: 'x' });
  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe('VALIDATION_ERROR');
  expect(response.body.error.details).toEqual(expect.arrayContaining([expect.objectContaining({ field: expect.any(String) })]));
});

test('request without token returns 401', async () => {
  const response = await request(app).get('/api/rooms');
  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe('UNAUTHORIZED');
});

test('USER cannot create a room and receives 403', async () => {
  const { token } = await registerAndLogin('forbidden.integration@example.test');
  const response = await request(app).post('/api/rooms').set('Authorization', `Bearer ${token}`).send({ name: 'No Access', capacity: 5, buildingId });
  expect(response.status).toBe(403);
  expect(response.body.error.code).toBe('FORBIDDEN');
});

test('USER cannot retrieve another user reservation and receives 404', async () => {
  const first = await registerAndLogin('owner.integration@example.test');
  const second = await registerAndLogin('other.integration@example.test');
  const created = await createReservation(first.token, reservationBody(roomId));
  const response = await request(app).get(`/api/reservations/${created.body.id}`).set('Authorization', `Bearer ${second.token}`);
  expect(response.status).toBe(404);
  expect(response.body.error.code).toBe('NOT_FOUND');
});

test('overlapping reservation returns 409 ROOM_ALREADY_BOOKED', async () => {
  const { token } = await registerAndLogin('collision.integration@example.test');
  const body = reservationBody(roomId);
  const first = await createReservation(token, body);
  expect(first.status).toBe(201);
  const collision = await createReservation(token, { ...body, title: 'Collision attempt' });
  expect(collision.status).toBe(409);
  expect(collision.body.error.code).toBe('ROOM_ALREADY_BOOKED');
});

test('pagination reports total and returns fewer data items than total', async () => {
  const { token } = await registerAndLogin('pagination.integration@example.test');
  await createReservation(token, reservationBody(roomId, 2));
  await createReservation(token, reservationBody(roomId, 4));
  await createReservation(token, reservationBody(roomId, 6));
  const response = await request(app).get('/api/reservations?page=1&limit=2').set('Authorization', `Bearer ${token}`);
  expect(response.status).toBe(200);
  expect(response.body.meta.total).toBe(3);
  expect(response.body.data).toHaveLength(2);
});
