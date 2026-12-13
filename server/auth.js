import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router } from 'express';
import { db } from './db.js';
import { fail } from './resources.js';
import { completeTravelDetails, insertProfile, readProfile, saveTravelDetails } from './profile.js';

const derive = promisify(scrypt);
const hashToken = token => createHash('sha256').update(token).digest('hex');
const accountFlags = `p.account_id IS NOT NULL AS hasProfile, (${completeTravelDetails}) AS hasTravelDetails`;
const profileJoin = `LEFT JOIN account_profile p ON p.account_id = a.id
                      LEFT JOIN client c ON p.client_id = c.ID_client`;
const publicAccount = ({ id, login, role, hasProfile, hasTravelDetails }) => ({
  id, login, role, hasProfile: Boolean(Number(hasProfile)), hasTravelDetails: Boolean(Number(hasTravelDetails)),
});

function credentials(body, registering) {
  const login = typeof body?.login === 'string' ? body.login.trim().toLowerCase() : '';
  const password = body?.password;
  if (!/^[a-z0-9._-]{3,32}$/.test(login)) fail(400, 'Логин: от 3 до 32 латинских букв, цифр, точек, дефисов или подчёркиваний.');
  if (typeof password !== 'string' || password.length < (registering ? 8 : 1) || password.length > 128) {
    fail(400, registering ? 'Пароль должен содержать от 8 до 128 символов.' : 'Введите пароль.');
  }
  return { login, password };
}

async function createSession(connection, accountId) {
  const token = randomBytes(32).toString('hex');
  await connection.execute('INSERT INTO account_session (token_hash, account_id, expires_at) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL 12 HOUR)',
    [hashToken(token), accountId]);
  return token;
}

export async function requireAccount(req, _res, next) {
  const match = /^Bearer ([a-f0-9]{64})$/.exec(req.get('Authorization') || '');
  if (!match) fail(401, 'Войдите в аккаунт.');
  req.tokenHash = hashToken(match[1]);
  const [[account]] = await db.execute(
    `SELECT a.id, a.login, a.role, ${accountFlags} FROM account_session s
     JOIN account a ON a.id = s.account_id
     ${profileJoin}
     WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()`, [req.tokenHash],
  );
  if (!account) fail(401, 'Сессия истекла. Войдите снова.');
  req.account = account;
  next();
}

export function requireAdmin(req, _res, next) {
  if (req.account.role !== 'admin') fail(403, 'Действие доступно администратору.');
  next();
}

export const auth = Router();
auth.post('/register', async (req, res) => {
  const { login, password } = credentials(req.body, true);
  const profile = readProfile(req.body);
  const salt = randomBytes(16).toString('hex');
  const hash = (await derive(password, salt, 64)).toString('hex');
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query('SELECT id FROM registration_lock WHERE id = 1 FOR UPDATE');
    const [existing] = await connection.query('SELECT id FROM account LIMIT 1 FOR UPDATE');
    const role = existing.length ? 'client' : 'admin';
    const [created] = await connection.execute('INSERT INTO account (login, password_hash, role) VALUES (?, ?, ?)',
      [login, salt + ':' + hash, role]);
    const id = created.insertId;
    await insertProfile(connection, id, profile);
    const token = await createSession(connection, id);
    await connection.commit();
    res.status(201).json({ account: publicAccount({ id, login, role, hasProfile: 1 }), token });
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') fail(409, 'Этот логин уже занят.');
    throw error;
  } finally {
    connection.release();
  }
});

auth.post('/login', async (req, res) => {
  const { login, password } = credentials(req.body, false);
  const [[account]] = await db.execute(
    `SELECT a.id, a.login, a.role, a.password_hash, ${accountFlags}
     FROM account a ${profileJoin} WHERE a.login = ?`, [login],
  );
  const [salt, hash] = account?.password_hash.split(':') ?? ['0'.repeat(32), '0'.repeat(128)];
  const attempt = await derive(password, salt, 64);
  if (!timingSafeEqual(attempt, Buffer.from(hash, 'hex')) || !account) fail(401, 'Неверный логин или пароль.');
  res.json({ account: publicAccount(account), token: await createSession(db, account.id) });
});

auth.get('/me', requireAccount, (req, res) => res.json(publicAccount(req.account)));
auth.post('/profile', requireAccount, async (req, res) => {
  const profile = readProfile(req.body);
  try {
    await insertProfile(db, req.account.id, profile);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') fail(409, 'Профиль уже заполнен. Обновите страницу.');
    throw error;
  }
  res.status(201).json(publicAccount({ ...req.account, hasProfile: 1 }));
});
auth.put('/travel-details', requireAccount, async (req, res) => {
  if (req.account.role !== 'client') fail(403, 'Данные для бронирования заполняет клиент.');
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    await saveTravelDetails(connection, req.account.id, req.body);
    await connection.commit();
    res.json(publicAccount({ ...req.account, hasTravelDetails: 1 }));
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
});
auth.post('/logout', requireAccount, async (req, res) => {
  await db.execute('DELETE FROM account_session WHERE token_hash = ?', [req.tokenHash]);
  res.status(204).end();
});
