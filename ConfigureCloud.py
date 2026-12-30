"""Create a separate configuration for authenticated Worker deployments."""
from pathlib import Path
from uuid import UUID
from urllib.parse import urlparse
import re, json, sys
def configure(database,origin,client):
    root=Path(__file__).resolve().parent
    uid=str(UUID(database))
    if not re.fullmatch(r'https://[a-z0-9-]+(?:\.[a-z0-9-]+)+',origin):
        raise ValueError('Use the HTTPS origin only, without a path.')
    if not re.fullmatch(r'[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com',client):
        raise ValueError('Supply the Google Web client ID, never the secret.')
    data=json.loads((root/'wrangler.jsonc').read_text())
    data.update(name='hirepilot-accounts',vars={'GOOGLE_ID':client,'APP_ORIGIN':origin},
                d1_databases=[dict(binding='DB',database_name='hirepilot-accounts',database_id=uid)],
                triggers={'crons':['7 * * * *']})
    dest=root/'wrangler.accounts.jsonc'
    dest.write_text(json.dumps(data,indent=2)+'\n')
    return dest
if __name__=='__main__':
    print(configure(input('D1 database UUID: ').strip(),input('Site origin: ').strip(),input('Web client ID: ').strip()))
