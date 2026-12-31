FROM node:24-alpine
WORKDIR /home/node
COPY --chown=node:node server.mjs ./
USER node
CMD ["node","server.mjs"]
