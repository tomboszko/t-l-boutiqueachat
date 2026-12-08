# Architecture et modèle de données

Le monorepo contient deux espaces de travail npm. Angular prend en charge les routes, les formulaires et le panier. L’API JavaScript sous Express contrôle les autorisations, applique les règles métier et sert le build Angular. En production, une seule origine sert l’interface et l’API, ce qui permet d’utiliser une session par cookie sans configurer CORS.

SQLite conserve les données sur un volume Docker. Une transaction couvre la validation du stock, son décrément et l’écriture de la commande et de ses lignes. Le serveur lit les prix courants et calcule le total. La ligne de commande conserve un instantané du nom et du prix unitaire. Le déploiement conserve une instance applicative attachée au volume du nœud qui héberge SQLite.

| Entité | Relations et données |
| --- | --- |
| Utilisateur | Nom, adresse e-mail unique, mot de passe haché, rôle client ou administrateur |
| Session | Associée à un utilisateur, avec expiration |
| Produit | Nom, description, prix en centimes, stock, URL d’image et indicateur de retrait |
| Commentaire | Associé à un produit et à son auteur, avec texte et date |
| Commande | Associée à un utilisateur, avec statut, date et total en centimes |
| Ligne de commande | Associée à une commande et à un produit, avec quantité et instantané du nom et du prix |

L’assistant traite les questions à partir des champs du catalogue local. Il signale les informations qu’il ne trouve pas. Il fonctionne sans service externe ni clé d’API.
