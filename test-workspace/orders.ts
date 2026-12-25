interface Item {
  name: string;
  price: number;
}

type Cart = { items: Item[]; total: number };

function addItem(cart: Cart, item: Item): Cart {
  cart.items.push(item);
  cart.total += item.price;
  return cart; // DRAW_HERE
}

const cart: Cart = { items: [], total: 0 };
const pen: Item = { name: 'pen', price: 2 };
addItem(cart, pen);
addItem(cart, { name: 'ink', price: 10 });
console.log(cart.total);
