#!/usr/bin/env python3
"""Build a fictional Letta-style memory repo with six months of history, for screenshots and tests.

Usage: make-demo-memory.py <dir>

Everything in it is made up: an agent called "Demo" that helps a fictional designer. Files follow
the memfs-v2 layout (root MEMORY.md, core files at the root, external files in folders, skills in
skills/<name>/SKILL.md) and reference each other with [[path]] links, so the graph has edges.
"""
import os
import random
import subprocess
import sys
import time

CORE = {
    "MEMORY.md": "# Memory index\n\nSee [[persona]], [[human]], [[workflow]], [[style]].\n",
    "persona.md": "---\nname: persona\ndescription: Who Demo is: a calm research and prototyping assistant.\n---\n\nI help turn questions into small prototypes. See [[reference/research-notes]].\n",
    "human.md": "---\nname: human\ndescription: The person Demo works with: a product designer who prototypes first.\n---\n\nPrefers short answers and concrete deltas. Works across [[projects/garden-app]] and [[projects/reading-log]].\n",
    "workflow.md": "---\nname: workflow\ndescription: How work moves from question to tested prototype.\n---\n\nFrame, sketch, build, test. Uses [[skills/usability-test/SKILL]] and [[reference/checklists]].\n",
    "style.md": "---\nname: style\ndescription: Writing and visual style rules.\n---\n\nPlain words, real data in mocks. See [[reference/type-scale]] and [[reference/color-notes]].\n",
    "tools.md": "---\nname: tools\ndescription: Which tools to reach for and when.\n---\n\nPrototype in plain HTML first. See [[reference/browser-checks]].\n",
}
REFERENCE = ["research-notes", "checklists", "type-scale", "color-notes", "browser-checks", "interview-guide", "survey-tips",
             "accessibility", "motion", "icons", "spacing", "naming", "handoff", "metrics", "onboarding", "empty-states",
             "error-messages", "forms", "tables", "search", "navigation", "notifications"]
PROJECTS = ["garden-app", "reading-log", "trail-map", "recipe-box", "budget-sketch", "habit-board"]
SKILLS = ["usability-test", "wireframe", "spec-review", "copy-edit", "color-audit", "icon-search", "prototype-build",
          "interview-synthesis", "journey-map", "persona-draft", "a11y-check", "motion-pass"]
WORDS = "layout spacing contrast flow onboarding search filters cards empty states errors forms tables icons type scale motion".split()


def body(rng, title, links):
    lines = [f"# {title.replace('-', ' ').title()}", ""]
    for _ in range(rng.randint(3, 40)):
        lines.append("- " + " ".join(rng.choice(WORDS) for _ in range(rng.randint(5, 14))) + ".")
    lines += ["", "Related: " + ", ".join(f"[[{l}]]" for l in links)]
    return "\n".join(lines) + "\n"


def write(root, path, text):
    full = os.path.join(root, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w") as f:
        f.write(text)


def commit(root, msg, when):
    env = {**os.environ, "GIT_AUTHOR_DATE": when, "GIT_COMMITTER_DATE": when,
           "GIT_AUTHOR_NAME": "Demo", "GIT_AUTHOR_EMAIL": "demo@example.com",
           "GIT_COMMITTER_NAME": "Demo", "GIT_COMMITTER_EMAIL": "demo@example.com"}
    subprocess.run(["git", "-C", root, "add", "-A"], check=True)
    subprocess.run(["git", "-C", root, "commit", "-q", "-m", msg], check=True, env=env)


def main(argv):
    if not argv:
        raise SystemExit(__doc__)
    root, rng = argv[0], random.Random(7)
    os.makedirs(root, exist_ok=True)
    subprocess.run(["git", "-C", root, "init", "-q"], check=True)
    files = list(CORE)
    ext = [f"reference/{n}.md" for n in REFERENCE] + [f"projects/{n}.md" for n in PROJECTS]
    skills = [f"skills/{n}/SKILL.md" for n in SKILLS]
    start = time.time() - 182 * 86400
    for name, text in CORE.items():
        write(root, name, text)
    commit(root, "memory: start", time.strftime("%Y-%m-%dT10:00:00", time.localtime(start)))
    pool = ext + skills
    verbs = ["add", "update", "trim", "link", "rewrite", "record", "fix"]
    for day in range(1, 182):
        # Busy weeks and quiet weeks, like real work.
        busy = 0.55 if (day // 14) % 3 else 0.15
        for _ in range(rng.randint(1, 5) if rng.random() < busy else 0):
            path = rng.choice(pool + files)
            stem = path.rsplit("/", 2)[-2] if path.endswith("SKILL.md") else os.path.basename(path)[:-3]
            links = [p[:-3] for p in rng.sample(ext + skills + files, 2)]
            if path in CORE:
                write(root, path, CORE[path] + body(rng, stem, links))
            else:
                desc = f"{stem.replace('-', ' ')} notes for prototype work."
                write(root, path, f"---\nname: {stem}\ndescription: {desc[0].upper() + desc[1:]}\n---\n\n" + body(rng, stem, links))
            when = time.strftime("%Y-%m-%dT%H:%M:00", time.localtime(start + day * 86400 + rng.randint(9, 19) * 3600))
            commit(root, f"{rng.choice(verbs)}: {stem.replace('-', ' ')}", when)
    print(root)


if __name__ == "__main__":
    main(sys.argv[1:])
