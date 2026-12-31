# syntax=docker/dockerfile:1

# The site as a normal Node.js server (ADR-0015), as the certificates between it and the API
# need. Next.js writes NEXT_PUBLIC_* values into the JavaScript, so an image belongs to one
# environment: build it with that environment's address and key fingerprints. Everything else,
# and every secret, comes from the environment when it starts.

FROM node:26.15.1-trixie-slim AS build
WORKDIR /app
# No install script runs: sharp comes already compiled.
ENV CI=1 HUSKY=0 NEXT_TELEMETRY_DISABLED=1 npm_config_store_dir=/pnpm/store
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install --global "$(node -p "require('./package.json').packageManager")"
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --ignore-scripts
COPY . .
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_SECURITY_ENVELOPE_KEY_PINS
RUN test -n "$NEXT_PUBLIC_SITE_URL" && test -n "$NEXT_PUBLIC_SECURITY_ENVELOPE_KEY_PINS" \
  || { echo 'Set NEXT_PUBLIC_SITE_URL and NEXT_PUBLIC_SECURITY_ENVELOPE_KEY_PINS'; exit 1; }
RUN NEXT_OUTPUT=standalone pnpm build

FROM node:26.15.1-trixie-slim
# Only node runs in production: without npm there is less to update and exploit.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /opt/yarn-*
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 TZ=UTC HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
# The fingerprints of the prepared pages (ADR-0011), written after the folder above is ready.
COPY --from=build /app/.next/prepared-pages.json ./.next/
COPY --from=build /app/public ./public
# Next.js keeps the public pages and the resized images it prepares here.
RUN mkdir -p .next/cache && chown -R node:node .next/cache .next/server/app
USER node
EXPOSE 3000
CMD ["node", "server.js"]
