import json
import shutil
import subprocess
from tempfile import TemporaryDirectory
from pathlib import Path
from PIL import Image, ImageChops, ImageOps, ImageStat, UnidentifiedImageError
import pytesseract
import pypdfium2 as pdfium
import zxingcpp
from .config import settings
from .parser import read_date, read_amount, read_currency_amount

Image.MAX_IMAGE_PIXELS = 25_000_000

def recognize(image, languages, psm):
    if settings.tesseract_cmd or shutil.which('tesseract'):
        if settings.tesseract_cmd:
            pytesseract.pytesseract.tesseract_cmd = settings.tesseract_cmd
        return pytesseract.image_to_string(image, lang=languages, config=f'--psm {psm}', timeout=60)
    with TemporaryDirectory(prefix='ocr-', dir=settings.upload_dir) as temp_dir:
        temp = Path(temp_dir) / 'slip.png'
        image.save(temp)
        script = Path(__file__).resolve().parents[2] / 'scripts' / 'ocr.mjs'
        result = subprocess.run(['node', str(script), str(temp), languages, str(psm)], capture_output=True, text=True, encoding='utf-8', timeout=90)
        if result.returncode:
            raise RuntimeError('OCR engine is unavailable. Install Tesseract with eng/tha languages or npm dependencies.')
        return json.loads(result.stdout)['text']

def prepare_image(image: Image.Image, *, min_rgb: bool) -> Image.Image:
    if min_rgb:
        # Taking min(R, G, B) keeps vivid coloured text (e.g. Dime! green amounts) dark while white paper stays bright.
        r, g, b = image.split()
        prepared = ImageChops.darker(ImageChops.darker(r, g), b)
        white_cutoff = 195
    else:
        prepared = ImageOps.grayscale(image)
        white_cutoff = 180
    # Dark or colourful app slips carry light text; invert so Tesseract sees dark on light.
    if ImageStat.Stat(prepared).mean[0] < 110:
        prepared = ImageOps.invert(prepared)
    prepared = prepared.point(lambda value: 255 if value > white_cutoff else value)
    return prepared.resize((prepared.width * 2, prepared.height * 2), Image.Resampling.LANCZOS)

def has_amount(text: str) -> bool:
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    return read_amount(lines) is not None or read_currency_amount(lines) is not None

def read_receipt(path: Path, is_pdf: bool):
    images = []
    try:
        if is_pdf:
            document = pdfium.PdfDocument(str(path))
            try:
                if len(document) != 1:
                    raise ValueError('Upload one bank slip at a time. PDFs must contain exactly one page.')
                for page in document:
                    try:
                        width, height = page.get_size()
                        if width * height * 4 > 25_000_000:
                            raise ValueError('PDF page dimensions are too large.')
                        images.append(page.render(scale=2).to_pil().copy())
                    finally:
                        page.close()
            finally:
                document.close()
        else:
            with Image.open(path) as image:
                if image.width * image.height > 25_000_000:
                    raise ValueError('Image dimensions are too large. Use an image under 25 megapixels.')
                if image.format not in {'JPEG', 'PNG'}:
                    raise ValueError('Please upload a valid JPG, PNG or PDF.')
                images.append(ImageOps.exif_transpose(image).convert('RGB'))
        texts, qr_payloads = [], []
        languages = '+'.join(sorted(settings.ocr_languages.split('+'), key=lambda lang: lang != 'tha'))
        for image in images:
            qr_payloads.extend(code.text for code in zxingcpp.read_barcodes(image, formats=zxingcpp.BarcodeFormat.QRCode))
            image.thumbnail((1600, 1800))
            prepared_color = prepare_image(image, min_rgb=True)
            prepared_gray = None
            try:
                # Pass 1: min-RGB + block mode (PSM 6) preserves horizontal rows (SCB) and vivid coloured amounts (Dime!).
                text = recognize(prepared_color, languages, 6)
                got_date = bool(read_date(text))
                got_amount = has_amount(text)

                if not got_date or not got_amount:
                    # Pass 2: standard luminance grayscale + sparse mode (PSM 11) handles tinted sky/pastel backgrounds (MAKE, K PLUS).
                    prepared_gray = prepare_image(image, min_rgb=False)
                    sparse_text = recognize(prepared_gray, languages, 11)
                    if not got_amount and has_amount(sparse_text):
                        text += '\n' + sparse_text
                        got_amount = True
                        got_date = got_date or bool(read_date(text))
                    elif not got_date and read_date(sparse_text):
                        # Append only date-bearing lines so Pass 2 cannot introduce a conflicting amount.
                        date_lines = [ln for ln in sparse_text.splitlines() if read_date(ln)]
                        if date_lines:
                            text += '\n' + '\n'.join(date_lines)
                            got_date = True

                if not got_date:
                    # Pass 3: focused header crop (covers top dates on K PLUS, MAKE, and SCB) avoiding artwork/watermarks.
                    src = prepared_gray or prepare_image(image, min_rgb=False)
                    prepared_gray = src
                    with src.crop((0, int(src.height * 0.05), src.width, int(src.height * 0.38))) as header:
                        header_text = recognize(header, languages, 6)
                    if read_date(header_text):
                        text += '\n' + header_text

                if not got_amount:
                    # Pass 4: grayscale block mode as final rescue if both min-RGB and sparse missed the amount.
                    src = prepared_gray or prepare_image(image, min_rgb=False)
                    prepared_gray = src
                    gray_block = recognize(src, languages, 6)
                    if has_amount(gray_block):
                        text += '\n' + gray_block

                texts.append(text)
            finally:
                prepared_color.close()
                if prepared_gray is not None:
                    prepared_gray.close()
        return {'text': '\n'.join(texts), 'qr_payloads': qr_payloads}
    except (UnidentifiedImageError, pdfium.PdfiumError, Image.DecompressionBombError) as error:
        raise ValueError('This file could not be read. Upload a valid JPG, PNG or PDF.') from error
    finally:
        for image in images:
            image.close()
