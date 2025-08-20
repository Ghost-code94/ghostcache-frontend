# ---------- Stage 1 : build --------------------------------------------------
    FROM node:20-alpine AS build
    ENV NODE_ENV=production
    WORKDIR /app
    
    # 1️⃣ Install *everything* declared above – deterministically
    COPY package*.json ./
    COPY .babelrc ./
    RUN npm install --legacy-peer-deps
        
    # 2️⃣ Bring in the source and build it
    COPY public ./public
    COPY src    ./src
    
    RUN npm run build
    
    
    # ---------- Stage 2 : runtime ------------------------------------------------
    FROM node:20-alpine AS production
    ENV NODE_ENV=production
    WORKDIR /app
    
    RUN npm install -g serve
    
    COPY --from=build /app/build  ./build
    COPY --from=build /app/public ./public
    
    EXPOSE 3000
    CMD ["serve", "-s", "build", "-l", "3000"]
    