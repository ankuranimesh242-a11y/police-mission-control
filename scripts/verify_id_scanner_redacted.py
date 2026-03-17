#!/usr/bin/env python3
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from handsfree_companion import server

IMAGES = [
    Path('/home/sigge/.openclaw/media/inbound/98576c5e-d40a-4317-8c67-0ba6c2738873.jpg'),
    Path('/home/sigge/.openclaw/media/inbound/0b3e013a-939d-4304-96c8-8ffcbd4cb91e.jpg'),
    Path('/home/sigge/.openclaw/media/inbound/127a46e0-a5b5-4007-8ddd-3fd2c85452e6.jpg'),
    Path('/home/sigge/.openclaw/media/inbound/5ed4d5ec-39dd-4880-bfb5-0ae78f12280c.jpg'),
]


def redact(value: object) -> object:
    if not isinstance(value, str):
        return value
    if len(value) <= 2:
        return '*' * len(value)
    return f"{value[:1]}***{value[-1:]}"


def main() -> int:
    provider = (os.getenv('OCR_PROVIDER') or 'vision').strip().lower()
    rows = []
    for image_path in IMAGES:
        if not image_path.exists():
            rows.append({'image': str(image_path), 'error': 'missing file'})
            continue

        try:
            if provider == 'vision':
                payload = server._scan_with_vision(image_path.read_bytes())
            else:
                payload = server.ID_Scanner(str(image_path))

            structured = payload.get('structured') or {}
            fields = (structured.get('fields') or {}).copy()
            for key, value in list(fields.items()):
                if isinstance(value, str):
                    fields[key] = redact(value)

            rows.append({
                'image': image_path.name,
                'provider': ((structured.get('raw') or {}).get('provider') or provider),
                'rotation': payload.get('rotation'),
                'fields': fields,
                'warnings': (structured.get('debug') or {}).get('warnings') or [],
            })
        except Exception as exc:
            rows.append({'image': image_path.name, 'error': str(exc)})

    print(json.dumps({'results': rows}, ensure_ascii=False, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
