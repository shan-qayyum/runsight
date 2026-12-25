import json
from dataclasses import dataclass, field


@dataclass
class Order:
    id: int
    items: list = field(default_factory=list)
    paid: bool = False


raw = '[{"id": 1, "items": ["pen", "ink"]}, {"id": 2, "items": []}]'
orders = [Order(**o) for o in json.loads(raw)]
orders[0].paid = True
totals = {o.id: len(o.items) for o in orders}
for index, order in enumerate(orders):
    label = f"#{index}: {order.id}"
print(totals)  # DRAW_HERE
