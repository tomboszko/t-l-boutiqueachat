import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const repo = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';

if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT invalide.');
if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD_FILE) {
  throw new Error('Choisissez ADMIN_PASSWORD ou ADMIN_PASSWORD_FILE.');
}
const adminPassword = process.env.ADMIN_PASSWORD_FILE
  ? readFileSync(process.env.ADMIN_PASSWORD_FILE, 'utf8').replace(/\r?\n$/, '')
  : process.env.ADMIN_PASSWORD;

const { app, db } = createApp({
  dbPath: process.env.DB_PATH ?? resolve(repo, 'data/shop.sqlite'),
  staticDir: process.env.STATIC_DIR ?? resolve(repo, 'frontend/dist/storefront/browser'),
  adminEmail: process.env.ADMIN_EMAIL,
  adminPassword,
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  seed: process.env.SEED_CATALOGUE !== 'false',
});
const server = app.listen(port, host, () => console.log(`Boutique à l’écoute sur ${host}:${port}`));
server.on('error', error => {
  db.close();
  console.error(error);
  process.exitCode = 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => db.close()));
}
