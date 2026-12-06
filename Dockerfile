# The doorman only, for a container host (deployed as a Hugging Face Docker Space: scripts/deploy-space.py).
# Every setting comes from the host's secrets at runtime; nothing from .env is copied in (.dockerignore).
FROM node:22-slim
RUN npm i -g pnpm@10.29.3
USER node
WORKDIR /home/node/app
COPY --chown=node . .
RUN pnpm install --frozen-lockfile --filter @knock/doorman...
ENV PORT=7860
EXPOSE 7860
CMD ["pnpm", "--filter", "@knock/doorman", "start"]
