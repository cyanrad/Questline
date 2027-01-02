# The pictures of the home. This takes a few minutes, and only happens again when their scripts change.
FROM docker.io/library/node:24-trixie-slim AS art
WORKDIR /src/art
COPY art/package.json art/package-lock.json ./
RUN npm ci
COPY art ./
RUN mkdir -p ../core/home ../core/drawing && npm run build

FROM docker.io/library/golang:1.26-trixie AS server
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY platform platform
COPY core core
COPY api api
COPY cmd cmd
COPY restrictors restrictors
COPY --from=art /src/core/home/art core/home/art
COPY --from=art /src/core/drawing/medals.json core/drawing/medals.json
ARG VERSION=dev
RUN CGO_ENABLED=0 go build -trimpath -buildvcs=false -ldflags="-w -s -X main.version=$VERSION" -o /questline-server ./cmd/server

# The robot talks to its models through their command line programs, and those are why there is a Node in here.
FROM docker.io/library/node:24-trixie-slim
ARG CLAUDE_CODE=2.1.340
ARG CODEX=0.177.4
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/* \
 && npm install -g "@anthropic-ai/claude-code@$CLAUDE_CODE" "@openai/codex@$CODEX" && npm cache clean --force \
 && install -d -o node -g node /data /data/home
COPY --from=server /questline-server /usr/local/bin/questline-server
# By this deploy/questline-update.service knows which old images are its own.
LABEL org.opencontainers.image.title=questline-server org.opencontainers.image.source=https://github.com/cyanrad/Questline
# Everything that has to last is in /data, the logins of the robot included.
ENV QUESTLINE_LISTEN=:8080 QUESTLINE_DATA=/data HOME=/data/home DISABLE_AUTOUPDATER=1
USER node
WORKDIR /data
VOLUME /data
EXPOSE 8080
ENTRYPOINT ["questline-server"]
