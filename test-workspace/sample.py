class Node:
    def __init__(self, value, next=None):
        self.value = value
        self.next = next


def build(values):
    head = None
    for v in reversed(values):
        head = Node(v, head)
    return head


def total(node):
    if node is None:
        return 0
    return node.value + total(node.next)


items = [3, 1, 2]
scores = {"ana": 90, "bo": 72}
alias = items
head = build(items)
items.append(5)
scores["cy"] = 64
result = total(head)
print(result)
