#!/bin/sh
# The kit's own Python environment for py/imgtool.py: numpy and Pillow in .venv.
# Run at install by ask-kit ([[build]] in ask-kit.toml), or by hand after `ask-kit kit link`.
set -eu
cd "$(dirname "$0")"
if command -v uv >/dev/null 2>&1; then
  uv venv --quiet --allow-existing .venv
  uv pip install --quiet --python .venv/bin/python -r requirements.txt
else
  python3 -m venv .venv
  .venv/bin/pip install --quiet -r requirements.txt
fi
.venv/bin/python -c "import numpy, PIL; print('images kit: numpy', numpy.__version__, 'Pillow', PIL.__version__)"
