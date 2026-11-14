class Node {
  constructor(value, next = null) {
    this.value = value;
    this.next = next;
  }
}

function build(values) {
  let head = null;
  for (const v of [...values].reverse()) {
    head = new Node(v, head);
  }
  return head;
}

function total(node) {
  if (node === null) {
    return 0;
  }
  return node.value + total(node.next);
}

const items = [3, 1, 2];
const scores = { ana: 90, bo: 72 };
const alias = items;
const head = build(items);
items.push(5);
scores.cy = 64;
const result = total(head);
console.log(result);
