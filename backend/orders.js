import { transaction } from './database.js';
import { HttpError, integerField } from './business.js';

const transitions = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

const orderColumns = 'id, user_id AS userId, status, total_cents AS totalCents, created_at AS createdAt';

function attachOrderItems(db, order) {
  const items = db.prepare(`
    SELECT product_id AS productId, name, quantity, unit_price_cents AS unitPriceCents
    FROM order_items WHERE order_id = ? ORDER BY product_id
  `).all(order.id);
  return { ...order, items };
}

function getOrder(db, id) {
  const order = db.prepare(`SELECT ${orderColumns} FROM orders WHERE id = ?`).get(id);
  if (!order) throw new HttpError(404, 'Commande introuvable.');
  return attachOrderItems(db, order);
}

export function listOrders(db, user) {
  const query = `SELECT ${orderColumns} FROM orders`;
  const orders = user.role === 'admin'
    ? db.prepare(`${query} ORDER BY id DESC`).all()
    : db.prepare(`${query} WHERE user_id = ? ORDER BY id DESC`).all(user.id);
  return orders.map(order => attachOrderItems(db, order));
}

export function createOrder(db, userId, items) {
  if (!Array.isArray(items) || !items.length || items.length > 100) {
    throw new HttpError(400, 'La commande doit contenir entre 1 et 100 lignes.');
  }

  const quantities = new Map();
  for (const item of items) {
    const id = integerField(item?.productId, 'Produit', 1, Number.MAX_SAFE_INTEGER);
    const quantity = integerField(item?.quantity, 'Quantité', 1, 1000000);
    quantities.set(id, (quantities.get(id) ?? 0) + quantity);
  }

  return transaction(db, () => {
    const findProduct = db.prepare(`
      SELECT id, name, stock, price_cents AS unitPriceCents
      FROM products WHERE id = ? AND deleted_at IS NULL
    `);

    const lines = [...quantities].map(([id, quantity]) => {
      const product = findProduct.get(id);
      if (!product) throw new HttpError(404, 'Un produit de la commande est introuvable.');
      if (quantity > product.stock) {
        throw new HttpError(409, `Stock insuffisant pour « ${product.name} ».`);
      }
      return { ...product, quantity };
    });

    const total = lines.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0);
    if (!Number.isSafeInteger(total)) throw new HttpError(400, 'Montant de commande hors limites.');
    const orderId = db.prepare(`
      INSERT INTO orders (user_id, status, total_cents) VALUES (?, 'pending', ?)
    `).run(userId, total).lastInsertRowid;

    const decrementStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?');
    const insertItem = db.prepare(`
      INSERT INTO order_items (order_id, product_id, name, quantity, unit_price_cents)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const line of lines) {
      decrementStock.run(line.quantity, line.id);
      insertItem.run(orderId, line.id, line.name, line.quantity, line.unitPriceCents);
    }
    return getOrder(db, orderId);
  });
}

export function changeOrderStatus(db, orderId, status) {
  if (typeof status !== 'string' || !Object.hasOwn(transitions, status)) {
    throw new HttpError(400, 'Statut de commande inconnu.');
  }
  return transaction(db, () => {
    const order = getOrder(db, orderId);
    if (order.status === status) return order;
    if (!transitions[order.status].includes(status)) {
      throw new HttpError(409, 'Ce changement de statut est impossible.');
    }
    if (status === 'cancelled') {
      const restoreStock = db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?');
      for (const item of order.items) restoreStock.run(item.quantity, item.productId);
    }
    db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, orderId);
    return { ...order, status };
  });
}
