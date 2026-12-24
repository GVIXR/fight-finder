# Fight Finder — production image (API + static web, single origin).
#
# Build:  docker build -t fight-finder .
# Run:    docker run -p 8080:8080 -v fight-finder-data:/data \
#           -e FIGHT_FINDER_JWT_SECRET=<32+ chars> fight-finder
# Then open http://localhost:8080 (or reverse-proxy with HTTPS for public/PWA use).
#
# node:sqlite is built into Node 22+, so no native build steps are needed.
FROM node:22-bookworm-slim AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY tsconfig.base.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci
COPY server/ server/
COPY web/ web/
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production \
    PORT=8080 \
    FIGHT_FINDER_DB=/data/fight-finder.db
WORKDIR /app
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/web/dist ./web/dist
COPY --from=builder /app/package.json ./package.json
RUN mkdir -p /data
EXPOSE 8080
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/dist/index.js"]