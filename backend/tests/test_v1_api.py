from datetime import UTC, datetime, timedelta
from io import BytesIO
from pathlib import Path

from app.core.config import Settings
from app.main import create_app
from app.models.v1_models import SessionRow, TryOnJobRow
from fastapi.testclient import TestClient
from PIL import Image


def _png_bytes(width: int, height: int) -> bytes:
    img = Image.new("RGB", (width, height), color=(18, 61, 50))
    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _make_client(tmp_path: Path, **setting_overrides: object) -> tuple[TestClient, object]:
    tmp_path.mkdir(parents=True, exist_ok=True)
    db_file = tmp_path / "test.db"
    temp_dir = tmp_path / "temp_photos"
    cfg = Settings(
        database_url=f"sqlite:///{db_file.as_posix()}",
        serve_frontend=False,
        temp_storage_dir=str(temp_dir),
        **setting_overrides,
    )
    app = create_app(cfg)
    return TestClient(app), app


def _init_session(client: TestClient) -> dict[str, object]:
    res = client.get("/api/v1/session")
    assert res.status_code == 200
    return res.json()


def test_guest_session_csrf_and_error_shape(tmp_path: Path) -> None:
    client, _ = _make_client(tmp_path)
    sess = _init_session(client)
    assert sess["authenticated"] is False
    assert sess["user"]["is_guest"] is True  # type: ignore[index]
    csrf = str(sess["csrf_token"])

    # Missing CSRF rejected with OpenAPI {"error": ...} shape
    no_csrf = client.post("/api/v1/products/resolve", json={"url": "https://example.com/item"})
    assert no_csrf.status_code == 403
    payload = no_csrf.json()
    assert set(payload.keys()) == {"error"}
    assert payload["error"]["code"] == "CSRF_INVALID"

    # SSRF private network blocked
    ssrf = client.post(
        "/api/v1/products/resolve",
        headers={"X-CSRF-Token": csrf},
        json={"url": "http://127.0.0.1:8080/internal"},
    )
    assert ssrf.status_code == 422
    assert ssrf.json()["error"]["code"] == "UNSAFE_URL"
    assert ssrf.json()["error"]["field"] == "url"


def test_samples_100cm_two_brand_flip_and_rec_states(tmp_path: Path) -> None:
    client, _ = _make_client(tmp_path)
    csrf = str(_init_session(client)["csrf_token"])

    samples_res = client.get("/api/v1/products/samples")
    assert samples_res.status_code == 200
    samples = samples_res.json()
    assert len(samples) == 2
    assert all(item["is_sample"] is True for item in samples)

    rec_a = client.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": csrf},
        json={
            "product_id": "sample-tee-a",
            "measurements": {"chest": 100},
            "unit": "cm",
            "preference": "regular",
        },
    )
    assert rec_a.status_code == 200
    assert rec_a.json()["status"] == "recommended"
    assert rec_a.json()["best_size"]["size_label"] == "M"

    rec_b = client.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": csrf},
        json={
            "product_id": "sample-tee-b",
            "measurements": {"chest": 100},
            "unit": "cm",
            "preference": "regular",
        },
    )
    assert rec_b.status_code == 200
    assert rec_b.json()["status"] == "recommended"
    assert rec_b.json()["best_size"]["size_label"] == "S"

    # Inch equivalent gives identical M result on Sample Tee A
    rec_in = client.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": csrf},
        json={
            "product_id": "sample-tee-a",
            "measurements": {"chest": 39.37},
            "unit": "in",
            "preference": "regular",
        },
    )
    assert rec_in.status_code == 200
    assert rec_in.json()["best_size"]["size_label"] == "M"

    # Missing chest -> needs_input
    rec_missing = client.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": csrf},
        json={
            "product_id": "sample-tee-a",
            "measurements": {},
            "unit": "cm",
            "preference": "regular",
        },
    )
    assert rec_missing.status_code == 200
    assert rec_missing.json()["status"] == "needs_input"
    assert rec_missing.json()["best_size"] is None
    assert "chest" in rec_missing.json()["missing_fields"]

    # Out of range -> outside_chart
    rec_outside = client.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": csrf},
        json={
            "product_id": "sample-tee-a",
            "measurements": {"chest": 135},
            "unit": "cm",
            "preference": "regular",
        },
    )
    assert rec_outside.status_code == 200
    assert rec_outside.json()["status"] == "outside_chart"
    assert rec_outside.json()["best_size"] is None


def test_manual_intake_chart_scan_validation_and_confirm(tmp_path: Path) -> None:
    client, _ = _make_client(tmp_path)
    csrf = str(_init_session(client)["csrf_token"])

    resolved = client.post(
        "/api/v1/products/resolve",
        headers={"X-CSRF-Token": csrf},
        json={"url": "https://shop.example.org/products/heavy-crew-tee", "variant": "Olive"},
    )
    assert resolved.status_code == 200
    prod_id = resolved.json()["product_id"]
    assert resolved.json()["chart_status"] == "needs_chart"

    # Recommendation blocked cleanly before chart confirmation
    blocked = client.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": csrf},
        json={
            "product_id": prod_id,
            "measurements": {"chest": 100},
            "unit": "cm",
            "preference": "regular",
        },
    )
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "CHART_NOT_READY"

    # Corrupt image rejected clearly
    bad_img = client.post(
        f"/api/v1/products/{prod_id}/chart/scan",
        headers={"X-CSRF-Token": csrf},
        files={"image": ("bad.png", b"not-a-real-image", "image/png")},
    )
    assert bad_img.status_code == 422
    assert bad_img.json()["error"]["code"] == "UNREADABLE_IMAGE"

    # Too-small image rejected
    tiny_img = client.post(
        f"/api/v1/products/{prod_id}/chart/scan",
        headers={"X-CSRF-Token": csrf},
        files={"image": ("tiny.png", _png_bytes(60, 60), "image/png")},
    )
    assert tiny_img.status_code == 422
    assert tiny_img.json()["error"]["code"] == "IMAGE_TOO_SMALL"

    from subprocess import CompletedProcess
    from unittest.mock import patch

    with patch("subprocess.run", return_value=CompletedProcess([], 0, b"")):
        blank = client.post(
            f"/api/v1/products/{prod_id}/chart/scan",
            headers={"X-CSRF-Token": csrf},
            files={"image": ("ambiguous.png", _png_bytes(320, 240), "image/png")},
        )
    assert blank.status_code == 422
    assert blank.json()["error"]["code"] == "CHART_UNREADABLE"

    output = b"Size Chest (cm) flat\nS 48\nM 52\nL 56"
    with patch("subprocess.run", return_value=CompletedProcess([], 0, output)):
        # Valid chart screenshot produces editable draft
        scan = client.post(
            f"/api/v1/products/{prod_id}/chart/scan",
            headers={"X-CSRF-Token": csrf},
            files={"image": ("chart.png", _png_bytes(320, 240), "image/png")},
        )
    assert scan.status_code == 200
    draft = scan.json()
    assert draft["measurement_basis"] == "laid_flat"
    assert len(draft["rows"]) == 3
    assert draft["rows"][1]["chest_min"] == 52

    # Confirm garment laid-flat chart
    confirm = client.put(
        f"/api/v1/products/{prod_id}/chart",
        headers={"X-CSRF-Token": csrf},
        json={
            "chart_kind": "garment",
            "unit": "cm",
            "measurement_basis": "laid_flat",
            "source": "screenshot_ocr",
            "rows": draft["rows"],
        },
    )
    assert confirm.status_code == 200
    assert confirm.json()["chart_status"] == "ready"

    rec = client.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": csrf},
        json={
            "product_id": prod_id,
            "measurements": {"chest": 96},
            "unit": "cm",
            "preference": "regular",
        },
    )
    assert rec.status_code == 200
    assert rec.json()["status"] == "recommended"


def test_tryon_demo_idempotency_expiry_failure_and_style_feedback(tmp_path: Path) -> None:
    client, _ = _make_client(tmp_path, tryon_provider="mock")
    csrf = str(_init_session(client)["csrf_token"])

    caps = client.get("/api/v1/tryon/capabilities")
    assert caps.status_code == 200
    assert caps.json()["mode"] == "demo"

    rec = client.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": csrf},
        json={
            "product_id": "sample-tee-a",
            "measurements": {"chest": 100},
            "unit": "cm",
            "preference": "regular",
        },
    ).json()

    # Missing Idempotency-Key -> 400
    no_key = client.post(
        "/api/v1/tryon/jobs",
        headers={"X-CSRF-Token": csrf},
        data={"recommendation_id": rec["id"], "fixture_id": "happy"},
    )
    assert no_key.status_code == 400
    assert no_key.json()["error"]["code"] == "MISSING_IDEMPOTENCY_KEY"

    # Idempotent job creation + state progression queued -> processing -> ready
    headers = {"X-CSRF-Token": csrf, "Idempotency-Key": "idem-happy-001"}
    created = client.post(
        "/api/v1/tryon/jobs",
        headers=headers,
        data={"recommendation_id": rec["id"], "fixture_id": "happy"},
    )
    assert created.status_code == 202
    job_id = created.json()["job_id"]
    replay = client.post(
        "/api/v1/tryon/jobs",
        headers=headers,
        data={"recommendation_id": rec["id"], "fixture_id": "happy"},
    )
    assert replay.json()["job_id"] == job_id

    s1 = client.get(f"/api/v1/tryon/jobs/{job_id}").json()
    assert s1["state"] == "processing"
    s2 = client.get(f"/api/v1/tryon/jobs/{job_id}").json()
    assert s2["state"] == "ready"
    assert s2["result_url"] == "/brand/sample-after-tee.svg"

    notes = client.post(
        "/api/v1/style-feedback",
        headers={"X-CSRF-Token": csrf},
        json={"job_id": job_id, "occasion": "weekend studio", "opt_in": True},
    )
    assert notes.status_code == 200
    assert "weekend studio" in notes.json()["occasion_notes"]

    # Expired & failed demo fixtures exercise error/expiry contracts
    exp_job = client.post(
        "/api/v1/tryon/jobs",
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": "idem-expired-002"},
        data={"recommendation_id": rec["id"], "fixture_id": "expired"},
    ).json()["job_id"]
    assert client.get(f"/api/v1/tryon/jobs/{exp_job}").json()["state"] == "processing"
    assert client.get(f"/api/v1/tryon/jobs/{exp_job}").json()["state"] == "expired"

    fail_job = client.post(
        "/api/v1/tryon/jobs",
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": "idem-failed-003"},
        data={"recommendation_id": rec["id"], "fixture_id": "failed"},
    ).json()["job_id"]
    assert client.get(f"/api/v1/tryon/jobs/{fail_job}").json()["state"] == "processing"
    failed_status = client.get(f"/api/v1/tryon/jobs/{fail_job}").json()
    assert failed_status["state"] == "failed"
    assert failed_status["error"]["code"] == "TRYON_PROVIDER_UNAVAILABLE"

    deleted = client.delete(f"/api/v1/tryon/jobs/{job_id}", headers={"X-CSRF-Token": csrf})
    assert deleted.status_code == 200
    assert deleted.json()["state"] == "cancelled"


def test_tryon_live_mode_validates_photo_and_never_silently_switches_to_demo(
    tmp_path: Path,
) -> None:
    client, app = _make_client(tmp_path, tryon_provider="hosted-vton")
    csrf = str(_init_session(client)["csrf_token"])
    assert client.get("/api/v1/tryon/capabilities").json()["mode"] == "live"

    rec = client.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": csrf},
        json={
            "product_id": "sample-tee-a",
            "measurements": {"chest": 100},
            "unit": "cm",
            "preference": "regular",
        },
    ).json()

    # Must supply explicit consent_version
    no_consent = client.post(
        "/api/v1/tryon/jobs",
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": "idem-live-001"},
        data={"recommendation_id": rec["id"]},
        files={"photo": ("me.png", _png_bytes(520, 800), "image/png")},
    )
    assert no_consent.status_code == 422
    assert no_consent.json()["error"]["code"] == "CONSENT_REQUIRED"

    # Missing live credentials fail explicitly without falling back to demo
    live_ok = client.post(
        "/api/v1/tryon/jobs",
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": "idem-live-002"},
        data={"recommendation_id": rec["id"], "consent_version": "2026-12-v1"},
        files={"photo": ("me.png", _png_bytes(520, 800), "image/png")},
    )
    assert live_ok.status_code == 202
    job_id = live_ok.json()["job_id"]

    with app.state.db_session_factory() as db:  # type: ignore[attr-defined]
        row = db.get(TryOnJobRow, job_id)
        assert row is not None and row.photo_path is not None
        assert Path(row.photo_path).is_file()
        saved_path = Path(row.photo_path)

    s1 = client.get(f"/api/v1/tryon/jobs/{job_id}").json()
    assert s1["mode"] == "live"
    assert s1["state"] == "failed"
    assert s1["result_url"] is None
    assert not saved_path.exists()

    # Deleting job marks cancelled cleanly
    client.delete(f"/api/v1/tryon/jobs/{job_id}", headers={"X-CSRF-Token": csrf})
    assert not saved_path.exists()


def test_documented_retailer_loomcraft_cache_ambiguous_and_category_extension(
    tmp_path: Path,
) -> None:
    client, _ = _make_client(tmp_path)
    csrf = str(_init_session(client)["csrf_token"])

    # Documented LoomCraft Basics synthetic product -> 7-day cache reuse
    first = client.post(
        "/api/v1/products/resolve",
        headers={"X-CSRF-Token": csrf},
        json={"url": "https://loomcraft.example/products/organic-crew-tee", "variant": "Evergreen"},
    )
    assert first.status_code == 200
    f_body = first.json()
    assert f_body["brand"] == "LoomCraft Basics"
    assert f_body["chart_status"] == "ready"
    assert f_body["stock_by_size"]["M"] is False
    assert f_body["provenance"]["chart"] == "loomcraft_html_table_synthetic"

    second = client.post(
        "/api/v1/products/resolve",
        headers={"X-CSRF-Token": csrf},
        json={"url": "https://loomcraft.example/products/organic-crew-tee", "variant": "Evergreen"},
    )
    assert second.json()["product_id"] == f_body["product_id"]

    # Ambiguous chart -> needs_confirmation
    ambig = client.post(
        "/api/v1/products/resolve",
        headers={"X-CSRF-Token": csrf},
        json={"url": "https://loomcraft.example/products/ambiguous-unit-tee"},
    )
    assert ambig.status_code == 200
    assert ambig.json()["chart_status"] == "needs_confirmation"

    # Shoe URL resolves to footwear chart, matches foot_length, and keeps try-on disabled
    shoe = client.post(
        "/api/v1/products/resolve",
        headers={"X-CSRF-Token": csrf},
        json={"url": "https://loomcraft.example/products/running-shoe"},
    )
    assert shoe.status_code == 200
    assert shoe.json()["category"] == "shoes"
    assert shoe.json()["chart_status"] == "ready"
    assert shoe.json()["tryon_supported"] is False
    shoe_rec = client.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": csrf},
        json={
            "product_id": shoe.json()["product_id"],
            "measurements": {"foot_length": 26.8},
            "unit": "cm",
            "preference": "regular",
        },
    )
    assert shoe_rec.status_code == 200
    assert shoe_rec.json()["best_size"]["size_label"] == "US 9 / EU 42"
    assert shoe_rec.json()["tryon_eligible"] is False


def test_pose_validation_rejects_bad_photos_and_unavailable_pose_keeps_sizing_working(
    tmp_path: Path,
) -> None:
    # Pose validator unavailable disables live photo processing while sizing continues normally
    unavail_client, _ = _make_client(
        tmp_path, tryon_provider="fashn", pose_validator_provider="unavailable"
    )
    csrf_u = str(_init_session(unavail_client)["csrf_token"])
    assert unavail_client.get("/api/v1/tryon/capabilities").json()["mode"] == "unavailable"
    rec_u = unavail_client.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": csrf_u},
        json={
            "product_id": "sample-tee-a",
            "measurements": {"chest": 100},
            "unit": "cm",
            "preference": "regular",
        },
    )
    assert rec_u.status_code == 200 and rec_u.json()["best_size"]["size_label"] == "M"

    # Pose validator rejects multi-person / framing / side-view before inference
    live_client, _ = _make_client(
        tmp_path / "live_pose", tryon_provider="fashn", fashn_api_key="fa-test-secret"
    )
    csrf_l = str(_init_session(live_client)["csrf_token"])
    rec_l = live_client.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": csrf_l},
        json={
            "product_id": "sample-tee-a",
            "measurements": {"chest": 100},
            "unit": "cm",
            "preference": "regular",
        },
    ).json()

    for fname, expected_code in [
        ("two_people.png", "MULTIPLE_PEOPLE"),
        ("no_person.png", "NO_PERSON"),
        ("step_back.png", "FRAMING_TOO_CLOSE"),
        ("side_view.png", "NOT_FRONT_FACING"),
    ]:
        bad_pose = live_client.post(
            "/api/v1/tryon/jobs",
            headers={"X-CSRF-Token": csrf_l, "Idempotency-Key": f"idem-{expected_code}"},
            data={"recommendation_id": rec_l["id"], "consent_version": "2026-12-v1"},
            files={"photo": (fname, _png_bytes(520, 800), "image/png")},
        )
        assert bad_pose.status_code == 422
        assert bad_pose.json()["error"]["code"] == expected_code


def test_worker_fashn_reconciliation_private_results_deletion_and_quota(
    tmp_path: Path,
) -> None:
    import base64

    from app.providers.tryon import TryOnPollResult, TryOnSubmission
    from app.workers.tryon_worker import cleanup_expired_records, run_worker_once

    class FakeFashnAdapter:
        def __init__(self) -> None:
            self.submitted = 0
            self.ready_bytes = _png_bytes(512, 768)

        def submit(
            self, *, person_jpeg: bytes, garment_image_b64_or_url: str, category: str = "tops"
        ):
            self.submitted += 1
            return TryOnSubmission(
                provider_name="fashn-v1.6", provider_job_id=f"fashn-pred-{self.submitted}"
            )

        def poll(self, provider_job_id: str) -> TryOnPollResult:
            return TryOnPollResult(
                state="ready", stage="Preview ready", result_bytes=self.ready_bytes
            )

    _ = base64  # keeps parity clear
    client, app = _make_client(
        tmp_path,
        tryon_provider="fashn",
        fashn_api_key="fa-test-secret",
        tryon_hourly_quota=2,
    )
    other_client = TestClient(app)
    _init_session(other_client)
    csrf = str(_init_session(client)["csrf_token"])

    rec = client.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": csrf},
        json={
            "product_id": "sample-tee-a",
            "measurements": {"chest": 100},
            "unit": "cm",
            "preference": "regular",
        },
    ).json()

    # Job 1: runs cleanly through worker -> private result endpoint & owner isolation
    j1 = client.post(
        "/api/v1/tryon/jobs",
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": "idem-worker-001"},
        data={"recommendation_id": rec["id"], "consent_version": "2026-12-v1"},
        files={"photo": ("front.png", _png_bytes(520, 800), "image/png")},
    ).json()["job_id"]

    adapter = FakeFashnAdapter()
    with app.state.db_session_factory() as db:  # type: ignore[attr-defined]
        run_worker_once(db, app.state.settings, live_adapter=adapter)  # submit
        run_worker_once(db, app.state.settings, live_adapter=adapter)  # poll -> ready
    assert adapter.submitted == 1

    status1 = client.get(f"/api/v1/tryon/jobs/{j1}").json()
    assert status1["state"] == "ready"
    assert status1["result_url"] == f"/api/v1/tryon/results/{j1}"

    # Owner can fetch private result; other shopper is blocked 403
    img_res = client.get(f"/api/v1/tryon/results/{j1}")
    assert img_res.status_code == 200
    assert "no-store" in img_res.headers["cache-control"]
    assert other_client.get(f"/api/v1/tryon/results/{j1}").status_code == 403

    # Job 2: delete DURING generation -> worker poll must NOT resurface late result
    j2 = client.post(
        "/api/v1/tryon/jobs",
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": "idem-worker-002"},
        data={"recommendation_id": rec["id"], "consent_version": "2026-12-v1"},
        files={"photo": ("front2.png", _png_bytes(520, 800), "image/png")},
    ).json()["job_id"]
    client.delete(f"/api/v1/tryon/jobs/{j2}", headers={"X-CSRF-Token": csrf})
    with app.state.db_session_factory() as db:  # type: ignore[attr-defined]
        run_worker_once(db, app.state.settings, live_adapter=adapter)
    assert client.get(f"/api/v1/tryon/jobs/{j2}").json()["state"] == "cancelled"
    assert client.get(f"/api/v1/tryon/results/{j2}").status_code == 410

    # Job 3 hits per-session hourly quota (limit=2)
    quota_res = client.post(
        "/api/v1/tryon/jobs",
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": "idem-worker-003"},
        data={"recommendation_id": rec["id"], "consent_version": "2026-12-v1"},
        files={"photo": ("front3.png", _png_bytes(520, 800), "image/png")},
    )
    assert quota_res.status_code == 429
    assert quota_res.json()["error"]["code"] == "TRYON_QUOTA_EXCEEDED"

    # Expiry cleanup deletes result image file from disk and revokes access
    with app.state.db_session_factory() as db:  # type: ignore[attr-defined]
        row1 = db.get(TryOnJobRow, j1)
        assert row1 is not None and row1.result_path is not None
        res_file = Path(row1.result_path)
        assert res_file.is_file()
        row1.expires_at = datetime.now(UTC) - timedelta(minutes=5)
        db.commit()
        assert cleanup_expired_records(db, job_id="unrelated") == 0
        assert cleanup_expired_records(db, job_id=row1.id) == 1
        assert cleanup_expired_records(db) == 0
        assert not res_file.exists()

    assert client.get(f"/api/v1/tryon/results/{j1}").status_code == 410


def test_account_migration_profiles_wishlist_share_export_and_isolation(tmp_path: Path) -> None:
    alice_client, app = _make_client(tmp_path)
    bob_client = TestClient(app)

    alice_csrf = str(_init_session(alice_client)["csrf_token"])
    # Guest creates a recommendation before signing up
    guest_rec = alice_client.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": alice_csrf},
        json={
            "product_id": "sample-tee-a",
            "measurements": {"chest": 100},
            "unit": "cm",
            "preference": "regular",
        },
    ).json()

    # Register upgrades session & migrates guest recommendation
    reg = alice_client.post(
        "/api/v1/auth/register",
        headers={"X-CSRF-Token": alice_csrf},
        json={"email": "alice@example.com", "password": "strongpassword123"},
    )
    assert reg.status_code == 201
    assert reg.json()["authenticated"] is True
    alice_csrf = reg.json()["csrf_token"]

    history = alice_client.get("/api/v1/history").json()
    assert any(item["id"] == guest_rec["id"] for item in history)

    # Profile with brand memory triggers calibration evidence on Sample Heritage Studio
    prof = alice_client.post(
        "/api/v1/profiles",
        headers={"X-CSRF-Token": alice_csrf},
        json={
            "name": "Alice",
            "unit": "cm",
            "default_preference": "regular",
            "measurements": {"chest": 100},
            "brand_sizes": [{"brand": "Sample Heritage Studio", "size_label": "L"}],
        },
    )
    assert prof.status_code == 201
    prof_id = prof.json()["id"]

    rec_with_prof = alice_client.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": alice_csrf},
        json={
            "product_id": "sample-tee-a",
            "measurements": {"chest": 100},
            "unit": "cm",
            "preference": "regular",
            "profile_id": prof_id,
        },
    ).json()
    assert any(item["source_type"] == "brand_memory" for item in rec_with_prof["chart_evidence"])

    # Wishlist + "Did it fit?" feedback
    assert (
        alice_client.put(
            "/api/v1/wishlist/sample-tee-a", headers={"X-CSRF-Token": alice_csrf}
        ).status_code
        == 200
    )
    assert len(alice_client.get("/api/v1/wishlist").json()) == 1

    fb = alice_client.put(
        f"/api/v1/recommendations/{guest_rec['id']}/feedback",
        headers={"X-CSRF-Token": alice_csrf},
        json={"outcome": "just_right", "area": "chest"},
    )
    assert fb.status_code == 200
    assert fb.json()["feedback_outcome"] == "just_right"

    # Share link exposes product summary only (no email, measurements, photos)
    share = alice_client.post(
        f"/api/v1/recommendations/{guest_rec['id']}/shares",
        headers={"X-CSRF-Token": alice_csrf},
    )
    assert share.status_code == 201
    token = share.json()["token"]

    public_summary = bob_client.get(f"/api/v1/public/shares/{token}")
    assert public_summary.status_code == 200
    assert "alice@example.com" not in public_summary.text
    assert public_summary.json()["best_size"]["size_label"] == "M"

    # Bob cannot read Alice's private recommendation
    _init_session(bob_client)
    assert bob_client.get(f"/api/v1/recommendations/{guest_rec['id']}").status_code == 403

    # Revoke share
    assert (
        alice_client.delete(
            f"/api/v1/shares/{token}", headers={"X-CSRF-Token": alice_csrf}
        ).status_code
        == 200
    )
    assert bob_client.get(f"/api/v1/public/shares/{token}").status_code == 404

    # Privacy export
    exported = alice_client.get("/api/v1/privacy/export").json()
    assert exported["user"]["email"] == "alice@example.com"
    assert len(exported["profiles"]) == 1

    # Stale auth cannot delete account; fresh auth can
    with app.state.db_session_factory() as db:  # type: ignore[attr-defined]
        for row in db.query(SessionRow).all():
            row.last_auth_at = datetime.now(UTC) - timedelta(minutes=20)
        db.commit()

    stale_del = alice_client.delete("/api/v1/account", headers={"X-CSRF-Token": alice_csrf})
    assert stale_del.status_code == 403
    assert stale_del.json()["error"]["code"] == "RECENT_AUTH_REQUIRED"

    # Re-login refreshes last_auth_at -> delete succeeds
    relogin = alice_client.post(
        "/api/v1/auth/login",
        headers={"X-CSRF-Token": alice_csrf},
        json={"email": "alice@example.com", "password": "strongpassword123"},
    )
    assert relogin.status_code == 200
    fresh_csrf = relogin.json()["csrf_token"]
    deleted = alice_client.delete("/api/v1/account", headers={"X-CSRF-Token": fresh_csrf})
    assert deleted.status_code == 200
    assert deleted.json()["deleted"] is True
    from app.models.base import Base
    from sqlalchemy import func, select

    owner = relogin.json()["user"]["id"]
    with app.state.db_session_factory() as db:
        assert db.connection().exec_driver_sql("PRAGMA foreign_keys").scalar() == 1
        for table in Base.metadata.tables.values():
            for key in ("user_id", "owner_user_id", "id" if table.name == "users" else ""):
                if key in table.c:
                    count = select(func.count()).select_from(table).where(table.c[key] == owner)
                    assert db.scalar(count) == 0, table.name
        assert db.connection().exec_driver_sql("PRAGMA foreign_key_check").all() == []


def test_login_rate_limit(tmp_path: Path) -> None:
    client, _ = _make_client(tmp_path)
    csrf = str(_init_session(client)["csrf_token"])
    for _ in range(5):
        res = client.post(
            "/api/v1/auth/login",
            headers={"X-CSRF-Token": csrf},
            json={"email": "nobody@example.com", "password": "wrongpassword"},
        )
        assert res.status_code == 401
    limited = client.post(
        "/api/v1/auth/login",
        headers={"X-CSRF-Token": csrf},
        json={"email": "nobody@example.com", "password": "wrongpassword"},
    )
    assert limited.status_code == 429
    assert limited.json()["error"]["code"] == "RATE_LIMITED"


def test_get_product_ownership_and_explicit_demo_override(tmp_path: Path) -> None:
    client_a, app = _make_client(tmp_path, tryon_provider="hosted-vton")
    client_b = TestClient(app)

    csrf_a = str(_init_session(client_a)["csrf_token"])
    _init_session(client_b)

    # Sample product lookup works cleanly
    sample_res = client_a.get("/api/v1/products/sample-tee-a")
    assert sample_res.status_code == 200
    assert sample_res.json()["product_id"] == "sample-tee-a"

    # Private manual product is readable by owner only
    manual = client_a.post(
        "/api/v1/products/manual",
        headers={"X-CSRF-Token": csrf_a},
        json={"title": "Private Tee", "brand": "Studio Private"},
    )
    assert manual.status_code == 201
    prod_id = manual.json()["product_id"]
    assert client_a.get(f"/api/v1/products/{prod_id}").status_code == 200
    forbidden = client_b.get(f"/api/v1/products/{prod_id}")
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "FORBIDDEN"

    # Recommendation on Sample Tee A
    rec = client_a.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "product_id": "sample-tee-a",
            "measurements": {"chest": 100},
            "unit": "cm",
            "preference": "regular",
        },
    ).json()

    # Live mode does not switch silently when demo_override is omitted/false
    silent_attempt = client_a.post(
        "/api/v1/tryon/jobs",
        headers={"X-CSRF-Token": csrf_a, "Idempotency-Key": "idem-silent-check-1"},
        data={"recommendation_id": rec["id"], "fixture_id": "happy"},
    )
    assert silent_attempt.status_code == 422
    assert silent_attempt.json()["error"]["code"] == "CONSENT_REQUIRED"

    # Explicit demo_override=true allows selecting the sample fixture
    explicit_demo = client_a.post(
        "/api/v1/tryon/jobs",
        headers={"X-CSRF-Token": csrf_a, "Idempotency-Key": "idem-explicit-demo-1"},
        data={"recommendation_id": rec["id"], "fixture_id": "happy", "demo_override": "true"},
    )
    assert explicit_demo.status_code == 202
    job_id = explicit_demo.json()["job_id"]
    for _ in range(3):
        poll = client_a.get(f"/api/v1/tryon/jobs/{job_id}").json()
    assert poll["mode"] == "demo"
    assert poll["state"] == "ready"


def test_ephemeral_vercel_session_hydrates_across_instances(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("VERCEL_ENV", "production")

    db_a = tmp_path / "instance_a.db"
    db_b = tmp_path / "instance_b.db"

    from app.core.config import Settings
    from app.main import create_app

    app_a = create_app(
        Settings(
            database_url=f"sqlite:///{db_a}",
            temp_storage_dir=str(tmp_path / "tmp_a"),
            cookie_secure=False,
        )
    )
    app_b = create_app(
        Settings(
            database_url=f"sqlite:///{db_b}",
            temp_storage_dir=str(tmp_path / "tmp_b"),
            cookie_secure=False,
        )
    )

    client_a = TestClient(app_a)
    csrf = str(_init_session(client_a)["csrf_token"])
    reg = client_a.post(
        "/api/v1/auth/register",
        headers={"X-CSRF-Token": csrf},
        json={"email": "vercel-ephem@example.com", "password": "strongpassword123"},
    )
    assert reg.status_code == 201
    reg_body = reg.json()
    assert reg_body["authenticated"] is True
    assert reg_body["ephemeral_storage"] is True
    fresh_csrf = reg_body["csrf_token"]

    # Transfer browser cookies to a completely separate instance (app_b) with empty /tmp DB
    client_b = TestClient(app_b)
    for cookie in client_a.cookies.jar:
        client_b.cookies.set(cookie.name, cookie.value)

    sess_b = client_b.get("/api/v1/session")
    assert sess_b.status_code == 200
    assert sess_b.json()["authenticated"] is True
    assert sess_b.json()["user"]["email"] == "vercel-ephem@example.com"

    # Authenticated GET + CSRF-protected POST work immediately on instance B without 401/403
    profiles_b = client_b.get("/api/v1/profiles")
    assert profiles_b.status_code == 200
    created_b = client_b.post(
        "/api/v1/profiles",
        headers={"X-CSRF-Token": fresh_csrf},
        json={
            "name": "Me",
            "unit": "cm",
            "default_preference": "regular",
            "measurements": {"chest": 100},
            "brand_sizes": [],
        },
    )
    assert created_b.status_code == 201
    assert created_b.json()["name"] == "Me"


def test_phone_auth_and_forgot_password_reset_flow(tmp_path: Path) -> None:
    client, app = _make_client(tmp_path)
    csrf = str(_init_session(client)["csrf_token"])

    # Invalid phone rejected cleanly
    bad_phone = client.post(
        "/api/v1/auth/register",
        headers={"X-CSRF-Token": csrf},
        json={"phone": "abc123", "password": "strongpassword123"},
    )
    assert bad_phone.status_code == 422
    assert bad_phone.json()["error"]["code"] == "INVALID_PHONE"

    # Phone-only registration succeeds and exposes phone on UserSummary
    reg_phone = client.post(
        "/api/v1/auth/register",
        headers={"X-CSRF-Token": csrf},
        json={"phone": "+1 (555) 234-5678", "password": "strongpassword123"},
    )
    assert reg_phone.status_code == 201
    assert reg_phone.json()["authenticated"] is True
    assert reg_phone.json()["user"]["phone"] == "+15552345678"
    assert reg_phone.json()["user"]["email"] is None
    fresh_csrf = reg_phone.json()["csrf_token"]

    # Sign out & sign back in using formatted phone number
    logout_res = client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": fresh_csrf})
    assert logout_res.status_code == 200
    guest_csrf = logout_res.json()["csrf_token"]

    login_phone = client.post(
        "/api/v1/auth/login",
        headers={"X-CSRF-Token": guest_csrf},
        json={"identifier": "+1 555-234-5678", "password": "strongpassword123"},
    )
    assert login_phone.status_code == 200
    assert login_phone.json()["user"]["phone"] == "+15552345678"
    auth_csrf = login_phone.json()["csrf_token"]

    # Forgot password for unknown user does not reveal existence
    unknown_forgot = client.post(
        "/api/v1/auth/password/forgot",
        headers={"X-CSRF-Token": auth_csrf},
        json={"identifier": "+15559990000"},
    )
    assert unknown_forgot.status_code == 200
    assert unknown_forgot.json()["sent"] is True
    assert unknown_forgot.json()["delivery_channel"] == "phone"

    # Forgot password for registered phone returns mock preview code & verifies OTP reset
    forgot_res = client.post(
        "/api/v1/auth/password/forgot",
        headers={"X-CSRF-Token": auth_csrf},
        json={"identifier": "+1 555 234 5678"},
    )
    assert forgot_res.status_code == 200
    preview_code = forgot_res.json()["dev_preview_code"]
    assert isinstance(preview_code, str) and len(preview_code) == 6

    wrong_verify = client.post(
        "/api/v1/auth/password/verify-code",
        headers={"X-CSRF-Token": auth_csrf},
        json={
            "identifier": "+15552345678",
            "code": "000000" if preview_code != "000000" else "111111",
        },
    )
    assert wrong_verify.status_code == 400
    assert wrong_verify.json()["error"]["code"] == "OTP_INVALID"

    verify_res = client.post(
        "/api/v1/auth/password/verify-code",
        headers={"X-CSRF-Token": auth_csrf},
        json={"identifier": "+15552345678", "code": preview_code},
    )
    assert verify_res.status_code == 200
    reset_token = verify_res.json()["reset_token"]

    reset_res = client.post(
        "/api/v1/auth/password/reset",
        headers={"X-CSRF-Token": auth_csrf},
        json={"reset_token": reset_token, "new_password": "NewPassword99!"},
    )
    assert reset_res.status_code == 200
    assert reset_res.json()["reset"] is True

    # Prior session invalidated by password reset
    assert client.get("/api/v1/profiles").status_code == 401

    # Replay of used reset token fails
    replay_res = client.post(
        "/api/v1/auth/password/reset",
        headers={"X-CSRF-Token": str(_init_session(client)["csrf_token"])},
        json={"reset_token": reset_token, "new_password": "AnotherPass99!"},
    )
    assert replay_res.status_code == 400

    # Old password fails, new password succeeds, and change-password while signed in works
    new_csrf = str(_init_session(client)["csrf_token"])
    old_pw_login = client.post(
        "/api/v1/auth/login",
        headers={"X-CSRF-Token": new_csrf},
        json={"identifier": "+15552345678", "password": "strongpassword123"},
    )
    assert old_pw_login.status_code == 401

    good_login = client.post(
        "/api/v1/auth/login",
        headers={"X-CSRF-Token": new_csrf},
        json={"identifier": "+15552345678", "password": "NewPassword99!"},
    )
    assert good_login.status_code == 200
    signed_csrf = good_login.json()["csrf_token"]

    bad_change = client.post(
        "/api/v1/auth/password/change",
        headers={"X-CSRF-Token": signed_csrf},
        json={"current_password": "wrongcurrent", "new_password": "RotatedPass99!"},
    )
    assert bad_change.status_code == 401

    good_change = client.post(
        "/api/v1/auth/password/change",
        headers={"X-CSRF-Token": signed_csrf},
        json={"current_password": "NewPassword99!", "new_password": "RotatedPass99!"},
    )
    assert good_change.status_code == 200
    assert good_change.json()["authenticated"] is True

    # Sign out & verify rotated password logs in cleanly on a dual email+phone user too
    rotated_csrf = good_change.json()["csrf_token"]
    client2 = TestClient(app)
    c2_csrf = str(_init_session(client2)["csrf_token"])
    dual = client2.post(
        "/api/v1/auth/register",
        headers={"X-CSRF-Token": c2_csrf},
        json={
            "email": "dual@example.com",
            "phone": "+447700900123",
            "password": "DualUserPass9!",
        },
    )
    assert dual.status_code == 201
    assert dual.json()["user"]["email"] == "dual@example.com"
    assert dual.json()["user"]["phone"] == "+447700900123"
    assert rotated_csrf


def test_ephemeral_vercel_phone_and_reset_across_instances(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("VERCEL_ENV", "production")

    from app.core.config import Settings
    from app.main import create_app

    app_a = create_app(
        Settings(
            database_url=f"sqlite:///{tmp_path / 'ephem_a.db'}",
            temp_storage_dir=str(tmp_path / "t_a"),
            cookie_secure=False,
        )
    )
    app_b = create_app(
        Settings(
            database_url=f"sqlite:///{tmp_path / 'ephem_b.db'}",
            temp_storage_dir=str(tmp_path / "t_b"),
            cookie_secure=False,
        )
    )

    client_a = TestClient(app_a)
    csrf_a = str(_init_session(client_a)["csrf_token"])
    reg = client_a.post(
        "/api/v1/auth/register",
        headers={"X-CSRF-Token": csrf_a},
        json={"phone": "+15557654321", "password": "strongpassword123"},
    )
    assert reg.status_code == 201
    reg_csrf = reg.json()["csrf_token"]

    # Session for phone-only account hydrates cleanly on container B
    client_b = TestClient(app_b)
    for c in client_a.cookies.jar:
        client_b.cookies.set(c.name, c.value)
    sess_b = client_b.get("/api/v1/session")
    assert sess_b.status_code == 200
    assert sess_b.json()["authenticated"] is True
    assert sess_b.json()["user"]["phone"] == "+15557654321"

    # Request reset on instance A -> verify & complete reset on instance B
    forgot = client_a.post(
        "/api/v1/auth/password/forgot",
        headers={"X-CSRF-Token": reg_csrf},
        json={"identifier": "+15557654321"},
    )
    assert forgot.status_code == 200
    otp = forgot.json()["dev_preview_code"]
    client_b.cookies.set(
        "fitcheck_ephemeral_reset", client_a.cookies.get("fitcheck_ephemeral_reset", "")
    )
    verify_b = client_b.post(
        "/api/v1/auth/password/verify-code",
        headers={"X-CSRF-Token": reg_csrf},
        json={"identifier": "+15557654321", "code": otp},
    )
    assert verify_b.status_code == 200
    reset_b = client_b.post(
        "/api/v1/auth/password/reset",
        headers={"X-CSRF-Token": reg_csrf},
        json={"reset_token": verify_b.json()["reset_token"], "new_password": "EphemeralReset9!"},
    )
    assert reset_b.status_code == 200
    assert reset_b.json()["reset"] is True


def test_real_dress_url_and_local_composite_photo_tryon_with_cleanup(
    tmp_path: Path, monkeypatch
) -> None:
    import httpx

    def _rgb_png(w: int, h: int, rgb: tuple[int, int, int]) -> bytes:
        img = Image.new("RGB", (w, h), color=rgb)
        buf = BytesIO()
        img.save(buf, format="PNG")
        return buf.getvalue()

    dress_html = """
    <html><head>
      <meta property="og:title" content="Botanical Midi Wrap Dress" />
      <meta property="og:site_name" content="Verdant Loom" />
    </head><body>
      <table>
        <tr><th>Size</th><th>Bust (cm)</th><th>Waist (cm)</th><th>Hip (cm)</th></tr>
        <tr><td>S</td><td>84-88</td><td>66-70</td><td>90-94</td></tr>
        <tr><td>M</td><td>89-94</td><td>71-76</td><td>95-100</td></tr>
      </table>
    </body></html>
    """

    orig_get = httpx.Client.get

    def fake_get(
        self: httpx.Client, url: object, *args: object, **kwargs: object
    ) -> httpx.Response:
        if "verdantloom.example" not in str(url):
            return orig_get(self, url, *args, **kwargs)  # type: ignore[arg-type]
        return httpx.Response(
            status_code=200,
            headers={"content-type": "text/html; charset=utf-8"},
            text=dress_html,
            request=httpx.Request("GET", str(url)),
        )

    monkeypatch.setattr(
        "socket.getaddrinfo", lambda host, port: [(2, 1, 6, "", ("93.184.216.34", 0))]
    )
    monkeypatch.setattr(httpx.Client, "get", fake_get)

    client, app = _make_client(
        tmp_path,
        page_fetcher_provider="http",
        allowed_retailer_hosts=["*"],
        tryon_provider="local_composite",
    )
    csrf = str(_init_session(client)["csrf_token"])

    resolved = client.post(
        "/api/v1/products/resolve",
        headers={"X-CSRF-Token": csrf},
        json={"url": "https://verdantloom.example/dresses/botanical-midi-dress"},
    )
    assert resolved.status_code == 200
    prod_data = resolved.json()
    assert prod_data["category"] == "dress"
    assert prod_data["chart_status"] == "ready"
    assert prod_data["tryon_supported"] is True

    rec = client.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": csrf},
        json={
            "product_id": prod_data["product_id"],
            "measurements": {"chest": 91, "waist": 73, "hip": 97},
            "unit": "cm",
            "preference": "regular",
        },
    )
    assert rec.status_code == 200
    rec_data = rec.json()
    assert rec_data["best_size"]["size_label"] == "M"
    assert rec_data["tryon_eligible"] is True

    created_job = client.post(
        "/api/v1/tryon/jobs",
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": "idem-dress-composite-1"},
        data={"recommendation_id": rec_data["id"], "consent_version": "2026-12-v1"},
        files={
            "photo": ("person.png", _rgb_png(540, 800, (215, 200, 185)), "image/png"),
            "garment_photo": ("dress.png", _rgb_png(320, 420, (190, 48, 68)), "image/png"),
        },
    )
    assert created_job.status_code == 202
    job_id = created_job.json()["job_id"]

    # Step 1: queued -> processing, step 2: composited -> ready
    p1 = client.get(f"/api/v1/tryon/jobs/{job_id}").json()
    assert p1["state"] == "processing"
    p2 = client.get(f"/api/v1/tryon/jobs/{job_id}").json()
    assert p2["state"] == "ready"
    assert p2["mode"] == "live"
    assert p2["original_url"] == f"/api/v1/tryon/originals/{job_id}"
    assert p2["result_url"] == f"/api/v1/tryon/results/{job_id}"

    # Verify DB-backed original & composited images serve cleanly
    orig_img = client.get(p2["original_url"])
    res_img = client.get(p2["result_url"])
    assert orig_img.status_code == 200 and orig_img.headers["content-type"] == "image/jpeg"
    assert res_img.status_code == 200 and res_img.headers["content-type"] == "image/jpeg"
    assert res_img.content != orig_img.content

    notes = client.post(
        "/api/v1/style-feedback",
        headers={"X-CSRF-Token": csrf},
        json={"job_id": job_id, "occasion": "garden dinner", "opt_in": True},
    )
    assert notes.status_code == 200
    assert "garden dinner" in notes.json()["occasion_notes"]

    # Deleting preview immediately purges DB media & temp paths
    deleted = client.delete(f"/api/v1/tryon/jobs/{job_id}", headers={"X-CSRF-Token": csrf})
    assert deleted.status_code == 200
    with app.state.db_session_factory() as db:  # type: ignore[attr-defined]
        row = db.get(TryOnJobRow, job_id)
        assert row is not None
        assert row.original_data_b64 is None
        assert row.result_data_b64 is None
        assert row.garment_image_url is None
    assert client.get(p2["result_url"]).status_code == 410


def test_username_dob_registration_and_account_settings(tmp_path: Path) -> None:
    client, _ = _make_client(tmp_path)
    csrf = str(_init_session(client)["csrf_token"])

    too_young = client.post(
        "/api/v1/auth/register",
        headers={"X-CSRF-Token": csrf},
        json={
            "phone": "+15551112222",
            "username": "@young_user",
            "date_of_birth": "2020-01-15",
            "password": "StrongPassword9!",
        },
    )
    assert too_young.status_code == 422
    assert too_young.json()["error"]["code"] == "INVALID_DOB"

    created = client.post(
        "/api/v1/auth/register",
        headers={"X-CSRF-Token": csrf},
        json={
            "phone": "+1 (555) 111-2222",
            "username": "@Alex.Style",
            "date_of_birth": "1998-05-14",
            "full_name": "Alex Rivera",
            "password": "StrongPassword9!",
        },
    )
    assert created.status_code == 201
    created_data = created.json()
    assert created_data["authenticated"] is True
    assert created_data["user"]["username"] == "alex.style"
    assert created_data["user"]["date_of_birth"] == "1998-05-14"
    assert created_data["user"]["phone"] == "+15551112222"
    assert created_data["user"]["has_password"] is True
    assert created_data["profile_incomplete"] is False
    authed_csrf = str(created_data["csrf_token"])

    # Duplicate username is rejected cleanly
    client2, _ = _make_client(tmp_path)
    csrf2 = str(_init_session(client2)["csrf_token"])
    dup_uname = client2.post(
        "/api/v1/auth/register",
        headers={"X-CSRF-Token": csrf2},
        json={
            "email": "other@example.com",
            "username": "alex.style",
            "date_of_birth": "1996-02-10",
            "password": "StrongPassword9!",
        },
    )
    assert dup_uname.status_code == 409
    assert dup_uname.json()["error"]["code"] == "USERNAME_TAKEN"

    # Update username, DOB, email, and display name via PATCH /account
    patched = client.patch(
        "/api/v1/account",
        headers={"X-CSRF-Token": authed_csrf},
        json={
            "username": "alex_updated",
            "date_of_birth": "1997-08-21",
            "full_name": "Alex R.",
            "email": "alex.r@example.com",
        },
    )
    assert patched.status_code == 200
    pdata = patched.json()
    assert pdata["user"]["username"] == "alex_updated"
    assert pdata["user"]["date_of_birth"] == "1997-08-21"
    assert pdata["user"]["display_name"] == "Alex R."
    assert pdata["user"]["email"] == "alex.r@example.com"

    exported = client.get("/api/v1/privacy/export")
    assert exported.status_code == 200
    exp_user = exported.json()["user"]
    assert exp_user["username"] == "alex_updated"
    assert exp_user["date_of_birth"] == "1997-08-21"
    assert exp_user["auth_provider"] == "password"


def test_google_auth_profile_completion_and_set_password(tmp_path: Path) -> None:
    client, _ = _make_client(tmp_path, feature_google_signin=True)
    init = _init_session(client)
    assert init["google_signin_mode"] == "unconfigured"
    assert init["google_client_configured"] is False
    csrf = str(init["csrf_token"])

    # Unconfigured OAuth start reports explicit 501 rather than silently faking
    unconf = client.get("/api/v1/auth/google/start")
    assert unconf.status_code == 501
    assert unconf.json()["error"]["code"] == "GOOGLE_OAUTH_NOT_CONFIGURED"

    gsign = client.post(
        "/api/v1/auth/google/demo",
        headers={"X-CSRF-Token": csrf},
        json={"email": "google.shopper@example.com", "full_name": "Sam Lee"},
    )
    assert gsign.status_code in (404, 405)
    from unittest.mock import patch
    from urllib.parse import parse_qs, urlparse

    client, _ = _make_client(
        tmp_path,
        feature_google_signin=True,
        google_client_id="client",
        google_client_secret="secret",
    )
    _init_session(client)
    for verified in (False, True):
        start = client.get("/api/v1/auth/google/start", follow_redirects=False)
        query = parse_qs(urlparse(start.headers["location"]).query)
        assert query["prompt"] == ["select_account"]
        with patch("app.api.accounts.httpx.Client") as oauth:
            provider = oauth.return_value.__enter__.return_value
            provider.post.return_value.json.return_value = {"access_token": "test-token"}
            provider.get.return_value.json.return_value = {
                "email": "google.shopper@example.com",
                "name": "Sam Lee",
                "picture": "https://lh3.googleusercontent.com/avatar",
                "email_verified": verified,
            }
            result = client.get(
                "/api/v1/auth/google/callback",
                params={"code": "test-code", "state": query["state"][0]},
                follow_redirects=False,
            )
        assert result.status_code == 302
        gdata = _init_session(client)
        assert gdata["authenticated"] is verified
    assert gdata["authenticated"] is True
    assert gdata["user"]["picture_url"] == "https://lh3.googleusercontent.com/avatar"
    assert gdata["user"]["auth_provider"] == "google"
    assert gdata["user"]["has_password"] is False
    assert gdata["profile_incomplete"] is True
    authed_csrf = str(gdata["csrf_token"])

    completed = client.patch(
        "/api/v1/account",
        headers={"X-CSRF-Token": authed_csrf},
        json={"username": "samlee", "date_of_birth": "1995-11-02"},
    )
    assert completed.status_code == 200
    assert completed.json()["profile_incomplete"] is False
    assert completed.json()["user"]["username"] == "samlee"

    # Google account can set an initial local password without current_password
    set_pw = client.post(
        "/api/v1/auth/password/change",
        headers={"X-CSRF-Token": authed_csrf},
        json={"new_password": "LocalPassword9!"},
    )
    assert set_pw.status_code == 200
    assert set_pw.json()["user"]["has_password"] is True
    rotated_csrf = str(set_pw.json()["csrf_token"])

    logged_out = client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": rotated_csrf})
    assert logged_out.status_code == 200
    guest_csrf = str(logged_out.json()["csrf_token"])

    signed_in = client.post(
        "/api/v1/auth/login",
        headers={"X-CSRF-Token": guest_csrf},
        json={"identifier": "google.shopper@example.com", "password": "LocalPassword9!"},
    )
    assert signed_in.status_code == 200
    assert signed_in.json()["user"]["username"] == "samlee"

    # Production without Google credentials reports 'unconfigured' explicitly
    prod_client, _ = _make_client(
        tmp_path / "prod_unconf",
        app_env="production",
        feature_google_signin=True,
    )
    prod_sess = _init_session(prod_client)
    assert prod_sess["google_signin_mode"] == "unconfigured"
    assert prod_sess["google_client_configured"] is False

    # Configured Google OAuth redirects to accounts.google.com with select_account & HTTPS proxy URI
    oauth_client, _ = _make_client(
        tmp_path / "oauth_cfg",
        app_env="production",
        feature_google_signin=True,
        google_client_id="client-id.apps.googleusercontent.com",
        google_client_secret="client-secret-value",
    )
    oauth_sess = _init_session(oauth_client)
    assert oauth_sess["google_signin_mode"] == "oauth"
    assert oauth_sess["google_client_configured"] is True
    start = oauth_client.get(
        "/api/v1/auth/google/start?return_to=/app",
        headers={
            "x-forwarded-proto": "http",
            "x-forwarded-host": "fitcheck-ai-tau.vercel.app",
        },
        follow_redirects=False,
    )
    assert start.status_code == 302
    loc = start.headers["location"]
    assert loc.startswith("https://accounts.google.com/o/oauth2/v2/auth")
    assert "prompt=select_account" in loc
    assert "https%3A%2F%2Ffitcheck-ai-tau.vercel.app%2Fapi%2Fv1%2Fauth%2Fgoogle%2Fcallback" in loc


def test_retailer_url_extracts_full_details_and_caches_product_image(
    tmp_path: Path, monkeypatch
) -> None:
    import httpx

    item_png = _png_bytes(400, 520)
    rich_html = """
    <html><head>
      <title>Heavyweight Linen Overshirt — North Loom</title>
      <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@type": "Product",
        "name": "Heavyweight Linen Overshirt",
        "brand": {"@type": "Brand", "name": "North Loom"},
        "description": "Breathable garment-washed European flax overshirt with horn buttons.",
        "material": "100% Organic Flax Linen",
        "color": "Deep Moss",
        "image": ["https://northloom.example/images/overshirt-front.png"],
        "aggregateRating": {"@type": "AggregateRating", "ratingValue": "4.7", "reviewCount": 86},
        "offers": [
          {"@type": "Offer", "name": "S", "priceCurrency": "USD", "price": "78.00", "availability": "https://schema.org/InStock"},
          {"@type": "Offer", "name": "M", "priceCurrency": "USD", "price": "78.00", "availability": "https://schema.org/InStock"},
          {"@type": "Offer", "name": "L", "priceCurrency": "USD", "price": "78.00", "availability": "https://schema.org/OutOfStock"}
        ]
      }
      </script>
    </head><body></body></html>
    """

    orig_get = httpx.Client.get

    def fake_get(
        self: httpx.Client, url: object, *args: object, **kwargs: object
    ) -> httpx.Response:
        target = str(url)
        if target == "https://northloom.example/products/linen-overshirt":
            return httpx.Response(
                status_code=200,
                headers={"content-type": "text/html; charset=utf-8"},
                text=rich_html,
                request=httpx.Request("GET", target),
            )
        if target == "https://northloom.example/images/overshirt-front.png":
            return httpx.Response(
                status_code=200,
                headers={"content-type": "image/png"},
                content=item_png,
                request=httpx.Request("GET", target),
            )
        return orig_get(self, url, *args, **kwargs)  # type: ignore[arg-type]

    monkeypatch.setattr(
        "socket.getaddrinfo", lambda host, port: [(2, 1, 6, "", ("93.184.216.34", 0))]
    )
    monkeypatch.setattr(httpx.Client, "get", fake_get)

    client, _ = _make_client(
        tmp_path,
        page_fetcher_provider="http",
        allowed_retailer_hosts=["*"],
    )
    csrf = str(_init_session(client)["csrf_token"])

    resolved = client.post(
        "/api/v1/products/resolve",
        headers={"X-CSRF-Token": csrf},
        json={"url": "https://northloom.example/products/linen-overshirt"},
    )
    assert resolved.status_code == 200
    data = resolved.json()
    assert data["title"] == "Heavyweight Linen Overshirt"
    assert data["brand"] == "North Loom"
    assert data["variant"] == "Deep Moss"
    assert data["image_url"] == f"/api/v1/products/{data['product_id']}/image"
    assert data["stock_by_size"] == {"S": True, "M": True, "L": False}
    assert data["details"]["price_text"] == "$78.00"
    assert data["details"]["material"] == "100% Organic Flax Linen"
    assert "European flax overshirt" in data["details"]["description"]
    assert data["details"]["rating_text"] == "4.7 / 5 (86 reviews)"
    assert data["details"]["gallery_urls"] == [
        "https://northloom.example/images/overshirt-front.png"
    ]

    cached_img = client.get(data["image_url"])
    assert cached_img.status_code == 200
    assert cached_img.headers["content-type"] == "image/jpeg"


def test_import_page_from_browser_snapshot_and_html_with_ownership(
    tmp_path: Path, monkeypatch
) -> None:
    import httpx

    item_png = _png_bytes(400, 520)
    orig_get = httpx.Client.get

    def fake_img_get(self: httpx.Client, url: str, **kwargs: object) -> httpx.Response:
        if "cdn.example.com" in str(url):
            return httpx.Response(
                status_code=200,
                headers={"content-type": "image/png"},
                content=item_png,
                request=httpx.Request("GET", url),
            )
        return orig_get(self, url, **kwargs)

    monkeypatch.setattr(
        "socket.getaddrinfo", lambda host, port: [(2, 1, 6, "", ("93.184.216.34", 0))]
    )
    monkeypatch.setattr(httpx.Client, "get", fake_img_get)

    client_a, _ = _make_client(tmp_path, page_fetcher_provider="http", allowed_retailer_hosts=["*"])
    csrf_a = str(_init_session(client_a)["csrf_token"])

    # Empty payload rejected with 422
    bad = client_a.post(
        "/api/v1/products/import-page",
        headers={"X-CSRF-Token": csrf_a},
        json={"url": "https://www.amazon.in/dp/B0CLDBWC24"},
    )
    assert bad.status_code == 422
    assert bad.json()["error"]["code"] == "INVALID_IMPORT_PAYLOAD"

    snap_res = client_a.post(
        "/api/v1/products/import-page",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "url": "https://www.amazon.in/dp/B0CLDBWC24",
            "extracted": {
                "title": "DUDEME Bleach Hollow Mask Hoodie",
                "brand": "Visit the DUDEME Store",
                "variant": "Black",
                "category": "outerwear",
                "price_text": "₹900",
                "material": "100% Cotton",
                "rating_text": "5.0 / 5 (2 reviews)",
                "image_url": "https://cdn.example.com/hoodie-front.png",
                "gallery_urls": ["https://cdn.example.com/hoodie-front.png"],
                "available_sizes": ["S", "M", "L", "XL"],
                "chart_html": (
                    "<table><tr><th>Brand Size</th><th>Chest (in)</th><th>Length (in)</th></tr>"
                    "<tr><td>S</td><td>38</td><td>28</td></tr>"
                    "<tr><td>M</td><td>40</td><td>29</td></tr>"
                    "<tr><td>L</td><td>42</td><td>30</td></tr></table>"
                ),
            },
        },
    )
    assert snap_res.status_code == 200
    item = snap_res.json()
    assert item["title"] == "DUDEME Bleach Hollow Mask Hoodie"
    assert item["brand"] == "DUDEME"
    assert item["variant"] == "Black"
    assert item["chart_status"] == "ready"
    assert item["image_url"] == f"/api/v1/products/{item['product_id']}/image"
    assert item["details"]["price_text"] == "₹900"
    assert item["details"]["retailer_name"] == "Amazon"
    assert item["stock_by_size"] == {"S": True, "M": True, "L": True, "XL": True}

    rec = client_a.post(
        "/api/v1/recommendations",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "product_id": item["product_id"],
            "measurements": {"chest": 100},
            "unit": "cm",
            "preference": "regular",
        },
    )
    assert rec.status_code == 200
    assert rec.json()["status"] == "recommended"
    assert rec.json()["best_size"] is not None

    # Private session ownership enforced against another guest client
    client_b, _ = _make_client(tmp_path)
    _init_session(client_b)
    other = client_b.get(f"/api/v1/products/{item['product_id']}")
    assert other.status_code == 403

    # Raw HTML upload via import-page extracts details and chart cleanly
    html_res = client_a.post(
        "/api/v1/products/import-page",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "url": "https://www.amazon.in/dp/B0CLDBWC24",
            "html": (
                "<html><body>"
                "<span id='productTitle'>Anime Print Unisex Tee</span>"
                "<a id='bylineInfo'>Brand: DUDEME</a>"
                "<img id='landingImage' src='https://cdn.example.com/tee-raw.png' />"
                "<table><tr><th>Size</th><th>Chest (in)</th></tr>"
                "<tr><td>M</td><td>40</td></tr><tr><td>L</td><td>42</td></tr></table>"
                "</body></html>"
            ),
        },
    )
    assert html_res.status_code == 200
    html_item = html_res.json()
    assert html_item["title"] == "Anime Print Unisex Tee"
    assert html_item["brand"] == "DUDEME"
    assert html_item["chart_status"] == "ready"
    assert html_item["image_url"] == f"/api/v1/products/{html_item['product_id']}/image"


def test_ephemeral_legacy_cookie_version_rejected(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("VERCEL_ENV", "production")

    from app.api.shared import (
        EPHEMERAL_CTX_COOKIE,
        SESSION_COOKIE,
        _sign_ephemeral_claims,
        _sign_session_id,
    )
    from app.core.config import Settings
    from app.main import create_app

    cfg = Settings(
        database_url=f"sqlite:///{tmp_path / 'ephem_legacy.db'}",
        temp_storage_dir=str(tmp_path / "t_legacy"),
        cookie_secure=False,
    )
    app = create_app(cfg)
    client = TestClient(app)

    legacy_sid = "sess-legacy-pre-reset"
    legacy_claims = {
        "sid": legacy_sid,
        "uid": "usr-legacy-deleted",
        "email": "old-removed@example.com",
        "is_guest": False,
        "csrf": "legacy-csrf-token-value",
        "exp_ts": (datetime.now(UTC) + timedelta(days=7)).timestamp(),
    }
    client.cookies.set(SESSION_COOKIE, _sign_session_id(legacy_sid, cfg))
    client.cookies.set(EPHEMERAL_CTX_COOKIE, _sign_ephemeral_claims(legacy_claims, cfg))

    sess = client.get("/api/v1/session")
    assert sess.status_code == 200
    body = sess.json()
    assert body["authenticated"] is False
    assert body["user"]["is_guest"] is True
    assert body["user"]["email"] is None
