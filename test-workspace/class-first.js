// The class comes first and is never used: Draw This File must still pause below it.
class Unused {
  constructor() {
    this.value = 1;
  }
}

const queue = ['ana', 'bo'];
const next = queue.shift();
console.log(next, queue);
