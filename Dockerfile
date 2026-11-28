FROM node:22-slim

WORKDIR /app

COPY package.json bun.lock* package-lock.json* ./
RUN npm install --no-audit --no-fund

COPY . .

ENV NODE_ENV=production
RUN npm run build

RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 8080
CMD ["npm", "start"]
