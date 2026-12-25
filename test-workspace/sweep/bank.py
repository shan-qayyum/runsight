class InsufficientFunds(Exception):
    pass


class Account:
    def __init__(self, owner, balance=0):
        self.owner = owner
        self.balance = balance
        self.history = []

    def __repr__(self):
        return f"Account({self.owner!r}, {self.balance})"

    def withdraw(self, amount):
        if amount > self.balance:
            raise InsufficientFunds(f"{self.owner} has only {self.balance}")
        self.balance -= amount
        self.history.append(-amount)


accounts = [Account("ana", 100), Account("bo", 20)]
by_owner = {a.owner: a for a in accounts}
failed = []
for acct, amount in [(accounts[0], 30), (accounts[1], 50)]:
    try:
        acct.withdraw(amount)
    except InsufficientFunds as e:
        failed.append(str(e))
print(by_owner, failed)  # DRAW_HERE
