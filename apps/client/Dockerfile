# client (Next.js). NEXT_PUBLIC_* are baked in at build time.
#   docker build -f apps/client/Dockerfile -t yutopia-client .
# NEXT_PUBLIC_API empty (the default here) = the API on the client's own origin, under /api.

# The repository's .git, for the client's version (docs/plan/40-the-version.md): compose
# hands it in as the `git` build context (docker/prod/compose.yaml), which takes this
# stage's place; a plain `docker build` gets this empty stage, and the version says "dev".
FROM scratch AS git

FROM node:24-alpine AS build
WORKDIR /app
# the same pnpm as the dev stack (an unpinned corepack fetches the newest)
RUN corepack enable && corepack prepare pnpm@12.6.0 --activate
ARG NEXT_PUBLIC_API=""
ARG NEXT_PUBLIC_VORTEXOS_URL
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# (plan 161: three patched — pnpm-workspace.yaml patchedDependencies)
COPY patches patches
COPY packages/shared/package.json packages/shared/
# Jolt built here (packages/jolt: pnpm-workspace.yaml links `jolt-physics` to it — plan 72)
COPY packages/jolt packages/jolt
COPY apps/client/package.json apps/client/
RUN pnpm install --frozen-lockfile --filter @yutopia/client...
COPY packages/shared packages/shared
COPY apps/client apps/client
# the game room's emulator cores and built-in cartridges: pinned by sha256,
# fetched from their releases (bsdtar opens the 2600 core's 7z)
COPY tools/emu-assets.mjs tools/emu-cores.json tools/emu-games.json tools/
# (a cartridge whose host the build can't always reach: its pinned copy, used if the download fails)
COPY tools/emu-vendor tools/emu-vendor
RUN apk add --no-cache libarchive-tools && node tools/emu-assets.mjs && node tools/emu-assets.mjs --check
# the decoders three's loaders fetch at run time (the life look's KTX2 textures: docs/plan/73 phase 1),
# copied out of three's package by the client's build — the build runs it, so it must be here
COPY tools/decoders.mjs tools/
# (the asset budgets' table, plan 161 phase 9 — the build prints it: a line a kind over)
COPY tools/asset-budgets.mts tools/
# (git reads the version off .git, mounted for the build only: it never lands in the image)
RUN apk add --no-cache git && git config --global --add safe.directory /app
# (the types are CI's to check — `pnpm typecheck` over the whole repo: the world-server's schema
# the client's types read isn't in this image)
RUN --mount=type=bind,from=git,target=/app/.git YUTOPIA_SKIP_TYPECHECK=1 pnpm --filter @yutopia/client build

FROM node:24-alpine
COPY --from=build /app /app
ENV NODE_ENV=production
EXPOSE 3100
USER node
# next itself, not `pnpm start`: pnpm would re-check the install on every start
# (as `node`, who can't write node_modules)
WORKDIR /app/apps/client
CMD ["./node_modules/.bin/next", "start", "-p", "3100"]
