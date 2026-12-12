FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
# --chown: the runtime user must read the files whatever permissions they had in the build context.
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/drizzle ./drizzle
# RF-09 without S3 (local Docker): documents go to /app/data, mounted as a volume.
RUN mkdir -p /app/data/documents && chown -R node:node /app/data
USER node
EXPOSE 3001
HEALTHCHECK CMD wget -qO- http://localhost:${PORT:-3001}/health/live || exit 1
CMD ["node", "dist/main.js"]
