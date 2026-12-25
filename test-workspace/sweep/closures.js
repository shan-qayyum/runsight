function makeCounter(start) {
  let count = start;
  return () => {
    count += 1;
    return count;
  };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function load(names) {
  const results = [];
  for (const name of names) {
    await wait(5);
    results.push({ name, length: name.length });
  }
  return results; // DRAW_HERE
}

const counter = makeCounter(10);
counter();
load(['ana', 'bo']).then((r) => console.log(r, counter()));
