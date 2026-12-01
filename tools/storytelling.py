"""Turns each source record into a short, plain-language story for general readers.

Design rule: NO NEW FACTS. A script cannot responsibly rewrite a historian's one-line
description into richer prose without inventing history, so the story is built from
exactly four things already in the record:

    1. category, title, period and region  -> an opening sentence
    2. the compiler's own description      -> kept word for word, after a short lead-in
    3. the tidied location text            -> a clearly labelled "Location:" line
    4. the geocoding tier                  -> an honest note on how precisely the marker is placed

Wording rotates deterministically (by record id) between a few phrasings, so the stories read
as written by a person rather than stamped from one template, and a rebuild never reshuffles them.

For a richer, hand-written story on any record, add it to data/source/story_overrides.json
(see docs/DATA.md). Overrides replace the generated text for that id only.

Style: sentences use commas, colons and full stops; no em dashes.
"""
import hashlib
import re

# One consistent statement, attached to every record (spreadsheet row and dataset).
SOURCE_STATEMENT = (
    "Source: Researched and compiled by Dravid Murugavel from published archaeological and "
    "epigraphical sources, including Indian Archaeology: A Review, South Indian Inscriptions, "
    "Epigraphia Indica, Corpus Inscriptionum Indicarum, Annual Report on Indian Epigraphy, "
    "Ancient India, and other relevant publications."
)

NOT_RECORDED = "Not recorded"
_UNRECORDED_WORDS = {"", "na", "n/a", "nil", "none", "unknown", "not available", "not recorded"}
_SMALL_WORDS = {"of", "the", "and", "in", "at", "to", "for", "on", "from", "a", "an"}

_SEP = r"[-\u2013\u2014:]"
# A label is a word plus a separator, but NOT when a PIN follows ("Telangana State - 522439").
_PLACE_LABEL_RE = re.compile(
    r"\b(village|town|city|mandal|taluk|taluka|tehsil|district|state|block)\s*" + _SEP + r"(?!\s*\d)\s*",
    re.IGNORECASE)
_NO_PIN_RE = re.compile(r"\s*[-\u2013\u2014]?\s*No PIN\s*\([^)]*\)", re.IGNORECASE)
_LABEL_START_RE = re.compile(
    r"\b(Village|Town|City|Mandal|Taluk|Taluka|Tehsil|District|State|Block|Place|Area|Province|Country|Capital)\s*:")
_PIN_LABEL_RE = re.compile(r"\b(?:pin\s*code|pincode)\s*" + _SEP + r"?\s*", re.IGNORECASE)
_PIN_TAIL_RE = re.compile(r"\s*[-\u2013\u2014]\s*(\d{6})\b\.?")


def _collapse(s):
    return re.sub(r"\s+", " ", str(s).replace("\u00a0", " ")).strip()


def tidy_text(s):
    """Whitespace and bracket spacing only. Never changes a word."""
    s = _collapse(s)
    s = re.sub(r"\(\s+", "(", s)
    s = re.sub(r"\s+\)", ")", s)
    s = re.sub(r"\s+([,.;:])", r"\1", s)
    return s


def is_unrecorded(value):
    return value is None or _collapse(value).lower().strip(".") in _UNRECORDED_WORDS


def tidy_period(display):
    return NOT_RECORDED if is_unrecorded(display) else tidy_text(display)


def tidy_title(name):
    """Collapse spaces; turn an ALL-CAPS title into title case. Wording is untouched."""
    name = tidy_text(name)
    letters = [c for c in name if c.isalpha()]
    if letters and all(c.isupper() for c in letters):
        def cap(i, w):
            if i and w.strip("()[],.") in _SMALL_WORDS:
                return w
            for k, ch in enumerate(w):               # capitalise the first LETTER, so "(physician" works too
                if ch.isalpha():
                    return w[:k] + ch.upper() + w[k + 1:]
            return w
        name = " ".join(cap(i, w) for i, w in enumerate(name.lower().split(" ")))
    return name


def _key(s):
    """Comparison key: letters only, lower case, without a trailing 'state'."""
    k = re.sub(r"[^a-z]", "", s.lower())
    return k[:-5] if k.endswith("state") and len(k) > 5 else k


def clean_place(raw, region=""):
    """Tidy the free-text location for display: consistent 'Label: value' punctuation, one
    comma-and-space style, PIN codes written as 'PIN 123456', and a repeat of the state name
    dropped. The original words are kept; the untouched text stays in `locationDisplay`."""
    if is_unrecorded(raw):
        return ""
    pin = "PIN" if (not region or region.rstrip().endswith("India")) else "Postal code"
    s = _NO_PIN_RE.sub("", _collapse(raw))      # drop the compiler's "No PIN (Nepal location)" aside
    s = _PIN_LABEL_RE.sub("@@PIN@@ ", s)
    s = _PLACE_LABEL_RE.sub(lambda m: m.group(1).capitalize() + ": ", s)
    s = _PIN_TAIL_RE.sub(r", @@PIN@@ \1", s)
    s = re.sub(r"(?<!@@PIN@@ )(?<![\w-])(\d{6})\b\.?$", r"@@PIN@@ \1", s)
    s = re.sub(r"\s*,?\s*@@PIN@@", ", @@PIN@@", s).lstrip(", ")
    s = re.sub(r"\s*,\s*", ", ", s)
    s = re.sub(r"(,\s*){2,}", ", ", s)
    s = re.sub(r"\s*\.\s*,", ",", s)
    parts = [p.strip(" .;") for p in s.split(", ")]
    parts = [p for p in parts if p and not is_unrecorded(p)]   # also drops a stray trailing "NA"
    # Drop an unlabelled segment that only repeats something already said ("..., Andhrapradesh").
    kept = []
    for part in parts:
        k = _key(part)
        if kept and ":" not in part and not part.startswith("@@PIN@@") and len(k) >= 5 \
                and k in _key(" ".join(kept)):
            continue
        kept.append(part)
    s = ", ".join(kept).replace("@@PIN@@", pin)
    s = tidy_text(s)
    s = re.sub(r"(?<=[a-z]{2})\.(?=[A-Z])", ". ", s)   # "State.Now" -> "State. Now" (leaves "K.B" alone)
    return s[:1].upper() + s[1:]


def split_place(cleaned):
    """Some source locations open with a long descriptive sentence and end in the structured
    'Village: ..., District: ...' part. Return (place, note): the structured tail as the concise
    place and the opening sentence as a separate 'location details' note. Every original word is
    kept; text with no such structure is returned whole."""
    m = _LABEL_START_RE.search(cleaned)
    if m and m.start() >= 60:
        note = re.sub(r"\s+(?:in|at|of|near|on|from|to|by)$", "",
                      cleaned[:m.start()].strip(" ,;."), flags=re.IGNORECASE)
        return cleaned[m.start():], note
    return cleaned, ""


def _variant(record_id, count):
    return int(hashlib.md5(record_id.encode()).hexdigest(), 16) % count


def _article(noun):
    return ("an " if noun[:1].lower() in "aeiou" else "a ") + noun


_CATEGORY_NOUN = {
    "Inscription": "inscription",
    "Sculpture": "sculpture source",
    "Excavation Site": "excavation site",
    "Artifact": "artifact",
}

_MAP_NOTE = {
    "site": "The marker on the atlas points to the named site.",
    "pincode": ("The marker on the atlas points to the village or town, placed using its postal code. "
                "This is locality level, not the exact findspot."),
    "district": ("The source gives no more than the district, so the marker sits at the centre of that "
                 "district."),
    "state": ("The source names only the state or region, so the marker sits near its centre and shows "
              "the general area only."),
}


def _sentence(text):
    text = tidy_text(text)
    return text if re.search(r"[.!?)\"\u201d']$", text) else text + "."


def build_story(record_id, title, category, period, region, place, description, precision, place_note=""):
    """Returns (story, story_body).

    `story` is the full, standalone narrative (used in the spreadsheet).
    `story_body` is the part the website shows under the title, period and location it already
    displays: the account itself, any location details, and the map-precision note.
    """
    v = _variant(record_id, 3)
    noun = _CATEGORY_NOUN.get(category, "source")
    where = region or "the region named in the source"
    is_inscription = category == "Inscription"

    if period == NOT_RECORDED:
        intro = [
            f"{title} is {_article(noun)} whose date has not been recorded, connected with {where}.",
            f"This {noun}, {title}, has no recorded date and is linked to {where}.",
            f"{title} is {_article(noun)} linked to {where}, with no date given in the source.",
        ][v]
    else:
        intro = [
            f"{title} is {_article(noun)} from {period}, connected with {where}.",
            f"This {noun}, {title}, comes from {period} and is linked to {where}.",
            f"From {period} comes {title}, {_article(noun)} linked to {where}.",
        ][v]

    if is_unrecorded(description):
        tale = "The source gives no description of its contents."
    else:
        subject = "record" if is_inscription else "source"
        lead = [
            "What does it say?",
            f"Here is what the {subject} tells us.",
            f"In brief, the {subject} tells us this.",
        ][_variant(record_id[::-1], 3)]
        tale = f"{lead} {_sentence(description)}"

    place_line = f"Location: {_sentence(place) if place else 'not recorded in the source.'}"
    note_line = f"Location details: {_sentence(place_note)}" if place_note else ""
    map_note = _MAP_NOTE.get(precision, "The marker on the atlas shows an approximate position.")

    story = "\n\n".join(x for x in [intro, tale, place_line, note_line, map_note] if x)
    story_body = "\n\n".join(x for x in [tale, note_line, map_note] if x)
    return story, story_body
