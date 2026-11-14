# Local UrBox fake, built by the fake-urbox service in docker-compose.yml.
FROM node:22-alpine
WORKDIR /app
COPY server.mjs server.mjs
USER node
EXPOSE 9002
CMD ["node", "server.mjs"]
