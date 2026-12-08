# API HTTP

Les routes partagent le préfixe `/api`. Les requêtes avec corps envoient du JSON. L’inscription et la connexion ouvrent une session par cookie HTTP-only. Une erreur applicative renvoie un objet `{"error":"message"}`. Les prix et totaux sont des entiers en centimes.

| Méthode et route | Accès | Données et réponse |
| --- | --- | --- |
| `GET /api/health` | Public | `{status:"ok"}` |
| `POST /api/auth/register` | Public | `{name,email,password}` → profil |
| `POST /api/auth/login` | Public | `{email,password}` → profil |
| `POST /api/auth/logout` | Public | Ferme la session éventuelle et efface le cookie, réponse 204 |
| `GET /api/auth/me` | Connecté | Profil `{id,name,email,role}` |
| `GET /api/products?q=nom` | Public | Liste des produits, recherche facultative par nom |
| `GET /api/products/:id` | Public | Fiche produit |
| `POST /api/products` | Admin | `{name,description,priceCents,stock,imageUrl}` → produit |
| `PUT /api/products/:id` | Admin | Même corps que la création → produit mis à jour |
| `DELETE /api/products/:id` | Admin | Retire le produit du catalogue, réponse 204 |
| `GET /api/products/:id/comments` | Connecté | Liste des commentaires du produit |
| `POST /api/products/:id/comments` | Connecté | `{content}` → commentaire créé |
| `PUT /api/comments/:id` | Auteur ou admin | `{content}` → commentaire mis à jour |
| `DELETE /api/comments/:id` | Auteur ou admin | Supprime le commentaire, réponse 204 |
| `GET /api/orders` | Connecté | Commandes de l’utilisateur, toutes les commandes pour un administrateur |
| `POST /api/orders` | Connecté | `{items:[{productId,quantity}]}` → commande créée |
| `PATCH /api/orders/:id/status` | Admin | `{status}` → commande mise à jour |
| `POST /api/assistant` | Public | `{question}` → `{answer}` |

Un produit contient `id`, `name`, `description`, `priceCents`, `stock` et `imageUrl`. Un commentaire expose `id`, `productId`, `userId`, `authorName`, `content` et `createdAt`. Une commande expose `id`, `userId`, `status`, `totalCents`, `createdAt` et ses lignes `{productId,name,quantity,unitPriceCents}`.

La commande commence en `pending`. L’administrateur peut la confirmer (`confirmed`), l’expédier (`shipped`), puis la marquer livrée (`delivered`). L’annulation (`cancelled`) est possible avant expédition et restitue le stock.
