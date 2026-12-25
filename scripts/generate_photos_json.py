
import json
import hashlib
import re

from pathlib import Path
from datetime import datetime
from urllib.parse import quote
from PIL import Image


# ========================================
# PROJECT PATHS
# ========================================

PROJECT_ROOT = Path(__file__).resolve().parent.parent
PUBLIC_DIR = PROJECT_ROOT / "web" / "public"
PHOTOS_DIR = PUBLIC_DIR / "photos"
OUTPUT_FILE = PUBLIC_DIR / "photos.json"


# ========================================
# SUPPORTED IMAGE FORMATS
# ========================================

SUPPORTED_EXTENSIONS = {
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
}


# ========================================
# TRIP NAMES
# ========================================

TRIP_NAMES = {
    "amsterdam2025": "Amsterdam 2025",
    "chicago": "Chicago",
    "colorado": "Colorado",
    "edinburgh2025": "Edinburgh 2025",
    "england2025": "England 2025",
    "florida2025": "Florida 2025",
    "india2026": "India 2026",
    "japan2026": "Japan 2026",
    "lucasWedding": "Lucas' Wedding",
    "madeira2025": "Madeira 2025",
    "madisonMarathon2025": "Madison Marathon 2025",
    "maryland2026": "Maryland 2026",
    "marylandThanksgiving2025": "Maryland Thanksgiving 2025",
    "mexicoCity2024": "Mexico City 2024",
    "newyorkcity2026": "New York City 2026",
    "oahu2026": "Oahu 2026",
    "oaxaca2026": "Oaxaca 2026",
    "paris2025": "Paris 2025",
    "peru2026": "Peru 2026",
    "pnw2026": "Pacific Northwest 2026",
    "sandiego2026": "San Diego 2026",
    "sanfrancisco2025": "San Francisco 2025",
    "toronto2025": "Toronto 2025",
    "turkey2026": "Turkey 2026",
}


# ========================================
# DEFAULT LOCATIONS
# ========================================

LOCATIONS = {
    "amsterdam2025": "Amsterdam, Netherlands",
    "chicago": "Chicago, Illinois",
    "colorado": "Colorado, USA",
    "edinburgh2025": "Edinburgh, Scotland",
    "england2025": "England, United Kingdom",
    "florida2025": "Florida, USA",
    "india2026": "India",
    "japan2026": "Japan",
    "lucasWedding": "Unknown Location",
    "madeira2025": "Madeira, Portugal",
    "madisonMarathon2025": "Madison, Wisconsin",
    "maryland2026": "Maryland, USA",
    "marylandThanksgiving2025": "Maryland, USA",
    "mexicoCity2024": "Mexico City, Mexico",
    "newyorkcity2026": "New York City, New York",
    "oahu2026": "Oahu, Hawaii",
    "oaxaca2026": "Oaxaca, Mexico",
    "paris2025": "Paris, France",
    "peru2026": "Peru",
    "pnw2026": "Pacific Northwest, USA",
    "sandiego2026": "San Diego, California",
    "sanfrancisco2025": "San Francisco, California",
    "toronto2025": "Toronto, Canada",
    "turkey2026": "Turkey",
}


# ========================================
# AUTOMATIC TRIP NAME FORMATTING
# ========================================

def format_trip_name(folder_name):
    """
    Generate a readable trip name for new folders
    that are not included in TRIP_NAMES.
    """

    if folder_name in TRIP_NAMES:
        return TRIP_NAMES[folder_name]

    name = folder_name.replace("_", " ").replace("-", " ")

    # Separate camelCase words
    name = re.sub(
        r"([a-z])([A-Z])",
        r"\1 \2",
        name
    )

    # Separate year from trip name
    name = re.sub(
        r"(?<=[A-Za-z])(?=\d{4}$)",
        " ",
        name
    )

    return name.title()


# ========================================
# EXTRACT EXIF CAPTURE DATE
# ========================================

def get_date_taken(image_path):
    """
    Extract the photograph's original capture date
    from its EXIF metadata.
    """

    try:
        with Image.open(image_path) as image:

            exif = image.getexif()
            exif_ifd = exif.get_ifd(34665)

            date_candidates = [
                exif_ifd.get(36867),
                exif_ifd.get(36868),
                exif.get(36867),
                exif.get(36868),
                exif.get(306),
            ]

            for date in date_candidates:

                if not date:
                    continue

                try:
                    if isinstance(date, bytes):
                        date = date.decode(
                            "utf-8",
                            errors="ignore"
                        )

                    date = date.strip().strip("\x00")

                    return datetime.strptime(
                        date,
                        "%Y:%m:%d %H:%M:%S"
                    ).strftime("%Y-%m-%d")

                except (ValueError, AttributeError):
                    continue

    except Exception as error:
        print(
            f"Could not read EXIF: "
            f"{image_path.name}: {error}"
        )

    return None


# ========================================
# GENERATE UNIQUE PHOTO ID
# ========================================

def generate_id(image_path):
    """
    Generate a stable ID based on the relative
    photograph path.
    """

    relative_path = image_path.relative_to(
        PHOTOS_DIR
    ).as_posix()

    return hashlib.sha256(
        relative_path.encode("utf-8")
    ).hexdigest()[:16]


# ========================================
# LOAD EXISTING METADATA
# ========================================

def load_existing_metadata():
    """
    Preserve manually edited locations, dates,
    trip names, and IDs from previous runs.
    """

    if not OUTPUT_FILE.exists():
        return {}

    with open(
        OUTPUT_FILE,
        "r",
        encoding="utf-8"
    ) as file:

        existing_photos = json.load(file)

    return {
        photo["image"]: photo
        for photo in existing_photos
    }


# ========================================
# GENERATE PHOTOS.JSON
# ========================================

def generate_photos_json():

    if not PHOTOS_DIR.exists():
        raise FileNotFoundError(
            f"Photo directory not found: {PHOTOS_DIR}"
        )

    existing_metadata = load_existing_metadata()

    photos = []
    missing_dates = []

    print("\nProcessing photographs...\n")

    for trip_folder in sorted(PHOTOS_DIR.iterdir()):

        if not trip_folder.is_dir():
            continue

        if trip_folder.name.startswith("."):
            continue

        folder_name = trip_folder.name

        trip_name = format_trip_name(folder_name)

        default_location = LOCATIONS.get(
            folder_name,
            "Unknown Location"
        )

        trip_count = 0

        for image_path in sorted(
            trip_folder.rglob("*")
        ):

            if not image_path.is_file():
                continue

            if image_path.name.startswith("."):
                continue

            if image_path.suffix.lower() not in SUPPORTED_EXTENSIONS:
                continue

            relative_path = image_path.relative_to(
                PUBLIC_DIR
            )

            image_url = "/" + quote(
                relative_path.as_posix()
            )

            existing = existing_metadata.get(
                image_url,
                {}
            )

            # Preserve manually edited dates
            date_taken = (
                existing.get("date")
                or get_date_taken(image_path)
            )

            if not date_taken:
                missing_dates.append(image_url)

            photo = {
                "id": existing.get(
                    "id",
                    generate_id(image_path)
                ),

                "trip": existing.get(
                    "trip",
                    trip_name
                ),

                "location": existing.get(
                    "location",
                    default_location
                ),

                "date": date_taken or "",

                "image": image_url,
            }

            photos.append(photo)

            trip_count += 1

        print(
            f"{trip_name}: "
            f"{trip_count} photographs"
        )

    # Sort photographs chronologically within each trip
    photos.sort(
        key=lambda photo: (
            photo["trip"],
            photo["date"] or "9999-12-31",
            photo["image"]
        )
    )

    # Write to a temporary file first
    temporary_file = OUTPUT_FILE.with_suffix(".json.tmp")

    with open(
        temporary_file,
        "w",
        encoding="utf-8"
    ) as file:

        json.dump(
            photos,
            file,
            indent=2,
            ensure_ascii=False
        )

        file.write("\n")

    temporary_file.replace(OUTPUT_FILE)

    # ========================================
    # PRINT SUMMARY
    # ========================================

    print("\n" + "=" * 55)

    print(f"Total photographs: {len(photos)}")

    print(
        f"Total trips: "
        f"{len(set(p['trip'] for p in photos))}"
    )

    print(
        f"Photographs missing dates: "
        f"{len(missing_dates)}"
    )

    print(f"JSON saved to: {OUTPUT_FILE}")

    print("=" * 55)

    if missing_dates:

        print(
            "\nPhotographs requiring "
            "manual date entry:\n"
        )

        for path in missing_dates:
            print(f"  {path}")


# ========================================
# RUN SCRIPT
# ========================================

if __name__ == "__main__":
    generate_photos_json()
