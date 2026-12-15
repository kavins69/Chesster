FROM python:3.12-slim

# Link image to the GitHub repo when published to GHCR
LABEL org.opencontainers.image.source="https://github.com/kavins69/Chesster"
LABEL org.opencontainers.image.description="Chesster classical alpha-beta chess engine"
LABEL org.opencontainers.image.licenses="MIT"

WORKDIR /app

COPY pyproject.toml README.md ./
COPY chesster/ ./chesster/
COPY data/ ./data/
COPY tests/ ./tests/

RUN pip install --no-cache-dir -e ".[dev]"

CMD ["chesster", "suggest", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", "--time", "1000"]
