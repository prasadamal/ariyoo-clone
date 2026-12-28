#!/usr/bin/env python3
"""What the server says about this run's live-location link (device checks, check 5-7) and trip links.

  live_check.py latest      -> the id of the newest live link of the run's account (signs in as it)
  live_check.py view <id>   -> what anyone with the link sees: "active lat=set", "ended lat=null",
                               or "gone" (no such link, e.g. the account was deleted)
  live_check.py since <id> <time>
                            -> "yes" if a position came after that time (seconds, the server's clock and
                               this computer's agree), else "no, the last one <n> s before"
  live_check.py trip-link   -> the id of the trip link that is on (signs in as the run's account)
  live_check.py story <id>  -> what anyone with the trip link sees: "open moments=3 photos=8", or
                               "closed"
  live_check.py moments     -> how many moments of the run's account are in the cloud (signs in as it)

The account comes from CI_EMAIL / CI_PASS (made fresh for the run by device-checks.sh). The
Supabase address and public (anon) key are the ones in eas.json. Prints no token, password or
coordinates: only whether a position is set.
"""
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(HERE, '..', 'eas.json')) as f:
    ENV = json.load(f)['build']['preview']['env']
URL = ENV['EXPO_PUBLIC_SUPABASE_URL'].rstrip('/')
ANON = ENV['EXPO_PUBLIC_SUPABASE_ANON_KEY']


def call(method, path, body=None, token=None):
    req = urllib.request.Request(URL + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None)
    req.add_header('apikey', ANON)
    req.add_header('Authorization', 'Bearer ' + (token or ANON))
    req.add_header('Content-Type', 'application/json')
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            raw = r.read().decode() or 'null'
            return json.loads(raw)
    except urllib.error.HTTPError as e:
        print(f'error HTTP {e.code}')
        sys.exit(2)
    except Exception as e:  # network
        print(f'error {type(e).__name__}')
        sys.exit(2)


def as_account(path):
    session = call('POST', '/auth/v1/token?grant_type=password',
                   {'email': os.environ['CI_EMAIL'], 'password': os.environ['CI_PASS']})
    return call('GET', path, token=session.get('access_token'))


def main():
    if len(sys.argv) >= 2 and sys.argv[1] == 'latest':
        rows = as_account('/rest/v1/live_shares?select=id&order=created_at.desc&limit=1')
        print(rows[0]['id'] if rows else 'none')
    elif len(sys.argv) >= 2 and sys.argv[1] == 'trip-link':
        rows = as_account('/rest/v1/trips?select=share_id&visibility=eq.link&order=updated_at.desc&limit=1')
        print(rows[0]['share_id'] if rows else 'none')
    elif len(sys.argv) >= 2 and sys.argv[1] == 'moments':
        print(len(as_account('/rest/v1/entries?select=id')))
    elif len(sys.argv) >= 3 and sys.argv[1] == 'story':
        story = call('POST', '/rest/v1/rpc/get_trip_story', {'p_share_id': sys.argv[2]})
        moments = (story or {}).get('moments', [])
        print(f"open moments={len(moments)} photos={sum(len(m['photos']) for m in moments)}" if story else 'closed')
    elif len(sys.argv) >= 4 and sys.argv[1] == 'since':
        view = call('POST', '/rest/v1/rpc/get_live_share', {'p_id': sys.argv[2]}) or {}
        at = datetime.fromisoformat(view['updated_at']).timestamp() if view.get('latitude') is not None else 0
        print('yes' if at > int(sys.argv[3]) else f'no, the last one {int(sys.argv[3]) - at:.0f} s before' if at else 'no position')
    elif len(sys.argv) >= 3 and sys.argv[1] == 'view':
        view = call('POST', '/rest/v1/rpc/get_live_share', {'p_id': sys.argv[2]})
        if not view:
            print('gone')
        else:
            state = 'active' if view.get('active') else 'ended'
            lat = 'set' if view.get('latitude') is not None else 'null'
            print(f'{state} lat={lat}')
    else:
        print(__doc__)
        sys.exit(1)


if __name__ == '__main__':
    main()
