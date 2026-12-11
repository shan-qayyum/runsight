"""A program shaped like real code, to see how Runsight copes with size.

Breakpoint target: the `return 0` line inside depth(), reached 40 calls deep.
"""


class Order:
    def __init__(self, oid, lines, total):
        self.oid = oid
        self.lines = lines
        self.total = total


class Customer:
    def __init__(self, cid, name, orders):
        self.cid = cid
        self.name = name
        self.orders = orders


customers = [
    Customer(i, f"customer-{i}", [Order(i * 10 + j, [{"sku": f"S{k}", "qty": k + 1} for k in range(3)], 9.5 * (j + 1)) for j in range(4)])
    for i in range(60)
]
by_id = {c.cid: c for c in customers}
graph = {n: [m for m in range(20) if (n * m) % 7 == 1] for n in range(20)}
matrix = [[r * c for c in range(30)] for r in range(30)]
notes = "lorem ipsum " * 400
settings = {"retries": 3, "timeout": 2.5, "region": "eu-west", "flags": {"beta": True, "dark": False}}


def depth(n, trail):
    trail.append(n)
    if n == 0:
        return 0  # STRESS_BREAKPOINT
    return 1 + depth(n - 1, trail)


visited = []
result = depth(40, visited)
print(result, len(by_id), len(graph), len(matrix), len(notes))
