# Try Runsight (10 minutes)

Runsight is a VS Code extension in early testing. While you debug, it draws your program beside the code: the function calls on the left, the lists, dicts and objects on the right, with arrows between them. Each step you take animates what changed.

Nothing leaves your computer: no account, no network calls, no telemetry.

## Install

1. Save the file `runsight-<version>.vsix` you were sent.
2. In VS Code: open the Extensions view (Ctrl+Shift+X), click the `…` menu at the top of it, choose **Install from VSIX…**, and pick the file.
3. For Python only: also install Microsoft's free **Python Debugger** extension (search "Python Debugger" in the Extensions view). JavaScript/TypeScript on Node needs nothing extra.

To remove it later: Extensions view → Runsight → Uninstall.

## Try it (5 minutes)

1. Open any small program of yours, or paste this into a new file called `sample.py`:

   ```python
   class Node:
       def __init__(self, value, next=None):
           self.value = value
           self.next = next

   def total(node):
       if node is None:
           return 0
       return node.value + total(node.next)

   items = [3, 1, 2]
   alias = items
   head = Node(3, Node(1, Node(2)))
   items.append(5)
   print(total(head))
   ```

2. Click left of a line number to set a breakpoint (for the sample, the `return node.value + total(node.next)` line).
3. Press **F5** and choose Python Debugger. The Runsight panel opens beside your code.
4. Press F5 a few more times, or step with F10/F11, and watch the picture. Use **Back** in the panel to rewind.

## Tell us (4 questions)

1. When did the picture help you understand something faster than the code alone? When did it get in the way?
2. Was anything in the picture wrong or confusing (an arrow to the wrong thing, something missing, a label you did not understand)?
3. Would you turn it on for your own code next week? Why or why not?
4. What kind of programmer are you (learning, preparing for interviews, working developer), and which language did you try?

A screenshot of anything odd helps a lot.
