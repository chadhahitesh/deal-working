FROM node:22-alpine
WORKDIR /app
COPY shared ./shared
COPY server/package*.json ./server/
RUN npm --prefix server ci --omit=dev
COPY client/package*.json ./client/
RUN npm --prefix client ci
COPY server ./server
COPY client ./client
RUN npm --prefix client run build && rm -rf client/node_modules
ENV PORT=4000
EXPOSE 4000
CMD ["sh", "-c", "node server/src/seed.js && node server/src/index.js"]
