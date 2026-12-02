# ---- Base ----
FROM node:22-alpine AS base
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

# ---- Development (Vite HMR) ----
FROM base AS dev
COPY . .
EXPOSE 5173
CMD ["npm", "run", "dev"]

# ---- Production Builder ----
FROM base AS builder
ARG VITE_SUPABASE_URL=""
ARG VITE_SUPABASE_ANON_KEY=""
ENV VITE_SUPABASE_URL=${VITE_SUPABASE_URL}
ENV VITE_SUPABASE_ANON_KEY=${VITE_SUPABASE_ANON_KEY}

COPY . .
RUN npm run build

# ---- Production Static Server ----
FROM nginxinc/nginx-unprivileged:1.27-alpine AS prod
COPY --from=builder /app/dist /usr/share/nginx/html
RUN printf 'server {\n\
  listen 8080;\n\
  server_name _;\n\
  server_tokens off;\n\
  root /usr/share/nginx/html;\n\
  index index.html;\n\
  add_header X-Frame-Options "DENY" always;\n\
  add_header X-Content-Type-Options "nosniff" always;\n\
  add_header Referrer-Policy "strict-origin-when-cross-origin" always;\n\
  add_header Cross-Origin-Opener-Policy "same-origin" always;\n\
  add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;\n\
  add_header Content-Security-Policy "frame-ancestors '\''none'\''" always;\n\
  location /assets/ {\n\
    expires 1y;\n\
    try_files $uri =404;\n\
  }\n\
  location / {\n\
    try_files $uri $uri/ /index.html;\n\
  }\n\
}\n' > /etc/nginx/conf.d/default.conf
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
