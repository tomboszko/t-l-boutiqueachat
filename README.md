# Zoom Zoom ZEN

Boutique en ligne avec catalogue, panier, commandes, commentaires, espace d’administration et assistant de catalogue. L’interface Angular et l’API JavaScript sont réunies dans un monorepo npm.

## Installation et lancement

Prérequis de développement : Node.js 22.13+ ou 24 et npm.

```sh
npm ci
npm start
```

`npm start` compile Angular et sert l’interface sur http://localhost:3000 ainsi que l’API sous `/api`. Le point de santé est http://localhost:3000/api/health. Pour le rechargement Angular en développement, lancer le back-end via `npm run start --workspace backend` et le frontal via `npm run dev --workspace frontend`.

Les comptes créés par l’inscription sont des clients. Pour créer le premier administrateur au démarrage, fournir `ADMIN_EMAIL` avec `ADMIN_PASSWORD` ou `ADMIN_PASSWORD_FILE`. Garder ces valeurs hors du dépôt. Choisir `COOKIE_SECURE=true` lorsque le site est servi en HTTPS. L’adresse d’écoute, le port et le fichier de données sont configurables avec `HOST`, `PORT` et `DB_PATH`.

Le catalogue de démonstration est fictif et inspiré du rap français des années 90. Sur une installation existante, la mise à jour retire du catalogue les articles d’origine dont le nom, la description, le prix et l’image correspondent encore aux données de démonstration. Les nouveaux articles sont ajoutés une seule fois. Fournir `SEED_CATALOGUE=false` pour commencer avec un catalogue vide.

## Tests

```sh
npm test
```

Cette commande lance les tests du back-end, y compris les règles de commande et le parcours d’achat via l’API. GitHub Actions installe les dépendances, compile Angular, exécute les tests, construit l’image et vérifie par HTTP que le conteneur sert le point de santé et l’interface. [Exécution CI réussie](https://github.com/tomboszko/t-l-boutiqueachat/actions/runs/48030511735).

## Docker Compose

Avec Docker et le plugin Compose, une commande suffit depuis la racine.

```sh
docker compose up --build
```

Le port hôte par défaut est 3000. `SHOP_PORT` permet de le modifier. Le volume nommé conserve SQLite entre les redémarrages. Les identifiants d’administration sont fournis à l’exécution.

## Déploiement Ansible

Le contrôleur utilise Ansible Core 2.15 ou plus récent et une clé SSH. Préparer un hôte Debian ou Ubuntu avec un compte qui peut exécuter `sudo`. Construire et publier l’image dans le registre à utiliser, puis copier l’inventaire et renseigner l’hôte, le domaine, l’image et les ports.

```sh
cp ansible/inventory/example.yml ansible/inventory/production.yml
ansible-playbook -i ansible/inventory/production.yml ansible/deploy.yml
```

Le playbook conserve l’accès SSH, active UFW, installe Docker Engine et initialise un Swarm ou rattache le nœud à un Swarm existant. Le manager déploie Traefik sur le réseau overlay `infra` et rattache la boutique à ce réseau. Le port du service dans le conteneur est 3000 par défaut. Les ports publics sont `boutique_http_port` et, si TLS est activé, `boutique_https_port`.

- Pour rejoindre un cluster, renseigner `boutique_join_address`, `boutique_peer_cidr` et `boutique_advertise_address`, puis fournir `SWARM_JOIN_TOKEN` à l’exécution.
- Pour un registre privé, renseigner `boutique_registry` et fournir `REGISTRY_USER` et `REGISTRY_PASSWORD` à l’exécution.
- Pour HTTPS avec Let’s Encrypt, renseigner `boutique_acme_email`, faire pointer le domaine vers le serveur et rendre le port HTTP 80 accessible pour le challenge ACME.
- Pour créer l’administrateur, fournir `ADMIN_EMAIL` et `ADMIN_PASSWORD` à l’exécution. Le playbook stocke le mot de passe dans un secret Swarm.

Le playbook attend une réponse `{"status":"ok"}` sur `/api/health` via Traefik. Il conserve la base SQLite sur le nœud du manager dans `boutique_data_dir`.

Le workflow [Déploiement test](.github/workflows/deployment-test.yml) utilise un hôte Ubuntu 24.04 éphémère. Il construit l’image, prépare un accès SSH par clé, exécute le playbook, puis ouvre une nouvelle session SSH et vérifie la réponse JSON sur `/api/health` via Traefik au port 8088. Sur l’hôte de test, une nouvelle connexion SSH a réussi après activation d’UFW et Traefik a servi `{"status":"ok"}` sur `/api/health`. [Exécution de déploiement réussie](https://github.com/tomboszko/t-l-boutiqueachat/actions/runs/48030511629).

## Documentation

- [Référence de l’API](docs/api.md)
- [Architecture et modèle de données](docs/architecture.md)
- [Organisation des agents](docs/agents.md)
