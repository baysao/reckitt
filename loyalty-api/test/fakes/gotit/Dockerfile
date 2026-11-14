# Local Got It fake, built by the fake-gotit service in docker-compose.yml.
FROM node:22-alpine
WORKDIR /app
COPY server.mjs server.mjs
USER node
EXPOSE 9003
CMD ["node", "server.mjs"]
