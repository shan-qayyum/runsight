// A program shaped like real code, to see how Runsight copes with size.
// Breakpoint target: the `return 0` line inside depth(), reached 40 calls deep.

class Order {
  constructor(oid, lines, total) {
    this.oid = oid;
    this.lines = lines;
    this.total = total;
  }
}

class Customer {
  constructor(cid, name, orders) {
    this.cid = cid;
    this.name = name;
    this.orders = orders;
  }
}

const customers = Array.from({ length: 60 }, (_, i) =>
  new Customer(i, `customer-${i}`, Array.from({ length: 4 }, (_, j) =>
    new Order(i * 10 + j, Array.from({ length: 3 }, (_, k) => ({ sku: `S${k}`, qty: k + 1 })), 9.5 * (j + 1)))));
const byId = new Map(customers.map((c) => [c.cid, c]));
const graph = Object.fromEntries(Array.from({ length: 20 }, (_, n) => [n, Array.from({ length: 20 }, (_, m) => m).filter((m) => (n * m) % 7 === 1)]));
const matrix = Array.from({ length: 30 }, (_, r) => Array.from({ length: 30 }, (_, c) => r * c));
const notes = 'lorem ipsum '.repeat(400);
const settings = { retries: 3, timeout: 2.5, region: 'eu-west', flags: { beta: true, dark: false } };

function depth(n, trail) {
  trail.push(n);
  if (n === 0) {
    return 0; // STRESS_BREAKPOINT
  }
  return 1 + depth(n - 1, trail);
}

const visited = [];
const result = depth(40, visited);
console.log(result, byId.size, Object.keys(graph).length, matrix.length, notes.length);
