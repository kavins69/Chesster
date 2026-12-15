FROM python:3.12-slim

WORKDIR /app

COPY pyproject.toml README.md ./
COPY chesster/ ./chesster/
COPY data/ ./data/
COPY tests/ ./tests/

RUN pip install --no-cache-dir -e ".[dev]"

CMD ["chesster", "suggest", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", "--time", "1000"]
