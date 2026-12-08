# K13 Loyalty

Programme de fidélité de K13 Esport : site (Node.js / Express, base sql.js), bot Discord (discord.js),
connexions Discord / Twitch, StreamElements, et paiement de la boutique par Stripe.

Déploiement : chaque push sur `main` déclenche `.github/workflows/deploy.yml`, qui met à jour le code
sur le VPS (`git pull`) puis reconstruit le conteneur Docker.

## Démarrer en local

```bash
npm ci
cp .env.example .env   # puis remplir les valeurs
npm run dev            # http://localhost:3000 (admin : /admin)
npm test               # tests (node:test, sans réseau)
```

**Aucun secret dans le repo.** Clés, tokens et fichiers de compte de service vont uniquement dans le `.env`
et le dossier `data/` du VPS (ignorés par git). Vérifier `git diff` avant chaque commit.

## Organisation

| Dossier | Contenu |
| --- | --- |
| `backend/routes/` | routes Express : `auth`, `user`, `admin`, `shop` (paiement boutique + webhook Stripe) |
| `backend/services/` | logique métier : défis, fidélité, bot Discord, notifications… |
| `backend/services/shop/` | boutique Odoo → Stripe Checkout : catalogue, livraison, client Stripe, signature des webhooks |
| `backend/services/jerseys/` | module « Commandes maillots » (voir ci-dessous) |
| `backend/services/google/` | authentification par compte de service et client Google Sheets |
| `frontend/public/` | site membre et page admin |
| `test/` | tests automatiques (mocks Stripe, Google, Discord ; base en mémoire) |

## Module « Commandes maillots »

La page `/boutique` du site Odoo envoie le panier à `POST /api/shop/checkout`, qui recalcule les prix
depuis le catalogue et crée une session Stripe Checkout. Pour un panier avec maillot, Stripe demande
aussi le téléphone et le pseudo Discord (optionnel). Taille et flocage sont rangés dans les métadonnées
de chaque article.

Une fois le paiement fait, Stripe appelle `POST /api/shop/webhook` (signature vérifiée) :

1. la commande est enregistrée dans `jersey_orders` (une seule fois par session Stripe) ;
2. l'acheteur est retrouvé par son pseudo ou ID Discord, sinon par l'e-mail Discord vérifié de son compte ;
3. il reçoit **+20 000 points** (une fois par commande) et le rôle **K13 Ultra** ;
4. une ligne par maillot est ajoutée dans l'onglet « Commandes » du Google Sheet privé ;
   l'onglet « Stats » (ventes par jour, par taille, par pays, CA cumulé, 4 graphiques) se met à jour seul ;
5. un message court part dans le salon staff, sans nom, adresse, e-mail ni téléphone.

Sans correspondance, la commande apparaît dans l'admin, onglet **Maillots**, avec le badge « À rattacher » :
bouton **Rattacher** (pseudo du site, pseudo Discord ou ID Discord). Elle est aussi rattachée automatiquement
quand le membre se connecte avec le même e-mail Discord. Un remboursement Stripe passe la commande en
« Remboursée » (Sheet et admin) et prévient le staff ; les points ne sont pas retirés automatiquement.

Chaque étape est marquée en base : un événement rejoué par Stripe ne crédite jamais deux fois.
Une étape en échec (Google, Discord) est relancée par Stripe, au redémarrage du serveur, ou par le
bouton 🔄 de l'admin.

**Données personnelles** : nom, adresse et téléphone ne sont écrits que dans le Google Sheet privé.
Ni la base, ni les logs, ni Discord ne les contiennent.

### Mise en place

1. **Google** (gratuit) : créer un projet sur console.cloud.google.com, activer *Google Sheets API*,
   créer un compte de service et une clé JSON. Copier la clé sur le VPS dans
   `data/google-service-account.json` (`chmod 600`). Créer le Google Sheet et le partager en **Éditeur** avec
   l'e-mail du compte de service. Les onglets « Commandes » et « Stats » sont créés automatiquement.
2. **Stripe** : Développeurs → Webhooks → endpoint `https://loyalty.k13-esport.com/api/shop/webhook`,
   événements `checkout.session.completed`, `checkout.session.async_payment_succeeded` et `charge.refunded`.
3. **`.env` du VPS** : `STRIPE_WEBHOOK_SECRET`, `GOOGLE_SERVICE_ACCOUNT_FILE`, `JERSEY_SHEET_ID`
   (et au besoin `JERSEY_REWARD_POINTS`, `JERSEY_ROLE_ID`, `JERSEY_STAFF_CHANNEL_ID`), puis redémarrer le conteneur.
4. Le rôle du bot doit être **au-dessus** du rôle K13 Ultra dans la liste des rôles du serveur.

Sans `STRIPE_WEBHOOK_SECRET`, le module est désactivé (une ligne dans les logs au démarrage).
