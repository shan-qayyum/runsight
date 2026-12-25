class Registry extends Map {
  register(name, item) {
    this.set(name, item);
    return this;
  }
}

const reg = new Registry();
reg.register('pen', { price: 2 }).register('ink', { price: 10 });
let total = 0;
for (const [, item] of reg) total += item.price;
console.log(total); // DRAW_HERE
