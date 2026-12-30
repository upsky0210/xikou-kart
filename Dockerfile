FROM node:26-alpine
WORKDIR /game
COPY --chown=node:node site/ ./site/
COPY --chown=node:node server/ ./server/
COPY --chown=node:node tools/fixtures/*-collisions.json ./tools/fixtures/
COPY --chown=node:node tools/fixtures/climb-world.json.gz ./tools/fixtures/
USER node
ENV PORT=5190
EXPOSE 5190
CMD ["node", "server/start.mjs", "--public"]
