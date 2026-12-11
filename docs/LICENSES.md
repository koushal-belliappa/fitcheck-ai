# Model & Dependency Licenses

This document tracks external models, image/pose validators, and try-on adapters used by FitCheck AI.

| Component / Model | Provider Adapter | License | Commercial Use Allowed? | Retention & Terms Notes |
| --- | --- | --- | --- | --- |
| Offline Sample Fixture | `MockTryOnProvider` (`TRYON_PROVIDER=mock`) | Project MIT / Internal | Yes | Offline sample before/after SVG pairs; never accepts personal photos |
| **FASHN AI Virtual Try-On v1.6** (`tryon-v1.6`) | `FashnTryOnAdapter` (`TRYON_PROVIDER=fashn`) | Commercial API Terms | Yes (per active plan key) | App sends base64 person image (`return_base64=true`); FASHN wipes temporary base64 inputs on completion (max 1 day) and clears base64 outputs within 60 minutes, with no model training |
| MediaPipe Pose | Optional (`POSE_VALIDATOR_PROVIDER=mediapipe`) | Apache-2.0 | Yes | Local pose detection; disabled gracefully if wheel not installed |
| Open-source VTON weights (IDM-VTON / CatVTON / OOTDiffusion) | Not bundled | Mixed (**CC BY-NC / research-only on several weights**) | **Flagged: check per weight license** | Kept outside repo to avoid accidental non-commercial distribution |
