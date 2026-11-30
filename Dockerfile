FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js ./
COPY game ./game
COPY public ./public
USER node
EXPOSE 3090
CMD ["node", "server.js"]
