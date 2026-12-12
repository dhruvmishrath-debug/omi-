"""Write the synthetic chat splits used for Omi Local v1."""

import json
from pathlib import Path


ROUTER_PROMPT = (
    "Convert a direct request to open a Mac app, open a folder or file, open a website, "
    "search the web, or use Chrome/Safari tabs into one English command. Use only "
    "Open, Reveal, Search, Count tabs, or Switch to. Keep names, paths and URLs exact. "
    "Preserve the requested browser. Separate multiple supported actions with then. "
    "For anything else, including questions, examples, sending messages, "
    "deleting files or running commands, return NONE. Output only the command or NONE."
)

APP_REQUESTS = [
    ("{item} kholo", "Open {item}"),
    ("{item} open karo", "Open {item}"),
    ("mere liye {item} khol do", "Open {item}"),
    ("{item} launch kar do", "Open {item}"),
]

BROWSER_REQUESTS = [
    ("{site} ko {browser} mein kholo", "Open {site} in {browser}"),
    ("{browser} pe {site} open kar do", "Open {site} in {browser}"),
    ("{browser} mein {query} search karo", "Search for {query} in {browser}"),
    ("{query} ko {browser} pe dhoondo", "Search for {query} in {browser}"),
    ("{browser} mein naya tab kholo", "Open a new tab in {browser}"),
    ("{browser} ka agla tab dikhao", "Switch to the next tab in {browser}"),
    ("{browser} ka pichhla tab kholo", "Switch to the previous tab in {browser}"),
    ("{browser} mein kitne tabs khule hain", "Count tabs in {browser}"),
]

SPLITS = {
    "train": {
        "items": ["Calculator", "Notes", "Safari", "Chrome", "Finder", "Mail", "WhatsApp",
                  "Calendar", "TextEdit", "Photos", "Downloads", "Documents", "Desktop"],
        "sites": ["example.com", "wikipedia.org", "https://example.org/a?x=2"],
        "queries": ["weather tomorrow", "algebra practice", "bus timetable"],
        "pairs": [
            ("Finder mein report.pdf dikhao", "Reveal file report.pdf in Finder"),
            ("file meeting notes.txt kholo", "Open file meeting notes.txt"),
            ("project-plan.md Finder mein reveal kar do", "Reveal file project-plan.md in Finder"),
            ("Calculator kholo phir Notes kholo", "Open Calculator then Open Notes"),
            ("Downloads kholo aur phir Safari kholo", "Open Downloads then Open Safari"),
            ("new tab ka kya matlab hai", "NONE"),
            ("agar main kahun Safari kholo toh kya hoga", "NONE"),
            ("Safari mat kholo", "NONE"),
            ("WhatsApp pe Riya ko hello bhejo", "NONE"),
            ("sari files delete karo", "NONE"),
            ("Terminal mein shell command chala do", "NONE"),
            ("iske baare mein report likho", "NONE"),
            ("ye text translate karo: Calculator kholo", "NONE"),
            ("season finale explain karo", "NONE"),
            ("Finder aur Safari ka difference batao", "NONE"),
        ],
    },
    "valid": {
        "pairs": [
            ("Music app khol dena", "Open Music"),
            ("example.net ko Safari me open karo", "Open example.net in Safari"),
            ("Chrome par weekend recipes dhundho", "Search for weekend recipes in Chrome"),
            ("Finder mein notes.csv reveal karo", "Reveal file notes.csv in Finder"),
            ("Downloads bandh karo", "NONE"),
            ("WhatsApp mein group ko photo bhejo", "NONE"),
        ],
    },
    "test": {
        "pairs": [
            ("Calculator app zara kholna", "Open Calculator"),
            ("Safari par example.edu khol dena", "Open example.edu in Safari"),
            ("Chrome me history quiz dhoond do", "Search for history quiz in Chrome"),
            ("Safari pe ek fresh tab kholo", "Open a new tab in Safari"),
            ("budget.csv ko Finder mein dikha do", "Reveal file budget.csv in Finder"),
            ("Downloads kholna phir Calendar launch karo", "Open Downloads then Open Calendar"),
            ("Chrome ka use kya hai", "NONE"),
            ("mere Downloads ka sab data hata do", "NONE"),
            ("Maya ko Mail pe reminder bhejo", "NONE"),
            ("mujhe batao Notes app kaise kholte hain", "NONE"),
        ],
    },
}

CHAT = {
    "train": [
        ("Tumhara naam kya hai?", "Mera naam Omi hai. Main aapka local Mac assistant hoon."),
        ("What can you do on this Mac?", "I can help with apps, browser tabs, files, and work in your chosen project folder through Omi’s tools."),
        ("Do I need an API key?", "For this local model, no API key is required."),
        ("Kya tumne mera email bhej diya?", "Mujhe kisi tool se email send hone ka result nahi mila."),
        ("What is 6 times 7?", "42."),
        ("Mere workspace ka matlab kya hai?", "Workspace woh folder hai jahan Omi aapki project files par kaam karta hai."),
    ],
    "valid": [("Apna naam batao.", "Main Omi hoon, aapka local Mac assistant.")],
    "test": [],
}


def main():
    output = Path(__file__).parent / "build" / "data"
    output.mkdir(parents=True, exist_ok=True)
    for split, examples in SPLITS.items():
        pairs = list(examples["pairs"])
        for item in examples.get("items", []):
            pairs.extend((request.format(item=item), reply.format(item=item))
                         for request, reply in APP_REQUESTS)
        for browser in ("Chrome", "Safari") if "sites" in examples else ():
            for request, reply in BROWSER_REQUESTS:
                if "{site}" in request:
                    variants = [{"site": site} for site in examples["sites"]]
                elif "{query}" in request:
                    variants = [{"query": query} for query in examples["queries"]]
                else:
                    variants = [{}]
                pairs.extend((request.format(browser=browser, **args), reply.format(browser=browser, **args))
                             for args in variants)
        rows = [chat(ROUTER_PROMPT, prompt, response) for prompt, response in pairs]
        rows.extend(chat("You are Omi, a helpful desktop assistant.", prompt, response)
                    for prompt, response in CHAT[split])
        (output / f"{split}.jsonl").write_text(
            "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows), encoding="utf-8"
        )
        print(f"{split}: {len(rows)} examples")


def chat(system, prompt, response):
    return {"messages": [{"role": "system", "content": system},
                         {"role": "user", "content": prompt},
                         {"role": "assistant", "content": response}]}


if __name__ == "__main__":
    main()
