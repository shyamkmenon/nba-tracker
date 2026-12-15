# ---------- Stage 1: build the React pages ----------
FROM node:22-slim AS client
WORKDIR /build
# the client also uses the shared calculation in ../shared
COPY shared/ ./shared/
COPY client/package*.json ./client/
RUN cd client && npm ci
COPY client/ ./client/
RUN cd client && npm run build

# ---------- Stage 2: the server that runs on Cloud Run ----------
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
ENV TIMEZONE=Asia/Kolkata
COPY server/package*.json ./server/
RUN cd server && npm ci --omit=dev
COPY server/ ./server/
COPY shared/ ./shared/
COPY data/ ./data/
COPY VERSION ./VERSION
# the server looks for the built pages in ../client/dist (see server/src/app.js)
COPY --from=client /build/client/dist ./client/dist
WORKDIR /app/server
CMD ["node", "src/index.js"]
