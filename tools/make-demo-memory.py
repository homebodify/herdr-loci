#!/usr/bin/env python3
"""Build a fictional Letta-style memory repo with six months of history, for screenshots and tests.

Usage: make-demo-memory.py <dir> [--name Demo] [--seed 7] [--scale 1.0] [--rich] [--issues]

--scale   more or fewer files and commits (0.3 = a small agent)
--rich    extra core files and folders (decisions, people, experiments, meetings) for a busy graph
--issues  plant problems for the Health view: a broken link, a missing description, an
          oversized file, a mention of a deleted agent, a gone local path, an unindexed folder
          and an uncommitted edit, plus verification lines that are overdue, never verified and
          malformed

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
# --rich: more core files and external folders, for a busy preview graph.
RICH_CORE = {
    "goals.md": "---\nname: goals\ndescription: What the designer is aiming for this season.\n---\n\nShip [[projects/garden-app]] beta. See [[decisions/MEMORY]].\n",
    "voice.md": "---\nname: voice\ndescription: How Demo sounds in replies and docs.\n---\n\nCalm and short. See [[style]] and [[reference/naming]].\n",
    "team.md": "---\nname: team\ndescription: Who the designer works with, by role.\n---\n\nSee [[people/MEMORY]].\n",
}
RICH_EXT = {
    "decisions": ["card-grid", "dark-mode", "nav-tabs", "offline-first", "photo-upload", "reminders", "sharing",
                  "sync-model", "tag-colors", "week-view"],
    "people": ["researcher", "engineer", "pm", "illustrator", "tester-a", "tester-b", "tester-c"],
    "experiments": ["swipe-to-water", "voice-notes", "plant-id", "streaks", "map-pins", "calm-mode", "big-type",
                    "one-tap-log"],
    "meetings": ["kickoff", "crit-1", "crit-2", "review-aug", "review-sep", "retro-oct", "planning-nov"],
}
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
    opt = lambda k, d: argv[argv.index(k) + 1] if k in argv else d
    root, name = argv[0], opt("--name", "Demo")
    rng, scale, issues = random.Random(int(opt("--seed", "7"))), float(opt("--scale", "1")), "--issues" in argv
    rich = "--rich" in argv
    os.makedirs(root, exist_ok=True)
    subprocess.run(["git", "-C", root, "init", "-q"], check=True)
    core = {**CORE, **(RICH_CORE if rich else {})}
    files = list(core)
    pick = lambda xs: xs[: max(2, int(len(xs) * scale))]
    folders = {"reference": REFERENCE, "projects": PROJECTS, **(RICH_EXT if rich else {})}
    ext = [f"{f}/{n}.md" for f, names in folders.items() for n in pick(names)]
    skills = [f"skills/{n}/SKILL.md" for n in pick(SKILLS)]
    start = time.time() - 182 * 86400
    for fname, text in core.items():
        write(root, fname, text.replace("Demo", name))
    # Each folder gets its MEMORY.md index, so Letta would show its files to the agent.
    for folder in folders:
        listed = [p for p in ext if p.startswith(folder + "/")]
        write(root, f"{folder}/MEMORY.md", f"# {folder.title()}\n\n" + "\n".join(f"- [[{p[:-3]}]]" for p in listed) + "\n")
    commit(root, "memory: start", time.strftime("%Y-%m-%dT10:00:00", time.localtime(start)))
    pool = ext + skills
    verbs = ["add", "update", "trim", "link", "rewrite", "record", "fix"]
    for day in range(1, 182):
        # Busy weeks and quiet weeks, like real work.
        busy = 0.55 if (day // 14) % 3 else 0.15
        for _ in range(rng.randint(1, max(1, int(5 * scale))) if rng.random() < busy * min(1, scale + 0.3) else 0):
            path = rng.choice(pool + files)
            stem = path.rsplit("/", 2)[-2] if path.endswith("SKILL.md") else os.path.basename(path)[:-3]
            links = [p[:-3] for p in rng.sample(ext + skills + files, 2)]
            if path in core:
                write(root, path, core[path] + body(rng, stem, links))
            else:
                desc = f"{stem.replace('-', ' ')} notes for prototype work."
                write(root, path, f"---\nname: {stem}\ndescription: {desc[0].upper() + desc[1:]}\n---\n\n" + body(rng, stem, links))
            when = time.strftime("%Y-%m-%dT%H:%M:00", time.localtime(start + day * 86400 + rng.randint(9, 19) * 3600))
            commit(root, f"{rng.choice(verbs)}: {stem.replace('-', ' ')}", when)
    if issues:
        day = time.strftime("%Y-%m-%dT16:00:00", time.localtime(time.time() - 2 * 86400))
        write(root, "reference/checklists.md", open(os.path.join(root, "reference/checklists.md")).read()
              + "\nSee also [[reference/old-style-guide]] and ~/Projects/garden-app-v1/notes.\n")
        write(root, "reference/handoff.md", "# Handoff\n\nNo frontmatter here yet.\n")
        write(root, "reference/research-notes.md", open(os.path.join(root, "reference/research-notes.md")).read()
              + "\n".join("- interview note " + " ".join(rng.choice(WORDS) for _ in range(12)) for _ in range(420)) + "\n")
        write(root, "projects/garden-app.md", open(os.path.join(root, "projects/garden-app.md")).read()
              + "\nHanded over by agent-local-00000000-0000-4000-8000-000000000000 (since deleted).\n")
        write(root, "notes/scratch.md", "---\nname: scratch\ndescription: Loose notes that never got an index.\n---\n\n- try a darker card style\n")
        # Verification lines (Health check 8): one recheck overdue, one never verified, one bad date.
        ago = lambda n: time.strftime("%Y-%m-%d", time.localtime(time.time() - n * 86400))
        for path, line in [("reference/type-scale.md", f"> type: state · verified: {ago(40)} · recheck: {ago(10)} · scope: type sizes and line heights in the garden-app prototype only; the reading-log screens and the printed style sheet were not compared"),
                           ("reference/color-notes.md", "> type: decision · verified: never"),
                           ("reference/browser-checks.md", "> type: runbook · verified: 2026-13-40")]:
            text = open(os.path.join(root, path)).read()
            write(root, path, text.replace("\n---\n\n", f"\n---\n\n{line}\n\n", 1))
        commit(root, "record: handoff, research and loose notes", day)
        write(root, "style.md", open(os.path.join(root, "style.md")).read() + "\n- Prefer sentence case in buttons.\n")
    print(root)


if __name__ == "__main__":
    main(sys.argv[1:])
