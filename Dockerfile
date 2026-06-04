# ---------- Stage 1 : build ----------
FROM public.ecr.aws/docker/library/node:20-alpine AS build
WORKDIR /app
    
    # 🚩 Accept build-time values and expose them to CRA build
    ARG REACT_APP_API_URL
    ARG REACT_APP_WEBSOCKET_URL
    ARG REACT_APP_STRIPE_PUBLISHABLE_KEY
    ARG REACT_APP_E2EE_MODE
    ARG REACT_APP_AGENT_V1
    ENV REACT_APP_API_URL=${REACT_APP_API_URL}
    ENV REACT_APP_WEBSOCKET_URL=${REACT_APP_WEBSOCKET_URL}
    ENV REACT_APP_STRIPE_PUBLISHABLE_KEY=${REACT_APP_STRIPE_PUBLISHABLE_KEY}
    ENV REACT_APP_E2EE_MODE=${REACT_APP_E2EE_MODE}
    ENV REACT_APP_AGENT_V1=${REACT_APP_AGENT_V1}
    
    
    

COPY package.json package-lock.json ./
COPY .babelrc ./
COPY vite.config.mjs ./
COPY index.html ./
# Keep devDependencies for the build toolchain (vite, plugins, etc.).
RUN npm ci --legacy-peer-deps --include=dev
# RUN npm i @github/webauthn-json

COPY public ./public
COPY src    ./src

# Vite builds in production mode by default, but set explicitly for clarity.
RUN NODE_ENV=production npm run build
RUN /bin/sh -c 'set -eu; js="$(ls -1 /app/build/assets/index-*.js | head -n1 || true)"; if [ -n "${js:-}" ]; then cp "$js" /app/build/assets/index.js; fi; css="$(ls -1 /app/build/assets/index-*.css | head -n1 || true)"; if [ -n "${css:-}" ]; then cp "$css" /app/build/assets/index.css; fi'

# ---------- Stage 2 : runtime ----------
FROM public.ecr.aws/docker/library/node:20-alpine AS production
ENV NODE_ENV=production
WORKDIR /app

RUN npm install -g serve

COPY --from=build /app/build  ./build
COPY --from=build /app/public ./public

EXPOSE 3000
CMD ["serve", "-s", "build", "-l", "3000"]
    
