FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
# better-sqlite3 (base SQLite native) : binaire précompilé téléchargé ; outils de compilation en secours, retirés ensuite
RUN apk add --no-cache --virtual .build python3 make g++ \
 && npm ci --omit=dev \
 && apk del .build
COPY . .
RUN mkdir -p data frontend/public/uploads
EXPOSE 3000
ENV NODE_ENV=production
CMD ["node", "backend/server.js"]
