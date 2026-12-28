"""Publish one append-only UTC batch. Run from the repository root."""
import argparse
import io
import json
import random
import re
import time
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.parse import quote, urlencode, urlparse
from urllib.request import Request, build_opener, HTTPRedirectHandler

from PIL import Image, ImageOps

PUBLIC = Path("public")
CATALOG = PUBLIC / "daily.json"
BASE = "https://raw.githubusercontent.com/UbuntuBudgie/budgie-wallpapers/59addcde4b70d37cfd0460a50c9b9cd9dda6952a/"
TOPICS = {
    "Nature": ["mountain", "forest", "valley", "canyon"],
    "Animals": ["butterfly", "parrot", "fox", "panda", "owl"],
    "Travel": ["castle", "pagoda", "windmill", "lighthouse"],
    "Food": ["strawberry", "citrus", "cupcake", "berry"],
    "Flowers": ["tulip", "sunflower", "orchid", "dahlia"],
    "Water": ["waterfall", "lake", "reef", "lagoon"],
    "Art": ["landscape", "bouquet", "garden"],
    "Colors": ["rainbow", "balloons", "mosaic"],
    "Objects": ["bicycle", "teapot", "guitar", "lantern"],
}
HOSTS = {"api.openverse.org", "commons.wikimedia.org", "upload.wikimedia.org",
         "collectionapi.metmuseum.org", "images.metmuseum.org", "raw.githubusercontent.com",
         "live.staticflickr.com", "images.pexels.com", "cdn.pixabay.com"}
BLOCK = re.compile(r"adult|nude|naked|sex|porn|erotic|blood|gore|corpse|dead|kill|weapon|gun|warfare|injur|hunting|explicit|nsfw|genital|breast|violence|portrait|people|woman|girl|boy|child|generated|midjourney|stable diffusion", re.I)
Image.MAX_IMAGE_PIXELS = 32_000_000


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


client = build_opener(NoRedirect)


def get(url):
    parts = urlparse(url)
    if parts.scheme != "https" or parts.netloc not in HOSTS:
        raise ValueError("Unapproved media host")
    req = Request(url, headers={"User-Agent": "JiggyLibrary/1.0 (https://github.com/Truella/Jiggy)"})
    with client.open(req, timeout=10) as res:
        data = res.read(18_000_001)
    if len(data) > 18_000_000:
        raise ValueError("Large response")
    return data


def api(url, **params):
    return json.loads(get(url + "?" + urlencode(params)))


last_search = {}


def candidates(source, term, rng):
    # Space searches across the batch to respect anonymous provider limits.
    interval = {"Openverse": 22, "Commons": 12, "Met": 1}[source]
    if source in last_search:
        time.sleep(max(0, last_search[source] + interval - time.monotonic()))
    last_search[source] = time.monotonic()
    if source == "Met":
        base = "https://collectionapi.metmuseum.org/public/collection/v1/"
        ids = api(base+"search", q=term, hasImages="true", title="true").get("objectIDs") or []
        for oid in rng.sample(ids, min(5, len(ids))):
            if not isinstance(oid, int):
                continue
            obj = json.loads(get(base+"objects/"+str(oid)))
            if obj.get("isPublicDomain") and obj.get("primaryImage"):
                yield obj["title"], obj.get("artistDisplayName"), obj["primaryImage"], "https://www.metmuseum.org/art/collection/search/"+str(oid), "CC0"
    elif source == "Commons":
        pages = api("https://commons.wikimedia.org/w/api.php", action="query", format="json",
                    generator="search", gsrsearch=f'intitle:{term}',
                    gsrnamespace=6, gsrlimit=50, gsroffset=rng.randrange(4)*50,
                    prop="imageinfo", iiprop="url|extmetadata", iiextmetadatafilter="Artist|LicenseShortName|Restrictions|Credit|Attribution")
        matches = list(pages.get("query", {}).get("pages", {}).values())
        if not matches:
            print("::notice::Commons empty result", pages.get("error", {}).get("code", "no matches"))
        rng.shuffle(matches)
        for page in matches:
            info = page["imageinfo"][0]
            meta = info["extmetadata"]
            lic = meta.get("LicenseShortName", {}).get("value")
            if lic in ("CC0", "CC0 1.0", "CC BY-SA 4.0") and not meta.get("Restrictions", {}).get("value"):
                name = page["title"][5:].rsplit(".", 1)[0]
                author = re.sub("<[^>]+>", "", meta.get("Artist", {}).get("value", ""))
                if lic == "CC BY-SA 4.0" and (not author.strip() or len(author)>80 or meta.get("Attribution", {}).get("value")):
                    continue
                license_id = "CC-BY-SA-4.0" if lic == "CC BY-SA 4.0" else "CC0"
                yield name, author, info["url"], "https://commons.wikimedia.org/?curid="+str(page["pageid"]), license_id
    else:
        results = api("https://api.openverse.org/v1/images/", q=term, license="cc0",
                      mature="false", source="flickr", page_size=20, page=1)
        rng.shuffle(results["results"])
        for item in results["results"]:
            if item.get("license") == "cc0" and item.get("mature") is False:
                # Older Flickr entries use farm hosts and small renditions.
                path = urlparse(item["url"])
                match = re.fullmatch(r"/(\d+)/(\d+_[a-fA-F0-9]+)(?:_[a-z])?\.jpg", path.path)
                if not match or not re.fullmatch(r"(?:farm\d+|live)\.staticflickr\.com", path.netloc):
                    continue
                image = f"https://live.staticflickr.com/{match[1]}/{match[2]}_b.jpg"
                yield item["title"], item["creator"], image, "https://openverse.org/image/"+item["id"], "CC0"


def fingerprint(im):
    pixels = list(im.convert("L").resize((9, 8)).get_flattened_data())
    return int("".join(str(int(v > pixels[i+1])) for i, v in enumerate(pixels) if i % 9 != 8), 2)


def prepare(data, seen):
    with Image.open(io.BytesIO(data), formats=["JPEG", "PNG", "WEBP"]) as im:
        if min(im.size) < 640 or max(im.size) < 1000 or im.width*im.height > Image.MAX_IMAGE_PIXELS or getattr(im, "is_animated", False):
            raise ValueError("Unsuitable dimensions")
        square = ImageOps.fit(ImageOps.exif_transpose(im).convert("RGB"), (1200, 1200), Image.Resampling.LANCZOS)
    code = fingerprint(square)
    if square.convert("L").entropy() < 5 or any((code ^ old).bit_count() < 7 for old in seen):
        raise ValueError("Duplicate or low detail")
    return square, code


def choose(tag, rng, seen, used, reserve, local):
    term = rng.choice(TOPICS[tag])
    sources = ["Commons", "Openverse"]
    if tag == "Art":
        sources.insert(0, "Met")
    for source in ([] if local else sources):
        try:
            attempts = 0
            count = 0
            errors = []
            for title, artist, url, link, license_id in candidates(source, term, rng):
                count += 1
                if not title or term not in title.lower() or BLOCK.search(title) or link in used:
                    continue
                if attempts >= 5:
                    break
                attempts += 1
                try:
                    square, code = prepare(get(url), seen)
                except Exception as err:
                    reason = str(err) if type(err) is ValueError and str(err) in (
                        "Unsuitable dimensions", "Duplicate or low detail", "Unapproved media host", "Large response"
                    ) else getattr(err, "code", type(err).__name__)
                    errors.append(str(reason))
                    continue
                return dict(name=title.strip()[:52], author=(artist or source)[:80], tags=[tag],
                            source=link, license=license_id), square, code
            print(f"::notice::{source} {term}: {count} matches, {attempts} image requests, {errors}")
        except Exception as err:
            print("::notice::",source, tag, getattr(err, "code", type(err).__name__))
        time.sleep(1)
    for item in reserve:
        file = item["file"]
        if tag in item["tags"] and file not in used:
            try:
                data = (local / file).read_bytes() if local else get(BASE+quote(file))
                return item, *prepare(data, seen)
            except Exception as err:
                print(file, type(err).__name__)


def publish(day, local=None):
    archive = json.loads(CATALOG.read_text())
    if archive and archive[-1]["date"] >= day:
        return
    reserve = json.loads(Path("scripts/reserve.json").read_text())
    seen = {int(item["hash"], 16) for item in archive}
    for i in range(12, 60):
        with Image.open(PUBLIC / f"thumb{i}.webp") as im:
            seen.add(fingerprint(im))
    used = {item.get("source") or item["file"] for item in archive}
    rng = random.Random(day)
    tags = list(TOPICS)
    offset = (len(archive) % len(tags))
    batch = []
    for tag in tags[offset:] + tags[:offset]:
        choice = choose(tag, rng, seen, used, reserve, local)
        if not choice:
            continue
        item, image, code = choice
        seen.add(code)
        used.add(item.get("source") or item["file"])
        item.update(date=day, hash=f"{code:016x}")
        batch.append((item, image))
        if len(batch) == 5:
            break
    if len(batch) != 5:
        raise RuntimeError("Not enough eligible images. Keeping the last library.")
    for item, image in batch:
        index = 60 + len(archive)
        image.save(PUBLIC / f"photo{index}.webp", quality=82)
        image.resize((420, 420), Image.Resampling.LANCZOS).save(PUBLIC / f"thumb{index}.webp", quality=75)
        print("::notice::Puzzle", index, item["tags"][0], urlparse(item.get("source", BASE)).netloc)
        archive.append(item)
    CATALOG.write_text(json.dumps(archive, ensure_ascii=False, indent=2)+"\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--local-reserve", type=Path)
    parser.add_argument("--preview", action="store_true", help="Generate tomorrow's batch in a disposable checkout")
    args = parser.parse_args()
    publish((datetime.now(timezone.utc).date()+timedelta(days=int(args.preview))).isoformat(), args.local_reserve)
