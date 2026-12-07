// Runs Python with Pyodide, away from the page so a forever-loop can't freeze it.
import { PYODIDE_URL } from "../config.js";

const HARNESS = String.raw`
import sys, io, json, re, traceback

class _Input:
    def __init__(self, text, out, echo):
        self.lines = text.split("\n") if text else []
        self.i, self.out, self.echo = 0, out, echo
    def __call__(self, prompt=""):
        self.out.write(str(prompt))
        if self.i >= len(self.lines):
            raise EOFError("input() was called, but there is no more input")
        line = self.lines[self.i]
        self.i += 1
        if self.echo:
            self.out.write(line + "\n")
        return line

def _friendly(e):
    name = type(e).__name__
    if isinstance(e, SyntaxError):
        where = f" (line {e.lineno})" if e.lineno else ""
        return f"SyntaxError{where}: {e.msg}\n→ Check brackets, colons at the end of if/for/def lines, and indentation."
    line = None
    for f in traceback.extract_tb(e.__traceback__):
        if f.filename == "main.py":
            line = f.lineno
    where = f" (line {line})" if line else ""
    tip = {
        "NameError": "\n→ Check the spelling and capitals, and that it is defined before it is used.",
        "IndentationError": "\n→ Line the code up: 4 spaces inside each if / for / def.",
        "TypeError": "\n→ Check the types: you might be mixing text and numbers. int() and str() convert.",
        "IndexError": "\n→ That position isn't in the list. Lists start at 0.",
        "KeyError": "\n→ That key isn't in the dictionary.",
        "EOFError": "\n→ Your program asked for more input() than it was given.",
    }.get(name, "")
    return f"{name}{where}: {e}{tip}"

def _exec(src, stdin_text, echo, base=None):
    out = io.StringIO()
    ns = dict(base or {})
    ns.update({"__name__": "__main__", "input": _Input(stdin_text, out, echo)})
    old = sys.stdout, sys.stderr
    sys.stdout = sys.stderr = out
    err = None
    try:
        exec(compile(src, "main.py", "exec"), ns)
    except SystemExit:
        pass
    except BaseException as e:
        err = _friendly(e)
    finally:
        sys.stdout, sys.stderr = old
    return ns, out.getvalue(), err

# What a failed check says when the question doesn't word it itself. Never names the expected
# value: for most questions that IS the answer, and Check on empty code would print it.
def _not_right(got, reveal=False, want=None):
    if reveal:
        return f"Expected {want!r}, got {got!r}"
    if got is None:
        return "Not right yet. Your code gave nothing back.\n\u2192 Does it return a value?"
    return f"Not right yet. Your code gave back {got!r}."

# ─────────── Libraries the browser doesn't ship ───────────
# Pyodide has no PyJWT, so "import jwt" would fail and a question about tokens could never run.
# This is a small stand-in: HS256 only, but real HMAC, real base64url, the same exceptions, and
# the same handling of a datetime "exp". It is installed only when the real package isn't there,
# so the day Pyodide ships PyJWT the real one wins and this disappears.
def _install_jwt():
    import types, base64, hmac, hashlib, time

    mod = types.ModuleType("jwt")

    class PyJWTError(Exception): pass
    class InvalidTokenError(PyJWTError): pass
    class ExpiredSignatureError(InvalidTokenError): pass
    class InvalidSignatureError(InvalidTokenError): pass

    def b64(raw):  return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()
    def unb64(txt): return base64.urlsafe_b64decode(txt + "=" * (-len(txt) % 4))

    def encode(payload, key, algorithm="HS256", headers=None):
        body = dict(payload)
        for field in ("exp", "iat", "nbf"):
            if hasattr(body.get(field), "timestamp"):
                body[field] = int(body[field].timestamp())
        head = b64(json.dumps({"alg": algorithm, "typ": "JWT"}, sort_keys=True).encode())
        data = b64(json.dumps(body, sort_keys=True, default=str).encode())
        sig = b64(hmac.new(str(key).encode(), f"{head}.{data}".encode(), hashlib.sha256).digest())
        return f"{head}.{data}.{sig}"

    def decode(token, key, algorithms=None, **kw):
        try:
            head, data, sig = str(token).split(".")
        except ValueError:
            raise InvalidTokenError("Not enough segments")
        want = b64(hmac.new(str(key).encode(), f"{head}.{data}".encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, want):
            raise InvalidSignatureError("Signature verification failed")
        body = json.loads(unb64(data))
        if "exp" in body and float(body["exp"]) < time.time():
            raise ExpiredSignatureError("Signature has expired")
        return body

    for name, value in [("encode", encode), ("decode", decode), ("PyJWTError", PyJWTError),
                        ("InvalidTokenError", InvalidTokenError), ("DecodeError", InvalidTokenError),
                        ("ExpiredSignatureError", ExpiredSignatureError),
                        ("InvalidSignatureError", InvalidSignatureError)]:
        setattr(mod, name, value)
    mod.exceptions = mod
    sys.modules["jwt"] = mod

for _name, _install in [("jwt", _install_jwt)]:
    try:
        __import__(_name)
    except ImportError:
        _install()

def _strip_comments(src):
    return re.sub(r"(?m)^\s*#.*$|\s+#[^'\"\n]*$", "", src)

# The hidden setup runs once BEFORE the student's program, and whatever it defines is handed
# to that program: a DataFrame called df, sample data, a stand-in module registered in
# sys.modules. "df is already loaded" in a question only works because of this.
def _prelude(setup):
    base = {}
    if setup.strip():
        try:
            exec(setup, base)
        except BaseException:
            pass        # a broken setup is reported later, where there is somewhere to show it
    base.pop("__builtins__", None)
    base.pop("__name__", None)
    return base

def __run(src, stdin_text, setup=""):
    base = _prelude(setup)
    ns, out, err = _exec(src, stdin_text, True, base)
    return json.dumps({"out": out, "err": err})

def __check(src, stdin_text, setup, tests_json, reveal=False):
    tests = json.loads(tests_json)
    base = _prelude(setup)
    ns, out, err = _exec(src, stdin_text, False, base)
    env = dict(ns)
    env.update(OUTPUT=out, SOURCE=src, ERROR=err, run=lambda text="": _exec(src, text, False, base)[1])
    setup_err = None
    if setup.strip():
        try:
            exec(setup, env)
        except BaseException as e:
            setup_err = "The hidden test setup failed: " + _friendly(e)
    results = []
    for t in tests:
        op = t.get("op") or "equals"
        expr, exp, msg = t.get("expr") or "", t.get("expected") or "", t.get("msg") or ""
        ok, why, got = False, "", None
        try:
            if op == "source":
                ok = re.search(exp, _strip_comments(src), re.M) is not None
                if not ok:
                    why = msg or f"Your code should match /{exp}/."
            elif err and err.startswith("SyntaxError"):
                why = err
            elif setup_err:
                why = setup_err
            else:
                got = eval(expr, env)
                if op == "equals":
                    want = eval(exp, env) if exp.strip() else None
                    ok = got == want
                    if not ok and not msg:
                        why = _not_right(got, reveal, want)
                elif op == "includes":
                    ok = str(exp) in str(got)
                    if not ok and not msg:
                        why = _not_right(got, reveal, exp)
                elif op == "matches":
                    ok = re.search(exp, str(got)) is not None
                    if not ok and not msg:
                        why = _not_right(got, reveal, exp)
                else:
                    ok = bool(got)
                    if not ok and not msg:
                        why = _not_right(got, reveal, None)
                if not ok and msg:
                    why = msg.replace("{got}", repr(got))
                if not ok and err:
                    why += "\n(Your program stopped with: " + err.split("\n")[0] + ")"
        except BaseException as e:
            why = _friendly(e)
            if err:
                why = err
        # got: what the expression gave, as you would write it in Python. Only when revealing,
        # which is the question editor, where it fills in the other side of a check from the
        # model answer. A student never receives it.
        r = {"name": t.get("name") or expr, "pass": bool(ok), "why": "" if ok else why}
        if reveal and got is not None:
            try: r["got"] = repr(got)
            except Exception: pass
        results.append(r)
    return json.dumps({"out": out, "err": err, "results": results})
`;

let py = null;
const ready = (async () => {
  const { loadPyodide } = await import(PYODIDE_URL + "pyodide.mjs");
  py = await loadPyodide({ indexURL: PYODIDE_URL });
  py.runPython(HARNESS);
  self.postMessage({ type: "ready" });
})().catch(e => { self.postMessage({ type: "failed", error: String(e && e.message || e) }); throw e; });

// Packages like pandas aren't in the base Python download — they're fetched the first time a
// question actually imports them, then kept for the rest of the session. Modules that come with
// Python need nothing, so they're skipped rather than looked up.
const loaded = new Set();
const STDLIB = new Set(["sys", "io", "json", "re", "math", "random", "datetime", "time", "string",
  "collections", "itertools", "functools", "typing", "os", "copy", "decimal", "fractions",
  "statistics", "textwrap", "pprint", "unittest", "abc", "enum", "dataclasses", "traceback", "csv"]);

const importsIn = src => {
  const names = new Set();
  for (const m of String(src || "").matchAll(/^[ \t]*(?:import|from)[ \t]+([A-Za-z_][\w]*)/gm)) names.add(m[1]);
  return [...names].filter(n => !STDLIB.has(n) && !loaded.has(n));
};

async function fetchPackages(src, id) {
  const wanted = importsIn(src);
  if (!wanted.length) return;
  self.postMessage({ type: "progress", id, phase: "packages", names: wanted });
  try {
    await py.loadPackagesFromImports(src);
  } catch (err) {
    // Say so out loud. Swallowing this once turned a failed download into a baffling
    // "No module named 'pandas'" from the test setup, with nothing pointing at the cause.
    self.postMessage({ type: "progress", id, phase: "packages-failed", names: wanted,
                       error: String((err && err.message) || err) });
  }
  wanted.forEach(n => loaded.add(n));
  self.postMessage({ type: "progress", id, phase: "running" });
}

self.onmessage = async e => {
  const { id, kind, code, stdin, setup, tests, reveal } = e.data;
  try {
    await ready;
    await fetchPackages(`${setup || ""}\n${code || ""}`, id);
    const res = kind === "run"
      ? py.globals.get("__run")(code, stdin || "", setup || "")
      : py.globals.get("__check")(code, stdin || "", setup || "", JSON.stringify(tests || []), !!reveal);
    self.postMessage({ id, ok: true, result: JSON.parse(res) });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err && err.message || err) });
  }
};
