import { createHash, randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError, stringField } from './business.js';
import { transaction } from './database.js';

const derive = promisify(scrypt);
const sessionName = 'boutique_session';
const sessionDuration = 7 * 24 * 60 * 60 * 1000;
const dummyHash = `${'00'.repeat(16)}:${'00'.repeat(64)}`;

function emailField(value) {
  const email = stringField(value, 'Adresse e-mail', 3, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Adresse e-mail invalide.');
  }
  return email;
}

function passwordField(value, min = 8) {
  if (typeof value !== 'string' || value.length < min || value.length > 128) {
    throw new HttpError(400, `Le mot de passe doit contenir ${min} à 128 caractères.`);
  }
  return value;
}

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

function sessionToken(request) {
  return request.headers.cookie?.split(';')
    .map(cookie => cookie.trim())
    .find(cookie => cookie.startsWith(`${sessionName}=`))
    ?.slice(sessionName.length + 1);
}

function publicUser({ id, name, email, role }) {
  return { id, name, email, role };
}

export function bootstrapAdmin(db, email, password) {
  if (!email && !password) return;
  const normalizedEmail = emailField(email);
  const validatedPassword = passwordField(password);
  transaction(db, () => {
    const current = db.prepare('SELECT role FROM users WHERE email = ?').get(normalizedEmail);
    if (current?.role === 'admin') return;
    if (current) throw new Error('L’adresse d’administration est déjà associée à un client.');
    const salt = randomBytes(16).toString('hex');
    const hash = scryptSync(validatedPassword, salt, 64).toString('hex');
    db.prepare(`
      INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')
    `).run('Administration', normalizedEmail, `${salt}:${hash}`);
  });
}

export function registerAuthRoutes(router, db, cookieSecure) {
  const cookieOptions = { httpOnly: true, secure: cookieSecure, sameSite: 'lax', path: '/api' };
  const lookup = db.prepare('SELECT id, name, email, role, password_hash FROM users WHERE email = ?');
  const lookupSession = db.prepare(`
    SELECT users.id, name, email, role
    FROM sessions JOIN users ON sessions.user_id = users.id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `);

  function startSession(request, response, user, status) {
    const token = randomBytes(32).toString('hex');
    const oldToken = sessionToken(request);
    const now = Date.now();
    transaction(db, () => {
      db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
      if (oldToken) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(digest(oldToken));
      db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(token), user.id, now + sessionDuration);
    });
    response.cookie(sessionName, token, { ...cookieOptions, maxAge: sessionDuration });
    response.status(status).json(publicUser(user));
  }

  function authenticated(request, response, next) {
    const token = sessionToken(request);
    const user = token && lookupSession.get(digest(token), Date.now());
    if (!user) throw new HttpError(401, 'Connexion requise.');
    request.user = publicUser(user);
    next();
  }

  function administrator(request, response, next) {
    if (request.user.role !== 'admin') throw new HttpError(403, 'Accès administrateur requis.');
    next();
  }

  router.post('/auth/register', async (request, response) => {
    const name = stringField(request.body?.name, 'Nom', 2, 100);
    const email = emailField(request.body?.email);
    const password = passwordField(request.body?.password);
    if (lookup.get(email)) throw new HttpError(409, 'Cette adresse e-mail est déjà inscrite.');

    const salt = randomBytes(16).toString('hex');
    const hash = (await derive(password, salt, 64)).toString('hex');
    const user = db.prepare(`
      INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'customer')
      ON CONFLICT(email) DO NOTHING
      RETURNING id, name, email, role
    `).get(name, email, `${salt}:${hash}`);
    if (!user) throw new HttpError(409, 'Cette adresse e-mail est déjà inscrite.');
    startSession(request, response, user, 201);
  });

  router.post('/auth/login', async (request, response) => {
    const email = emailField(request.body?.email);
    const password = passwordField(request.body?.password, 1);
    const user = lookup.get(email);
    const [salt, hash] = (user?.password_hash ?? dummyHash).split(':');
    const computed = await derive(password, salt, 64);
    if (!timingSafeEqual(computed, Buffer.from(hash, 'hex')) || !user) {
      throw new HttpError(401, 'Adresse e-mail ou mot de passe incorrect.');
    }
    startSession(request, response, user, 200);
  });

  router.post('/auth/logout', (request, response) => {
    const token = sessionToken(request);
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(digest(token));
    response.clearCookie(sessionName, cookieOptions).status(204).end();
  });

  router.get('/auth/me', authenticated, (request, response) => response.json(request.user));
  return { authenticated, administrator };
}
