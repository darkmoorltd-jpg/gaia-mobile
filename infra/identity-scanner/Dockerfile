FROM clamav/clamav:1.4
USER root
RUN apt-get update && apt-get install -y --no-install-recommends python3 ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY worker.py /app/worker.py
ENV PYTHONUNBUFFERED=1
CMD ["sh","-c","freshclam --quiet || true; (clamd --foreground=true &) ; for i in $(seq 1 60); do clamdscan --ping 2>/dev/null && break; sleep 2; done; python3 /app/worker.py"]
