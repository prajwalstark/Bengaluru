"""Turns the app's surface shaders (a small subset of GLSL) into Blender shader nodes.

Anything known in advance (time of day, wetness, the material id of a face) is folded away while translating,
so each Blender material only carries the branch of the shader it needs."""
import math
import re

TOKEN = re.compile(r"\s+|//[^\n]*|/\*.*?\*/|(?P<n>(?:\d+\.\d*|\.\d+|\d+)(?:e[+-]?\d+)?)|(?P<i>[A-Za-z_]\w*)|(?P<o>&&|\|\||==|!=|<=|>=|\+\+|--|\+=|-=|\*=|/=|[-+*/<>=!?:;,.(){}\[\]])", re.S)
TYPES = {"float": 1, "int": 1, "bool": 1, "vec2": 2, "vec3": 3, "vec4": 4, "void": 0}
SWZ = {**{c: i for i, c in enumerate("xyzw")}, **{c: i for i, c in enumerate("rgba")}}


def lex(src):
    out, at = [], 0
    while at < len(src):
        m = TOKEN.match(src, at)
        if not m:
            raise SyntaxError(f"cannot read shader at: {src[at:at + 40]!r}")
        at = m.end()
        if m["n"]:
            out.append(("n", float(m["n"])))
        elif m["i"]:
            out.append(("i", m["i"]))
        elif m["o"]:
            out.append(("o", m["o"]))
    return out + [("e", None)]


class Parser:
    BIN = [["||"], ["&&"], ["==", "!="], ["<", ">", "<=", ">="], ["+", "-"], ["*", "/"]]

    def __init__(self, src):
        self.t, self.p = lex(src), 0

    def peek(self, v=None, k=0):
        t = self.t[min(self.p + k, len(self.t) - 1)]
        return t if v is None else t[1] == v and t[0] != "n"

    def take(self, v=None):
        t = self.t[self.p]
        if v is not None and t[1] != v:
            raise SyntaxError(f"expected {v!r}, found {t[1]!r}")
        self.p += 1
        return t[1]

    def maybe(self, v):
        if self.peek(v):
            self.p += 1
            return True
        return False

    def program(self):
        """function definitions and loose statements, in order"""
        funcs, body = {}, []
        while self.peek()[0] != "e":
            if self.peek()[1] in ("varying", "uniform", "attribute"):
                while not self.maybe(";"):
                    self.take()
            elif self.peek()[1] in TYPES and self.peek(None, 1)[0] == "i" and self.peek("(", 2):
                self.take()
                name = self.take()
                self.take("(")
                args = []
                while not self.maybe(")"):
                    args.append((TYPES[self.take()], self.take()))
                    self.maybe(",")
                funcs[name] = (args, self.block())
            else:
                body += self.statement()
        return funcs, body

    def block(self):
        if not self.maybe("{"):
            return self.statement()
        out = []
        while not self.maybe("}"):
            out += self.statement()
        return out

    def statement(self):
        if self.maybe(";"):
            return []
        if self.peek("{"):
            return self.block()
        if self.maybe("if"):
            self.take("(")
            c = self.expr()
            self.take(")")
            a = self.block()
            return [("if", c, a, self.block() if self.maybe("else") else [])]
        if self.maybe("for"):
            self.take("(")
            init = self.statement()
            cond = self.expr()
            self.take(";")
            step = self.simple()
            self.take(")")
            return [("for", init, cond, step, self.block())]
        if self.maybe("return"):
            e = self.expr()
            self.take(";")
            return [("return", e)]
        if self.maybe("discard"):
            self.take(";")
            return [("discard",)]
        out = self.simple()
        self.take(";")
        return out

    def simple(self):
        if self.peek()[1] in TYPES and self.peek(None, 1)[0] == "i":
            n, out = TYPES[self.take()], []
            while True:
                name = self.take()
                out.append(("decl", n, name, self.expr() if self.maybe("=") else None))
                if not self.maybe(","):
                    return out
        out = []
        while True:
            name, sw = self.take(), None
            if self.maybe("."):
                sw = self.take()
            op = self.take()
            if op in ("++", "--"):
                out.append(("set", name, sw, op[0], ("num", 1.0)))
            else:
                out.append(("set", name, sw, op[:-1], self.expr()))
            if not self.maybe(","):
                return out

    def expr(self):
        c = self.binary(0)
        if self.maybe("?"):
            a = self.expr()
            self.take(":")
            return ("sel", c, a, self.expr())
        return c

    def binary(self, k):
        if k == len(self.BIN):
            return self.unary()
        a = self.binary(k + 1)
        while self.peek()[0] == "o" and self.peek()[1] in self.BIN[k]:
            a = ("bin", self.take(), a, self.binary(k + 1))
        return a

    def unary(self):
        if self.maybe("-"):
            return ("neg", self.unary())
        if self.maybe("!"):
            return ("not", self.unary())
        if self.maybe("+"):
            return self.unary()
        t = self.peek()
        if t[0] == "n":
            a = ("num", self.take())
        elif self.maybe("("):
            a = self.expr()
            self.take(")")
        else:
            name = self.take()
            if self.maybe("("):
                args = []
                while not self.maybe(")"):
                    args.append(self.expr())
                    self.maybe(",")
                a = ("call", name, args)
            else:
                a = ("var", name)
        while self.maybe("."):
            a = ("swz", a, self.take())
        return a


class V:
    """A value of 1 to 4 numbers. Each part is a float when known, or a node output. `vec` is the same thing as one vector output."""
    __slots__ = ("n", "c", "vec")

    def __init__(self, n, c=None, vec=None):
        self.n, self.c, self.vec = n, c, vec

    @property
    def known(self):
        return self.c is not None and all(isinstance(x, float) for x in self.c)


class Nodes:
    """Emits nodes into one tree, reusing identical ones."""
    MATH = {"+": "ADD", "-": "SUBTRACT", "*": "MULTIPLY", "/": "DIVIDE", "min": "MINIMUM", "max": "MAXIMUM", "pow": "POWER", "floor": "FLOOR", "fract": "FRACT",
            "abs": "ABSOLUTE", "sin": "SINE", "cos": "COSINE", "sqrt": "SQRT", "sign": "SIGN", "<": "LESS_THAN", ">": "GREATER_THAN"}
    VEC = {"+": "ADD", "-": "SUBTRACT", "*": "MULTIPLY", "/": "DIVIDE", "min": "MINIMUM", "max": "MAXIMUM", "floor": "FLOOR", "fract": "FRACTION", "abs": "ABSOLUTE", "sin": "SINE", "cos": "COSINE", "sign": "SIGN"}
    FOLD = {"+": lambda a, b: a + b, "-": lambda a, b: a - b, "*": lambda a, b: a * b, "/": lambda a, b: a / b if b else 0.0, "min": min, "max": max, "pow": lambda a, b: math.pow(max(a, 0.0), b),
            "floor": lambda a: float(math.floor(a)), "fract": lambda a: a - math.floor(a), "abs": abs, "sin": math.sin, "cos": math.cos, "sqrt": lambda a: math.sqrt(max(a, 0.0)), "sign": lambda a: float((a > 0) - (a < 0)),
            "<": lambda a, b: float(a < b), ">": lambda a, b: float(a > b)}

    def __init__(self, tree):
        self.tree, self.memo = tree, {}

    def new(self, kind, **props):
        n = self.tree.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def link(self, src, dst):
        if isinstance(src, (float, int)):
            dst.default_value = src if not hasattr(dst.default_value, "__len__") else [src] * len(dst.default_value)
        elif isinstance(src, (tuple, list)):
            dst.default_value = list(src) + [1.0] * (len(dst.default_value) - len(src))
        else:
            self.tree.links.new(src, dst)

    def once(self, key, make):
        k = tuple(x if isinstance(x, (float, int, str, tuple)) else x.as_pointer() if hasattr(x, "as_pointer") else id(x) for x in key)
        if k not in self.memo:
            self.memo[k] = make()
        return self.memo[k]

    # ---- single numbers
    def s(self, op, *a):
        if all(isinstance(x, float) for x in a):
            return float(self.FOLD[op](*a))
        if op == "*":
            if 0.0 in [x for x in a if isinstance(x, float)]:
                return 0.0
            if isinstance(a[0], float) and a[0] == 1.0:
                return a[1]
            if isinstance(a[1], float) and a[1] == 1.0:
                return a[0]
        if op in "+-" and isinstance(a[1], float) and a[1] == 0.0:
            return a[0]
        if op == "+" and isinstance(a[0], float) and a[0] == 0.0:
            return a[1]
        if op == "/" and isinstance(a[1], float) and a[1] == 1.0:
            return a[0]

        def make():
            n = self.new("ShaderNodeMath", operation=self.MATH[op])
            for x, d in zip(a, n.inputs):
                self.link(x, d)
            return n.outputs[0]
        return self.once(("s", op, *a), make)

    def smooth(self, a, b, x):
        if all(isinstance(q, float) for q in (a, b, x)):
            t = min(1.0, max(0.0, (x - a) / ((b - a) or 1e-9)))
            return t * t * (3 - 2 * t)

        def make():
            n = self.new("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
            for q, d in zip((x, a, b), n.inputs):
                self.link(q, d)
            return n.outputs[0]
        return self.once(("smooth", a, b, x), make)

    def lerp(self, a, b, t):
        if isinstance(t, float) and t in (0.0, 1.0):
            return b if t else a
        if a is b or (isinstance(a, float) and isinstance(b, float) and a == b):
            return a
        if all(isinstance(q, float) for q in (a, b, t)):
            return a + (b - a) * t

        def make():
            n = self.new("ShaderNodeMix", data_type="FLOAT", clamp_factor=False)
            for q, d in zip((t, a, b), (n.inputs[0], n.inputs[2], n.inputs[3])):
                self.link(q, d)
            return n.outputs[0]
        return self.once(("lerp", a, b, t), make)

    # ---- vectors
    def part(self, v, i):
        if v.c is None:
            v.c = [None] * v.n
            n = self.once(("sep", v.vec), lambda: self.new("ShaderNodeSeparateXYZ"))
            if not n.inputs[0].is_linked:
                self.link(v.vec, n.inputs[0])
            v.c = [n.outputs[k] if k < 3 else 1.0 for k in range(v.n)]
        return v.c[i]

    def vector(self, v):
        """a value for a vector input: a tuple when known, otherwise an output"""
        if v.n == 1:
            return v.c[0]
        if v.known:
            return tuple((v.c + [0.0, 0.0])[:3])
        if v.vec is None:
            c = (v.c + [0.0, 0.0])[:3]

            def make():
                n = self.new("ShaderNodeCombineXYZ")
                for x, d in zip(c, n.inputs):
                    self.link(x, d)
                return n.outputs[0]
            v.vec = self.once(("cmb", *c), make)
        return v.vec

    def each(self, op, *a):
        """component-wise; single numbers spread over vectors"""
        n = max(x.n for x in a)
        if n == 1:
            return V(1, [self.s(op, *[x.c[0] for x in a])])
        parts = [[(x.c[0] if x.n == 1 else x.c[i]) for x in a] if all(x.c is not None for x in a) else None for i in range(n)]
        if all(p is not None and all(isinstance(q, float) for q in p) for p in parts):
            return V(n, [self.s(op, *p) for p in parts])
        if op == "*" and any(x.known and not any(x.c) for x in a):
            return V(n, [0.0] * n)
        if op in ("*", "/") and a[1].known and all(q == 1.0 for q in a[1].c):
            return a[0] if a[0].n == n else V(n, [a[0].c[0]] * n)
        if op == "*" and a[0].known and all(q == 1.0 for q in a[0].c):
            return a[1] if a[1].n == n else V(n, [a[1].c[0]] * n)
        if op in ("+", "-") and a[1].known and not any(a[1].c) and a[0].n == n:
            return a[0]
        if op == "+" and a[0].known and not any(a[0].c) and a[1].n == n:
            return a[1]
        if n in (2, 4) or op not in self.VEC:
            return V(n, [self.s(op, *[x.c[0] if x.n == 1 else self.part(x, i) for x in a]) for i in range(n)])
        q = [self.vector(x) for x in a]

        def make():
            m = self.new("ShaderNodeVectorMath", operation=self.VEC[op])
            for x, d in zip(q, m.inputs):
                self.link(x, d)
            return m.outputs[0]
        return V(n, vec=self.once(("v", op, *q), make))

    def mix(self, a, b, t):
        n = max(a.n, b.n)
        if t.n > 1:
            return self.each("+", a, self.each("*", self.each("-", b, a), t))
        k = t.c[0]
        if isinstance(k, float) and k in (0.0, 1.0):
            r = b if k else a
            return r if r.n == n else V(n, r.c * n)
        if a is b:
            return a
        if n == 1:
            return V(1, [self.lerp(a.c[0], b.c[0], k)])
        if n in (2, 4) or (a.known and b.known and isinstance(k, float)):
            return V(n, [self.lerp(a.c[0] if a.n == 1 else self.part(a, i), b.c[0] if b.n == 1 else self.part(b, i), k) for i in range(n)])
        q = [self.vector(a), self.vector(b)]

        def make():
            m = self.new("ShaderNodeMix", data_type="VECTOR", clamp_factor=False)
            self.link(k, m.inputs[0])
            self.link(q[0], m.inputs[4])
            self.link(q[1], m.inputs[5])
            return m.outputs[1]
        return V(n, vec=self.once(("mix", *q, k), make))


def num(x):
    return V(1, [float(x)])


class Shader:
    """Runs shader statements on nodes. `textures` maps a sampler name to a function of (u, v value) giving a V(4)."""

    def __init__(self, nodes, env, textures, pixel):
        self.N, self.env, self.tex, self.pixel = nodes, dict(env), textures, pixel
        self.funcs, self.keep = {}, num(1)

    def include(self, src):
        f, body = Parser(src).program()
        self.funcs.update(f)
        self.run(body, self.env, num(1), {})

    def run(self, body, env, cond, ret):
        for st in body:
            self.step(st, env, cond, ret)

    def assign(self, env, name, val, cond):
        old = env.get(name)
        env[name] = val if old is None else self.N.mix(old, val, cond)

    def step(self, st, env, cond, ret):
        N, live = self.N, cond
        if "done" in ret:
            live = N.each("*", cond, N.each("-", num(1), ret["done"]))
        if live.known and live.c[0] == 0.0:
            return
        k = st[0]
        if k == "decl":
            v = self.ev(st[3], env) if st[3] is not None else V(st[1], [0.0] * st[1])
            env[st[2]] = v if v.n == st[1] else V(st[1], v.c * st[1])
        elif k == "set":
            _, name, sw, op, e = st
            v, old = self.ev(e, env), env.get(name)
            if sw is None:
                if op:
                    v = N.each(op, old, v)
                if old is not None and v.n < old.n:
                    v = V(old.n, v.c * old.n)
                self.assign(env, name, v, live)
            else:
                parts = [N.part(old, i) for i in range(old.n)]
                for j, ch in enumerate(sw):
                    q = v.c[0] if v.n == 1 else N.part(v, j)
                    if op:
                        q = N.s(op, parts[SWZ[ch]], q)
                    parts[SWZ[ch]] = N.lerp(parts[SWZ[ch]], q, live.c[0])
                env[name] = V(old.n, parts)
        elif k == "if":
            c = self.ev(st[1], env)
            self.run(st[2], env, N.each("*", live, c), ret)
            if st[3]:
                self.run(st[3], env, N.each("*", live, N.each("-", num(1), c)), ret)
        elif k == "for":
            self.run(st[1], env, num(1), {})
            for _ in range(64):
                c = self.ev(st[2], env)
                assert c.known, "loop bounds must be constant"
                if not c.c[0]:
                    break
                self.run(st[4], env, live, ret)
                self.run(st[3], env, num(1), {})
        elif k == "return":
            v = self.ev(st[1], env)
            ret["v"] = v if "v" not in ret else N.mix(ret["v"], v, live)
            ret["done"] = live if "done" not in ret else N.each("+", ret["done"], live)
        elif k == "discard":
            self.keep = N.each("*", self.keep, N.each("-", num(1), live))

    def ev(self, e, env):
        N, k = self.N, e[0]
        if k == "num":
            return num(e[1])
        if k == "var":
            if e[1] not in env:
                raise NameError(f"shader input {e[1]} is not provided")
            return env[e[1]]
        if k == "swz":
            v = self.ev(e[1], env)
            if v.n == 3 and e[2] in ("xyz", "rgb"):
                return v
            if v.n == 4 and e[2] in ("xyz", "rgb") and v.vec is not None:
                return V(3, vec=v.vec)
            return V(len(e[2]), [N.part(v, SWZ[c]) for c in e[2]])
        if k == "neg":
            return N.each("*", self.ev(e[1], env), num(-1))
        if k == "not":
            return N.each("-", num(1), self.ev(e[1], env))
        if k == "sel":
            c = self.ev(e[1], env)
            if c.known:
                return self.ev(e[2] if c.c[0] else e[3], env)
            return N.mix(self.ev(e[3], env), self.ev(e[2], env), c)
        if k == "bin":
            op, a = e[1], self.ev(e[2], env)
            if op in ("&&", "||") and a.known and bool(a.c[0]) == (op == "||"):
                return num(a.c[0] and 1)
            b = self.ev(e[3], env)
            if op == "&&":
                return N.each("*", a, b)
            if op == "||":
                return N.each("max", a, b)
            if op in ("==", "!="):
                d = N.each("<", N.each("abs", N.each("-", a, b)), num(1e-4))
                return d if op == "==" else N.each("-", num(1), d)
            if op in ("<=", ">="):
                return N.each("-", num(1), N.each(">" if op == "<=" else "<", a, b))
            return N.each(op, a, b)
        return self.call(e[1], e[2], env)

    def call(self, f, raw, env):
        N = self.N
        if f == "fwidth":
            return self.pixel
        if f in ("texture2D", "textureLod"):
            return self.tex[raw[0][1]](self.ev(raw[1], env))
        a = [self.ev(x, env) for x in raw]
        if f in TYPES:
            if len(a) == 1 and a[0].n == 1:
                return V(TYPES[f], a[0].c * TYPES[f])
            if len(a) == 1 and a[0].n == TYPES[f]:
                return a[0]
            return V(TYPES[f], [N.part(x, i) if x.n > 1 else x.c[0] for x in a for i in range(x.n)][:TYPES[f]])
        if f in ("floor", "fract", "abs", "sin", "cos", "sqrt", "sign", "min", "max", "pow"):
            return N.each(f, *a)
        if f == "mod":
            return N.each("-", a[0], N.each("*", a[1], N.each("floor", N.each("/", a[0], a[1]))))
        if f == "step":
            return N.each("-", num(1), N.each("<", N.each("+", a[1], num(1e-5)), a[0])) if a[1].n == 1 else V(a[1].n, [N.s("-", 1.0, N.s("<", N.part(a[1], i), a[0].c[0])) for i in range(a[1].n)])
        if f == "clamp":
            return N.each("min", N.each("max", a[0], a[1]), a[2])
        if f == "mix":
            return N.mix(*a)
        if f == "smoothstep":
            return V(a[2].n, [N.smooth(a[0].c[0], a[1].c[0], N.part(a[2], i) if a[2].n > 1 else a[2].c[0]) for i in range(a[2].n)])
        if f in ("dot", "length", "normalize"):
            b = a[1] if f == "dot" else a[0]
            d = num(0)
            for i in range(a[0].n):
                d = N.each("+", d, N.each("*", V(1, [N.part(a[0], i)]), V(1, [N.part(b, i)])))
            return d if f == "dot" else N.each("sqrt", d) if f == "length" else N.each("/", a[0], N.each("max", N.each("sqrt", d), num(1e-9)))
        args, body = self.funcs[f]
        local, ret = dict(env), {}
        for (_, name), v in zip(args, a):
            local[name] = v
        self.run(body, local, num(1), ret)
        return ret["v"]
