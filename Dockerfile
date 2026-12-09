FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY public ./public
COPY test/controls.test.js ./test/controls.test.js
USER node
EXPOSE 8080 8081
CMD ["npm", "start"]
