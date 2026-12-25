def make_counter(start):
    count = start

    def bump(by=1):
        nonlocal count
        count += by
        return count

    return bump


def evens(limit):
    for n in range(limit):
        if n % 2 == 0:
            yield n


counter = make_counter(10)
counter()
squares = [lambda x, k=k: x * k for k in range(3)]
stream = evens(10)
first = next(stream)
print(counter(), first)  # DRAW_HERE
