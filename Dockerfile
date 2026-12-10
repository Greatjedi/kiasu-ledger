# Build stage: keep /src/packages and /src/web side by side, because the app
# imports ../packages/... from web/src.
FROM node:22.12.0-alpine AS build

WORKDIR /src

COPY packages/ packages/
COPY web/package.json web/package-lock.json web/

RUN cd web && npm ci

COPY web/ web/

RUN cd web && npm run build

# Run stage: unprivileged nginx serves the static build on port 8080.
FROM nginxinc/nginx-unprivileged:1.27.3-alpine

COPY --from=build /src/web/dist /usr/share/nginx/html
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 8080

HEALTHCHECK CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1