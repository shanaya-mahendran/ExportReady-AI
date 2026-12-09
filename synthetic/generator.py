"""
Synthetic Export Pack Generator for ExportReady AI.
Generates 15 Ceylon Tea export packs (Commercial Invoice, Packing List, Bill of Lading)
with ground-truth JSON, 3 visual layouts per document type, 10 planted error types,
and scan noise image-only PDFs for 4 packs.
"""

import io
import json
import os
import random
import shutil
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from faker import Faker
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

SEED = 42
OUT_DIR = Path(__file__).parent / "out"

EXPORTERS = [
    "Lanka Heritage Teas (Pvt) Ltd, 42 Vauxhall Street, Colombo 02, Sri Lanka",
    "Serendib Leaf Exports (Pvt) Ltd, 18 Ward Place, Colombo 07, Sri Lanka",
    "Highland Estate Teas (Pvt) Ltd, 75 Peradeniya Road, Kandy, Sri Lanka",
    "Ceylon Golden Tip (Pvt) Ltd, 112 Galle Road, Colombo 03, Sri Lanka",
]

PORTS_OF_DISCHARGE = [
    ("Rotterdam", "Netherlands"),
    ("Hamburg", "Germany"),
    ("Felixstowe", "United Kingdom"),
    ("Jebel Ali", "UAE"),
    ("Melbourne", "Australia"),
    ("New York", "USA"),
]

TEA_ITEMS = [
    ("Ceylon Black Tea BOPF Grade (Tea-Cat-A)", 4.80),
    ("Ceylon Green Tea Young Hyson (Tea-Cat-B)", 6.20),
    ("Ceylon Earl Grey Loose Leaf (Tea-Cat-C)", 5.50),
    ("Ceylon Cinnamon Spiced Tea (Tea-Cat-D)", 5.90),
    ("Ceylon Silver Tips White Tea (Tea-Cat-E)", 18.50),
]

INCOTERMS = ["FOB", "CIF", "CFR", "EXW"]
CURRENCIES = ["USD", "EUR", "GBP"]

ERROR_TYPES = [
    "package_count_mismatch",
    "net_weight_mismatch",
    "gross_less_than_net",
    "invoice_number_typo",
    "currency_mismatch",
    "total_not_sum_of_lines",
    "buyer_legal_suffix_difference",
    "ship_date_before_invoice_date",
    "quantity_unit_conflict",
    "missing_document",
]


def generate_pack_data(pack_idx: int, fake: Faker, rng: random.Random) -> dict[str, Any]:
    pack_id = f"PACK-{pack_idx:03d}"
    inv_num = f"SL-EXP-2026-{1000 + pack_idx}"
    exporter = rng.choice(EXPORTERS)
    port_city, port_country = rng.choice(PORTS_OF_DISCHARGE)
    buyer_base = fake.company().replace(",", "")
    buyer_suffix = rng.choice(["Ltd", "LLC", "GmbH", "Inc", "Pty Ltd"])
    buyer_name = f"{buyer_base} {buyer_suffix}"

    inv_date = date(2026, 10, 1) + timedelta(days=rng.randint(0, 45))
    ship_date = inv_date + timedelta(days=rng.randint(2, 10))

    num_lines = rng.randint(2, 4)
    chosen_teas = rng.sample(TEA_ITEMS, num_lines)
    line_items = []
    total_qty = 0
    total_val = 0.0

    for desc, base_price in chosen_teas:
        qty = rng.randint(200, 1200)
        unit_price = round(base_price * rng.uniform(0.9, 1.15), 2)
        line_total = round(qty * unit_price, 2)
        line_items.append(
            {
                "description": desc,
                "quantity": qty,
                "unit": "kg",
                "unit_price": unit_price,
                "line_total": line_total,
            }
        )
        total_qty += qty
        total_val = round(total_val + line_total, 2)

    package_count = max(10, round(total_qty / 25))
    net_weight_kg = float(total_qty)
    gross_weight_kg = round(net_weight_kg + package_count * 1.5, 2)

    return {
        "pack_id": pack_id,
        "invoice_number": inv_num,
        "buyer_name": buyer_name,
        "buyer_address": f"{fake.street_address()}, {port_city}, {port_country}",
        "exporter_name": exporter.split(",")[0],
        "exporter_address": exporter,
        "product_description": "Ceylon Tea Assortment (Bulk & Loose Leaf)",
        "quantity": total_qty,
        "quantity_unit": "kg",
        "package_count": package_count,
        "net_weight_kg": net_weight_kg,
        "gross_weight_kg": gross_weight_kg,
        "currency": rng.choice(CURRENCIES),
        "total_value": total_val,
        "line_items": line_items,
        "invoice_date": inv_date.isoformat(),
        "ship_date": ship_date.isoformat(),
        "incoterm": rng.choice(INCOTERMS),
        "transport_mode": "Sea Freight",
        "port_of_loading": "Colombo, Sri Lanka",
        "port_of_discharge": f"{port_city}, {port_country}",
        "planted_errors": [],
    }


def apply_error_to_doc(
    doc_data: dict[str, Any], error_type: str, doc_type: str, rng: random.Random
) -> dict[str, Any]:
    """Return a modified copy of doc_data with the specified planted error."""
    d = json.loads(json.dumps(doc_data))
    if error_type == "package_count_mismatch":
        d["package_count"] = d["package_count"] + rng.choice([3, 5, -2])
    elif error_type == "net_weight_mismatch":
        d["net_weight_kg"] = round(d["net_weight_kg"] * 1.12, 2)
    elif error_type == "gross_less_than_net":
        d["gross_weight_kg"] = round(d["net_weight_kg"] - 15.0, 2)
    elif error_type == "invoice_number_typo":
        d["invoice_number"] = d["invoice_number"].replace("2026-", "2026-9")
    elif error_type == "currency_mismatch":
        other = [c for c in CURRENCIES if c != d["currency"]]
        d["currency"] = rng.choice(other)
    elif error_type == "total_not_sum_of_lines":
        d["total_value"] = round(d["total_value"] + 250.00, 2)
    elif error_type == "buyer_legal_suffix_difference":
        d["buyer_name"] = d["buyer_name"].rsplit(" ", 1)[0] + " Trading Co."
    elif error_type == "ship_date_before_invoice_date":
        inv_d = date.fromisoformat(d["invoice_date"])
        d["ship_date"] = (inv_d - timedelta(days=4)).isoformat()
    elif error_type == "quantity_unit_conflict":
        d["quantity_unit"] = "lb"
        for item in d["line_items"]:
            item["unit"] = "lb"
    return d


def _draw_header(c: canvas.Canvas, title: str, layout: int, width: float, height: float) -> float:
    if layout == 0:
        c.setFillColor(colors.HexColor("#1E3A5F"))
        c.rect(0, height - 30 * mm, width, 30 * mm, fill=1, stroke=0)
        c.setFillColor(colors.white)
        c.setFont("Helvetica-Bold", 18)
        c.drawString(20 * mm, height - 18 * mm, title)
        c.setFillColor(colors.black)
        return height - 40 * mm
    elif layout == 1:
        c.setFont("Helvetica-Bold", 20)
        c.setFillColor(colors.HexColor("#111827"))
        c.drawString(20 * mm, height - 22 * mm, title)
        c.setStrokeColor(colors.HexColor("#9CA3AF"))
        c.setLineWidth(1.5)
        c.line(20 * mm, height - 26 * mm, width - 20 * mm, height - 26 * mm)
        c.setFillColor(colors.black)
        return height - 35 * mm
    else:
        c.setFont("Courier-Bold", 16)
        c.drawCentredString(width / 2, height - 20 * mm, f"*** {title.upper()} ***")
        c.setLineWidth(0.8)
        c.rect(15 * mm, 15 * mm, width - 30 * mm, height - 30 * mm, fill=0, stroke=1)
        return height - 32 * mm


def render_pdf(doc_type: str, data: dict[str, Any], layout: int, out_path: Path) -> None:
    c = canvas.Canvas(str(out_path), pagesize=A4, invariant=1)
    width, height = A4
    titles = {
        "commercial_invoice": "Commercial Invoice",
        "packing_list": "Packing List",
        "bill_of_lading": "Bill of Lading",
    }
    y = _draw_header(c, titles[doc_type], layout, width, height)
    font = "Courier" if layout == 2 else "Helvetica"
    bold = "Courier-Bold" if layout == 2 else "Helvetica-Bold"

    c.setFont(bold, 10)
    c.drawString(20 * mm, y, f"Exporter: {data['exporter_address']}")
    y -= 6 * mm
    c.drawString(20 * mm, y, f"Buyer / Consignee: {data['buyer_name']}")
    y -= 5 * mm
    c.setFont(font, 9)
    c.drawString(20 * mm, y, f"Address: {data['buyer_address']}")
    y -= 10 * mm

    meta_left = [
        f"Invoice No: {data['invoice_number']}",
        f"Invoice Date: {data['invoice_date']}",
        f"Incoterm: {data['incoterm']}",
    ]
    meta_right = [
        f"Ship Date: {data['ship_date']}",
        f"Port of Loading: {data['port_of_loading']}",
        f"Port of Discharge: {data['port_of_discharge']}",
    ]
    for left, right in zip(meta_left, meta_right):
        c.drawString(20 * mm, y, left)
        c.drawString(110 * mm, y, right)
        y -= 6 * mm

    y -= 6 * mm
    c.setFont(bold, 10)
    if doc_type == "commercial_invoice":
        c.drawString(20 * mm, y, "Description")
        c.drawString(105 * mm, y, "Qty")
        c.drawString(130 * mm, y, "Unit Price")
        c.drawString(160 * mm, y, f"Total ({data['currency']})")
        y -= 4 * mm
        c.line(20 * mm, y, 190 * mm, y)
        y -= 6 * mm
        c.setFont(font, 9)
        for item in data["line_items"]:
            c.drawString(20 * mm, y, item["description"][:42])
            c.drawString(105 * mm, y, f"{item['quantity']} {item['unit']}")
            c.drawString(130 * mm, y, f"{item['unit_price']:.2f}")
            c.drawString(160 * mm, y, f"{item['line_total']:.2f}")
            y -= 6 * mm
        y -= 4 * mm
        c.setFont(bold, 11)
        c.drawString(125 * mm, y, f"TOTAL: {data['currency']} {data['total_value']:.2f}")
    elif doc_type == "packing_list":
        c.drawString(20 * mm, y, "Description")
        c.drawString(115 * mm, y, "Quantity")
        c.drawString(150 * mm, y, "Packages")
        y -= 4 * mm
        c.line(20 * mm, y, 190 * mm, y)
        y -= 6 * mm
        c.setFont(font, 9)
        for item in data["line_items"]:
            c.drawString(20 * mm, y, item["description"][:45])
            c.drawString(115 * mm, y, f"{item['quantity']} {item['unit']}")
            y -= 6 * mm
        y -= 6 * mm
        c.setFont(bold, 10)
        c.drawString(20 * mm, y, f"Total Packages: {data['package_count']} cartons")
        y -= 6 * mm
        c.drawString(20 * mm, y, f"Net Weight: {data['net_weight_kg']} kg")
        y -= 6 * mm
        c.drawString(20 * mm, y, f"Gross Weight: {data['gross_weight_kg']} kg")
    else:  # bill_of_lading
        c.drawString(20 * mm, y, f"Transport Mode: {data['transport_mode']}")
        y -= 6 * mm
        c.drawString(20 * mm, y, f"Cargo: {data['product_description']}")
        y -= 6 * mm
        c.drawString(20 * mm, y, f"Packages: {data['package_count']} cartons")
        y -= 6 * mm
        c.drawString(20 * mm, y, f"Gross Weight: {data['gross_weight_kg']} kg")
        y -= 6 * mm
        c.drawString(20 * mm, y, f"Net Weight: {data['net_weight_kg']} kg")
        y -= 6 * mm
        c.drawString(20 * mm, y, f"Reference Invoice: {data['invoice_number']}")

    c.showPage()
    c.save()


def render_scanned_image_pdf(
    doc_type: str, data: dict[str, Any], out_path: Path, rng: random.Random
) -> None:
    """Render document to a Pillow image with scan noise (grey bg, rotation, blur) and save as image-only PDF."""
    w, h = 1240, 1754  # ~150 DPI A4
    bg_val = rng.randint(225, 238)
    img = Image.new("RGB", (w, h), (bg_val, bg_val, bg_val))
    draw = ImageDraw.Draw(img)

    try:
        font_lg = ImageFont.truetype("arial.ttf", 34)
        font_md = ImageFont.truetype("arial.ttf", 22)
    except OSError:
        font_lg = ImageFont.load_default()
        font_md = ImageFont.load_default()

    titles = {
        "commercial_invoice": "COMMERCIAL INVOICE",
        "packing_list": "PACKING LIST",
        "bill_of_lading": "BILL OF LADING",
    }
    draw.text((80, 80), titles[doc_type], fill=(20, 20, 20), font=font_lg)
    lines = [
        f"Exporter: {data['exporter_address']}",
        f"Buyer: {data['buyer_name']} - {data['buyer_address']}",
        f"Invoice No: {data['invoice_number']}   Date: {data['invoice_date']}",
        f"Ship Date: {data['ship_date']}   Incoterm: {data['incoterm']}",
        f"Ports: {data['port_of_loading']} -> {data['port_of_discharge']}",
        f"Packages: {data['package_count']} cartons",
        f"Net Weight: {data['net_weight_kg']} kg   Gross Weight: {data['gross_weight_kg']} kg",
        f"Total Value: {data['currency']} {data['total_value']:.2f}",
    ]
    y = 170
    for line in lines:
        draw.text((80, y), line, fill=(30, 30, 30), font=font_md)
        y += 45

    # Add slight rotation and blur to simulate a real scan
    angle = rng.uniform(-1.8, 1.8)
    img = img.rotate(angle, fillcolor=(bg_val, bg_val, bg_val))
    img = img.filter(ImageFilter.GaussianBlur(radius=0.8))

    jpeg_buffer = io.BytesIO()
    img.save(jpeg_buffer, "JPEG", quality=92, optimize=True)
    jpeg_buffer.seek(0)

    c = canvas.Canvas(str(out_path), pagesize=A4, invariant=1)
    c.drawImage(ImageReader(jpeg_buffer), 0, 0, width=A4[0], height=A4[1], mask=None)
    c.showPage()
    c.save()


def main() -> None:
    rng = random.Random(SEED)
    fake = Faker()
    Faker.seed(SEED)

    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    manifest: dict[str, Any] = {"seed": SEED, "category": "Ceylon Tea", "packs": []}

    # 5 clean packs (1..5), 10 error packs (6..15) covering all 10 error types
    error_assignments: dict[int, list[str]] = {i: [] for i in range(1, 16)}
    for idx, err in enumerate(ERROR_TYPES, start=6):
        error_assignments[idx].append(err)
    # Add a second error to 3 packs so we have 1 or 2 planted errors
    error_assignments[6].append("currency_mismatch")
    error_assignments[8].append("buyer_legal_suffix_difference")
    error_assignments[11].append("package_count_mismatch")

    scan_packs = {2, 7, 10, 14}  # 4 packs with scan noise image-only PDF

    for pack_idx in range(1, 16):
        gt = generate_pack_data(pack_idx, fake, rng)
        pack_dir = OUT_DIR / gt["pack_id"]
        pack_dir.mkdir(parents=True, exist_ok=True)

        errors = error_assignments[pack_idx]
        doc_types = ["commercial_invoice", "packing_list", "bill_of_lading"]
        missing_doc = "packing_list" if "missing_document" in errors else None

        doc_payloads = {dt: gt for dt in doc_types}
        for err in errors:
            if err == "missing_document":
                gt["planted_errors"].append({"type": err, "document": missing_doc})
            else:
                target_doc = "packing_list" if err in ("package_count_mismatch", "net_weight_mismatch", "gross_less_than_net") else "bill_of_lading"
                if err in ("total_not_sum_of_lines", "currency_mismatch"):
                    target_doc = "commercial_invoice"
                doc_payloads[target_doc] = apply_error_to_doc(doc_payloads[target_doc], err, target_doc, rng)
                gt["planted_errors"].append({"type": err, "document": target_doc})

        with open(pack_dir / "ground_truth.json", "w", encoding="utf-8") as f:
            json.dump(gt, f, indent=2)

        files_created = ["ground_truth.json"]
        scan_file = None
        for dt in doc_types:
            if dt == missing_doc:
                continue
            pdf_name = f"{dt}.pdf"
            pdf_path = pack_dir / pdf_name
            layout = rng.randint(0, 2)
            if pack_idx in scan_packs and dt == "commercial_invoice":
                render_scanned_image_pdf(dt, doc_payloads[dt], pdf_path, rng)
                scan_file = pdf_name
            else:
                render_pdf(dt, doc_payloads[dt], layout, pdf_path)
            files_created.append(pdf_name)

        manifest["packs"].append(
            {
                "pack_id": gt["pack_id"],
                "files": files_created,
                "planted_errors": gt["planted_errors"],
                "scan_noise_file": scan_file,
            }
        )

    with open(OUT_DIR / "manifest.json", "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    print(f"Generated {len(manifest['packs'])} packs in {OUT_DIR}")


if __name__ == "__main__":
    main()
