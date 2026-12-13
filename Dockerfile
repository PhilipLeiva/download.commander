# syntax=docker/dockerfile:1

# ---- Build the frontend ----
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- Runtime: Node server + yt-dlp + ffmpeg + deno ----
FROM node:24-slim
ARG TARGETARCH
# "latest" or a release tag such as 2025.01.15 (pin for reproducible builds)
ARG YTDLP_VERSION=latest

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl ffmpeg \
 && rm -rf /var/lib/apt/lists/*

# Deno: the JavaScript runtime yt-dlp uses to solve YouTube challenges
COPY --from=denoland/deno:bin /deno /usr/local/bin/deno

# yt-dlp standalone binary (no Python needed), verified against the release checksums
RUN set -eux; \
    case "${TARGETARCH:-amd64}" in \
      amd64) asset=yt-dlp_linux ;; \
      arm64) asset=yt-dlp_linux_aarch64 ;; \
      *) echo "unsupported arch ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    if [ "$YTDLP_VERSION" = "latest" ]; then base=https://github.com/yt-dlp/yt-dlp/releases/latest/download; \
    else base=https://github.com/yt-dlp/yt-dlp/releases/download/$YTDLP_VERSION; fi; \
    cd /tmp; \
    curl -fsSL -o "$asset" "$base/$asset"; \
    curl -fsSL -o SHA2-256SUMS "$base/SHA2-256SUMS"; \
    grep " $asset\$" SHA2-256SUMS | sha256sum -c -; \
    install -m 0755 "$asset" /usr/local/bin/yt-dlp; \
    rm -f "$asset" SHA2-256SUMS; \
    yt-dlp --version

WORKDIR /app
COPY package.json ./
COPY types.ts ./types.ts
COPY lib ./lib
COPY server ./server
COPY --from=build /app/dist ./dist

RUN mkdir /downloads /data /backups && chown node:node /downloads /data /backups
USER node
ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    DOWNLOAD_DIR=/downloads \
    STATIC_DIR=/app/dist \
    XDG_CACHE_HOME=/tmp/cache \
    DENO_DIR=/tmp/deno
EXPOSE 8080
VOLUME ["/downloads", "/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server/index.ts"]
