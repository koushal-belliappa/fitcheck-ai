# Model & Dependency Licenses

This document tracks external models and adapters used by FitCheck AI, especially virtual try-on and OCR/vision providers.

| Component / Model | Provider Adapter | License | Commercial Use Allowed? | Notes |
| --- | --- | --- | --- | --- |
| Offline Mock Try-On | `MockTryOnProvider` | Project MIT / Internal | Yes | Phase 0/4 offline stub; no external model weights |
| Open-source VTON stub (IDM-VTON / CatVTON / OOTDiffusion) | Planned (Phase 4/5) | Mixed — **check per model** | **Flagged: many VTON weights are non-commercial (CC BY-NC / research-only)** | Must verify weights license before any commercial deployment |
| Hosted Try-On API | Planned (Phase 5) | Commercial API Terms | Yes (per provider plan) | Must verify zero-training retention terms before enabling |

*(Phase 0 baseline; updated in Phases 4 and 5 when try-on adapters are implemented.)*
