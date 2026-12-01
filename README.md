# Web Temps Réel — suivi de commandes en direct (SSE)

Dépôt Git : https://github.com/massinissabencherif/webtempsreel

Suivi de commandes d'une boutique en ligne : une API REST crée et fait évoluer les commandes, et le serveur diffuse chaque changement en Server-Sent Events (codés à la main). La page de suivi d'une commande se met à jour sans rechargement.

## Lancement

```bash
docker compose up --build -d
```

Puis ouvrir http://localhost:3000 :

- `/` : tableau de bord (stock et commandes en direct, création, expédition, annulation)
- `/suivi.html?id=<id>` : page de suivi d'une commande

Les données (JsonDB) sont dans le volume Docker `db-data` et survivent à un redémarrage. Au premier lancement, la base contient 2 utilisateurs et 3 produits.

En local sans Docker : `npm install` puis `npm run dev`.

## API REST

Les erreurs renvoient un corps `{ "error": "message" }`. Une route `/api` inconnue renvoie 404. Un corps rejeté avant traitement renvoie son propre code : 400 pour un JSON invalide, 413 pour un corps trop gros, 415 pour un encodage non géré. Les écritures (création, changement de statut, livraison automatique) sont traitées une par une, ce qui évite la survente et les ids en double quand des requêtes arrivent en même temps.

| Verbe | Route | Body | Succès | Erreurs |
|---|---|---|---|---|
| GET | `/api/users` | | 200 liste des utilisateurs | |
| GET | `/api/products` | | 200 liste des produits | |
| GET | `/api/orders` | | 200 liste des commandes (annulées comprises) | |
| GET | `/api/orders/:id` | | 200 la commande | 404 commande introuvable |
| POST | `/api/orders` | `{ "userId": 1, "productId": 2, "quantity": 3 }` | 201 la commande créée (`preparing`), le stock du produit diminue | 400 champ manquant ou invalide (entiers > 0) ou JSON invalide, 404 client ou produit introuvable, 409 stock insuffisant |
| PATCH | `/api/orders/:id/status` | `{ "status": "shipped" }` | 200 la commande mise à jour | 400 statut invalide, 404 commande introuvable, 409 transition interdite |

Statuts possibles dans `PATCH` : `shipped`, `delivered`, `cancelled`.

- Une commande avance d'un statut à la fois : `preparing` → `shipped` → `delivered`. Tout saut ou retour en arrière renvoie 409.
- `cancelled` n'est accepté que depuis `preparing`. Le stock est alors rendu au produit et la commande est conservée.
- 20 secondes après `shipped`, le serveur passe seul la commande à `delivered`.

Exemples :

```bash
curl -X POST localhost:3000/api/orders -H "Content-Type: application/json" -d '{"userId":1,"productId":1,"quantity":2}'
curl -X PATCH localhost:3000/api/orders/1/status -H "Content-Type: application/json" -d '{"status":"shipped"}'
```

## Flux SSE

| Route | Événements reçus |
|---|---|
| GET `/api/events` | tous : commandes et stock |
| GET `/api/orders/:id/events` | uniquement ceux de la commande `:id`, filtrés par le serveur (404 si la commande n'existe pas) |

| Événement | Quand | `data` |
|---|---|---|
| `order-created` | création d'une commande | la commande |
| `order-status` | passage à `shipped` ou `delivered` (livraison auto comprise) | la commande |
| `order-cancelled` | annulation | la commande |
| `stock-updated` | variation de stock (création ou annulation) | le produit |

- Chaque événement porte un `id`. À l'ouverture, le serveur envoie `retry: 5000` : le navigateur attend 5 s avant chaque reconnexion.
- Un commentaire `: ping` est envoyé toutes les 15 s, ce qui garde la connexion ouverte derrière un proxy qui coupe au bout de 30 s d'inactivité.
- Un abonné qui ferme la page est retiré de la liste des abonnés (`close`).
- À la reconnexion, le navigateur envoie `Last-Event-ID`. Le flux d'une commande renvoie alors les événements manqués de cette commande, et seulement ceux-là. L'historique est gardé en mémoire (1000 derniers événements). Si le serveur a redémarré pendant la coupure, la page de suivi relit l'état de la commande par l'API.
- Quand la commande est livrée ou annulée, le serveur ferme le flux. Une reconnexion sur une commande terminée reçoit `204 No Content`, et le navigateur ne se reconnecte plus.

## Exigences

| | Exigence | État |
|---|---|---|
| F1 | 3 produits, 2 utilisateurs, persistance JsonDB | fait |
| F2 | création de commande contrôlée, stock diminué | fait |
| F3 | un statut à la fois, sans retour en arrière | fait |
| F4 | annulation en préparation seulement, stock rendu | fait |
| F5 | livraison automatique 20 s après l'expédition | fait |
| F6 | API REST, codes d'erreur, routes documentées | fait |
| F7 | diffusion SSE nommée des commandes et du stock | fait |
| F8 | abonnés retirés à la déconnexion | fait |
| F9 | page de suivi mise à jour en direct | fait |
| F10 | tri des événements par le serveur | fait |
| B1 | reprise des événements manqués de la commande | fait |
| B2 | fin du flux à la livraison ou l'annulation, sans reconnexion | fait |
| B3 | délai de reconnexion de 5 s imposé | fait |
| B4 | heartbeat contre la coupure du proxy à 30 s | fait |

## Structure

```
src/types.ts    types fournis
src/db.ts       JsonDB et données initiales
src/sse.ts      abonnés, historique et diffusion des événements
src/server.ts   routes REST, routes SSE et livraison automatique
public/         tableau de bord et page de suivi (HTML + JS)
```
