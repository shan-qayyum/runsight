def on_save(doc):
    return f"saved {doc}"


def on_close(doc):
    return f"closed {doc}"


class Pipeline(list):
    pass


# Integer keys: debugpy moves function values of such entries into its "function variables" group.
handlers = {1: on_save, 2: on_close, "count": 2}
steps = Pipeline([on_save, on_close])
print(handlers[1]("a.txt"))  # DRAW_HERE
