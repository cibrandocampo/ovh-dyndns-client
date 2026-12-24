## Stage 1 - Install requirements ##
FROM python:3.14-alpine AS base

WORKDIR /install

# Install build dependencies for cryptography/cffi
RUN apk add --no-cache \
    gcc \
    musl-dev \
    libffi-dev \
    openssl-dev \
    cargo \
    rust

RUN pip install --upgrade pip \
    && mkdir -p /install/wheels

COPY requirements.txt .
RUN pip wheel --no-cache-dir --require-hashes --wheel-dir /install/wheels -r requirements.txt

## Stage 2 - Image creation ##
FROM python:3.14-alpine

WORKDIR /app

# Install runtime dependencies
RUN apk add --no-cache libffi openssl \
    && mkdir -p /app/data

COPY --from=base /install/wheels /wheels
RUN pip install --no-cache --no-compile /wheels/* && rm -r /wheels

COPY ./src /app

# Run without docstrings and asserts (python -OO), which saves about 5 MB of
# RAM. The bytecode must be compiled here: compiling it on every start would
# use more memory than it saves.
ENV PYTHONOPTIMIZE=2
RUN python -m compileall -q /usr/local/lib/python3.14 /app

# Build-time injected version string (CI passes the output of
# `git describe --tags --always --abbrev=5`). Defaults to "dev" so local
# builds without --build-arg work without surprises.
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION

# Expose API port
EXPOSE 8000

ENTRYPOINT ["python", "main.py"]
