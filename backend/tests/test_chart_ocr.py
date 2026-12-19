import shutil
from io import BytesIO

import pytest
from app.providers.extractors import scan_chart
from PIL import Image, ImageDraw, ImageFont


@pytest.mark.skipif(not shutil.which("tesseract"), reason="Local Tesseract not installed")
def test_real_pixels() -> None:
    chart = Image.new("RGB", (780, 400), "white")
    draw = ImageDraw.Draw(chart)
    font = ImageFont.load_default(size=42)
    for y, line in enumerate(["Size    Chest (cm)", "XS      81", "XL      115"]):
        draw.text((50, 35 + y * 100), line, font=font, fill="black")
    content = BytesIO()
    chart.save(content, format="JPEG")
    parsed = scan_chart(content.getvalue(), "tshirt")
    assert [row["chest_min"] for row in parsed.rows] == [81, 115]
