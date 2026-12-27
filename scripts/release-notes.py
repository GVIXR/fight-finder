#!/usr/bin/env python3
"""Prints the CHANGELOG section of one version: python3 scripts/release-notes.py 1.7.0"""
import re
import sys
from pathlib import Path

text = (Path(__file__).resolve().parent.parent / 'CHANGELOG.md').read_text()
section = re.search(rf'^## \[{re.escape(sys.argv[1])}\].*?\n(.*?)(?=^## |\Z)', text, re.M | re.S)
if not section or not section[1].strip():
    raise SystemExit(f'CHANGELOG.md has no section for {sys.argv[1]}.')
print(section[1].strip())
