FROM node:22-alpine
WORKDIR /app
COPY server ./server
COPY public ./public
COPY scripts ./scripts
COPY package.json ./
ENV NODE_ENV=production PORT=8080 DB_FILE=/data/drift.db SECURE_COOKIES=1
RUN mkdir -p /data
VOLUME ["/data"]
EXPOSE 8080
CMD ["node", "--no-warnings", "server/index.js"]
