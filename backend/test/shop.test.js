import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../app.js';

const adminEmail = 'admin@example.test';
const adminPassword = 'FixtureAdminPassword22!';
const clientPassword = 'FixtureClientPassword22!';
const productFixture = {
  name: 'Théière Terra',
  description: 'Théière en grès pour le thé en vrac.',
  priceCents: 3250,
  stock: 5,
  imageUrl: '/images/theiere.webp',
};

async function shop(t) {
  const { app, db } = createApp({
    dbPath: ':memory:',
    adminEmail,
    adminPassword,
    seed: false,
  });
  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.once('error', reject);
  });
  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    db.close();
  });
  const origin = 'http://127.0.0.1:' + server.address().port;

  function client(initialCookie) {
    let cookie = initialCookie;
    return async function request(path, { method = 'GET', body } = {}) {
      const headers = {};
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (cookie) headers.Cookie = cookie;
      const response = await fetch(origin + '/api' + path, {
        method,
        headers,
        body: JSON.stringify(body),
      });
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      const data = response.status === 204 ? undefined : await response.json();
      return { status: response.status, data, setCookie };
    };
  }

  const admin = client();
  const login = await admin('/auth/login', {
    method: 'POST',
    body: { email: adminEmail, password: adminPassword },
  });
  assert.equal(login.status, 200);
  assert.equal(login.data.role, 'admin');

  async function register(email, name = 'Camille') {
    const customer = client();
    const response = await customer('/auth/register', {
      method: 'POST',
      body: { name, email, password: clientPassword },
    });
    assert.equal(response.status, 201);
    assert.equal(response.data.role, 'customer');
    return { customer, user: response.data, setCookie: response.setCookie };
  }

  async function product(overrides = {}) {
    const response = await admin('/products', {
      method: 'POST',
      body: { ...productFixture, ...overrides },
    });
    assert.equal(response.status, 201);
    return response.data;
  }

  return { admin, client, register, product };
}

function order(customer, items, extra = {}) {
  return customer('/orders', { method: 'POST', body: { items, ...extra } });
}

function updateStatus(admin, orderId, status) {
  return admin('/orders/' + orderId + '/status', {
    method: 'PATCH',
    body: { status },
  });
}

test('parcours d’achat, total serveur, contrôle des droits et historique', async (t) => {
  const { admin, client, register, product } = await shop(t);
  const visitor = client();
  const tea = await product();

  assert.deepEqual((await visitor('/health')).data, { status: 'ok' });
  assert.deepEqual((await visitor('/products?q=THEIERE')).data.map(({ id }) => id), [tea.id]);
  assert.equal((await visitor('/products/' + tea.id)).data.name, tea.name);
  assert.equal((await visitor('/orders')).status, 401);

  const first = await register('camille@example.test');
  const second = await register('lou@example.test', 'Lou');
  assert.match(first.setCookie, /HttpOnly/i);
  assert.equal((await first.customer('/auth/me')).data.id, first.user.id);
  assert.equal((await first.customer('/products', {
    method: 'POST', body: productFixture,
  })).status, 403);

  const purchase = await order(first.customer, [{
    productId: tea.id,
    quantity: 2,
    unitPriceCents: 1,
  }], { totalCents: 2, userId: second.user.id });
  assert.equal(purchase.status, 201);
  const { id } = purchase.data;
  assert.equal(purchase.data.userId, first.user.id);
  assert.equal(purchase.data.totalCents, tea.priceCents * 2);
  assert.equal(purchase.data.status, 'pending');
  assert.equal(purchase.data.items[0].unitPriceCents, tea.priceCents);
  assert.equal((await visitor('/products/' + tea.id)).data.stock, tea.stock - 2);

  assert.deepEqual((await first.customer('/orders')).data.map((item) => item.id), [id]);
  assert.deepEqual((await second.customer('/orders')).data, []);
  assert.deepEqual((await admin('/orders')).data.map((item) => item.id), [id]);
  assert.equal((await updateStatus(first.customer, id, 'confirmed')).status, 403);
  assert.equal((await updateStatus(admin, id, 'shipped')).status, 409);
  assert.equal((await updateStatus(admin, id, 'confirmed')).data.status, 'confirmed');

  const updated = await admin('/products/' + tea.id, {
    method: 'PUT',
    body: { ...productFixture, priceCents: 4000, stock: tea.stock - 2 },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.priceCents, 4000);
  const deletion = await admin('/products/' + tea.id, { method: 'DELETE' });
  assert.equal(deletion.status, 204);
  assert.equal((await visitor('/products/' + tea.id)).status, 404);
  const storedPurchase = (await first.customer('/orders')).data[0];
  assert.equal(storedPurchase.items[0].name, tea.name);
  assert.equal(storedPurchase.items[0].unitPriceCents, tea.priceCents);

  const revokedSession = client(first.setCookie.split(';')[0]);
  assert.equal((await first.customer('/auth/logout', { method: 'POST' })).status, 204);
  assert.equal((await first.customer('/auth/me')).status, 401);
  assert.equal((await revokedSession('/auth/me')).status, 401);
});

test('commande multi-produits atomique, doublons et restitution du stock', async (t) => {
  const { admin, register, product } = await shop(t);
  const { customer } = await register('camille@example.test');
  const tea = await product();
  const candle = await product({
    name: 'Bougie Ambre',
    stock: 1,
    priceCents: 1800,
  });

  const failure = await order(customer, [
    { productId: tea.id, quantity: 2 },
    { productId: candle.id, quantity: 2 },
  ]);
  assert.equal(failure.status, 409);
  assert.equal((await customer('/products/' + tea.id)).data.stock, tea.stock);
  assert.equal((await customer('/products/' + candle.id)).data.stock, candle.stock);
  assert.deepEqual((await customer('/orders')).data, []);

  const overstock = await order(customer, [
    { productId: tea.id, quantity: 3 },
    { productId: tea.id, quantity: 3 },
  ]);
  assert.equal(overstock.status, 409);
  assert.equal((await customer('/products/' + tea.id)).data.stock, tea.stock);
  assert.equal((await order(customer, [{ productId: tea.id, quantity: 0 }])).status, 400);

  const placed = await order(customer, [
    { productId: tea.id, quantity: 2 },
    { productId: tea.id, quantity: 2 },
    { productId: candle.id, quantity: 1 },
  ]);
  assert.equal(placed.status, 201);
  assert.equal(placed.data.items.length, 2);
  assert.equal(placed.data.items.find((item) => item.productId === tea.id).quantity, 4);
  assert.equal(placed.data.totalCents, tea.priceCents * 4 + candle.priceCents);
  assert.equal((await customer('/products/' + tea.id)).data.stock, 1);

  const cancelled = await updateStatus(admin, placed.data.id, 'cancelled');
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.data.status, 'cancelled');
  assert.equal((await updateStatus(admin, placed.data.id, 'cancelled')).data.status, 'cancelled');
  assert.equal((await updateStatus(admin, placed.data.id, 'confirmed')).status, 409);
  assert.equal((await customer('/products/' + tea.id)).data.stock, tea.stock);
  assert.equal((await customer('/products/' + candle.id)).data.stock, candle.stock);
});

test('deux achats concurrents se partagent le même stock', async (t) => {
  const { admin, register, product } = await shop(t);
  const tea = await product({ stock: 3 });
  const { customer: first } = await register('camille@example.test');
  const { customer: second } = await register('lou@example.test', 'Lou');
  const items = [{ productId: tea.id, quantity: 2 }];

  const results = await Promise.all([order(first, items), order(second, items)]);
  assert.deepEqual(results.map(({ status }) => status).sort((a, b) => a - b), [201, 409]);
  assert.equal((await admin('/products/' + tea.id)).data.stock, 1);
  assert.equal((await admin('/orders')).data.length, 1);
});

test('lecture et modération des commentaires selon la session et le rôle', async (t) => {
  const { admin, client, register, product } = await shop(t);
  const tea = await product();
  const collection = '/products/' + tea.id + '/comments';
  const visitor = client();
  assert.equal((await visitor(collection)).status, 401);
  assert.equal((await visitor(collection, {
    method: 'POST', body: { content: 'Très pratique.' },
  })).status, 401);

  const author = await register('camille@example.test');
  const other = await register('lou@example.test', 'Lou');
  const created = await author.customer(collection, {
    method: 'POST', body: { content: 'Très pratique.' },
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.userId, author.user.id);
  assert.equal((await other.customer(collection)).data[0].content, 'Très pratique.');

  const commentPath = '/comments/' + created.data.id;
  const updatedContent = { content: 'Plutôt pour deux tasses.' };
  const update = { method: 'PUT', body: updatedContent };
  assert.equal((await other.customer(commentPath, update)).status, 403);
  assert.equal((await other.customer(commentPath, { method: 'DELETE' })).status, 403);
  assert.equal((await author.customer(commentPath, update)).data.content, updatedContent.content);
  assert.equal((await admin(commentPath, { method: 'DELETE' })).status, 204);
  assert.deepEqual((await author.customer(collection)).data, []);
});

test('assistant du catalogue et réponse aux questions sans information', async (t) => {
  const { admin, client, product } = await shop(t);
  const tea = await product();
  const visitor = client();
  const ask = (question) => visitor('/assistant', {
    method: 'POST',
    body: { question },
  });

  const known = await ask('Quel est le prix de la théière Terra ?');
  assert.equal(known.status, 200);
  assert.ok(known.data.answer.includes(tea.name));
  assert.ok(known.data.answer.includes(tea.description));
  assert.match(known.data.answer, /32,50/);
  assert.match(known.data.answer, /Stock\s*:\s*5/);
  assert.match((await ask('Où est assemblé le Dragon lunaire ?')).data.answer, /pas trouvé/);

  await admin('/products/' + tea.id, { method: 'DELETE' });
  assert.match((await ask('catalogue')).data.answer, /vide/);
});
