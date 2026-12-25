const { run } = require('fakelib');

const orders = { 7: { id: 7, items: ['pen'] } };

function handler(req, res) {
  const order = orders[req.params.id];
  res.body = order; // DRAW_HERE
}

run(handler);
