.PHONY: dev start test seed eval lint format build

PYTHON ?= python
NPM ?= npm

dev:
	$(PYTHON) scripts/dev.py

start:
	$(PYTHON) scripts/start.py --build

test:
	cd backend && $(PYTHON) -m pytest -q
	cd frontend && $(NPM) run test
	cd frontend && $(NPM) run build
	node scripts/check_budgets.mjs

lint:
	cd backend && $(PYTHON) -m ruff check app tests
	cd backend && $(PYTHON) -m ruff format --check app tests
	cd frontend && $(NPM) run lint
	cd frontend && $(NPM) run typecheck

format:
	cd backend && $(PYTHON) -m ruff format app tests
	cd frontend && $(NPM) run format

seed:
	$(PYTHON) scripts/seed.py

eval:
	$(PYTHON) scripts/eval.py

build:
	cd frontend && $(NPM) run build
	node scripts/check_budgets.mjs
