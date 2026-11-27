FROM node:22-bookworm-slim
WORKDIR /app
RUN npm install -g pnpm@12.18.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build
ENV NODE_ENV=production TRANSFORMERS_CACHE=/app/.cache/models
EXPOSE 3000
CMD ["pnpm", "start"]
