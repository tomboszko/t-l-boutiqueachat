# Organisation du travail avec les agents

L’agent coordinateur définit les interfaces partagées, intègre les contributions, tient la documentation à jour et vérifie le dépôt avant publication.

| Agent | Périmètre | Contrat avec les autres agents |
| --- | --- | --- |
| API | JavaScript, SQLite, sessions, catalogue, commandes, commentaires et assistant | API JSON sous `/api` et point de santé `/api/health` |
| Sous-agent tests API | Scénarios de test du parcours d’achat et des règles métier, sous coordination de l’agent API | Contrat public de l’API |
| Angular | Boutique, panier, comptes, administration et assistant | Même origine pour l’API et sortie dans `frontend/dist/storefront/browser` |
| Infrastructure | Provisionnement Linux, Swarm, déploiement et Traefik | Port applicatif 3000, volume de données et secrets à l’exécution |
| Sous-agent conteneurs et CI | Dockerfile, Compose et GitHub Actions, sous coordination de l’agent infrastructure | Scripts npm à la racine, build Angular et vérification HTTP du conteneur |

L’intégration se fait dans le même dépôt. Chaque agent modifie son périmètre et transmet au coordinateur les vérifications exécutées et les points restant à valider.
