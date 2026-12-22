FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json index.html ./
COPY shared/ shared/
COPY src/ src/
COPY public/ public/
RUN npx vite build

FROM nginx:1.27-alpine-slim
RUN rm /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/nginx.conf
COPY --from=builder /app/dist /usr/share/nginx/html
RUN addgroup -g 1001 -S app && adduser -u 1001 -S app -G app && \
    mkdir -p /var/cache/nginx && chown -R app:app /usr/share/nginx/html /var/cache/nginx
USER app
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/index.html || exit 1
CMD ["nginx", "-g", "daemon off;"]
