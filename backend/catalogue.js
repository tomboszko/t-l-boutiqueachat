import { HttpError, integerField, normalize, routeId, stringField } from './business.js';

const productColumns = 'id, name, description, price_cents AS priceCents, stock, image_url AS imageUrl';
const commentColumns = `comments.id, product_id AS productId, user_id AS userId,
  users.name AS authorName, content, comments.created_at AS createdAt`;
const currency = new Intl.NumberFormat('fr-BE', { style: 'currency', currency: 'EUR' });

function readProductInput(input) {
  const name = stringField(input?.name, 'Nom', 1, 120);
  const description = stringField(input?.description, 'Description', 1, 4000);
  const price = integerField(input?.priceCents, 'Prix en centimes', 0, 100000000);
  const stock = integerField(input?.stock, 'Stock', 0, 1000000);
  const image = input?.imageUrl == null ? '' : stringField(input.imageUrl, 'Image', 0, 2048);
  if (image && !/^\/(?![\/\\])|^https?:\/\/[^\s]+$/i.test(image)) {
    throw new HttpError(400, 'L’image doit utiliser une URL HTTP(S) ou un chemin absolu.');
  }
  return [name, description, price, stock, image];
}

function describeProductList(products, label) {
  const shown = products.slice(0, 12).map(product => product.name).join(', ');
  return products.length > 12
    ? `${label} (12 premiers sur ${products.length}) : ${shown}.`
    : `${label} : ${shown}.`;
}

function catalogueAnswer(question, products) {
  const words = normalize(question).match(/[\p{L}\p{N}]+/gu) ?? [];
  const normalized = words.join(' ');

  if (!products.length) return 'Le catalogue est vide pour le moment.';
  if (/^(produits disponibles|quels produits sont disponibles|produits en stock)$/.test(normalized)) {
    const inStock = products.filter(product => product.stock > 0);
    if (!inStock.length) return 'Aucun produit au catalogue n’est actuellement en stock.';
    return describeProductList(inStock, 'Produits en stock');
  }
  if (/^(catalogue|liste des produits|quels produits proposez vous|que vendez vous)$/.test(normalized)) {
    return describeProductList(products, 'Produits au catalogue');
  }

  const names = products.filter(product => {
    const name = normalize(product.name).match(/[\p{L}\p{N}]+/gu) ?? [];
    return name.some(word => word.length >= 3 && words.includes(word));
  });

  if (names.length) {
    const details = names.slice(0, 12).map(product => {
      const price = currency.format(product.priceCents / 100);
      const availability = product.stock ? `Stock : ${product.stock}.` : 'Rupture de stock.';
      return `${product.name} — ${product.description} Prix : ${price}. ${availability}`;
    }).join('\n');
    return `Informations disponibles au catalogue :\n${details}`;
  }

  return 'Je n’ai pas trouvé cette information dans le catalogue. Précisez le nom du produit ou demandez « catalogue ».';
}

export function registerCatalogueRoutes(router, db, { authenticated, administrator }) {
  const findProduct = db.prepare(`SELECT ${productColumns} FROM products WHERE id = ? AND deleted_at IS NULL`);
  const listProducts = db.prepare(`SELECT ${productColumns} FROM products WHERE deleted_at IS NULL ORDER BY id`);
  const findComment = db.prepare(`
    SELECT ${commentColumns} FROM comments JOIN users ON users.id = comments.user_id
    JOIN products ON products.id = comments.product_id
    WHERE comments.id = ? AND products.deleted_at IS NULL
  `);

  function requireProduct(id) {
    const product = findProduct.get(id);
    if (!product) throw new HttpError(404, 'Produit introuvable.');
    return product;
  }

  function requireComment(id, user) {
    const comment = findComment.get(id);
    if (!comment) throw new HttpError(404, 'Commentaire introuvable.');
    if (comment.userId !== user.id && user.role !== 'admin') {
      throw new HttpError(403, 'Seul l’auteur ou l’administration peut modifier ce commentaire.');
    }
    return comment;
  }

  router.get('/products', (request, response) => {
    const query = normalize(stringField(request.query.q ?? '', 'Recherche', 0, 120));
    response.json(listProducts.all().filter(product => normalize(product.name).includes(query)));
  });

  router.get('/products/:id', (request, response) => {
    response.json(requireProduct(routeId(request.params.id)));
  });

  router.post('/products', authenticated, administrator, (request, response) => {
    const input = readProductInput(request.body);
    const { lastInsertRowid } = db.prepare(`
      INSERT INTO products (name, description, price_cents, stock, image_url) VALUES (?, ?, ?, ?, ?)
    `).run(...input);
    response.status(201).json(requireProduct(lastInsertRowid));
  });

  router.put('/products/:id', authenticated, administrator, (request, response) => {
    const id = routeId(request.params.id);
    requireProduct(id);
    db.prepare(`
      UPDATE products SET name = ?, description = ?, price_cents = ?, stock = ?, image_url = ?
      WHERE id = ? AND deleted_at IS NULL
    `).run(...readProductInput(request.body), id);
    response.json(requireProduct(id));
  });

  router.delete('/products/:id', authenticated, administrator, (request, response) => {
    const result = db.prepare(`
      UPDATE products SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL
    `).run(new Date().toISOString(), routeId(request.params.id));
    if (!result.changes) throw new HttpError(404, 'Produit introuvable.');
    response.status(204).end();
  });

  router.get('/products/:id/comments', authenticated, (request, response) => {
    const id = routeId(request.params.id);
    requireProduct(id);
    response.json(db.prepare(`
      SELECT ${commentColumns} FROM comments JOIN users ON users.id = comments.user_id
      WHERE product_id = ? ORDER BY comments.id
    `).all(id));
  });

  router.post('/products/:id/comments', authenticated, (request, response) => {
    const id = routeId(request.params.id);
    requireProduct(id);
    const content = stringField(request.body?.content, 'Commentaire', 1, 2000);
    const { lastInsertRowid } = db.prepare(`
      INSERT INTO comments (product_id, user_id, content) VALUES (?, ?, ?)
    `).run(id, request.user.id, content);
    response.status(201).json(findComment.get(lastInsertRowid));
  });

  router.put('/comments/:id', authenticated, (request, response) => {
    const id = routeId(request.params.id);
    requireComment(id, request.user);
    const content = stringField(request.body?.content, 'Commentaire', 1, 2000);
    db.prepare('UPDATE comments SET content = ? WHERE id = ?').run(content, id);
    response.json(findComment.get(id));
  });

  router.delete('/comments/:id', authenticated, (request, response) => {
    const id = routeId(request.params.id);
    requireComment(id, request.user);
    db.prepare('DELETE FROM comments WHERE id = ?').run(id);
    response.status(204).end();
  });

  router.post('/assistant', (request, response) => {
    const question = stringField(request.body?.question, 'Question', 1, 500);
    response.json({ answer: catalogueAnswer(question, listProducts.all()) });
  });
}
