def average(scores):
    return sum(scores) / len(scores)


def report(classes):
    out = {}
    for name, scores in classes.items():
        out[name] = average(scores)
    return out


classes = {"math": [90, 80], "art": []}
print(report(classes))
