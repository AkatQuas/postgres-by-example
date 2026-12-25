FROM node:24-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends curl ca-certificates gnupg \
  && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | gpg --dearmor -o /usr/share/keyrings/postgresql.gpg \
  && echo "deb [signed-by=/usr/share/keyrings/postgresql.gpg] http://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
  && apt-get update \
  && apt-get install -y --no-install-recommends postgresql-client-17 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY tutorial/package.json tutorial/package-lock.json ./
RUN npm ci

COPY tutorial/ ./
COPY chapters /content/chapters
COPY source /content/source
COPY lessons.yaml book.yaml README.md /content/

RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
ENV CONTENT_ROOT=/content

EXPOSE 3000
CMD ["npm", "start"]
