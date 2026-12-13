import { afterEach, describe, expect, it, vi } from "vitest";
import recsFixture from "../../../contracts/fixtures/recommendations.json";
import { createV1Client, V1ApiError } from "./v1Api";

describe("v1Api dual-mode client", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("mock mode exercises 100cm two-brand sample flip, missing chart OCR flow, delayed tryon, expiry, and failure", async () => {
    const client = createV1Client("mock");
    const samples = await client.getSampleProducts();
    expect(samples).toHaveLength(2);
    expect(samples.every((s) => s.is_sample)).toBe(true);

    const recA = await client.recommendSize({
      product_id: "sample-tee-a",
      measurements: { chest: 100 },
      unit: "cm",
      preference: "regular",
    });
    expect(recA.best_size?.size_label).toBe("M");

    const recB = await client.recommendSize({
      product_id: "sample-tee-b",
      measurements: { chest: 100 },
      unit: "cm",
      preference: "regular",
    });
    expect(recB.best_size?.size_label).toBe("S");

    // Unknown URL -> needs_chart -> unreadable screenshot error -> valid scan -> confirm -> ready
    const resolved = await client.resolveProduct("https://shop.example.org/products/cotton-tee");
    expect(resolved.chart_status).toBe("needs_chart");

    const corruptFile = new File(["bad"], "corrupt-chart.png", { type: "image/png" });
    await expect(client.scanProductChart(resolved.product_id, corruptFile)).rejects.toMatchObject({
      code: "UNREADABLE_IMAGE",
    });

    const validFile = new File(["ok"], "chart.png", { type: "image/png" });
    const draft = await client.scanProductChart(resolved.product_id, validFile);
    expect(draft.measurement_basis).toBe("laid_flat");

    const confirmed = await client.confirmProductChart(resolved.product_id, {
      chart_kind: draft.chart_kind,
      unit: draft.unit,
      measurement_basis: draft.measurement_basis,
      source: "screenshot_ocr",
      rows: draft.rows,
    });
    expect(confirmed.chart_status).toBe("ready");

    // Delayed try-on stages -> ready -> style notes
    const job = await client.createTryOnJob({
      recommendation_id: recA.id,
      idempotency_key: "test-idem-delayed-1",
      fixture_id: "delayed",
    });
    expect(job.state).toBe("queued");
    expect((await client.getTryOnJob(job.job_id)).state).toBe("processing");
    expect((await client.getTryOnJob(job.job_id)).state).toBe("processing");
    const ready = await client.getTryOnJob(job.job_id);
    expect(ready.state).toBe("ready");
    const style = await client.getStyleFeedback({
      job_id: job.job_id,
      occasion: "studio",
      opt_in: true,
    });
    expect(style.color_harmony.length).toBeGreaterThan(10);

    // Expiry and provider failure fixtures
    const exp = await client.createTryOnJob({
      recommendation_id: recA.id,
      idempotency_key: "test-idem-exp-2",
      fixture_id: "expired",
    });
    await client.getTryOnJob(exp.job_id);
    expect((await client.getTryOnJob(exp.job_id)).state).toBe("expired");

    const fail = await client.createTryOnJob({
      recommendation_id: recA.id,
      idempotency_key: "test-idem-fail-3",
      fixture_id: "failed",
    });
    await client.getTryOnJob(fail.job_id);
    const failedState = await client.getTryOnJob(fail.job_id);
    expect(failedState.state).toBe("failed");
    expect(failedState.error?.code).toBe("TRYON_PROVIDER_UNAVAILABLE");
  });

  it("live mode surfaces backend errors visibly and never falls back to mock fixtures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Connection refused")));
    const client = createV1Client("live");
    await expect(client.getSampleProducts()).rejects.toBeInstanceOf(V1ApiError);
    await expect(client.getSampleProducts()).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });
  });

  it("live mode parses structured OpenAPI error envelope", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              authenticated: false,
              user: { id: "g1", email: null, display_name: "Guest", is_guest: true },
              csrf_token: "csrf-123",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              error: { code: "UNSAFE_URL", message: "Local URLs blocked.", field: "url" },
            }),
            { status: 422, headers: { "Content-Type": "application/json" } }
          )
        )
    );
    const client = createV1Client("live");
    await expect(client.resolveProduct("http://127.0.0.1/bad")).rejects.toMatchObject({
      code: "UNSAFE_URL",
      field: "url",
      status: 422,
    });
  });

  it("live mode uses same-origin relative /api/v1 paths with cookies and CSRF", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            authenticated: false,
            user: { id: "g1", email: null, display_name: "Guest", is_guest: true },
            csrf_token: "csrf-rel-1",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(recsFixture.happy_path), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    const client = createV1Client("live");
    const rec = await client.recommendSize({
      product_id: "sample-tee-a",
      measurements: { chest: 100 },
      unit: "cm",
      preference: "regular",
    });

    expect(rec.best_size?.size_label).toBe("M");
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/v1/session",
      expect.objectContaining({ method: "GET", credentials: "include" })
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/v1/recommendations",
      expect.objectContaining({ method: "POST", credentials: "include" })
    );
    const secondHeaders = fetchMock.mock.calls[1]?.[1]?.headers as Headers;
    expect(secondHeaders.get("X-CSRF-Token")).toBe("csrf-rel-1");
  });

  it("coalesces concurrent getSession calls into one request", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          authenticated: false,
          user: { id: "g1", email: null, display_name: "Guest", is_guest: true },
          csrf_token: "csrf-shared-1",
          ephemeral_storage: false,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);
    const client = createV1Client("live");
    const [s1, s2] = await Promise.all([client.getSession(), client.getSession()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(s1.csrf_token).toBe("csrf-shared-1");
    expect(s2.csrf_token).toBe("csrf-shared-1");
  });
});
