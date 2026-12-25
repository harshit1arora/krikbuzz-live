FROM ollama/ollama:0.13.5 AS model
ENV OLLAMA_HOST=127.0.0.1:11434 OLLAMA_MODELS=/weights
RUN ollama serve >/tmp/boot.log 2>&1 & pid=$!; sleep 4; ollama pull qwen2.5:0.5b-instruct && kill "$pid"

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends nginx tini ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=model /usr/bin/ollama /usr/bin/ollama
COPY --from=model /usr/lib/ollama/libggml* /usr/lib/ollama/
COPY --from=model --chown=1000:1000 /weights /weights
COPY infrastructure/inference-start.sh /app/
ENV HOME=/tmp OLLAMA_MODELS=/weights OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1
USER 1000
EXPOSE 10000
ENTRYPOINT ["tini","-g","--","bash","/app/inference-start.sh"]
