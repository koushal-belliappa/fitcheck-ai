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

    # Valid photo creates temp file and live job fails explicitly instead of falling back to demo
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

    assert client.get(f"/api/v1/tryon/jobs/{job_id}").json()["state"] == "processing"
    s2 = client.get(f"/api/v1/tryon/jobs/{job_id}").json()
    assert s2["mode"] == "live"
    assert s2["state"] == "failed"
    assert s2["result_url"] is None

    # Deleting job removes temporary photo from disk
    client.delete(f"/api/v1/tryon/jobs/{job_id}", headers={"X-CSRF-Token": csrf})
    assert not saved_path.exists()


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
