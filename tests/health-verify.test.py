#!/usr/bin/env python3
"""Tests for Health check 8 (verification lines): python3 tests/health-verify.test.py"""
import importlib.machinery
import importlib.util
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
loader = importlib.machinery.SourceFileLoader("memview", os.path.join(HERE, "..", "helper", "letta-memview"))
spec = importlib.util.spec_from_loader("memview", loader)
mv = importlib.util.module_from_spec(spec)
loader.exec_module(mv)

TODAY = "2026-12-29"
failed = 0


def doc(line, blank=False):
    return "---\nname: x\ndescription: a test file\n---\n" + ("\n" if blank else "") + (line + "\n" if line else "") + "Body text.\n"


def kinds(text):
    f = mv.verify_line(text)
    return [] if f is None else [(k, s) for k, s, _d, _e in mv.verify_issues(f, TODAY)]


def check(name, got, want):
    global failed
    ok = got == want
    failed += not ok
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f": got {got}, want {want}"))


line = "> type: state · verified: 2026-11-29 · recheck: {} · scope: Herdr layouts only"
check("past recheck -> stale medium", kinds(doc(line.format("2026-12-20"))), [("stale", "medium")])
check("recheck today -> stale medium", kinds(doc(line.format(TODAY))), [("stale", "medium")])
check("future recheck -> nothing", kinds(doc(line.format("2027-01-28"))), [])
check("verified: never -> stale medium", kinds(doc("> type: state · verified: never")), [("stale", "medium")])
check("no recheck -> nothing", kinds(doc("> type: decision · verified: 2026-01-01")), [])
check("bad recheck date -> low, no crash", kinds(doc(line.format("2027-13-01"))), [("verify-format", "low")])
check("bad verified date -> low", kinds(doc("> type: state · verified: 29/12/2026 · recheck: 2027-01-28")), [("verify-format", "low")])
check("unknown type -> low", kinds(doc("> type: mood · verified: 2026-12-29")), [("verify-format", "low")])
check("missing verified -> low", kinds(doc("> type: state · recheck: 2027-01-28")), [("verify-format", "low")])
check("no line -> nothing", kinds(doc("")), [])
check("no frontmatter -> nothing", kinds("> type: state · verified: never\n"), [])
check("ordinary quote -> nothing", kinds(doc("> Note: something else")), [])
check("blank line before the line still read", kinds(doc("> type: state · verified: never", blank=True)), [("stale", "medium")])
check("plain (no >) line read", kinds(doc("type: state · verified: never")), [("stale", "medium")])

f = mv.verify_line(doc(line.format("2026-12-20")))
d = mv.verify_issues(f, TODAY)[0]
check("detail says how late", d[2], "recheck was due 2026-12-20 (9 days ago)")
check("extra carries verified and scope", (d[3].get("verified"), d[3].get("scope")), ("2026-11-29", "Herdr layouts only"))
check("today detail", mv.verify_issues(mv.verify_line(doc(line.format(TODAY))), TODAY)[0][2], "recheck due today")

print("all passed" if not failed else f"{failed} failed")
sys.exit(1 if failed else 0)
