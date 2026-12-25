#!/usr/bin/env bash
# Site de test K13 Loyalty : https://dev.loyalty.k13-esport.com (branche « dev »)
#
#   bash ~/k13-loyalty-dev/deploy/dev.sh            installe ou met à jour le site de test
#   bash ~/k13-loyalty-dev/deploy/dev.sh --reset    idem + recopie la base de la prod (efface les tests)
#
# Première fois :
#   git clone -b dev "$(git -C ~/k13-loyalty/k13-loyalty remote get-url origin)" ~/k13-loyalty-dev
#   bash ~/k13-loyalty-dev/deploy/dev.sh
#
# Le site de test ne reçoit QUE la connexion Discord et le mot de passe admin de la prod :
# pas de bot Discord, pas de Stripe réel, pas de Google, X, Twitch, StreamElements…
# Il ne peut donc ni poster, ni envoyer de MP, ni encaisser. La prod n'est jamais modifiée.
set -euo pipefail

PROD="${PROD_DIR:-$HOME/k13-loyalty/k13-loyalty}"
DEV="$(cd "$(dirname "$0")/.." && pwd)"
DOMAIN="dev.loyalty.k13-esport.com"
PORT=3001
NAME=k13-loyalty-dev

echo "▶ Code : branche dev"
git -C "$DEV" fetch -q origin dev
git -C "$DEV" checkout -q dev
git -C "$DEV" reset -q --hard origin/dev
git -C "$DEV" log -1 --format='%h|%s|%cI' > "$DEV/VERSION"
echo "  $(git -C "$DEV" log --oneline -1)"

echo "▶ Variables (liste blanche, rien d'autre de la prod)"
ENV="$DEV/.env.dev"
{
  for k in DISCORD_CLIENT_ID DISCORD_CLIENT_SECRET ADMIN_PASSWORD GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET; do
    grep -E "^$k=" "$PROD/.env" || true
  done
  echo "SITE_URL=https://$DOMAIN"
  echo "DISCORD_REDIRECT_URI=https://$DOMAIN/auth/discord/callback"
  echo "SESSION_SECRET=$( [ -f "$DEV/.session_secret" ] || head -c 32 /dev/urandom | base64 > "$DEV/.session_secret"; cat "$DEV/.session_secret")"
  echo "APP_ENV=dev"
  echo "NODE_ENV=production"
  # Stripe en mode TEST seulement (facultatif) : mettre les clés sk_test_… dans ~/k13-loyalty-dev/.env.dev.local
  [ -f "$DEV/.env.dev.local" ] && grep -E '^(STRIPE_SECRET_KEY=sk_test_|STRIPE_WEBHOOK_SECRET=)' "$DEV/.env.dev.local" || true
  # Achats de l'app (RevenueCat, clés publiques + phrase du webhook), à mettre dans le même fichier
  [ -f "$DEV/.env.dev.local" ] && grep -E '^(REVENUECAT_IOS_KEY=appl_|REVENUECAT_ANDROID_KEY=goog_|REVENUECAT_WEBHOOK_SECRET=)' "$DEV/.env.dev.local" || true
} > "$ENV"
chmod 600 "$ENV"
if grep -q '^STRIPE_SECRET_KEY=sk_live' "$ENV"; then echo "✖ Clé Stripe réelle refusée sur le site de test"; exit 1; fi

echo "▶ Données"
mkdir -p "$DEV/data" "$DEV/uploads"
if [ ! -f "$DEV/data/k13.db" ] || [ "${1:-}" = "--reset" ]; then
  cp "$PROD/data/k13.db" "$DEV/data/k13.db"
  cp -r "$PROD/uploads/." "$DEV/uploads/" 2>/dev/null || true
  echo "  base de la prod copiée ($(date '+%d/%m %H:%M'))"
else
  echo "  base de test conservée (--reset pour recopier la prod)"
fi

echo "▶ Conteneur $NAME (port $PORT, local uniquement)"
docker build -q -t "$NAME:latest" "$DEV" >/dev/null
docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" --restart unless-stopped \
  -p 127.0.0.1:$PORT:3000 --env-file "$ENV" \
  -v "$DEV/data:/app/data" -v "$DEV/uploads:/app/frontend/public/uploads" \
  "$NAME:latest" >/dev/null
docker image prune -f >/dev/null

echo "▶ nginx + HTTPS"
SITE=/etc/nginx/sites-available/$DOMAIN
if [ ! -f "$SITE" ]; then
  sudo tee "$SITE" >/dev/null <<NGINX
server {
  listen 80;
  server_name $DOMAIN;
  client_max_body_size 20m;
  location / {
    proxy_pass http://127.0.0.1:$PORT;
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection "upgrade";
  }
}
NGINX
  sudo ln -sf "$SITE" /etc/nginx/sites-enabled/$DOMAIN
  sudo nginx -t && sudo systemctl reload nginx
  if command -v certbot >/dev/null; then sudo certbot --nginx -d "$DOMAIN" --non-interactive --redirect --agree-tos --register-unsafely-without-email || echo "  certbot a échoué : le DNS de $DOMAIN pointe bien vers ce serveur ?"; fi
fi

sleep 4
if curl -fsS "http://127.0.0.1:$PORT/" >/dev/null; then echo "✔ Site de test en ligne : https://$DOMAIN"; else echo "✖ Le site ne répond pas : docker logs $NAME"; docker logs --tail 30 "$NAME"; fi
