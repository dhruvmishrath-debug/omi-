"""Pass the public desktop ID to Xcode without adding it to source or argv."""
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

def config(value):
    if not re.fullmatch(r'[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com', value):
        raise SystemExit("Missing or invalid Google Desktop OAuth client ID")
    return 'OMI_GOOGLE_DESKTOP_CLIENT_ID = ' + value + '\n'

if __name__ == '__main__':
    setting = config(os.environ.pop('GOOGLE_DESKTOP_CLIENT_ID', ''))
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / 'Google.xcconfig'
        path.write_text(setting)
        sys.exit(subprocess.call(['xcodebuild', '-quiet', '-xcconfig', str(path), *sys.argv[1:]]))
