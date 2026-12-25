# Try Runsight (10 minutes)

Runsight is a VS Code extension in early testing. While you debug, it draws your program beside the code: the function calls on the left, the lists, dicts and objects on the right, with arrows between them. Each step you take animates what changed.

Nothing leaves your computer: no account, no network calls, no telemetry.

## Install

1. Save the file `runsight-<version>.vsix` you were sent.
2. In VS Code: open the Extensions view (Ctrl+Shift+X), click the `…` menu at the top of it, choose **Install from VSIX…**, and pick the file.
3. For Python, also install Microsoft's free **Python Debugger** extension (search "Python Debugger" in the Extensions view). JavaScript needs only Node; TypeScript needs Node 22.18 or newer (Runsight checks and tells you).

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

2. Click the **eye** button at the top right of the editor (or press Ctrl+Shift+P and run **Runsight: Draw This File**). The program starts paused at its first line and the Runsight panel opens beside your code.
3. Step with **F10** (next line) and **F11** (into a call) and watch the picture change. Use **Back** in the panel to rewind.
4. Then try it on a real program of yours, bigger than the sample. To start at a specific line, click left of its line number to set a breakpoint first; the eye button then runs to it.

## Tell us (4 questions)

1. When did the picture help you understand something faster than the code alone? When did it get in the way?
2. Was anything in the picture wrong or confusing (an arrow to the wrong thing, something missing, a label you did not understand)?
3. Would you turn it on for your own code next week? Why or why not?
4. What kind of programmer are you (learning, preparing for interviews, working developer), and which language did you try?

A screenshot of anything odd helps a lot.
