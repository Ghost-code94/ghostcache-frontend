# ---------- Stage 1 : build ----------
FROM public.ecr.aws/docker/library/node:20-alpine AS build
WORKDIR /app
# Accept build-time values and expose them to the Vite build.
ARG REACT_APP_API_URL
ARG REACT_APP_WEBSOCKET_URL
ARG REACT_APP_STRIPE_PUBLISHABLE_KEY
ARG REACT_APP_E2EE_MODE
ARG REACT_APP_AGENT_V1
ARG REACT_APP_OTEL_ENABLED
ARG REACT_APP_OTLP_HTTP_ENDPOINT
ARG REACT_APP_SERVICE_NAME
ARG REACT_APP_SERVICE_ENVIRONMENT
ARG REACT_APP_FRONTEND_TELEMETRY_ENDPOINT
ARG REACT_APP_FRONTEND_METRICS_ENABLED
ARG REACT_APP_FRONTEND_LOGS_ENABLED
ENV REACT_APP_API_URL=${REACT_APP_API_URL}
ENV REACT_APP_WEBSOCKET_URL=${REACT_APP_WEBSOCKET_URL}
ENV REACT_APP_STRIPE_PUBLISHABLE_KEY=${REACT_APP_STRIPE_PUBLISHABLE_KEY}
ENV REACT_APP_E2EE_MODE=${REACT_APP_E2EE_MODE}
ENV REACT_APP_AGENT_V1=${REACT_APP_AGENT_V1}
ENV REACT_APP_OTEL_ENABLED=${REACT_APP_OTEL_ENABLED}
ENV REACT_APP_OTLP_HTTP_ENDPOINT=${REACT_APP_OTLP_HTTP_ENDPOINT}
ENV REACT_APP_SERVICE_NAME=${REACT_APP_SERVICE_NAME}
ENV REACT_APP_SERVICE_ENVIRONMENT=${REACT_APP_SERVICE_ENVIRONMENT}
ENV REACT_APP_FRONTEND_TELEMETRY_ENDPOINT=${REACT_APP_FRONTEND_TELEMETRY_ENDPOINT}
ENV REACT_APP_FRONTEND_METRICS_ENABLED=${REACT_APP_FRONTEND_METRICS_ENABLED}
ENV REACT_APP_FRONTEND_LOGS_ENABLED=${REACT_APP_FRONTEND_LOGS_ENABLED}

COPY package.json package-lock.json ./
COPY .babelrc ./
COPY vite.config.mjs ./
COPY index.html ./
COPY server.mjs ./
# Keep devDependencies for the build toolchain (vite, plugins, etc.).
RUN npm ci --legacy-peer-deps --include=dev
# RUN npm i @github/webauthn-json

COPY public ./public
COPY src    ./src

# Vite builds in production mode by default, but set explicitly for clarity.
RUN NODE_ENV=production npm run build
RUN node -e "const fs=require('fs');const html=fs.readFileSync('/app/build/index.html','utf8');const entries=[[/src=\"\\/(assets\\/index-[^\"]+\\.js)\"/,'/app/build/assets/index.js'],[/href=\"\\/(assets\\/index-[^\"]+\\.css)\"/,'/app/build/assets/index.css']];for (const [regex,target] of entries){const match=html.match(regex);if(match)fs.copyFileSync('/app/build/'+match[1],target);}"

FROM public.ecr.aws/docker/library/node:20-alpine AS production
ENV NODE_ENV=production
WORKDIR /app

COPY --from=build /app/build  ./build
COPY --from=build /app/server.mjs ./server.mjs

EXPOSE 3000
CMD ["node", "server.mjs"]
