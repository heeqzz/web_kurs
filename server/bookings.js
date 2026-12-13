import { Router } from 'express';
import { db } from './db.js';
import { fail, parseId } from './resources.js';
import { requireAdmin } from './auth.js';
import { completeTravelDetails, makeContract } from './profile.js';

const select = `SELECT b.id, b.voucher_id, b.arrival, b.price, b.status, b.created_at, a.login,
    h.h_name, h.country, r.recreation, v.length_of_stay, p.surname, p.name, p.patronymic, p.number_phone,
    bc.contract_id
  FROM booking b JOIN account a ON a.id = b.account_id
  LEFT JOIN account_profile p ON p.account_id = a.id
  LEFT JOIN booking_contract bc ON bc.booking_id = b.id
  JOIN voucher v ON v.ID_voucher = b.voucher_id
  LEFT JOIN hotel h ON h.ID_hotel = v.v_ID_hotel
  LEFT JOIN recreation r ON r.ID_recreation = v.v_ID_recreation`;

export const catalog = Router();
catalog.get('/', async (_req, res) => {
  const [rows] = await db.query(
    `SELECT v.ID_voucher, v.v_cost, v.length_of_stay, h.h_name, h.country, h.category, r.recreation
     FROM voucher v LEFT JOIN hotel h ON h.ID_hotel = v.v_ID_hotel
     LEFT JOIN recreation r ON r.ID_recreation = v.v_ID_recreation ORDER BY v.ID_voucher DESC`,
  );
  res.json(rows);
});

export const bookings = Router();
bookings.get('/', async (req, res) => {
  const clientOnly = req.account.role !== 'admin';
  const [rows] = await db.execute(select + (clientOnly ? ' WHERE b.account_id = ?' : '') + ' ORDER BY b.id DESC',
    clientOnly ? [req.account.id] : []);
  res.json(rows);
});

bookings.post('/', async (req, res) => {
  if (req.account.role !== 'client') fail(403, 'Заявки оформляются из аккаунта клиента.');
  if (!Number(req.account.hasProfile)) fail(409, 'Сначала заполните ФИО и телефон.');
  if (!Number(req.account.hasTravelDetails)) fail(409, 'Сначала заполните адрес и паспортные данные.');
  const voucherId = parseId(req.body?.voucherId);
  const arrival = req.body?.arrival;
  if (typeof arrival !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(arrival)) fail(400, 'Укажите дату заезда.');
  const date = new Date(arrival + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== arrival) fail(400, 'Укажите корректную дату.');
  if (arrival < new Date().toISOString().slice(0, 10)) fail(400, 'Дата заезда уже прошла.');
  const [created] = await db.execute(
    `INSERT INTO booking (account_id, voucher_id, arrival, price)
     SELECT p.account_id, v.ID_voucher, ?, v.v_cost FROM account_profile p
     JOIN client c ON p.client_id = c.ID_client JOIN voucher v ON v.ID_voucher = ?
     WHERE p.account_id = ? AND ${completeTravelDetails}`, [arrival, voucherId, req.account.id],
  );
  if (!created.affectedRows) {
    const [[voucher]] = await db.execute('SELECT ID_voucher FROM voucher WHERE ID_voucher = ?', [voucherId]);
    if (!voucher) fail(404, 'Путёвка не найдена.');
    fail(409, 'Обновите страницу и проверьте адрес и паспортные данные.');
  }
  res.status(201).json({ id: created.insertId, status: 'pending' });
});

bookings.patch('/:id', requireAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  const status = req.body?.status;
  if (!['confirmed', 'rejected'].includes(status)) fail(400, 'Недопустимый статус заявки.');
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[booking]] = await connection.execute('SELECT * FROM booking WHERE id = ? FOR UPDATE', [id]);
    if (!booking) fail(404, 'Заявка не найдена.');
    if (booking.status !== 'pending' && !(booking.status === 'confirmed' && status === 'confirmed')) {
      fail(409, 'Заявка уже обработана. Обновите список.');
    }
    const contract_id = status === 'confirmed' ? await makeContract(connection, booking) : null;
    await connection.execute('UPDATE booking SET status = ? WHERE id = ?', [status, id]);
    await connection.commit();
    res.json({ id, status, contract_id });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
});

bookings.delete('/:id', requireAdmin, async (req, res) => {
  const [result] = await db.execute('DELETE FROM booking WHERE id = ?', [parseId(req.params.id)]);
  if (!result.affectedRows) fail(404, 'Заявка не найдена.');
  res.status(204).end();
});
