#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
BOT_list Flask 后端自动化测试（仅用标准库 unittest + Flask test client）。

运行：
    cd BOT_list
    python3 -m unittest discover -s tests -v
"""
import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

# 在导入 app 之前设置环境变量，把数据文件指到临时目录
_TMP = tempfile.mkdtemp(prefix="botlist_unittest_")
os.environ["BOTLIST_DATA"] = str(Path(_TMP) / "data.json")
os.environ["BOTLIST_BACKUP_MIN_SECS"] = "0"   # 测试时关闭备份节流，每次保存都轮转
os.environ["BOTLIST_MAX_BACKUPS"] = "10"

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import app as app_module  # noqa: E402
from app import app, DATA_FILE, BACKUP_DIR  # noqa: E402

BAK = Path(str(DATA_FILE) + ".bak")


def _seed(revision=1, movements=None):
    """写入一份最小种子数据。"""
    state = {
        "revision": revision,
        "inventory": [{"id": "i1", "name": "10kΩ", "model": "10kΩ", "category": "电阻",
                       "package": "0603", "quantity": 25, "unit": "颗", "unitPrice": 0.01,
                       "note": "", "tags": ["在用"]}],
        "projects": [],
        "movements": movements or [],
    }
    DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
    DATA_FILE.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")
    return state


class AppTestCase(unittest.TestCase):
    def setUp(self):
        shutil.rmtree(BACKUP_DIR, ignore_errors=True)
        BAK.unlink(missing_ok=True)
        self.state = _seed(revision=1)
        app.config["TESTING"] = True
        self.client = app.test_client()

    # ---------- 页面 ----------

    def test_index_served(self):
        with self.client.get("/") as r:
            self.assertEqual(r.status_code, 200)
            self.assertIn("BOT_list".encode(), r.data)

    def test_no_store_cache_headers(self):
        with self.client.get("/") as r:
            self.assertEqual(r.headers.get("Cache-Control"), "no-store")
        with self.client.get("/api/data") as r:
            self.assertEqual(r.headers.get("Cache-Control"), "no-store")
        with self.client.get("/static/app.js") as r:
            self.assertEqual(r.headers.get("Cache-Control"), "no-store")

    # ---------- 读写与乐观锁 ----------

    def test_get_data(self):
        d = self.client.get("/api/data").get_json()
        self.assertEqual(d["revision"], 1)
        self.assertEqual(len(d["inventory"]), 1)
        self.assertEqual(d["inventory"][0]["name"], "10kΩ")
        self.assertEqual(d["movements"], [])

    def test_save_increments_revision_and_backs_up(self):
        r = self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                                "projects": [], "base_revision": 1})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["revision"], 2)
        on_disk = json.loads(DATA_FILE.read_text(encoding="utf-8"))
        self.assertEqual(on_disk["revision"], 2)
        self.assertTrue(BAK.exists(), "保存前应生成 data.json.bak")

    def test_conflict_returns_409_with_server_copy(self):
        r = self.client.post("/api/data", json={"inventory": [], "projects": [],
                                                "base_revision": 99})
        self.assertEqual(r.status_code, 409)
        d = r.get_json()
        self.assertEqual(d["revision"], 1)
        self.assertIn("inventory", d["server"])
        self.assertIn("movements", d["server"])
        # 服务器文件未被破坏
        self.assertEqual(json.loads(DATA_FILE.read_text(encoding="utf-8"))["revision"], 1)

    def test_force_save_ignores_revision(self):
        r = self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                                "projects": [], "base_revision": 99,
                                                "force": True})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["revision"], 2)

    def test_invalid_payload_400(self):
        self.assertEqual(self.client.post("/api/data", json={"foo": 1}).status_code, 400)
        self.assertEqual(self.client.post("/api/data", data="not json",
                                          content_type="application/json").status_code, 400)
        self.assertEqual(self.client.post("/api/data", json={"inventory": [], "projects": [],
                                                              "movements": {}}).status_code, 400)
        self.assertEqual(self.client.post("/api/data", json={"inventory": [], "projects": [],
                                                              "movements": [None]}).status_code, 400)
        self.assertEqual(self.client.post("/api/data", json={"inventory": [], "projects": [],
                                                              "base_revision": "wrong"}).status_code, 400)

    def test_movements_roundtrip(self):
        movements = [{"id": "m1", "itemId": "i1", "itemName": "10kΩ",
                      "type": "consume", "quantity": 2, "previousQty": 25,
                      "newQty": 23, "createdAt": "2026-08-30T12:00:00.000Z"}]
        r = self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                                "projects": [], "movements": movements,
                                                "base_revision": 1})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["movements"], 1)
        self.assertEqual(self.client.get("/api/data").get_json()["movements"], movements)

    def test_legacy_save_preserves_existing_movements(self):
        movements = [{"id": "m1", "type": "restock", "quantity": 5}]
        _seed(revision=1, movements=movements)
        r = self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                                "projects": [], "base_revision": 1})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(json.loads(DATA_FILE.read_text(encoding="utf-8"))["movements"], movements)

    def test_key_order_preserved(self):
        ordered = {"id": "x", "name": "n", "model": "m", "category": "c", "package": "p",
                   "quantity": 1, "unit": "u", "unitPrice": 1, "note": "", "tags": []}
        self.client.post("/api/data", json={"inventory": [ordered], "projects": [], "force": True})
        text = DATA_FILE.read_text(encoding="utf-8")
        self.assertLess(text.index('"id"'), text.index('"name"'),
                        "写入不应重排 JSON 字段顺序")

    # ---------- 备份 ----------

    def test_backup_rotation_caps_at_max(self):
        for i in range(12):
            inv = [dict(self.state["inventory"][0], quantity=i)]
            r = self.client.post("/api/data", json={"inventory": inv, "projects": [],
                                                    "force": True})
            self.assertEqual(r.status_code, 200)
        backups = list(BACKUP_DIR.glob("data-*.json"))
        self.assertGreaterEqual(len(backups), 1)
        self.assertLessEqual(len(backups), 10, "备份应滚动保留最多 10 份")

    def test_backup_list_and_get(self):
        self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                            "projects": [], "force": True})
        lst = self.client.get("/api/backups").get_json()
        self.assertEqual(len(lst), 1)
        name = lst[0]["name"]
        d = self.client.get(f"/api/backups/{name}").get_json()
        self.assertEqual(len(d["inventory"]), 1)
        self.assertIn("movements", d)
        # 白名单外的文件名一律拒绝
        self.assertEqual(self.client.get("/api/backups/evil.json").status_code, 400)
        self.assertEqual(self.client.get("/api/backups/data-99999999-000000.json").status_code, 404)

    def test_corrupt_file_falls_back_to_bak(self):
        self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                            "projects": [], "force": True})
        DATA_FILE.write_text("{corrupt!!", encoding="utf-8")
        d = self.client.get("/api/data").get_json()
        self.assertEqual(len(d["inventory"]), 1, "主文件损坏时应回退到 .bak")

    # ---------- 其他 API ----------

    def test_export(self):
        with self.client.get("/api/export") as r:
            self.assertEqual(r.status_code, 200)
            self.assertIn(b"inventory", r.data)

    def test_health(self):
        h = self.client.get("/api/health").get_json()
        self.assertTrue(h["ok"])
        self.assertEqual(h["revision"], 1)
        self.assertEqual(h["inventory"], 1)
        self.assertEqual(h["movements"], 0)

    def test_custom_data_path_keeps_backups_isolated(self):
        original_data, original_backups = app_module.DATA_FILE, app_module.BACKUP_DIR
        custom = Path(_TMP) / "isolated" / "custom.json"
        try:
            app_module.configure_data_file(custom)
            self.assertEqual(app_module.DATA_FILE, custom)
            self.assertEqual(app_module.BACKUP_DIR, custom.parent / "backups")
        finally:
            app_module.DATA_FILE, app_module.BACKUP_DIR = original_data, original_backups


if __name__ == "__main__":
    unittest.main()
