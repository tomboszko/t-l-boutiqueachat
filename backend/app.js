import express from 'express';
import { existsSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { bootstrapAdmin, registerAuthRoutes } from './auth.js';
import { HttpError, routeId } from './business.js';
import { registerCatalogueRoutes } from './catalogue.js';
import { openDatabase } from './database.js';
import { changeOrderStatus, createOrder, listOrders } from './orders.js';

export function createApp({
  dbPath = ':memory:',
  staticDir,
  adminEmail,
  adminPassword,
  cookieSecure = false,
  seed = true,
} = {}) {
  const db = openDatabase(dbPath, seed);
  try {
    bootstrapAdmin(db, adminEmail, adminPassword);
    const app = express();
    app.disable('x-powered-by');
    app.use((request, response, next) => {
      response.set('X-Content-Type-Options', 'nosniff');
      response.set('X-Frame-Options', 'DENY');
      response.set('Referrer-Policy', 'strict-origin-when-cross-origin');
      next();
    });

    const api = express.Router();
    api.use((request, response, next) => {
      response.set('Cache-Control', 'no-store');
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && request.get('Sec-Fetch-Site') === 'cross-site') {
        return next(new HttpError(403, 'Requête intersite refusée.'));
      }
      next();
    });
    api.use(express.json({ limit: '32kb' }));

    const access = registerAuthRoutes(api, db, cookieSecure);
    registerCatalogueRoutes(api, db, access);
    api.get('/orders', access.authenticated, (request, response) => {
      response.json(listOrders(db, request.user));
    });
    api.post('/orders', access.authenticated, (request, response) => {
      response.status(201).json(createOrder(db, request.user.id, request.body?.items));
    });
    api.patch('/orders/:id/status', access.authenticated, access.administrator, (request, response) => {
      response.json(changeOrderStatus(db, routeId(request.params.id), request.body?.status));
    });
    api.get('/health', (request, response) => {
      db.prepare('SELECT 1').get();
      response.json({ status: 'ok' });
    });
    api.use((request, response) => response.status(404).json({ error: 'Endpoint introuvable.' }));
    app.use('/api', api);

    if (staticDir) {
      const staticRoot = resolve(staticDir);
      const index = join(staticRoot, 'index.html');
      if (existsSync(index)) {
        app.use(express.static(staticRoot));
        app.use((request, response, next) => {
          if (request.method === 'GET' && !extname(request.path) && request.accepts('html')) {
            return response.sendFile(index);
          }
          next();
        });
      }
    }

    app.use((error, request, response, next) => {
      if (response.headersSent) return next(error);
      if (error instanceof HttpError) return response.status(error.status).json({ error: error.message });
      if (error.type === 'entity.parse.failed') return response.status(400).json({ error: 'Le corps JSON est invalide.' });
      if (error.type === 'entity.too.large') return response.status(413).json({ error: 'Le corps de la requête est trop volumineux.' });
      if (error.status >= 400 && error.status < 500) {
        return response.status(error.status).json({ error: 'Requête invalide.' });
      }
      console.error(error);
      return response.status(500).json({ error: 'Erreur interne du serveur.' });
    });

    return { app, db };
  } catch (error) {
    db.close();
    throw error;
  }
}
