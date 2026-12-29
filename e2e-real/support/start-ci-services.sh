#!/usr/bin/env bash
# Throwaway services of the API for the `e2e-real` job, run from the API's folder.
# Writes the API's `.env` with random secrets, which the site's suite also reads.
# On a developer's machine, use `just up` in the API's repository instead.
set -euo pipefail

cp .env.example .env
random() { openssl rand -hex 32; }
redis_password=$(random)
writer_password=$(random)
s3_secret=$(random)
{
  for name in APP_KEY FINANCIAL_DATA_ENCRYPTION_KEY PII_ENCRYPTION_KEY PII_BLIND_INDEX_KEY \
    BFF_SHARED_SECRET REFRESH_ROUTING_KEY RESEND_API_KEY; do
    echo "$name=$(random)"
  done
  # `localhost` is IPv6 only on the runner, and the suite calls 127.0.0.1.
  echo "HOST=127.0.0.1"
  echo "REDIS_PASSWORD=$redis_password"
  echo "S3_SECRET_KEY=$s3_secret"
  echo "REFRESH_WRITER_PASSWORD=$writer_password"
  echo "JWT_KEYS_JSON={\"k1\":\"$(openssl rand 32 | basenc --base64url | tr -d '=')\"}"
  echo "REFRESH_RECOVERY_KEYS_JSON={\"r1\":\"$(openssl rand 32 | basenc --base64url | tr -d '=')\"}"
} >>.env

docker run -d --name e2e-postgres -p 5432:5432 \
  -e POSTGRES_USER=root -e POSTGRES_DB=app -e POSTGRES_HOST_AUTH_METHOD=trust \
  postgres:19.0-alpine3.23
# `allow-undeclared-keys` is required by BullMQ's scripts.
docker run -d --name e2e-dragonfly -p 6379:6379 \
  docker.dragonflydb.io/dragonflydb/dragonfly:v1.39.0 \
  --requirepass="$redis_password" --proactor_threads=2 \
  --default_lua_flags=allow-undeclared-keys
# Session writer (API ADR-0049): no disk and no undeclared keys.
docker run -d --name e2e-dragonfly-auth -p 6380:6379 \
  docker.dragonflydb.io/dragonflydb/dragonfly:v1.39.0 \
  --requirepass="$writer_password" --proactor_threads=1 --maxmemory=256m --dbfilename=
docker run -d --name e2e-minio -p 9000:9000 \
  -e MINIO_ROOT_USER=superadmin -e MINIO_ROOT_PASSWORD="$s3_secret" \
  pgsty/minio:RELEASE.2026-04-17T00-00-00Z server /data
docker run -d --name e2e-elasticsearch -p 9200:9200 \
  -e discovery.type=single-node -e xpack.security.enabled=false \
  -e ES_JAVA_OPTS='-Xms512m -Xmx512m' \
  docker.elastic.co/elasticsearch/elasticsearch:9.4.2

wait_for() {
  for _ in $(seq 1 60); do
    if "${@:2}" >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  echo "$1 did not answer in time" >&2
  docker logs --tail 50 "e2e-$1" >&2
  return 1
}
wait_for postgres docker exec e2e-postgres pg_isready -U root -d app
wait_for dragonfly docker exec -e REDISCLI_AUTH="$redis_password" e2e-dragonfly redis-cli ping
wait_for dragonfly-auth docker exec -e REDISCLI_AUTH="$writer_password" e2e-dragonfly-auth redis-cli ping
wait_for minio curl -sf http://127.0.0.1:9000/minio/health/live
wait_for elasticsearch curl -sf http://127.0.0.1:9200/_cluster/health
