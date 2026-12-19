# Prepara las fotos: orientación, retoque suave y fondos desenfocados.
from pathlib import Path
from PIL import Image, ImageOps, ImageEnhance, ImageFilter
here = Path(__file__).parent
# brillo extra por foto (la de uñas negras está más oscura)
boost = {"05-french-negra-blooming": 1.14}
for src in sorted((here / "originales").glob("[0-9]*.jpg")):
    im = ImageOps.exif_transpose(Image.open(src)).convert("RGB")
    im.thumbnail((1400, 1400), Image.LANCZOS)
    im = ImageEnhance.Brightness(im).enhance(boost.get(src.stem, 1.04))
    im = ImageEnhance.Contrast(im).enhance(1.06)
    im = ImageEnhance.Color(im).enhance(1.06)
    im = ImageEnhance.Sharpness(im).enhance(1.25)
    im.save(here / "assets" / f"{src.stem}.jpg", quality=93)
    bg = ImageOps.fit(im, (540, 960), Image.LANCZOS).filter(ImageFilter.GaussianBlur(22))
    bg = bg.resize((1080, 1920), Image.LANCZOS)
    bg.save(here / "assets" / f"{src.stem}-bg.jpg", quality=88)
    print(src.stem, im.size)
