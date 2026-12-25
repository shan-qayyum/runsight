class Item {
  constructor(name, price) {
    this.name = name;
    this.price = price;
  }
}

class Discounted extends Item {
  constructor(name, price, pct) {
    super(name, price);
    this.pct = pct;
  }
}

const stock = [new Item('pen', 2), new Discounted('ink', 10, 20)];
const byName = new Map(stock.map((i) => [i.name, i]));
const tags = new Set(['new', 'sale']);
const cart = { items: [stock[1]], total: 8 };
console.log(byName.size, tags.size, cart); // DRAW_HERE
