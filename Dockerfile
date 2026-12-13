# Controlhome — static web app served by nginx.
# The browser talks to Home Assistant directly (WebSocket); the container only serves files.
#
#   docker build -t controlhome .
#   docker run -d --name controlhome -p 8092:80 controlhome

# Build stage always runs on the builder's own architecture (the output is plain static files).
FROM --platform=$BUILDPLATFORM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src
RUN npm run build && find dist -name '*.map' -delete

FROM nginx:alpine
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO /dev/null http://127.0.0.1/ || exit 1
