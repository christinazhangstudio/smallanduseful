FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build --chown=node:node /app/build ./build
# Mail worker (separate pod, same image): Node runs these TypeScript sources directly.
#   command: node src/lib/server/mail/worker.ts
COPY --chown=node:node src/lib/card-calendar.ts src/lib/card-bonuses.ts ./src/lib/
COPY --chown=node:node src/lib/server/card-bonuses/cards.ts src/lib/server/card-bonuses/extract.ts ./src/lib/server/card-bonuses/
COPY --chown=node:node src/lib/server/mail/rules.ts src/lib/server/mail/imap.ts src/lib/server/mail/shared.ts src/lib/server/mail/worker.ts ./src/lib/server/mail/
EXPOSE 8080
USER node
CMD ["node", "build"]
