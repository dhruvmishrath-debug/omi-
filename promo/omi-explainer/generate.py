#!/usr/bin/env python3
"""Render the Omi 60-second product explainer locally (macOS, Pillow, say, ffmpeg)."""
from __future__ import annotations

import math
import os
import re
import subprocess
import sys
import time
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent
W, H, FPS = 1920, 1080, 30
DURATION = 60.0
ORANGE = (244, 159, 83)
PEACH = (255, 206, 157)
INK = (15, 16, 18)
WHITE = (248, 246, 241)
MUTED = (165, 165, 168)
LINE = (65, 65, 68)

NARRATION = [
    "Meet Omi, your AI workspace for getting things done on your Mac.",
    "Choose free local models with Ollama or Llama dot C P P, or connect your own API key for OpenAI, Anthropic, Gemini, Groq, Grok, OpenRouter, and more.",
    "Pick a workspace, model, and mode: Ask to chat, Plan for read-only review, or Code with Omi’s Python terminal agent.",
    "Your request goes to the chosen model. The agent uses tools in your selected project and returns a result.",
    "You choose the permission level and see progress. Plan stays read-only; Code follows your approvals.",
    "Schedule recurring read-only check-ins and review saved results in Omi.",
    "With your approval, Omi can open supported Mac apps or prepare FaceTime; macOS asks before a call starts.",
    "Built with React Native, a native Swift Mac bridge, and myagent version zero point two. Omi preview version zero point zero point one.",
    "Run local models for free, or bring your own provider key. Omi stores provider keys in macOS Keychain; speed depends on your Mac.",
    "Omi: one workspace for your AI workflow.",
]

SCENE_LABELS = ["MEET OMI", "YOUR MODEL, YOUR CHOICE", "THREE CLEAR MODES", "HOW A TASK FLOWS", "CONTROL STAYS WITH YOU", "AUTOMATE CHECK-INS", "MAC APP HANDOFFS", "BUILT FOR THE WORKFLOW", "FREE LOCAL OR YOUR API", "OMI · YOUR AI WORKSPACE"]

def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    paths = [
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf" if bold else "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Supplemental/Helvetica Neue.ttc",
        "/System/Library/Fonts/SFNS.ttf",
    ]
    for p in paths:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size=size)
            except OSError:
                pass
    return ImageFont.load_default()

FONTS = {s: font(s) for s in (20, 24, 27, 30, 34, 38, 42, 46, 52, 58, 66, 74, 82, 94, 112)}
BOLDS = {s: font(s, True) for s in (20, 24, 27, 30, 34, 38, 42, 46, 52, 58, 66, 74, 82, 94, 112)}

def smooth(v: float) -> float:
    v = max(0.0, min(1.0, v))
    return v * v * (3 - 2 * v)

def make_background():
    im = Image.new("RGB", (W, H), INK)
    px = im.load()
    for x in range(W):
        t = x / W
        col = (int(18 + 10 * t), int(18 + 5 * t), int(20 + 1 * t))
        for y in range(H):
            dx, dy = (x - 1500) / 1450, (y - 160) / 1000
            bloom = max(0.0, 1.0 - math.sqrt(dx * dx + dy * dy)) * 8
            px[x, y] = (min(255, col[0] + int(bloom)), min(255, col[1] + int(bloom * .47)), min(255, col[2] + int(bloom * .16)))
    d = ImageDraw.Draw(im, "RGBA")
    for x in range(0, W, 96):
        d.line((x, 78, x, 990), fill=(255, 255, 255, 8), width=1)
    for y in range(96, 990, 96):
        d.line((0, y, W, y), fill=(255, 255, 255, 7), width=1)
    return im

BACKGROUND = make_background()

def fit(text: str, f: ImageFont.FreeTypeFont, width: int) -> list[str]:
    d = ImageDraw.Draw(Image.new("RGB", (4, 4)))
    result: list[str] = []
    line = ""
    for word in text.split():
        candidate = f"{line} {word}".strip()
        if line and d.textbbox((0, 0), candidate, font=f)[2] > width:
            result.append(line)
            line = word
        else:
            line = candidate
    if line:
        result.append(line)
    return result

def text(d: ImageDraw.ImageDraw, xy: tuple[int, int], value: str, size: int, color=WHITE, bold=False, maxw=None, spacing=10):
    f = (BOLDS if bold else FONTS).get(size) or font(size, bold)
    lines = fit(value, f, maxw) if maxw else value.split("\n")
    d.multiline_text(xy, "\n".join(lines), font=f, fill=color, spacing=spacing)
    return len(lines)

def card(d: ImageDraw.ImageDraw, box, fill=(27, 28, 30), outline=LINE, radius=28, width=2):
    d.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)

def pill(d: ImageDraw.ImageDraw, x, y, label, accent=False, size=24):
    f = FONTS[size]
    bounds = d.textbbox((0, 0), label, font=f)
    width = bounds[2] + 44
    d.rounded_rectangle((x, y, x + width, y + 52), radius=26, fill=(48, 40, 33) if accent else (32, 33, 35), outline=(114, 81, 53) if accent else LINE, width=2)
    d.text((x + 22, y + 10), label, font=f, fill=PEACH if accent else WHITE)
    return width

def base(progress: float, label: str, mascot: Image.Image, frame_time: float):
    im = BACKGROUND.copy()
    d = ImageDraw.Draw(im, "RGBA")
    for x in range(0, W, 96):
        d.line((x, 78, x, 990), fill=(255, 255, 255, 8), width=1)
    for y in range(96, 990, 96):
        d.line((0, y, W, y), fill=(255, 255, 255, 7), width=1)
    d.rounded_rectangle((96, 58, 512, 124), radius=33, fill=(31, 32, 34, 245), outline=(70, 67, 64, 255), width=2)
    brandmark = mascot.resize((58, 58), Image.Resampling.LANCZOS)
    im.paste(brandmark, (113, 62), brandmark if brandmark.mode == "RGBA" else None)
    d = ImageDraw.Draw(im)
    text(d, (191, 75), "OMI", 38, WHITE, True)
    text(d, (302, 82), "PREVIEW  ·  0.0.1", 24, PEACH, True)
    text(d, (1450, 79), "A LOCAL-FIRST AI WORKSPACE", 24, MUTED, True)
    label_w = d.textbbox((0, 0), label, font=BOLDS[24])[2] + 42
    d.rounded_rectangle((W - label_w - 96, 150, W - 96, 202), radius=24, fill=(42, 36, 31), outline=(99, 70, 47), width=1)
    text(d, (W - label_w - 75, 161), label, 24, PEACH, True)
    # Moving, restrained accent dash.
    x = int(500 + (frame_time * 48) % 1040)
    d.rounded_rectangle((x, 1000, x + 64, 1006), radius=3, fill=(*ORANGE, 165))
    d.rectangle((96, 1034, W - 96, 1038), fill=(65, 65, 67))
    d.rounded_rectangle((96, 1034, 96 + int((W - 192) * progress), 1038), radius=2, fill=ORANGE)
    return im

def draw_provider_scene(d, p):
    text(d, (140, 238), "Pick the model that\nfits this task.", 82, WHITE, True, 920, 20)
    text(d, (144, 445), "Free local models or a provider you connect with your own key.", 34, MUTED, False, 840, 12)
    models = [("Ollama", "LOCAL · FREE", "O", (232, 143, 83)), ("llama.cpp", "LOCAL · FREE", "L", (154, 139, 213)), ("OpenAI", "YOUR API KEY", "✳", (119, 180, 150)), ("Anthropic", "YOUR API KEY", "A", (207, 164, 132)), ("Gemini", "YOUR API KEY", "✦", (119, 164, 221)), ("Groq · Grok", "MORE PROVIDERS", "G", (221, 129, 105)), ("OpenRouter", "MANY MODELS", "↗", (179, 156, 226))]
    cards = [(1110, 263), (1490, 263), (1110, 403), (1490, 403), (1110, 543), (1490, 543), (1300, 683)]
    for i, (item, pos) in enumerate(zip(models, cards)):
        name, note, mark, color = item
        x, y = pos
        card(d, (x, y, x + 330, y + 145), fill=(26, 28, 31), outline=(color[0] // 2, color[1] // 2, color[2] // 2), radius=24)
        d.ellipse((x + 23, y + 29, x + 87, y + 93), fill=color)
        text(d, (x + 44, y + 38), mark, 34, INK, True)
        text(d, (x + 106, y + 31), name, 30, WHITE, True, 205)
        text(d, (x + 106, y + 79), note, 20, PEACH, True, 200)

def draw_modes(d, p):
    text(d, (140, 233), "One task. The right way to work.", 76, WHITE, True, 1450)
    modes = [("01", "ASK", "Chat and explore ideas", "◌"), ("02", "PLAN", "Read-only project review", "⌕"), ("03", "CODE", "Build with the workspace agent", "⌘")]
    for i, (num, name, detail, glyph) in enumerate(modes):
        x = 145 + i * 560
        y = 386 + int((1 - smooth(p * 1.15 - i * .08)) * 64)
        accent = ORANGE if i == 2 else PEACH
        card(d, (x, y, x + 510, y + 360), fill=(31, 31, 32), outline=(126, 83, 50) if i == 2 else LINE, radius=30, width=3 if i == 2 else 2)
        text(d, (x + 36, y + 28), num, 24, ORANGE, True)
        ix, iy = x + 40, y + 106
        if i == 0:
            d.rounded_rectangle((ix, iy, ix + 72, iy + 55), radius=17, outline=accent, width=4)
            d.polygon([(ix + 19, iy + 53), (ix + 13, iy + 69), (ix + 37, iy + 53)], fill=accent)
            for dot in range(3): d.ellipse((ix + 18 + dot * 18, iy + 24, ix + 25 + dot * 18, iy + 31), fill=accent)
        elif i == 1:
            d.rounded_rectangle((ix + 4, iy - 3, ix + 61, iy + 69), radius=7, outline=accent, width=4)
            for row in range(3): d.rounded_rectangle((ix + 17, iy + 15 + row * 16, ix + 50, iy + 19 + row * 16), radius=2, fill=accent)
        else:
            d.line((ix + 22, iy + 8, ix + 5, iy + 34, ix + 22, iy + 60), fill=accent, width=6, joint="curve")
            d.line((ix + 53, iy + 8, ix + 70, iy + 34, ix + 53, iy + 60), fill=accent, width=6, joint="curve")
            d.line((ix + 48, iy + 4, ix + 29, iy + 66), fill=accent, width=5)
        text(d, (x + 36, y + 223), name, 58, WHITE, True)
        text(d, (x + 36, y + 294), detail, 27, MUTED, False, 430)

def draw_flow(d, p):
    text(d, (140, 227), "A clear path from prompt to result.", 74, WHITE, True, 1510)
    nodes = [(128, "YOUR TASK", "A request"), (568, "SELECTED MODEL", "Local or cloud"), (1008, "MYAGENT + TOOLS", "Inside workspace"), (1448, "RESULT", "Review in Omi")]
    y = 487
    for i, (x, title, sub) in enumerate(nodes):
        w = 350 if i != 2 else 390
        card(d, (x, y, x + w, y + 205), fill=(30, 31, 33), outline=(145, 91, 54) if i == 2 else LINE, radius=27)
        d.ellipse((x + 28, y + 31, x + 88, y + 91), fill=(51, 42, 34), outline=ORANGE, width=2)
        text(d, (x + 47, y + 42), str(i + 1), 27, PEACH, True)
        text(d, (x + 28, y + 112), title, 26, WHITE, True, w - 44)
        text(d, (x + 28, y + 153), sub, 24, MUTED)
        if i < 3:
            start, end = x + w + 9, nodes[i + 1][0] - 25
            d.line((start, y + 101, end, y + 101), fill=(123, 94, 69), width=4)
            dot = int(start + (end - start) * (p * 1.4 % 1))
            d.ellipse((dot - 9, y + 92, dot + 9, y + 110), fill=ORANGE)
            d.polygon([(end - 12, y + 91), (end + 2, y + 101), (end - 12, y + 111)], fill=PEACH)
    card(d, (402, 756, 1518, 835), fill=(37, 34, 31), outline=(89, 67, 49), radius=24)
    text(d, (442, 778), "MODEL REASONS  →  TOOL ACTION  →  TOOL RESULT  →  MODEL RESPONSE", 28, PEACH, True, 1000)

def draw_permissions(d, p):
    text(d, (140, 229), "You set the boundaries.", 78, WHITE, True)
    text(d, (144, 334), "Permission level and task mode work together.", 34, MUTED)
    cards = [("ASK FOR APPROVAL", "Confirm actions as they come up", "◇"), ("APPROVE FOR ME", "Ask for potentially unsafe actions", "◈"), ("FULL ACCESS", "Unrestricted access setting", "⚠")]
    for i, (title, body, glyph) in enumerate(cards):
        x = 142 + i * 560
        y = 443
        color = ORANGE if i == 0 else (PEACH if i == 1 else (239, 102, 45))
        card(d, (x, y, x + 514, y + 236), fill=(31, 30, 29), outline=(116, 82, 54) if i == 0 else LINE, radius=24, width=3 if i == 0 else 2)
        text(d, (x + 34, y + 32), glyph, 52, color, True)
        text(d, (x + 34, y + 108), title, 30, color, True, 450)
        text(d, (x + 34, y + 164), body, 24, MUTED, False, 440)
    card(d, (142, 737, 1778, 835), fill=(37, 34, 31), outline=(95, 71, 52), radius=24)
    text(d, (179, 768), "PLAN = READ ONLY     ·     CODE = WORKSPACE AGENT     ·     macOS KEEPS ITS OWN PERMISSION PROMPTS", 27, PEACH, True, 1540)

def draw_automation(d, p):
    text(d, (140, 230), "Make a useful check-in repeat.", 76, WHITE, True, 1420)
    card(d, (183, 390, 1085, 804), fill=(28, 29, 31), outline=LINE, radius=30)
    text(d, (235, 435), "DAILY PROJECT CHECK-IN", 25, PEACH, True)
    text(d, (235, 498), "Review recent changes", 46, WHITE, True)
    text(d, (235, 568), "Summarize risks. Do not edit files.", 29, MUTED)
    card(d, (235, 657, 510, 727), fill=(47, 38, 32), outline=(114, 81, 53), radius=22)
    text(d, (262, 675), "Every day", 24, PEACH, True)
    card(d, (1155, 390, 1740, 804), fill=(29, 30, 31), outline=(96, 76, 59), radius=30)
    text(d, (1203, 438), "SAVED RESULT", 25, PEACH, True)
    d.line((1228, 541, 1228, 715), fill=(101, 77, 55), width=3)
    for i, label in enumerate(("Scheduled", "Read-only run", "Report saved")):
        yy = 554 + i * 73
        d.ellipse((1213, yy, 1243, yy + 30), fill=ORANGE if i < 2 else PEACH)
        text(d, (1270, yy - 2), label, 27, WHITE if i == 2 else MUTED, i == 2)

def draw_apps(d, p, mascot):
    text(d, (140, 224), "Bring the task to the right app.", 73, WHITE, True, 1510)
    apps = [("Finder", "F", (232, 210, 171)), ("Safari", "◉", (114, 180, 222)), ("Notes", "N", (200, 199, 155)), ("FaceTime", "◖", (98, 192, 148))]
    for i, (name, glyph, color) in enumerate(apps):
        x = 166 + i * 348
        card(d, (x, 381, x + 284, 511), fill=(29, 30, 31), outline=LINE, radius=24)
        d.ellipse((x + 28, 408, x + 98, 478), fill=color)
        text(d, (x + 47, 423), glyph, 34, INK, True)
        text(d, (x + 119, 421), name, 29, WHITE, True)
    card(d, (388, 586, 1532, 818), fill=(31, 30, 29), outline=(128, 89, 57), radius=28, width=3)
    text(d, (440, 620), "FACE TIME HANDOFF", 25, PEACH, True)
    text(d, (440, 670), "Review the contact. Confirm in macOS.", 38, WHITE, True, 1000)
    text(d, (440, 732), "Omi prepares the call; macOS confirms before dialing.", 27, MUTED, False, 990)
    d.ellipse((1430, 643, 1500, 713), fill=(49, 41, 34), outline=ORANGE, width=3)
    text(d, (1454, 657), "✓", 38, PEACH, True)

def draw_stack(d, p):
    text(d, (140, 225), "A practical stack. One connected flow.", 72, WHITE, True, 1570)
    stack = [("APP", "React Native 0.83.10", "Shared Omi interface"), ("MAC", "react-native-macos + Swift", "Native macOS bridge"), ("AGENT", "Python · myagent 0.2.0", "Workspace tools and execution"), ("MODELS", "Local + provider APIs", "Ollama, llama.cpp, BYOK")]
    for i, (tag, name, sub) in enumerate(stack):
        x = 145 + i * 422
        card(d, (x, 410, x + 382, 717), fill=(30, 31, 32), outline=(119, 83, 54) if i == 2 else LINE, radius=26)
        text(d, (x + 30, 444), tag, 24, PEACH, True)
        text(d, (x + 30, 516), name, 34, WHITE, True, 325, 11)
        text(d, (x + 30, 625), sub, 25, MUTED, False, 323)
        if i < 3:
            d.line((x + 386, 565, x + 413, 565), fill=ORANGE, width=4)
            d.polygon([(x + 408, 554), (x + 424, 565), (x + 408, 576)], fill=ORANGE)
    text(d, (150, 783), "Omi app preview 0.0.1  ·  myagent 0.2.0", 28, PEACH, True)

def draw_local(d, p):
    text(d, (140, 241), "Start free. Bring your own key when you want.", 68, WHITE, True, 1620)
    card(d, (193, 407, 918, 752), fill=(29, 31, 32), outline=(101, 78, 58), radius=28)
    text(d, (243, 445), "LOCAL MODELS", 24, PEACH, True)
    text(d, (243, 501), "Your Mac. Your model.", 44, WHITE, True)
    pill(d, 243, 600, "OLLAMA", True)
    pill(d, 440, 600, "LLAMA.CPP", False)
    text(d, (243, 681), "No paid API key. Speed depends on hardware.", 25, MUTED, False, 610)
    card(d, (1000, 407, 1725, 752), fill=(29, 30, 32), outline=LINE, radius=28)
    text(d, (1051, 445), "CLOUD PROVIDERS", 24, PEACH, True)
    text(d, (1051, 501), "Bring a key for your model.", 41, WHITE, True)
    for i, label in enumerate(("OpenAI", "Anthropic", "Gemini", "Groq", "OpenRouter", "and more")):
        pill(d, 1051 + (i % 3) * 200, 584 + (i // 3) * 70, label, i == 0)
    text(d, (1051, 713), "Provider usage may be billed by that provider.", 22, MUTED)

def draw_final(im, d, p, mascot):
    pulse = 1.0 + math.sin(p * math.pi * 2) * .025
    size = int(230 * pulse)
    hero = mascot.resize((size, size), Image.Resampling.LANCZOS)
    im.paste(hero, (W // 2 - size // 2, 208), hero if hero.mode == "RGBA" else None)
    text(d, (W // 2 - 360, 505), "Omi", 112, WHITE, True)
    text(d, (W // 2 - 525, 650), "Your models. Your workspace. Your next move.", 39, PEACH, False, 1050)
    text(d, (W // 2 - 264, 752), "PREVIEW 0.0.1  ·  myagent 0.2.0", 27, MUTED, True)

def render_scene(im, scene_index: int, p: float, elapsed: float, mascot: Image.Image):
    d = ImageDraw.Draw(im)
    if scene_index == 0:
        # Opening scene composes a cinematic title and a floating live-workspace mockup.
        text(d, (147, 269), "Meet Omi.", 112, WHITE, True)
        text(d, (152, 418), "Think clearly.\nBuild with your models.", 62, PEACH, True, 800, 16)
        text(d, (154, 611), "A focused AI workspace for Mac.", 31, MUTED)
        card(d, (1120, 256, 1770, 807), fill=(27, 29, 31), outline=(87, 70, 57), radius=32)
        d.rounded_rectangle((1120, 256, 1770, 326), radius=32, fill=(38, 39, 41))
        text(d, (1163, 276), "OMI  ·  NEW TASK", 24, PEACH, True)
        d.ellipse((1640, 282, 1656, 298), fill=(111, 201, 145))
        text(d, (1170, 384), "Can you review this workspace?", 28, WHITE, True, 530)
        card(d, (1168, 469, 1720, 567), fill=(39, 37, 34), outline=(91, 70, 53), radius=19)
        text(d, (1197, 492), "Plan  ·  read-only", 23, PEACH, True)
        text(d, (1197, 529), "Selected model: local", 21, MUTED)
        card(d, (1169, 603, 1720, 745), fill=(32, 34, 35), outline=LINE, radius=19)
        text(d, (1200, 628), "Omi is checking recent changes…", 25, WHITE)
        for i in range(3):
            r = 7 + int(3 * (1 + math.sin(elapsed * 5 + i)) / 2)
            d.ellipse((1202 + i * 31, 694 - r, 1202 + i * 31 + 2 * r, 694 + r), fill=ORANGE)
        size = 210
        hero = mascot.resize((size, size), Image.Resampling.LANCZOS)
        im.paste(hero, (1540, 654), hero if hero.mode == "RGBA" else None)
    elif scene_index == 1: draw_provider_scene(d, p)
    elif scene_index == 2: draw_modes(d, p)
    elif scene_index == 3: draw_flow(d, p)
    elif scene_index == 4: draw_permissions(d, p)
    elif scene_index == 5: draw_automation(d, p)
    elif scene_index == 6: draw_apps(d, p, mascot)
    elif scene_index == 7: draw_stack(d, p)
    elif scene_index == 8: draw_local(d, p)
    else: draw_final(im, d, p, mascot)

def main():
    ffmpeg = os.environ.get("FFMPEG")
    if not ffmpeg:
        try:
            import imageio_ffmpeg
            ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
        except ImportError as e:
            raise SystemExit("Install imageio-ffmpeg or set FFMPEG to your ffmpeg path.") from e
    narration_file = OUT / "narration.txt"
    narration_file.write_text("\n\n".join(NARRATION) + "\n", encoding="utf-8")
    voice_file = OUT / "voiceover.aiff"
    subprocess.run(["say", "-v", "Tara", "-r", "176", "-f", str(narration_file), "-o", str(voice_file)], check=True)
    info = subprocess.check_output(["afinfo", str(voice_file)], text=True)
    match = re.search(r"estimated duration: ([0-9.]+) sec", info)
    voice_duration = float(match.group(1)) if match else 56.4
    mascot = Image.open(ROOT / "assets" / "omi-app-icon.png").convert("RGBA")
    mascot.thumbnail((280, 280), Image.Resampling.LANCZOS)
    # Give every visual chapter time proportional to narration, plus a three-second end card.
    final_hold = 3.0
    scene_durations = []
    weights = [max(1, len(re.findall(r"\b[\w.]+\b", line))) for line in NARRATION]
    active_duration = DURATION - final_hold
    total_weight = sum(weights)
    for weight in weights:
        scene_durations.append(active_duration * weight / total_weight)
    scene_durations[-1] += final_hold
    bounds, t = [], 0.0
    for duration in scene_durations:
        bounds.append((t, t + duration))
        t += duration

    # Burn in accurate, readable captions; the subtitle display is separate from narration voice-over.
    srt_lines = []
    for i, (line, (start, end)) in enumerate(zip(NARRATION, bounds)):
        start = max(0.0, start - (0.06 if i else 0))
        end = min(DURATION, end - (0.04 if i < len(NARRATION) - 1 else 0))
        srt_lines += [str(i + 1), f"{stamp(start)} --> {stamp(end)}", line, ""]
    (OUT / "omi-explainer.srt").write_text("\n".join(srt_lines), encoding="utf-8")

    cmd = [ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-i", str(voice_file), "-f", "lavfi", "-i", f"aevalsrc=0.12*sin(2*PI*130*t)*(0.5+0.5*sin(2*PI*0.08*t))|0.12*sin(2*PI*164.81*t)*(0.5+0.5*sin(2*PI*0.08*t)):s=44100:d={DURATION}", "-filter_complex", "[1:a]volume=1.0,afade=t=out:st=58:d=2[voice];[2:a]volume=0.035,afade=t=in:st=0:d=3,afade=t=out:st=55:d=5[pad];[voice][pad]amix=inputs=2:duration=longest:normalize=0[a]", "-map", "0:v", "-map", "[a]", "-t", str(DURATION), "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-profile:v", "high", "-level", "4.1", "-pix_fmt", "yuv420p", "-r", str(FPS), "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-movflags", "+faststart", "-metadata", "title=Omi — One focused AI workspace", "-metadata", "artist=Omi", str(OUT / "omi-explainer-60s.mp4")]
    process = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    assert process.stdin is not None
    total_frames = int(DURATION * FPS)
    started = time.time()
    for frame_index in range(total_frames):
        now = frame_index / FPS
        index = next((i for i, (a, b) in enumerate(bounds) if a <= now < b), len(bounds) - 1)
        scene_start, scene_end = bounds[index]
        scene_p = (now - scene_start) / max(.01, scene_end - scene_start)
        local = min(1.0, scene_p * 4)
        fade = smooth(min(1.0, scene_p * 5))
        im = base(frame_index / max(1, total_frames - 1), SCENE_LABELS[index], mascot, now)
        # Keep transitions elegant and readable, with one subtitle card throughout.
        if fade < 1:
            overlay = Image.new("RGB", (W, H), (0, 0, 0))
            im = Image.blend(overlay, im, fade)
        render_scene(im, index, local, now, mascot)
        d = ImageDraw.Draw(im, "RGBA")
        d.rounded_rectangle((130, 855, 1790, 991), radius=22, fill=(18, 19, 21, 238), outline=(65, 63, 60, 250), width=2)
        caption = NARRATION[index] if index < len(NARRATION) else ""
        caption_lines = fit(caption, FONTS[30], 1560)
        if len(caption_lines) > 2:
            caption_lines = fit(caption, FONTS[27], 1560)
            capfont = FONTS[27]
        else: capfont = FONTS[30]
        d.multiline_text((166, 882), "\n".join(caption_lines), font=capfont, fill=WHITE, spacing=9)
        process.stdin.write(im.tobytes())
        if frame_index and frame_index % (FPS * 10) == 0:
            print(f"Rendered {frame_index}/{total_frames} frames ({int(now)}s) in {int(time.time()-started)}s", flush=True)
    process.stdin.close()
    result = process.wait()
    if result:
        raise SystemExit(f"ffmpeg exited with code {result}")
    print(f"Rendered: {OUT / 'omi-explainer-60s.mp4'}; narration {voice_duration:.2f}s; video {DURATION:.0f}s")

def stamp(value: float) -> str:
    ms = max(0, int(round(value * 1000)))
    hours, ms = divmod(ms, 3_600_000)
    minutes, ms = divmod(ms, 60_000)
    seconds, ms = divmod(ms, 1000)
    return f"{hours:02}:{minutes:02}:{seconds:02},{ms:03}"

if __name__ == "__main__":
    main()
