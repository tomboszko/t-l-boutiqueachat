import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openDatabase } from '../database.js';

test('le nouveau catalogue conserve les produits personnalisés et les références historiques', t => {
  const directory = mkdtempSync(join(tmpdir(), 'boutique-catalogue-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, 'shop.sqlite');
  const previous = openDatabase(path, false);
  try {
    previous.exec("INSERT INTO settings (name) VALUES ('demo_catalogue')");
    const insert = previous.prepare(`
      INSERT INTO products (name, description, price_cents, stock, image_url)
      VALUES (?, ?, ?, ?, ?)
    `);
    insert.run('Théière Terra', 'Théière en grès émaillé de 800 ml, avec filtre et poignée arrondie.', 4900, 3, '/images/theiere.webp');
    insert.run('Lampe Sève', 'Description modifiée par la boutique.', 8900, 7, '/images/lampe.webp');
    previous.exec(`
      INSERT INTO users (name, email, password_hash, role)
      VALUES ('Client test', 'client@example.test', 'fixture', 'customer');
      INSERT INTO orders (user_id, status, total_cents) VALUES (1, 'delivered', 4900);
      INSERT INTO order_items (order_id, product_id, name, quantity, unit_price_cents)
      VALUES (1, 1, 'Théière Terra', 1, 4900);
    `);
  } finally {
    previous.close();
  }

  for (let run = 0; run < 2; run += 1) {
    const current = openDatabase(path, true);
    try {
      assert.ok(current.prepare('SELECT deleted_at FROM products WHERE id = 1').get().deleted_at);
      assert.equal(current.prepare('SELECT deleted_at FROM products WHERE id = 2').get().deleted_at, null);
      assert.equal(current.prepare('SELECT COUNT(*) AS count FROM products WHERE deleted_at IS NULL').get().count, 7);
      assert.equal(current.prepare("SELECT stock FROM products WHERE name = 'Benz Minuit'").get().stock, 1);
      assert.equal(current.prepare('SELECT name FROM order_items WHERE order_id = 1').get().name, 'Théière Terra');
    } finally {
      current.close();
    }
  }
});
