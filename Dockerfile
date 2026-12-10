ARG NODE_IMAGE=public.ecr.aws/docker/library/node:22-alpine
ARG GO_IMAGE=public.ecr.aws/docker/library/golang:1.26-alpine
ARG ALPINE_IMAGE=public.ecr.aws/docker/library/alpine:3.21

FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS web-builder
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM --platform=$BUILDPLATFORM ${GO_IMAGE} AS go-builder
ARG TARGETOS=linux
ARG TARGETARCH=amd64
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY cmd/ ./cmd/
COPY internal/ ./internal/
RUN CGO_ENABLED=0 GOOS=${TARGETOS} GOARCH=${TARGETARCH} go build -trimpath -ldflags="-s -w" -o /out/mines-server ./cmd/server

FROM ${ALPINE_IMAGE}
LABEL org.opencontainers.image.source="https://github.com/quietseek/mines" \
      org.opencontainers.image.description="扫雷联机 · Go + React + TypeScript 多人合作扫雷服务端"

RUN apk add --no-cache ca-certificates tzdata \
 && addgroup -S app && adduser -S -G app app \
 && mkdir -p /app/data /app/web \
 && chown -R app:app /app

ENV PORT=3000 DB_PATH=/app/data/game.sqlite STATIC_DIR=/app/web
WORKDIR /app
COPY --from=go-builder --chown=app:app /out/mines-server /app/mines-server
COPY --from=web-builder --chown=app:app /src/frontend/dist /app/web

USER app
EXPOSE 3000
VOLUME ["/app/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["/app/mines-server"]
