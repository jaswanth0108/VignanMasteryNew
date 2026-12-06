"""Safe, deterministic pure-Python evaluator for mock-mode C, C++, Java, and Python execution.

Never uses subprocess, os.system, exec, or eval on untrusted strings.
"""

from __future__ import annotations

import ast
import io
import operator
import re
from typing import Any


class MockCompileError(Exception):
    """Raised when source code fails syntax/structure checks."""


class MockRuntimeError(Exception):
    """Raised on runtime errors (division by zero, EOF, bad index, etc.)."""


class MockTimeLimitError(Exception):
    """Raised when execution exceeds the safe instruction budget."""


class _ReturnSignal(Exception):
    def __init__(self, value: Any) -> None:
        self.value = value


class _BreakSignal(Exception):
    pass


class _ContinueSignal(Exception):
    pass


_BIN_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
    ast.BitAnd: operator.and_,
    ast.BitOr: operator.or_,
    ast.BitXor: operator.xor,
    ast.LShift: operator.lshift,
    ast.RShift: operator.rshift,
}

_UNARY_OPS = {
    ast.UAdd: operator.pos,
    ast.USub: operator.neg,
    ast.Not: operator.not_,
    ast.Invert: operator.invert,
}

_CMP_OPS = {
    ast.Eq: operator.eq,
    ast.NotEq: operator.ne,
    ast.Lt: operator.lt,
    ast.LtE: operator.le,
    ast.Gt: operator.gt,
    ast.GtE: operator.ge,
    ast.Is: operator.is_,
    ast.IsNot: operator.is_not,
    ast.In: lambda a, b: a in b,
    ast.NotIn: lambda a, b: a not in b,
}


class _SafePythonInterpreter:
    """Bounded AST interpreter for Python 3 practice & exam snippets."""

    def __init__(self, stdin: str, max_steps: int = 100_000) -> None:
        self.lines = (stdin or "").splitlines()
        self.line_idx = 0
        self.stdout = io.StringIO()
        self.steps = 0
        self.max_steps = max_steps
        self.globals: dict[str, Any] = {
            "__name__": "__main__",
            "int": int,
            "float": float,
            "str": str,
            "bool": bool,
            "list": list,
            "tuple": tuple,
            "dict": dict,
            "set": set,
            "len": len,
            "sum": sum,
            "max": max,
            "min": min,
            "abs": abs,
            "round": round,
            "sorted": sorted,
            "reversed": reversed,
            "enumerate": enumerate,
            "zip": zip,
            "range": range,
            "map": map,
            "filter": filter,
            "any": any,
            "all": all,
            "pow": pow,
            "input": self._builtin_input,
            "print": self._builtin_print,
        }

    def _tick(self) -> None:
        self.steps += 1
        if self.steps > self.max_steps:
            raise MockTimeLimitError("Time limit exceeded.")

    def _builtin_input(self, prompt: Any = "") -> str:
        if prompt:
            self.stdout.write(str(prompt))
        if self.line_idx >= len(self.lines):
            return ""
        val = self.lines[self.line_idx]
        self.line_idx += 1
        return val

    def _builtin_print(self, *args: Any, sep: str = " ", end: str = "\n") -> None:
        self.stdout.write(sep.join(str(a) for a in args) + end)

    def run(self, code: str) -> str:
        try:
            tree = ast.parse(code)
        except SyntaxError as exc:
            raise MockCompileError(f"SyntaxError: {exc.msg} (line {exc.lineno})") from exc

        try:
            self._exec_block(tree.body, self.globals)
        except (MockCompileError, MockTimeLimitError, MockRuntimeError):
            raise
        except ZeroDivisionError as exc:
            raise MockRuntimeError(f"ZeroDivisionError: {exc}") from exc
        except Exception as exc:
            raise MockRuntimeError(f"{type(exc).__name__}: {exc}") from exc
        return self.stdout.getvalue()

    def _exec_block(self, stmts: list[ast.stmt], env: dict[str, Any]) -> None:
        for stmt in stmts:
            self._tick()
            self._exec_stmt(stmt, env)

    def _exec_stmt(self, stmt: ast.stmt, env: dict[str, Any]) -> None:
        if isinstance(stmt, ast.Expr):
            self._eval_expr(stmt.value, env)
        elif isinstance(stmt, ast.Pass):
            return
        elif isinstance(stmt, ast.Assign):
            val = self._eval_expr(stmt.value, env)
            for target in stmt.targets:
                self._assign(target, val, env)
        elif isinstance(stmt, ast.AugAssign):
            cur = self._eval_expr(stmt.target, env)
            rhs = self._eval_expr(stmt.value, env)
            val = _BIN_OPS[type(stmt.op)](cur, rhs)
            self._assign(stmt.target, val, env)
        elif isinstance(stmt, ast.AnnAssign) and stmt.value is not None:
            val = self._eval_expr(stmt.value, env)
            self._assign(stmt.target, val, env)
        elif isinstance(stmt, ast.If):
            if self._eval_expr(stmt.test, env):
                self._exec_block(stmt.body, env)
            else:
                self._exec_block(stmt.orelse, env)
        elif isinstance(stmt, ast.For):
            iterable = self._eval_expr(stmt.iter, env)
            for item in iterable:
                self._tick()
                self._assign(stmt.target, item, env)
                try:
                    self._exec_block(stmt.body, env)
                except _BreakSignal:
                    break
                except _ContinueSignal:
                    continue
            else:
                self._exec_block(stmt.orelse, env)
        elif isinstance(stmt, ast.While):
            while self._eval_expr(stmt.test, env):
                self._tick()
                try:
                    self._exec_block(stmt.body, env)
                except _BreakSignal:
                    break
                except _ContinueSignal:
                    continue
            else:
                self._exec_block(stmt.orelse, env)
        elif isinstance(stmt, ast.FunctionDef):
            arg_names = [a.arg for a in stmt.args.args]
            body = stmt.body

            def _fn(*call_args: Any) -> Any:
                local_env = dict(self.globals)
                local_env.update(env)
                for name, val in zip(arg_names, call_args):
                    local_env[name] = val
                try:
                    self._exec_block(body, local_env)
                except _ReturnSignal as ret:
                    return ret.value
                return None

            env[stmt.name] = _fn
        elif isinstance(stmt, ast.Return):
            val = self._eval_expr(stmt.value, env) if stmt.value is not None else None
            raise _ReturnSignal(val)
        elif isinstance(stmt, ast.Break):
            raise _BreakSignal()
        elif isinstance(stmt, ast.Continue):
            raise _ContinueSignal()
        elif isinstance(stmt, (ast.Import, ast.ImportFrom)):
            return
        else:
            raise MockRuntimeError(f"Unsupported statement: {type(stmt).__name__}")

    def _assign(self, target: ast.expr, value: Any, env: dict[str, Any]) -> None:
        if isinstance(target, ast.Name):
            env[target.id] = value
        elif isinstance(target, (ast.Tuple, ast.List)):
            items = list(value)
            if len(items) != len(target.elts):
                raise MockRuntimeError("ValueError: not enough/too many values to unpack")
            for sub_t, sub_v in zip(target.elts, items):
                self._assign(sub_t, sub_v, env)
        elif isinstance(target, ast.Subscript):
            obj = self._eval_expr(target.value, env)
            idx = self._eval_expr(target.slice, env)
            obj[idx] = value
        else:
            raise MockRuntimeError("Unsupported assignment target.")

    def _eval_expr(self, node: ast.expr, env: dict[str, Any]) -> Any:
        if isinstance(node, ast.Constant):
            return node.value
        if isinstance(node, ast.Name):
            if node.id in env:
                return env[node.id]
            if node.id in self.globals:
                return self.globals[node.id]
            raise MockRuntimeError(f"NameError: name '{node.id}' is not defined")
        if isinstance(node, ast.List):
            return [self._eval_expr(e, env) for e in node.elts]
        if isinstance(node, ast.Tuple):
            return tuple(self._eval_expr(e, env) for e in node.elts)
        if isinstance(node, ast.Set):
            return {self._eval_expr(e, env) for e in node.elts}
        if isinstance(node, ast.Dict):
            return {
                self._eval_expr(k, env): self._eval_expr(v, env)
                for k, v in zip(node.keys, node.values)
                if k is not None
            }
        if isinstance(node, ast.BinOp):
            left = self._eval_expr(node.left, env)
            right = self._eval_expr(node.right, env)
            return _BIN_OPS[type(node.op)](left, right)
        if isinstance(node, ast.UnaryOp):
            return _UNARY_OPS[type(node.op)](self._eval_expr(node.operand, env))
        if isinstance(node, ast.BoolOp):
            if isinstance(node.op, ast.And):
                res: Any = True
                for v in node.values:
                    res = self._eval_expr(v, env)
                    if not res:
                        return res
                return res
            res = False
            for v in node.values:
                res = self._eval_expr(v, env)
                if res:
                    return res
            return res
        if isinstance(node, ast.Compare):
            left = self._eval_expr(node.left, env)
            for op, comp in zip(node.ops, node.comparators):
                right = self._eval_expr(comp, env)
                if not _CMP_OPS[type(op)](left, right):
                    return False
                left = right
            return True
        if isinstance(node, ast.IfExp):
            return (
                self._eval_expr(node.body, env)
                if self._eval_expr(node.test, env)
                else self._eval_expr(node.orelse, env)
            )
        if isinstance(node, ast.Subscript):
            obj = self._eval_expr(node.value, env)
            if isinstance(node.slice, ast.Slice):
                lower = self._eval_expr(node.slice.lower, env) if node.slice.lower else None
                upper = self._eval_expr(node.slice.upper, env) if node.slice.upper else None
                step = self._eval_expr(node.slice.step, env) if node.slice.step else None
                return obj[lower:upper:step]
            idx = self._eval_expr(node.slice, env)
            return obj[idx]
        if isinstance(node, ast.JoinedStr):
            parts = []
            for v in node.values:
                if isinstance(v, ast.FormattedValue):
                    parts.append(str(self._eval_expr(v.value, env)))
                else:
                    parts.append(str(self._eval_expr(v, env)))
            return "".join(parts)
        if isinstance(node, ast.ListComp):
            return self._eval_listcomp(node, env)
        if isinstance(node, ast.Attribute):
            obj = self._eval_expr(node.value, env)
            if isinstance(obj, str) and node.attr in {"split", "strip", "lstrip", "rstrip", "lower", "upper", "join"}:
                return getattr(obj, node.attr)
            if isinstance(obj, list) and node.attr in {"append", "pop", "sort", "reverse", "extend"}:
                return getattr(obj, node.attr)
            raise MockRuntimeError(f"Attribute '{node.attr}' is not supported.")
        if isinstance(node, ast.Call):
            fn = self._eval_expr(node.func, env)
            args = [self._eval_expr(a, env) for a in node.args]
            kwargs = {kw.arg: self._eval_expr(kw.value, env) for kw in node.keywords if kw.arg}
            return fn(*args, **kwargs)
        raise MockRuntimeError(f"Unsupported expression: {type(node).__name__}")

    def _eval_listcomp(self, node: ast.ListComp, env: dict[str, Any]) -> list[Any]:
        results: list[Any] = []
        comp = node.generators[0]
        local_env = dict(env)
        for item in self._eval_expr(comp.iter, env):
            self._tick()
            self._assign(comp.target, item, local_env)
            if all(self._eval_expr(cond, local_env) for cond in comp.ifs):
                results.append(self._eval_expr(node.elt, local_env))
        return results


def _strip_comments_c_style(code: str) -> str:
    # Remove /* ... */ and // ... while preserving string literals
    pattern = re.compile(r'("(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\')|//[^\n]*|/\*[\s\S]*?\*/')
    return pattern.sub(lambda m: m.group(1) if m.group(1) else "", code)


def _check_balanced_braces(code: str) -> None:
    cleaned = _strip_comments_c_style(code)
    in_str: str | None = None
    escaped = False
    stack: list[str] = []
    pairs = {"(": ")", "{": "}", "[": "]"}
    closing = {v: k for k, v in pairs.items()}
    for ch in cleaned:
        if escaped:
            escaped = False
            continue
        if in_str:
            if ch == "\\":
                escaped = True
            elif ch == in_str:
                in_str = None
            continue
        if ch in ('"', "'"):
            in_str = ch
        elif ch in pairs:
            stack.append(ch)
        elif ch in closing:
            if not stack or stack[-1] != closing[ch]:
                raise MockCompileError(f"Syntax error: unmatched '{ch}'.")
            stack.pop()
    if stack:
        raise MockCompileError(f"Syntax error: unclosed '{stack[-1]}'.")


def _safe_eval_c_expr(expr: str, env: dict[str, Any], next_token_fn) -> Any:
    expr = expr.strip()
    if not expr:
        return 0
    # Replace scanner calls inline if present
    expr = re.sub(r"\b\w+\.next(?:Int|Long|Double)\(\)", lambda _: str(_parse_num(next_token_fn())), expr)
    expr = re.sub(r"\b\w+\.next\(\)", lambda _: repr(next_token_fn()), expr)
    expr = expr.replace("&&", " and ").replace("||", " or ").replace("!", " not ")
    # Parse via Python AST for safe arithmetic/boolean evaluation
    try:
        node = ast.parse(expr, mode="eval").body
    except SyntaxError as exc:
        raise MockRuntimeError(f"Unsupported expression: {expr}") from exc

    def _eval(n: ast.expr) -> Any:
        if isinstance(n, ast.Constant):
            return n.value
        if isinstance(n, ast.Name):
            if n.id in env:
                return env[n.id]
            raise MockRuntimeError(f"Undefined variable '{n.id}'")
        if isinstance(n, ast.BinOp):
            l_val = _eval(n.left)
            r_val = _eval(n.right)
            if isinstance(n.op, ast.Div) and isinstance(l_val, int) and isinstance(r_val, int):
                if r_val == 0:
                    raise MockRuntimeError("Division by zero.")
                return int(l_val / r_val)
            return _BIN_OPS[type(n.op)](l_val, r_val)
        if isinstance(n, ast.UnaryOp):
            return _UNARY_OPS[type(n.op)](_eval(n.operand))
        if isinstance(n, ast.Compare):
            l_val = _eval(n.left)
            for op, comp in zip(n.ops, n.comparators):
                r_val = _eval(comp)
                if not _CMP_OPS[type(op)](l_val, r_val):
                    return False
                l_val = r_val
            return True
        if isinstance(n, ast.BoolOp):
            vals = [_eval(v) for v in n.values]
            return all(vals) if isinstance(n.op, ast.And) else any(vals)
        if isinstance(n, ast.Subscript):
            arr = _eval(n.value)
            idx = _eval(n.slice)
            return arr[idx]
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id in {"max", "min", "abs"}:
            fn = {"max": max, "min": min, "abs": abs}[n.func.id]
            return fn(*[_eval(a) for a in n.args])
        raise MockRuntimeError(f"Unsupported expression: {expr}")

    return _eval(node)


def _parse_num(tok: str) -> int | float:
    if not tok:
        return 0
    try:
        return int(tok)
    except ValueError:
        try:
            return float(tok)
        except ValueError:
            return 0


def _split_top_level_statements(block: str) -> list[str]:
    """Split C/C++/Java block into statements/compound blocks."""
    items: list[str] = []
    i = 0
    n = len(block)
    cur: list[str] = []
    depth_paren = 0
    in_str: str | None = None
    escaped = False

    while i < n:
        ch = block[i]
        if escaped:
            cur.append(ch)
            escaped = False
            i += 1
            continue
        if in_str:
            cur.append(ch)
            if ch == "\\":
                escaped = True
            elif ch == in_str:
                in_str = None
            i += 1
            continue
        if ch in ('"', "'"):
            in_str = ch
            cur.append(ch)
            i += 1
            continue
        if ch == "(":
            depth_paren += 1
            cur.append(ch)
            i += 1
            continue
        if ch == ")":
            depth_paren = max(0, depth_paren - 1)
            cur.append(ch)
            i += 1
            continue
        if ch == "{" and depth_paren == 0:
            # Capture balanced {...}
            brace_depth = 1
            cur.append(ch)
            i += 1
            while i < n and brace_depth > 0:
                c2 = block[i]
                cur.append(c2)
                if c2 == "{":
                    brace_depth += 1
                elif c2 == "}":
                    brace_depth -= 1
                i += 1
            stmt = "".join(cur).strip()
            if stmt:
                items.append(stmt)
            cur = []
            continue
        if ch == ";" and depth_paren == 0:
            stmt = "".join(cur).strip()
            if stmt:
                items.append(stmt)
            cur = []
            i += 1
            continue
        cur.append(ch)
        i += 1

    tail = "".join(cur).strip()
    if tail:
        items.append(tail)
    return items


def _extract_main_body(code: str) -> str:
    cleaned = _strip_comments_c_style(code)
    m = re.search(r"\bmain\s*\([^)]*\)\s*(?:throws\s+[\w,\s]+)?\{", cleaned)
    if not m:
        return cleaned
    start = m.end()
    depth = 1
    i = start
    while i < len(cleaned) and depth > 0:
        if cleaned[i] == "{":
            depth += 1
        elif cleaned[i] == "}":
            depth -= 1
        i += 1
    return cleaned[start : i - 1]


def _eval_c_family(language: str, code: str, stdin: str) -> str:
    _check_balanced_braces(code)
    body = _extract_main_body(code)
    tokens = (stdin or "").split()
    tok_idx = 0

    def next_token() -> str:
        nonlocal tok_idx
        if tok_idx >= len(tokens):
            return ""
        val = tokens[tok_idx]
        tok_idx += 1
        return val

    env: dict[str, Any] = {}
    out = io.StringIO()
    steps = [0]
    max_steps = 100_000

    def exec_stmt(stmt: str) -> None:
        steps[0] += 1
        if steps[0] > max_steps:
            raise MockTimeLimitError("Time limit exceeded.")
        s = stmt.strip()
        if not s or s.startswith("using ") or s.startswith("return") or s.startswith("ios::") or s.startswith("cin.tie"):
            return

        # Compound for(...) { ... }
        for_match = re.match(r"^for\s*\(([^;]*);([^;]*);([^)]*)\)\s*\{([\s\S]*)\}$", s)
        if for_match:
            init_s, cond_s, step_s, inner = for_match.groups()
            if init_s.strip():
                exec_stmt(init_s.strip())
            while not cond_s.strip() or _safe_eval_c_expr(cond_s, env, next_token):
                for inner_stmt in _split_top_level_statements(inner):
                    exec_stmt(inner_stmt)
                if step_s.strip():
                    exec_stmt(step_s.strip())
            return

        # Compound while(...) { ... }
        while_match = re.match(r"^while\s*\(([^)]*)\)\s*\{([\s\S]*)\}$", s)
        if while_match:
            cond_s, inner = while_match.groups()
            while _safe_eval_c_expr(cond_s, env, next_token):
                for inner_stmt in _split_top_level_statements(inner):
                    exec_stmt(inner_stmt)
            return

        # Compound if(...) { ... }
        if_match = re.match(r"^if\s*\(([^)]*)\)\s*\{([\s\S]*)\}$", s)
        if if_match:
            cond_s, inner = if_match.groups()
            if _safe_eval_c_expr(cond_s, env, next_token):
                for inner_stmt in _split_top_level_statements(inner):
                    exec_stmt(inner_stmt)
            return

        # Inline Scanner init: Scanner sc = new Scanner(System.in);
        if re.match(r"^Scanner\s+\w+\s*=", s):
            return

        # scanf("...", &a, &b)
        scanf_m = re.match(r'^scanf\s*\(\s*"([^"]*)"\s*(?:,(.*))?\)$', s)
        if scanf_m:
            args_str = scanf_m.group(2) or ""
            for arg in args_str.split(","):
                var_name = arg.strip().lstrip("&").strip()
                if var_name:
                    env[var_name] = _parse_num(next_token())
            return

        # cin >> a >> b
        if re.match(r"^(?:std::)?cin\s*>>", s):
            parts = [p.strip() for p in re.split(r">>", s)[1:]]
            for var_name in parts:
                if var_name:
                    env[var_name] = _parse_num(next_token())
            return

        # printf("...", args...)
        printf_m = re.match(r'^printf\s*\(\s*"((?:\\.|[^"\\])*)"\s*(?:,(.*))?\)$', s)
        if printf_m:
            fmt = (
                printf_m.group(1)
                .replace("\\n", "\n")
                .replace("\\t", "\t")
                .replace('\\"', '"')
            )
            args_str = printf_m.group(2) or ""
            args_vals = [
                _safe_eval_c_expr(a, env, next_token)
                for a in args_str.split(",")
                if a.strip()
            ]
            # Replace C printf specifiers (%d, %ld, %lld, %s, %f, %.2f)
            spec_idx = [0]

            def _repl_spec(m: re.Match[str]) -> str:
                idx = spec_idx[0]
                spec_idx[0] += 1
                if idx >= len(args_vals):
                    return ""
                val = args_vals[idx]
                spec = m.group(0)
                if spec.endswith("f") and "." in spec:
                    prec = int(re.search(r"\.(\d+)", spec).group(1))
                    return f"{float(val):.{prec}f}"
                return str(val)

            rendered = re.sub(r"%(?:\.\d+)?(?:ll|l)?[dfsc]", _repl_spec, fmt)
            out.write(rendered)
            return

        # cout << ...
        if re.match(r"^(?:std::)?cout\s*<<", s):
            parts = re.split(r"<<", s)[1:]
            for p in parts:
                part = p.strip()
                if part in {"endl", "std::endl"}:
                    out.write("\n")
                elif (part.startswith('"') and part.endswith('"')) or (
                    part.startswith("'") and part.endswith("'")
                ):
                    out.write(part[1:-1].replace("\\n", "\n").replace("\\t", "\t"))
                else:
                    out.write(str(_safe_eval_c_expr(part, env, next_token)))
            return

        # System.out.println / print(...)
        sysout_m = re.match(r"^System\.out\.(println|print)\s*\(([\s\S]*)\)$", s)
        if sysout_m:
            method, inner_expr = sysout_m.groups()
            inner_expr = inner_expr.strip()
            if inner_expr:
                if inner_expr.startswith('"') and inner_expr.endswith('"') and "+" not in inner_expr:
                    out.write(inner_expr[1:-1].replace("\\n", "\n"))
                else:
                    out.write(str(_safe_eval_c_expr(inner_expr, env, next_token)))
            if method == "println":
                out.write("\n")
            return

        # Increment / decrement: i++, ++i, i--, --i
        inc_m = re.match(r"^(?:\+\+(\w+)|(\w+)\+\+)$", s)
        if inc_m:
            var_name = inc_m.group(1) or inc_m.group(2)
            env[var_name] = env.get(var_name, 0) + 1
            return
        dec_m = re.match(r"^(?:--(\w+)|(\w+)--)$", s)
        if dec_m:
            var_name = dec_m.group(1) or dec_m.group(2)
            env[var_name] = env.get(var_name, 0) - 1
            return

        # Variable declaration: int a, b = 0; or long long x = ...
        decl_m = re.match(
            r"^(?:const\s+)?(?:unsigned\s+)?(?:long\s+long|long|int|short|double|float|char|bool|boolean|String)\s+(.+)$",
            s,
        )
        if decl_m:
            decls = decl_m.group(1).split(",")
            for d in decls:
                d = d.strip()
                if "=" in d:
                    lhs, rhs = d.split("=", 1)
                    env[lhs.strip()] = _safe_eval_c_expr(rhs, env, next_token)
                elif d:
                    env[d] = 0
            return

        # Simple assignment: a = ... or a += ...
        assign_m = re.match(r"^(\w+)\s*(\+=|-=|\*=|/=|%=|=)\s*(.+)$", s)
        if assign_m:
            var_name, op, rhs = assign_m.groups()
            rhs_val = _safe_eval_c_expr(rhs, env, next_token)
            if op == "=":
                env[var_name] = rhs_val
            elif op == "+=":
                env[var_name] = env.get(var_name, 0) + rhs_val
            elif op == "-=":
                env[var_name] = env.get(var_name, 0) - rhs_val
            elif op == "*=":
                env[var_name] = env.get(var_name, 0) * rhs_val
            elif op == "/=":
                if rhs_val == 0:
                    raise MockRuntimeError("Division by zero.")
                env[var_name] = int(env.get(var_name, 0) / rhs_val)
            elif op == "%=":
                env[var_name] = env.get(var_name, 0) % rhs_val
            return

    for stmt in _split_top_level_statements(body):
        exec_stmt(stmt)
    return out.getvalue()


def evaluate_mock_program(language: str, code: str, stdin: str) -> str:
    """Evaluate Python, C, C++, or Java program safely and return stdout."""
    if language == "python":
        return _SafePythonInterpreter(stdin).run(code)
    if language in {"c", "cpp", "java"}:
        return _eval_c_family(language, code, stdin)
    raise MockRuntimeError(f"Unsupported language: {language}")
