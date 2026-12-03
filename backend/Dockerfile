FROM node:20-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --chown=node:node . .

RUN mkdir -p /app/logs \
 && chown -R node:node /app/logs

EXPOSE 3000

USER node

CMD ["node", "server.js"]
