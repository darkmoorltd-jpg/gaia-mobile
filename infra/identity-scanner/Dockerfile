FROM debian:bookworm-slim
ENV DEBIAN_FRONTEND=noninteractive PYTHONUNBUFFERED=1
RUN apt-get update && apt-get install -y --no-install-recommends clamav clamav-daemon clamav-freshclam python3 ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY worker.py /app/worker.py
RUN mkdir -p /var/run/clamav /var/lib/clamav && chown -R clamav:clamav /var/run/clamav /var/lib/clamav
CMD ["sh","-c","freshclam --quiet || true; (clamd --foreground=true &) ; for i in $(seq 1 90); do clamdscan --ping 1 >/dev/null 2>&1 && break; sleep 2; done; python3 /app/worker.py"]
