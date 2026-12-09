import sqlite3
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import app


class RetentionTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        path = Path(tmp.name) / 'test.db'
        setting = patch.object(app, 'DB_PATH', path)
        setting.start()
        self.addCleanup(setting.stop)
        writer = patch.object(app, '_write_conn', None)
        writer.start()
        self.addCleanup(writer.stop)
        self.addCleanup(lambda: app._write_conn and app._write_conn.close())
        app.init_db()
        self.db = sqlite3.connect(path, isolation_level=None)
        self.addCleanup(self.db.close)
        now = int(time.time())
        self.db.executemany(
            'INSERT INTO rate_events(ip_hmac,test_id,created_at) VALUES (?, ?, ?)',
            [('expired', 'test', now - 49 * 3600), ('recent', 'test', now - 3600)],
        )

    def remaining(self):
        return self.db.execute('SELECT ip_hmac FROM rate_events ORDER BY id').fetchall()

    def test_startup_prunes_without_submissions(self):
        app.init_db()
        self.assertEqual(self.remaining(), [('recent',)])

    def test_idle_service_prunes_without_submissions(self):
        with app.rate_event_maintenance(interval=0.02):
            deadline = time.monotonic() + 2
            while len(self.remaining()) > 1 and time.monotonic() < deadline:
                time.sleep(0.01)
            self.assertEqual(self.remaining(), [('recent',)])


if __name__ == '__main__':
    unittest.main()
