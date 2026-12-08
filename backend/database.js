import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const legacyDemoProducts = [
  ['Théière Terra', 'Théière en grès émaillé de 800 ml, avec filtre et poignée arrondie.', 4900, 12, '/images/theiere.webp'],
  ['Lampe Sève', 'Lampe de table avec pied en bois et abat-jour en lin naturel. Hauteur de 38 cm.', 8900, 7, '/images/lampe.webp'],
  ['Carnet Lino', 'Carnet A5 à couverture en lin et 144 pages lignées.', 1800, 24, '/images/carnet.webp'],
  ['Bougie Ambre', 'Bougie de 180 g à la cire végétale, avec des notes d’ambre et de bois de cèdre.', 2600, 15, '/images/bougie.webp'],
  ['Plateau Alicante', 'Plateau ovale en céramique, avec finition mate. Longueur de 28 cm.', 3900, 10, '/images/plateau.webp'],
  ['Plaid Sienne', 'Plaid en coton à franges, de couleur terre cuite. Dimensions de 130 × 170 cm.', 5900, 8, '/images/plaid.webp'],
];

const demoProducts = [
  ['Benz Minuit', 'Berline noire des années 90, chrome et phares jaunes. Véhicule fictif pour la démonstration.', 1893000, 1, '/images/benz-minuit.webp'],
  ['Dents en argent — Grillz 93', 'Grillz de collection couleur argent, présentés sur un socle noir. Accessoire de costume.', 9300, 8, '/images/grillz-93.webp'],
  ['Beuh de plateau (factice)', 'Fleurs décoratives en tissu dans un bocal de cinéma. Accessoire sans cannabis, non comestible.', 2200, 16, '/images/beuh-factice.webp'],
  ['Shit de vitrine (factice)', 'Bloc de résine décorative sous boîtier transparent. Accessoire sans cannabis, non comestible.', 1900, 13, '/images/shit-factice.webp'],
  ['Bougeoir NTM', 'Chandelier noir à trois branches, imaginé en clin d’œil au rap français des années 90.', 4900, 9, '/images/bougeoir-ntm.webp'],
  ['Boombox du bloc', 'Radio-cassette argent et noir, directement sortie d’un décor de clip des années 90.', 14900, 5, '/images/boombox.webp'],
];

export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function openDatabase(path, seed) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('customer', 'admin'))
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS sessions_expiration ON sessions(expires_at);

      CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
        stock INTEGER NOT NULL CHECK (stock >= 0),
        image_url TEXT NOT NULL DEFAULT '',
        deleted_at TEXT
      );

      CREATE TABLE IF NOT EXISTS comments (
        id INTEGER PRIMARY KEY,
        product_id INTEGER NOT NULL REFERENCES products(id),
        user_id INTEGER NOT NULL REFERENCES users(id),
        content TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
      CREATE INDEX IF NOT EXISTS comments_product ON comments(product_id);

      CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id),
        status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'shipped', 'delivered', 'cancelled')),
        total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
      CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id);
      CREATE TABLE IF NOT EXISTS order_items (
        order_id INTEGER NOT NULL REFERENCES orders(id),
        product_id INTEGER NOT NULL REFERENCES products(id),
        name TEXT NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
        PRIMARY KEY (order_id, product_id)
      );
      CREATE TABLE IF NOT EXISTS settings (
        name TEXT PRIMARY KEY
      );
    `);

    if (seed) {
      transaction(db, () => {
        const marker = db.prepare("INSERT OR IGNORE INTO settings VALUES ('demo_catalogue_93')").run();
        if (!marker.changes) return;
        const priorCatalogue = db.prepare("SELECT name FROM settings WHERE name = 'demo_catalogue'").get();
        if (priorCatalogue) {
          const retire = db.prepare(`
            UPDATE products SET deleted_at = CURRENT_TIMESTAMP
            WHERE deleted_at IS NULL AND name = ? AND description = ? AND price_cents = ? AND image_url = ?
          `);
          for (const [name, description, price, , image] of legacyDemoProducts) {
            retire.run(name, description, price, image);
          }
        }
        const insert = db.prepare(`
          INSERT INTO products (name, description, price_cents, stock, image_url)
          VALUES (?, ?, ?, ?, ?)
        `);
        for (const product of demoProducts) insert.run(...product);
      });
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
