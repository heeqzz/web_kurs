import express from 'express';
import cors from 'cors';
import { db } from './db.js';
import { resources, readFields, fail, parseId } from './resources.js';
import { auth, requireAccount, requireAdmin } from './auth.js';
import { bookings, catalog } from './bookings.js';

const app = express();
app.disable('x-powered-by');
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://127.0.0.1:5173' }));
app.use(express.json({ limit: '16kb' }));

app.get('/api/health', async (_req, res) => {
  await db.query('SELECT id FROM registration_lock WHERE id = 1');
  await db.query('SELECT booking_id FROM booking_contract LIMIT 0');
  res.json({ status: 'ok' });
});

app.use('/api/auth', auth);
app.use('/api', requireAccount);
app.use('/api/catalog', catalog);
app.use('/api/bookings', bookings);
app.use('/api', requireAdmin);
app.get('/api/resources', (_req, res) => res.json(resources));

async function contractValues(connection, values, previous) {
  if (previous && ['c_ID_client', 'c_ID_sale', 'c_ID_voucher'].every(key => previous[key] === values[key])) {
    return values;
  }
  const [vouchers] = await connection.execute(
    'SELECT v_cost FROM voucher WHERE ID_voucher = ? FOR SHARE', [values.c_ID_voucher],
  );
  if (!vouchers.length) fail(400, 'Путёвка удалена. Обновите список.');
  const [discounts] = await connection.execute(
    'SELECT s_ID_client, size FROM sale WHERE ID_sale = ? FOR SHARE', [values.c_ID_sale],
  );
  const discount = discounts[0];
  if (!discount || discount.s_ID_client !== values.c_ID_client || discount.size === null) {
    fail(400, 'Выберите действующую скидку выбранного клиента.');
  }
  const [[{ cost }]] = await connection.execute(
    'SELECT ROUND(CAST(? AS DECIMAL(8,2)) * (100 - ?) / 100, 2) AS cost',
    [vouchers[0].v_cost, discount.size],
  );
  return { ...values, c_cost: cost };
}

for (const [path, resource] of Object.entries(resources)) {
  const { table, id } = resource;
  const url = '/api/' + path;
  const select = 'SELECT * FROM ' + table;
  app.get(url, async (_req, res) => {
    const [rows] = await db.query(select + ' ORDER BY ' + id + ' DESC');
    res.json(rows);
  });
  app.get(url + '/:id', async (req, res) => {
    const [[row]] = await db.execute(select + ' WHERE ' + id + ' = ?', [parseId(req.params.id)]);
    if (!row) fail(404, 'Запись не найдена.');
    res.json(row);
  });

  async function save(req, res) {
    let values = readFields(resource, req.body);
    const recordId = req.params.id === undefined ? null : parseId(req.params.id);
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      let previous;
      if (recordId !== null) {
        const [rows] = await connection.execute(select + ' WHERE ' + id + ' = ? FOR UPDATE', [recordId]);
        previous = rows[0];
        if (!previous) fail(404, 'Запись не найдена.');
      }
      if (table === 'contract') values = await contractValues(connection, values, previous);
      if (table === 'sale' && previous && previous.s_ID_client !== values.s_ID_client) {
        const [contracts] = await connection.execute(
          'SELECT ID_contract FROM contract WHERE c_ID_sale = ? LIMIT 1', [recordId],
        );
        if (contracts.length) fail(409, 'Скидка уже использована в договоре. Клиента изменить нельзя.');
      }
      const columns = Object.keys(values);
      let savedId = recordId;
      if (recordId === null) {
        const placeholders = columns.map(() => '?').join(', ');
        const [result] = await connection.execute(
          'INSERT INTO ' + table + ' (' + columns.join(', ') + ') VALUES (' + placeholders + ')',
          Object.values(values),
        );
        savedId = result.insertId;
      } else {
        const assignments = columns.map(column => column + ' = ?').join(', ');
        await connection.execute(
          'UPDATE ' + table + ' SET ' + assignments + ' WHERE ' + id + ' = ?',
          [...Object.values(values), recordId],
        );
      }
      const [[saved]] = await connection.execute(select + ' WHERE ' + id + ' = ?', [savedId]);
      await connection.commit();
      res.status(recordId === null ? 201 : 200).json(saved);
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  app.post(url, save);
  app.put(url + '/:id', save);
  app.delete(url + '/:id', async (req, res) => {
    const [result] = await db.execute('DELETE FROM ' + table + ' WHERE ' + id + ' = ?', [parseId(req.params.id)]);
    if (!result.affectedRows) fail(404, 'Запись не найдена.');
    res.status(204).end();
  });
}

app.use((_req, res) => res.status(404).json({ error: 'Маршрут не найден.' }));
app.use((error, _req, res, _next) => {
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Некорректный JSON.' });
  if (error.status && error.status < 500) return res.status(error.status).json({ error: error.message });
  if (error.code === 'ER_NO_REFERENCED_ROW_2') return res.status(409).json({ error: 'Связанная запись не найдена.' });
  if (error.code === 'ER_ROW_IS_REFERENCED_2') return res.status(409).json({ error: 'Сначала удалите связанные заявки на путёвку.' });
  if (['ECONNREFUSED', 'ER_ACCESS_DENIED_ERROR', 'ER_BAD_DB_ERROR', 'ER_NO_SUCH_TABLE'].includes(error.code)) {
    console.error(error.code);
    return res.status(503).json({ error: 'Проверьте подключение к MySQL и выполнение миграций из папки database.' });
  }
  console.error(error);
  res.status(500).json({ error: 'Ошибка сервера.' });
});

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
app.listen(port, host, () => console.log('REST API: http://' + host + ':' + port + '/api'));
