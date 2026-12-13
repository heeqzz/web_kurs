import { fail, readFields, resources } from './resources.js';

const travelFields = resources.clients.fields
  .filter(field => ['c_adress', 'series_of_passport', 'number_of_passport', 'other'].includes(field.name))
  .map(field => ({ ...field, optional: false }));

export const completeTravelDetails = `c.series_of_passport BETWEEN 0 AND 9999
  AND c.number_of_passport BETWEEN 0 AND 999999
  AND NULLIF(TRIM(c.c_adress), '') IS NOT NULL AND NULLIF(TRIM(c.other), '') IS NOT NULL`;

export async function saveTravelDetails(connection, accountId, body) {
  const { c_adress, series_of_passport, number_of_passport, other } = readFields({ fields: travelFields }, body);
  const [[profile]] = await connection.execute(
    'SELECT surname, name, patronymic, number_phone, client_id FROM account_profile WHERE account_id = ? FOR UPDATE',
    [accountId],
  );
  if (!profile) fail(409, 'Сначала заполните ФИО и телефон.');
  const details = [c_adress, series_of_passport, number_of_passport, other];
  if (profile.client_id) {
    await connection.execute(
      'UPDATE client SET c_adress = ?, series_of_passport = ?, number_of_passport = ?, other = ? WHERE ID_client = ?',
      [...details, profile.client_id],
    );
    return;
  }
  const [created] = await connection.execute(
    `INSERT INTO client (surname, name, patronymic, number_phone,
       c_adress, series_of_passport, number_of_passport, other, regular_customer)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [profile.surname, profile.name, profile.patronymic, profile.number_phone, ...details],
  );
  await connection.execute('UPDATE account_profile SET client_id = ? WHERE account_id = ?', [created.insertId, accountId]);
}

export function readProfile(body) {
  const profile = {};
  for (const [key, title, limit] of [
    ['surname', 'Фамилия', 30], ['name', 'Имя', 30], ['patronymic', 'Отчество', 35],
  ]) {
    const value = typeof body?.[key] === 'string' ? body[key].trim() : '';
    if (!value || value.length > limit || !/^\p{L}+(?:[ '-]\p{L}+)*$/u.test(value)) {
      fail(400, 'Проверьте поле «' + title + '».');
    }
    profile[key] = value;
  }
  const phone = typeof body?.number_phone === 'string' ? body.number_phone.trim().replace(/[\s()-]/g, '') : '';
  if (!/^\+?\d{10,11}$/.test(phone)) fail(400, 'Укажите телефон из 10 или 11 цифр.');
  return { ...profile, number_phone: phone };
}

export async function insertProfile(connection, accountId, profile) {
  await connection.execute(
    'INSERT INTO account_profile (account_id, surname, name, patronymic, number_phone) VALUES (?, ?, ?, ?, ?)',
    [accountId, profile.surname, profile.name, profile.patronymic, profile.number_phone],
  );
}

export async function makeContract(connection, booking) {
  const [[existing]] = await connection.execute(
    'SELECT contract_id FROM booking_contract WHERE booking_id = ?', [booking.id],
  );
  if (existing) return existing.contract_id;
  const [[card]] = await connection.execute(
    `SELECT c.ID_client AS client_id FROM account_profile p JOIN client c ON p.client_id = c.ID_client
     WHERE p.account_id = ? AND ${completeTravelDetails} FOR UPDATE`,
    [booking.account_id],
  );
  if (!card) fail(409, 'Попросите клиента указать адрес и паспортные данные в личном кабинете.');
  const clientId = card.client_id;
  const [[voucher]] = await connection.execute(
    'SELECT length_of_stay FROM voucher WHERE ID_voucher = ? FOR SHARE', [booking.voucher_id],
  );
  const duration = Number(voucher?.length_of_stay?.match(/^\s*(\d+)/)?.[1]);
  if (!Number.isInteger(duration) || duration < 1 || duration > 365) {
    fail(409, 'В путёвке укажите длительность числом от 1 до 365 в начале поля, например «7 ночей».');
  }
  let [[sale]] = await connection.execute(
    'SELECT ID_sale FROM sale WHERE s_ID_client = ? AND size = 0 ORDER BY ID_sale LIMIT 1 FOR SHARE', [clientId],
  );
  if (!sale) {
    const [created] = await connection.execute(
      "INSERT INTO sale (s_ID_client, category, size) VALUES (?, 'Без скидки', 0)", [clientId],
    );
    sale = { ID_sale: created.insertId };
  }
  const [contract] = await connection.execute(
    `INSERT INTO contract (date_of_stay, departure_date, c_ID_client, c_ID_voucher, c_ID_sale)
     VALUES (?, DATE_ADD(CAST(? AS DATETIME), INTERVAL ? DAY), ?, ?, ?)`,
    [booking.arrival, booking.arrival, duration, clientId, booking.voucher_id, sale.ID_sale],
  );
  await connection.execute('UPDATE contract SET c_cost = ? WHERE ID_contract = ?', [booking.price, contract.insertId]);
  await connection.execute('INSERT INTO booking_contract (booking_id, contract_id) VALUES (?, ?)', [booking.id, contract.insertId]);
  return contract.insertId;
}
